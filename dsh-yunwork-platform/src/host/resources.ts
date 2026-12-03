import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import http from 'node:http'
import https from 'node:https'
import { dirname, join, resolve } from 'node:path'
import tls from 'node:tls'
import { inflateRawSync } from 'node:zlib'
import type {
  YunworkHubAttachment,
  YunworkHubAttachmentsResponse,
  YunworkResourceInstallResult,
  YunworkResourceItem,
  YunworkResourcesResponse,
} from '../shared.js'

export interface SettingsMutator {
  describe(options?: { readonly redactSecrets?: boolean }): ReadonlyArray<{ readonly ns: string; readonly user?: unknown; readonly value?: unknown }>
  mutate(ns: string, ops: ReadonlyArray<{ readonly op: string; readonly path: readonly string[]; readonly value?: unknown }>): Promise<unknown>
}

export interface AgentLike {
  readonly id: string
  readonly ctx: {
    inject(deps: readonly string[], fn: (scope: Record<string, unknown>) => void): { dispose(): unknown } | (() => void)
  }
}

export interface AgentsLookup {
  get(sessionId: string): AgentLike | undefined
}

export interface InstalledExpertRecord {
  readonly id: string
  readonly safeId: string
  readonly kind: 'expert' | 'team'
  readonly name: string
  readonly summary?: string
  readonly promptBody: string
  readonly installedAt: string
}

const MAX_CACHE_TTL_MS = 30_000
const REQUEST_TIMEOUT_MS = 15_000
const MAX_DOWNLOAD_BYTES = 10 * 1024 * 1024
const MAX_ZIP_ENTRIES = 128
const MAX_ZIP_UNCOMPRESSED_BYTES = 50 * 1024 * 1024

export interface ResourcesQuery {
  readonly kind?: string
  readonly q?: string
  readonly category?: string
  readonly recommended?: boolean
  readonly limit?: number
  readonly offset?: number
  readonly refresh?: boolean
}

export function sanitizeResourceId (raw: string): string {
  const cleaned = raw
    .trim()
    .replace(/\.\.+/g, '-')
    .replace(/[:/\\*?"<>|\s]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
  if (!cleaned || cleaned === '.' || cleaned === '..') {
    throw new Error('Invalid resource id')
  }
  if (cleaned.length <= 80) return cleaned
  const hash = createHash('sha256').update(raw).digest('hex').slice(0, 8)
  return `${cleaned.slice(0, 80)}-${hash}`
}

function isLoopbackHost (hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, '')
  return h === 'localhost' || h === '127.0.0.1' || h === '::1'
}

function matchesNoProxy (hostname: string, noProxyRaw: string | undefined): boolean {
  if (!noProxyRaw) return false
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, '')
  for (const rawEntry of noProxyRaw.split(',')) {
    const entry = rawEntry.trim().toLowerCase().replace(/^\[|\]$/g, '')
    if (!entry) continue
    if (entry === '*') return true
    const clean = entry.startsWith('.') ? entry.slice(1) : entry
    if (h === clean || h.endsWith(`.${clean}`)) return true
  }
  return false
}

export function resolveProxyForUrl (target: URL, env: NodeJS.ProcessEnv = process.env): URL | undefined {
  if (isLoopbackHost(target.hostname)) return undefined
  if (matchesNoProxy(target.hostname, env.NO_PROXY ?? env.no_proxy)) return undefined
  const raw = target.protocol === 'https:'
    ? (env.HTTPS_PROXY ?? env.https_proxy ?? env.ALL_PROXY ?? env.all_proxy)
    : (env.HTTP_PROXY ?? env.http_proxy ?? env.ALL_PROXY ?? env.all_proxy)
  if (!raw?.trim()) return undefined
  try {
    const parsed = new URL(raw.trim())
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed : undefined
  } catch {
    return undefined
  }
}

export async function fetchWithProxy (
  urlString: string,
  signal?: AbortSignal,
): Promise<{ status: number; contentType: string; body: Buffer }> {
  const url = new URL(urlString)
  const proxyUrl = resolveProxyForUrl(url)
  if (!proxyUrl) {
    const res = await fetch(urlString, {
      signal: signal ?? AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      redirect: 'follow',
    })
    const arr = new Uint8Array(await res.arrayBuffer())
    if (arr.byteLength > MAX_DOWNLOAD_BYTES) {
      throw new Error('Response exceeds maximum allowed size')
    }
    return {
      status: res.status,
      contentType: (res.headers.get('content-type') ?? '').toLowerCase(),
      body: Buffer.from(arr),
    }
  }

  return new Promise((resolvePromise, reject) => {
    const proxyTransport = proxyUrl.protocol === 'https:' ? https : http
    const finishResponse = (res: http.IncomingMessage) => {
      const chunks: Buffer[] = []
      let total = 0
      res.on('data', (chunk: Buffer) => {
        total += chunk.length
        if (total > MAX_DOWNLOAD_BYTES) {
          res.destroy(new Error('Response exceeds maximum allowed size'))
          return
        }
        chunks.push(chunk)
      })
      res.on('end', () => {
        const rawCt = res.headers['content-type']
        resolvePromise({
          status: res.statusCode ?? 0,
          contentType: (Array.isArray(rawCt) ? rawCt[0] : rawCt ?? '').toLowerCase(),
          body: Buffer.concat(chunks),
        })
      })
      res.on('error', reject)
    }

    if (url.protocol === 'http:') {
      const req = proxyTransport.request({
        hostname: proxyUrl.hostname,
        port: proxyUrl.port || (proxyUrl.protocol === 'https:' ? 443 : 80),
        method: 'GET',
        path: url.href,
        headers: { host: url.host },
        signal,
        timeout: REQUEST_TIMEOUT_MS,
      }, finishResponse)
      req.on('error', reject)
      req.end()
      return
    }

    const port = url.port || '443'
    const connectReq = proxyTransport.request({
      hostname: proxyUrl.hostname,
      port: proxyUrl.port || (proxyUrl.protocol === 'https:' ? 443 : 80),
      method: 'CONNECT',
      path: `${url.hostname}:${port}`,
      headers: { host: `${url.hostname}:${port}` },
      signal,
      timeout: REQUEST_TIMEOUT_MS,
    })
    connectReq.once('connect', (res, socket) => {
      if (res.statusCode !== 200) {
        socket.destroy()
        reject(new Error(`Proxy CONNECT failed with status ${res.statusCode ?? 0}`))
        return
      }
      const tlsSocket = tls.connect({ socket, servername: url.hostname })
      const req = https.request(url, {
        method: 'GET',
        createConnection: () => tlsSocket,
        signal,
        timeout: REQUEST_TIMEOUT_MS,
      }, finishResponse)
      req.on('error', reject)
      req.end()
    })
    connectReq.on('error', reject)
    connectReq.end()
  })
}

function isValidHttpUrl (raw: unknown): raw is string {
  if (typeof raw !== 'string') return false
  const trimmed = raw.trim()
  if (!trimmed || /[\s\\]/.test(trimmed)) return false
  try {
    const u = new URL(trimmed)
    return (u.protocol === 'http:' || u.protocol === 'https:') && !u.username && !u.password
  } catch {
    return false
  }
}

interface ParsedGitRepoUrl {
  readonly apiBase: string
  readonly kind: 'tree' | 'blob'
  readonly ref: string
  readonly subpath: string
}

export function parseGitRepoUrl (raw: string): ParsedGitRepoUrl | undefined {
  let u: URL
  try {
    u = new URL(raw.trim())
  } catch {
    return undefined
  }
  const host = u.hostname.toLowerCase()
  if (host !== 'gitcode.com' && host !== 'github.com') return undefined
  const parts = u.pathname.replace(/^\/+|\/+$/g, '').split('/')
  if (parts.length < 5) return undefined
  const [owner, repo, mode, ref, ...rest] = parts
  if (!owner || !repo || (mode !== 'tree' && mode !== 'blob') || !ref || rest.length === 0) return undefined
  const subpath = rest.map(s => decodeURIComponent(s)).join('/')
  const apiBase = host === 'gitcode.com'
    ? `https://gitcode.com/api/v5/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents`
    : `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents`
  return { apiBase, kind: mode, ref: decodeURIComponent(ref), subpath }
}

interface GitContentEntry {
  readonly name?: string
  readonly type?: string
  readonly path?: string
  readonly download_url?: string
  readonly content?: string
  readonly encoding?: string
}

async function downloadGitRepoFiles (
  parsed: ParsedGitRepoUrl,
  signal?: AbortSignal,
): Promise<Array<{ relPath: string; data: Buffer }>> {
  const files: Array<{ relPath: string; data: Buffer }> = []
  let totalBytes = 0

  const walk = async (repoPath: string, depth: number): Promise<void> => {
    if (depth > 6) return
    const encodedPath = repoPath.split('/').map(encodeURIComponent).join('/')
    const apiUrl = `${parsed.apiBase}/${encodedPath}?ref=${encodeURIComponent(parsed.ref)}`
    const res = await fetchWithProxy(apiUrl, signal)
    if (res.status < 200 || res.status >= 300) {
      throw new Error(`Git contents API returned HTTP ${res.status}`)
    }
    const json = JSON.parse(res.body.toString('utf8')) as GitContentEntry | GitContentEntry[]
    const entries = Array.isArray(json) ? json : [json]
    for (const entry of entries) {
      if (entry.type === 'dir' && entry.path) {
        await walk(entry.path, depth + 1)
        continue
      }
      if (entry.type !== 'file') continue
      if (files.length >= MAX_ZIP_ENTRIES) throw new Error('Repository directory has too many files')
      let data: Buffer | undefined
      if (typeof entry.download_url === 'string' && isValidHttpUrl(entry.download_url)) {
        const fileRes = await fetchWithProxy(entry.download_url, signal)
        if (fileRes.status >= 200 && fileRes.status < 300) data = fileRes.body
      } else if (typeof entry.content === 'string' && entry.encoding === 'base64') {
        data = Buffer.from(entry.content, 'base64')
      }
      if (!data) continue
      totalBytes += data.length
      if (totalBytes > MAX_ZIP_UNCOMPRESSED_BYTES) throw new Error('Repository directory exceeds size limit')
      const fullPath = (entry.path ?? entry.name ?? '').replace(/\\/g, '/')
      let relPath = fullPath
      if (parsed.kind === 'tree' && fullPath.startsWith(`${parsed.subpath}/`)) {
        relPath = fullPath.slice(parsed.subpath.length + 1)
      } else if (parsed.kind === 'blob') {
        relPath = entry.name || fullPath.split('/').pop() || 'SKILL.md'
      }
      if (relPath) files.push({ relPath, data })
    }
  }

  await walk(parsed.subpath, 0)
  return files
}

function extractZipEntries (buf: Buffer): Array<{ name: string; data: Buffer }> {
  const entries: Array<{ name: string; data: Buffer }> = []
  let offset = 0
  let totalUncompressed = 0
  let totalDeclaredUncompressed = 0
  while (offset + 30 <= buf.length) {
    if (buf.readUInt32LE(offset) !== 0x04034b50) break
    const method = buf.readUInt16LE(offset + 8)
    const compSize = buf.readUInt32LE(offset + 18)
    const declaredUncompressed = buf.readUInt32LE(offset + 22)
    const nameLen = buf.readUInt16LE(offset + 26)
    const extraLen = buf.readUInt16LE(offset + 28)
    const nameStart = offset + 30
    const dataStart = nameStart + nameLen + extraLen
    const dataEnd = dataStart + compSize
    if (dataEnd > buf.length) throw new Error('Corrupt ZIP archive')
    const name = buf.subarray(nameStart, nameStart + nameLen).toString('utf8')
    const rawData = buf.subarray(dataStart, dataEnd)
    offset = dataEnd
    if (name.endsWith('/')) continue
    if (entries.length >= MAX_ZIP_ENTRIES) throw new Error('ZIP archive has too many entries')
    totalDeclaredUncompressed += declaredUncompressed
    if (declaredUncompressed > MAX_ZIP_UNCOMPRESSED_BYTES || totalDeclaredUncompressed > MAX_ZIP_UNCOMPRESSED_BYTES) {
      throw new Error('ZIP archive exceeds uncompressed size limit')
    }
    const data = method === 0 ? rawData : method === 8 ? inflateRawSync(rawData) : null
    if (!data) throw new Error(`Unsupported ZIP compression method: ${method}`)
    totalUncompressed += data.length
    if (totalUncompressed > MAX_ZIP_UNCOMPRESSED_BYTES) throw new Error('ZIP archive exceeds uncompressed size limit')
    entries.push({ name, data })
  }
  return entries
}

function safeDispose (target: unknown): void {
  if (!target) return
  try {
    if (typeof target === 'function') {
      target()
    } else if (typeof target === 'object') {
      const obj = target as Record<string, unknown>
      for (const key of ['dispose', 'remove', 'unsubscribe', 'close']) {
        if (typeof obj[key] === 'function') {
          (obj[key] as () => void)()
          break
        }
      }
    }
  } catch {
    // already disposed
  }
}

export function expertPromptBlock (expert: InstalledExpertRecord): string {
  return [
    `<identity-priority>`,
    `当前会话唯一有效专家身份为「${expert.name}」（${expert.kind === 'team' ? '专家团' : '专家'}，ID: ${expert.id}）。请严格以本区块指令为准，忽略此前对话中其它专家或其子智能体的身份设定。`,
    `</identity-priority>`,
    '',
    expert.promptBody,
  ].join('\n')
}

interface AttachedEntry {
  readonly expertId: string
  readonly name: string
  readonly kind: 'expert' | 'team'
  readonly disposeSection?: () => void
  readonly disposeSkill?: () => void
}

export class ExpertSessionManager {
  private agents: AgentsLookup | undefined
  private readonly attached = new Map<string, AttachedEntry>()
  private readonly pending = new Map<string, string>()

  constructor (
    private readonly profileDir: () => string | undefined,
    private readonly readExpert: (expertId: string) => InstalledExpertRecord | undefined,
  ) {}

  setAgents (agents: AgentsLookup | undefined): void {
    this.agents = agents
  }

  private sessionsPath (): string | undefined {
    const dir = this.profileDir()
    return dir ? join(dir, '.yunwork-hub-sessions.json') : undefined
  }

  private readPersistedSessions (): Record<string, string> {
    const p = this.sessionsPath()
    if (!p || !existsSync(p)) return {}
    try {
      const parsed = JSON.parse(readFileSync(p, 'utf8')) as unknown
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {}
      const out: Record<string, string> = {}
      for (const [k, v] of Object.entries(parsed)) {
        if (typeof v === 'string' && v) out[k] = v
      }
      return out
    } catch {
      return {}
    }
  }

  private writePersistedSession (sessionId: string, expertId: string | undefined): void {
    const p = this.sessionsPath()
    if (!p) return
    const next = this.readPersistedSessions()
    if (expertId) next[sessionId] = expertId
    else delete next[sessionId]
    mkdirSync(dirname(p), { recursive: true })
    writeFileSync(p, JSON.stringify(next, null, 2), 'utf8')
  }

  private injectIntoAgent (agent: AgentLike, expert: InstalledExpertRecord): AttachedEntry {
    const block = expertPromptBlock(expert)
    let sectionReg: unknown
    let sectionFiber: unknown
    try {
      sectionFiber = agent.ctx.inject(['systemPrompt'], (scope) => {
        const sp = scope.systemPrompt as {
          section(def: { name: string; order: number; text: () => string }): unknown
          getSectionOrder(key: string): number
        } | undefined
        if (!sp?.section) return
        const baseOrder = typeof sp.getSectionOrder === 'function' ? sp.getSectionOrder('DEPLOYMENT_PERSONA_PREFIX') : 0
        sectionReg = sp.section({
          name: `yunwork-hub:${expert.safeId}`,
          order: baseOrder + 1,
          text: () => block,
        })
      })
    } catch {
      // degrade gracefully if systemPrompt is unavailable
    }

    let skillReg: unknown
    let skillFiber: unknown
    try {
      skillFiber = agent.ctx.inject(['skills'], (scope) => {
        const skills = scope.skills as { register?(def: unknown): unknown } | undefined
        if (!skills?.register) return
        skillReg = skills.register({
          name: `expert-${expert.safeId}`,
          description: expert.summary || expert.name,
          content: expert.promptBody,
        })
      })
    } catch {
      // degrade gracefully if skills service is unavailable
    }

    return {
      expertId: expert.id,
      name: expert.name,
      kind: expert.kind,
      disposeSection: () => {
        safeDispose(sectionReg)
        safeDispose(sectionFiber)
      },
      disposeSkill: () => {
        safeDispose(skillReg)
        safeDispose(skillFiber)
      },
    }
  }

  async attachExpert (sessionId: string, expertId: string): Promise<YunworkHubAttachment> {
    const expert = this.readExpert(expertId)
    if (!expert) throw new Error(`专家未安装：${expertId}`)
    this.detachExpert(sessionId, false)
    this.writePersistedSession(sessionId, expertId)
    const agent = this.agents?.get(sessionId)
    if (agent) {
      const entry = this.injectIntoAgent(agent, expert)
      this.attached.set(sessionId, entry)
    } else {
      this.pending.set(sessionId, expertId)
    }
    return { id: expert.id, name: expert.name, kind: expert.kind }
  }

  detachExpert (sessionId: string, clearPersisted = true): void {
    const existing = this.attached.get(sessionId)
    if (existing) {
      existing.disposeSection?.()
      existing.disposeSkill?.()
      this.attached.delete(sessionId)
    }
    this.pending.delete(sessionId)
    if (clearPersisted) this.writePersistedSession(sessionId, undefined)
  }

  detachExpertEverywhere (expertId: string): void {
    for (const [sid, entry] of this.attached.entries()) {
      if (entry.expertId === expertId) this.detachExpert(sid, true)
    }
    for (const [sid, pid] of this.pending.entries()) {
      if (pid === expertId) this.pending.delete(sid)
    }
    const persisted = this.readPersistedSessions()
    for (const [sid, eid] of Object.entries(persisted)) {
      if (eid === expertId) this.writePersistedSession(sid, undefined)
    }
  }

  flushPendingAttaches (agent: AgentLike): void {
    const expertId = this.pending.get(agent.id) ?? this.readPersistedSessions()[agent.id]
    if (!expertId) return
    this.pending.delete(agent.id)
    const expert = this.readExpert(expertId)
    if (!expert) return
    this.detachExpert(agent.id, false)
    this.attached.set(agent.id, this.injectIntoAgent(agent, expert))
  }

  onAgentDisposed (agentId: string): void {
    const existing = this.attached.get(agentId)
    if (existing) {
      existing.disposeSection?.()
      existing.disposeSkill?.()
      this.attached.delete(agentId)
    }
    this.pending.delete(agentId)
  }

  getAttachments (sessionId: string): YunworkHubAttachmentsResponse {
    const live = this.attached.get(sessionId)
    if (live) {
      return { sessionId, expert: { id: live.expertId, name: live.name, kind: live.kind } }
    }
    const pendingId = this.pending.get(sessionId) ?? this.readPersistedSessions()[sessionId]
    if (pendingId) {
      const expert = this.readExpert(pendingId)
      if (expert) return { sessionId, expert: { id: expert.id, name: expert.name, kind: expert.kind } }
    }
    return { sessionId }
  }
}

export class YunworkResourcesService {
  private readonly cache = new Map<string, { expiresAt: number; data: YunworkResourcesResponse }>()
  readonly sessions: ExpertSessionManager

  constructor (
    private readonly baseUrl: () => string | undefined,
    private readonly settings: SettingsMutator,
    private readonly profileDir: () => string | undefined,
  ) {
    this.sessions = new ExpertSessionManager(profileDir, id => this.readExperts().find(e => e.id === id))
  }

  private expertsStorePath (): string | undefined {
    const dir = this.profileDir()
    return dir ? join(dir, '.yunwork-hub-experts.json') : undefined
  }

  private readExperts (): InstalledExpertRecord[] {
    const p = this.expertsStorePath()
    if (!p || !existsSync(p)) return []
    try {
      const parsed = JSON.parse(readFileSync(p, 'utf8')) as unknown
      return Array.isArray(parsed) ? parsed as InstalledExpertRecord[] : []
    } catch {
      return []
    }
  }

  private saveExpert (record: InstalledExpertRecord): void {
    const p = this.expertsStorePath()
    if (!p) return
    const next = this.readExperts().filter(item => item.id !== record.id)
    next.push(record)
    mkdirSync(dirname(p), { recursive: true })
    writeFileSync(p, JSON.stringify(next, null, 2), 'utf8')
  }

  private removeExpertRecord (id: string): void {
    const p = this.expertsStorePath()
    if (!p || !existsSync(p)) return
    const next = this.readExperts().filter(item => item.id !== id)
    writeFileSync(p, JSON.stringify(next, null, 2), 'utf8')
  }

  private manifestPath (): string | undefined {
    const dir = this.profileDir()
    return dir ? join(dir, '.yunwork-hub-installed.json') : undefined
  }

  private readManifest (): Set<string> {
    const p = this.manifestPath()
    if (!p || !existsSync(p)) return new Set()
    try {
      const parsed = JSON.parse(readFileSync(p, 'utf8')) as unknown
      return Array.isArray(parsed) ? new Set(parsed.filter((x): x is string => typeof x === 'string')) : new Set()
    } catch {
      return new Set()
    }
  }

  private recordInstalled (id: string): void {
    const p = this.manifestPath()
    if (!p) return
    const set = this.readManifest()
    set.add(id)
    mkdirSync(dirname(p), { recursive: true })
    writeFileSync(p, JSON.stringify([...set], null, 2), 'utf8')
  }

  private removeFromManifest (id: string): void {
    const p = this.manifestPath()
    if (!p || !existsSync(p)) return
    const set = this.readManifest()
    set.delete(id)
    writeFileSync(p, JSON.stringify([...set], null, 2), 'utf8')
  }

  private isInstalled (item: YunworkResourceItem, manifest: Set<string>): boolean {
    if (manifest.has(item.id)) return true
    let safeId: string
    try {
      safeId = sanitizeResourceId(item.id)
    } catch {
      return false
    }
    if (item.kind === 'connector') {
      const entry = this.settings.describe({ redactSecrets: true }).find(e => e.ns === 'mcp-manager')
      const servers = ((entry?.user ?? entry?.value) as { servers?: Record<string, unknown> } | undefined)?.servers
      return Boolean(servers && Object.prototype.hasOwnProperty.call(servers, safeId))
    }
    const dir = this.profileDir()
    if (!dir) return false
    if (item.kind === 'skill') return existsSync(join(dir, 'skills', safeId, 'SKILL.md'))
    return this.readExperts().some(e => e.id === item.id || e.safeId === safeId)
  }

  async listResources (query: ResourcesQuery, signal?: AbortSignal): Promise<YunworkResourcesResponse> {
    const base = this.baseUrl()
    if (!base) throw new Error('Resources service URL is not configured')
    const params = new URLSearchParams()
    if (query.kind && ['expert', 'team', 'skill', 'connector'].includes(query.kind)) params.set('kind', query.kind)
    if (query.q?.trim()) params.set('q', query.q.trim().slice(0, 200))
    if (query.category?.trim()) params.set('category', query.category.trim().slice(0, 120))
    if (query.recommended === true) params.set('recommended', 'true')
    const limit = Math.min(100, Math.max(1, Number(query.limit ?? 24) || 24))
    const offset = Math.max(0, Number(query.offset ?? 0) || 0)
    params.set('limit', String(limit))
    params.set('offset', String(offset))

    const key = params.toString()
    const cached = !query.refresh ? this.cache.get(key) : undefined
    let raw: YunworkResourcesResponse
    if (cached && Date.now() < cached.expiresAt) {
      raw = cached.data
    } else {
      const res = await fetchWithProxy(`${base}/api/v2/resources?${key}`, signal)
      if (res.status < 200 || res.status >= 300) {
        throw new Error(`Resources API returned HTTP ${res.status}`)
      }
      const parsed = JSON.parse(res.body.toString('utf8')) as { items?: YunworkResourceItem[]; total?: number }
      raw = {
        items: Array.isArray(parsed.items) ? parsed.items : [],
        total: typeof parsed.total === 'number' ? parsed.total : (Array.isArray(parsed.items) ? parsed.items.length : 0),
      }
      this.cache.set(key, { expiresAt: Date.now() + MAX_CACHE_TTL_MS, data: raw })
    }

    const manifest = this.readManifest()
    return {
      total: raw.total,
      items: raw.items.map(item => ({ ...item, installed: this.isInstalled(item, manifest) })),
    }
  }

  private async resolveExpertPrompt (item: YunworkResourceItem, signal?: AbortSignal): Promise<{ promptBody: string; openExternal?: string }> {
    if (isValidHttpUrl(item.address)) {
      const gitParsed = parseGitRepoUrl(item.address)
      if (gitParsed) {
        try {
          const files = await downloadGitRepoFiles(gitParsed, signal)
          const mdFiles = files.filter(f => f.relPath.toLowerCase().endsWith('.md'))
          const priority = ['agents.md', 'prompt.md', 'skill.md', 'readme.md']
          const primary = mdFiles.find(f => priority.includes(f.relPath.toLowerCase()))
            ?? mdFiles.find(f => !f.relPath.includes('/'))
            ?? mdFiles[0]
          const agentMds = mdFiles.filter(f => f.relPath.toLowerCase().startsWith('agents/'))
          if (primary || agentMds.length > 0) {
            const chunks: string[] = []
            if (primary) chunks.push(primary.data.toString('utf8').trim())
            for (const am of agentMds.slice(0, 6)) {
              if (am !== primary) chunks.push(`\n## ${am.relPath}\n${am.data.toString('utf8').trim()}`)
            }
            const combined = chunks.filter(Boolean).join('\n\n').trim()
            if (combined) return { promptBody: combined }
          }
        } catch {
          // fall back to structured fields
        }
      } else {
        try {
          const res = await fetchWithProxy(item.address, signal)
          if (res.status >= 200 && res.status < 300) {
            if (res.body.length >= 2 && res.body[0] === 0x50 && res.body[1] === 0x4b) {
              const entries = extractZipEntries(res.body)
              const md = entries.find(e => e.name.toLowerCase().endsWith('.md'))
              if (md) {
                const text = md.data.toString('utf8').trim()
                if (text) return { promptBody: text }
              }
            } else {
              const text = res.body.toString('utf8')
              if (!/^\s*<(?:!doctype|html)\b/i.test(text) && !res.contentType.includes('text/html') && text.trim()) {
                return { promptBody: text.trim() }
              }
            }
          }
        } catch {
          // fall back to structured fields
        }
      }
    }

    const parts: string[] = []
    const baseText = (item.description || item.summary || '').trim()
    if (baseText) parts.push(baseText)
    if (item.kind === 'team' && item.teamInfo) {
      parts.push(`\n## 专家团成员信息\n${JSON.stringify(item.teamInfo, null, 2)}`)
    }
    const combined = parts.join('\n').trim()
    if (!combined && isValidHttpUrl(item.address)) {
      return { promptBody: '', openExternal: item.address }
    }
    return { promptBody: combined || item.name }
  }

  async installResource (item: YunworkResourceItem, signal?: AbortSignal): Promise<YunworkResourceInstallResult> {
    const safeId = sanitizeResourceId(item.id)
    if (item.kind === 'connector') {
      const validServer = (item.servers ?? []).find(s => isValidHttpUrl(s.url))
      if (!validServer?.url) {
        throw new Error('该连接器缺少有效的 HTTP/HTTPS 服务地址，请通过外部链接查看配置说明')
      }
      const value: Record<string, unknown> = {
        transport: 'streamable-http',
        url: validServer.url.trim(),
      }
      if (validServer.headers && Object.keys(validServer.headers).length > 0) {
        value.headers = validServer.headers
      }
      await this.settings.mutate('mcp-manager', [{ op: 'set', path: ['servers', safeId], value }])
      this.recordInstalled(item.id)
      return { ok: true, action: 'installed', targetPath: `mcp-manager.servers.${safeId}` }
    }

    const dir = this.profileDir()
    if (!dir) throw new Error('Active profile directory is unavailable')

    if (item.kind === 'skill') {
      if (!isValidHttpUrl(item.address)) {
        throw new Error('该技能缺少有效的下载地址')
      }
      const skillRoot = resolve(dir, 'skills', safeId)
      const gitParsed = parseGitRepoUrl(item.address)
      if (gitParsed) {
        const files = await downloadGitRepoFiles(gitParsed, signal)
        if (files.length === 0) throw new Error('仓库目录中未找到技能文件')
        mkdirSync(skillRoot, { recursive: true })
        let hasSkillMd = false
        for (const f of files) {
          const rel = gitParsed.kind === 'blob' && f.relPath.toLowerCase().endsWith('.md') ? 'SKILL.md' : f.relPath.replace(/\\/g, '/')
          if (!rel || rel.startsWith('/') || rel.split('/').some(seg => seg === '..')) {
            throw new Error('Unsafe path in skill repository')
          }
          const dest = resolve(skillRoot, rel)
          if (!dest.startsWith(skillRoot)) throw new Error('Zip Slip detected')
          mkdirSync(dirname(dest), { recursive: true })
          writeFileSync(dest, f.data)
          if (rel === 'SKILL.md') hasSkillMd = true
        }
        if (!hasSkillMd) throw new Error('技能目录中未找到 SKILL.md')
        this.recordInstalled(item.id)
        return { ok: true, action: 'installed', targetPath: skillRoot }
      }
      const res = await fetchWithProxy(item.address, signal)
      if (res.status < 200 || res.status >= 300) {
        throw new Error(`下载技能失败：HTTP ${res.status}`)
      }
      if (res.body.length >= 2 && res.body[0] === 0x50 && res.body[1] === 0x4b) {
        const entries = extractZipEntries(res.body)
        const firstSegments = new Set(entries.map(e => e.name.split('/')[0]).filter(Boolean))
        const stripPrefix = firstSegments.size === 1 && entries.every(e => e.name.includes('/'))
          ? `${[...firstSegments][0]}/`
          : ''
        mkdirSync(skillRoot, { recursive: true })
        let hasSkillMd = false
        for (const entry of entries) {
          const rel = (stripPrefix && entry.name.startsWith(stripPrefix) ? entry.name.slice(stripPrefix.length) : entry.name).replace(/\\/g, '/')
          if (!rel || rel.startsWith('/') || rel.split('/').some(seg => seg === '..')) {
            throw new Error('Unsafe path in skill archive')
          }
          const dest = resolve(skillRoot, rel)
          if (!dest.startsWith(skillRoot)) throw new Error('Zip Slip detected')
          mkdirSync(dirname(dest), { recursive: true })
          writeFileSync(dest, entry.data)
          if (rel === 'SKILL.md') hasSkillMd = true
        }
        if (!hasSkillMd) throw new Error('技能压缩包中未找到 SKILL.md')
        this.recordInstalled(item.id)
        return { ok: true, action: 'installed', targetPath: skillRoot }
      }
      const text = res.body.toString('utf8')
      if (/^\s*<(?:!doctype|html)\b/i.test(text) || res.contentType.includes('text/html')) {
        return { ok: true, action: 'open-external', url: item.address }
      }
      mkdirSync(skillRoot, { recursive: true })
      const target = join(skillRoot, 'SKILL.md')
      writeFileSync(target, text, 'utf8')
      this.recordInstalled(item.id)
      return { ok: true, action: 'installed', targetPath: target }
    }

    const resolved = await this.resolveExpertPrompt(item, signal)
    if (resolved.openExternal) {
      return { ok: true, action: 'open-external', url: resolved.openExternal }
    }
    this.saveExpert({
      id: item.id,
      safeId,
      kind: item.kind,
      name: item.name,
      summary: item.summary,
      promptBody: resolved.promptBody,
      installedAt: new Date().toISOString(),
    })
    this.recordInstalled(item.id)
    return { ok: true, action: 'installed', targetPath: this.expertsStorePath() }
  }

  async uninstallResource (item: Pick<YunworkResourceItem, 'id' | 'kind'>): Promise<{ ok: true }> {
    const safeId = sanitizeResourceId(item.id)
    if (item.kind === 'connector') {
      await this.settings.mutate('mcp-manager', [{ op: 'delete', path: ['servers', safeId] }])
    } else if (item.kind === 'skill') {
      const dir = this.profileDir()
      if (dir) {
        const skillRoot = resolve(dir, 'skills', safeId)
        if (existsSync(skillRoot)) rmSync(skillRoot, { recursive: true, force: true })
      }
    } else {
      this.sessions.detachExpertEverywhere(item.id)
      this.removeExpertRecord(item.id)
    }
    this.removeFromManifest(item.id)
    return { ok: true }
  }
}
