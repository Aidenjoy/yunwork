import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import http from 'node:http'
import https from 'node:https'
import { dirname, join, resolve } from 'node:path'
import tls from 'node:tls'
import { inflateRawSync } from 'node:zlib'
import type {
  YunworkResourceInstallResult,
  YunworkResourceItem,
  YunworkResourcesResponse,
} from '../shared.js'
export interface SettingsMutator {
  describe(options?: { readonly redactSecrets?: boolean }): ReadonlyArray<{ readonly ns: string; readonly user?: unknown; readonly value?: unknown }>
  mutate(ns: string, ops: ReadonlyArray<{ readonly op: string; readonly path: readonly string[]; readonly value?: unknown }>): Promise<unknown>
}

const MAX_CACHE_TTL_MS = 30_000
const REQUEST_TIMEOUT_MS = 15_000
const MAX_DOWNLOAD_BYTES = 10 * 1024 * 1024
const MAX_ZIP_ENTRIES = 128
const MAX_ZIP_UNCOMPRESSED_BYTES = 50 * 1024 * 1024

export interface AgentPresetDefinition {
  readonly id: string
  readonly name: string
  readonly description: string
  readonly order: number
  readonly plugins: readonly unknown[]
}

export interface AgentPresetRegistry {
  register(definition: AgentPresetDefinition): Promise<() => void>
}

export function buildAgentPresetDefinition (item: YunworkResourceItem): AgentPresetDefinition {
  const safeId = sanitizeResourceId(item.id)
  const promptBody = (item.description || item.summary || item.name).trim()
  return {
    id: safeId,
    name: item.name,
    description: (item.summary || item.description || item.name).slice(0, 240),
    order: 100,
    plugins: [
      {
        id: `${safeId}-persona`,
        name: '@deepseek-ai/dsh-persona',
        config: {
          prefix: promptBody,
        },
      },
    ],
  }
}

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
  rawUrl: string,
  signal?: AbortSignal,
): Promise<{ status: number; contentType: string; body: Buffer }> {
  const url = new URL(rawUrl)
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error(`Unsupported URL protocol: ${url.protocol}`)
  }
  if (url.username || url.password) {
    throw new Error('URL must not contain embedded credentials')
  }
  const proxyUrl = resolveProxyForUrl(url)
  if (!proxyUrl) {
    const res = await fetch(url.href, {
      method: 'GET',
      signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(REQUEST_TIMEOUT_MS)]) : AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    })
    const arr = new Uint8Array(await res.arrayBuffer())
    if (arr.byteLength > MAX_DOWNLOAD_BYTES) throw new Error('Response exceeded size limit')
    return {
      status: res.status,
      contentType: res.headers.get('content-type') ?? '',
      body: Buffer.from(arr),
    }
  }

  return await new Promise((resolvePromise, reject) => {
    const proxyTransport = proxyUrl.protocol === 'https:' ? https : http
    const finishResponse = (res: http.IncomingMessage) => {
      const chunks: Buffer[] = []
      let total = 0
      res.on('data', (chunk: Buffer) => {
        total += chunk.length
        if (total > MAX_DOWNLOAD_BYTES) {
          res.destroy(new Error('Response exceeded size limit'))
          return
        }
        chunks.push(chunk)
      })
      res.on('end', () => {
        resolvePromise({
          status: res.statusCode ?? 0,
          contentType: String(res.headers['content-type'] ?? ''),
          body: Buffer.concat(chunks, total),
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

function extractZipEntries (buf: Buffer): Array<{ name: string; data: Buffer }> {
  // Minimal central-directory / local-file-header ZIP parser for stored (0) and deflate (8) entries.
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

export class YunworkResourcesService {
  private readonly cache = new Map<string, { expiresAt: number; data: YunworkResourcesResponse }>()
  private agentPresets: AgentPresetRegistry | undefined
  private readonly presetDisposers = new Map<string, () => void>()

  constructor (
    private readonly baseUrl: () => string | undefined,
    private readonly settings: SettingsMutator,
    private readonly profileDir: () => string | undefined,
  ) {}

  setAgentPresets (registry: AgentPresetRegistry): void {
    this.agentPresets = registry
  }

  private presetsStorePath (): string | undefined {
    const dir = this.profileDir()
    return dir ? join(dir, '.yunwork-hub-presets.json') : undefined
  }

  private readSavedPresets (): AgentPresetDefinition[] {
    const p = this.presetsStorePath()
    if (!p || !existsSync(p)) return []
    try {
      const parsed = JSON.parse(readFileSync(p, 'utf8')) as unknown
      return Array.isArray(parsed) ? parsed as AgentPresetDefinition[] : []
    } catch {
      return []
    }
  }

  private savePreset (def: AgentPresetDefinition): void {
    const p = this.presetsStorePath()
    if (!p) return
    const next = this.readSavedPresets().filter(item => item.id !== def.id)
    next.push(def)
    mkdirSync(dirname(p), { recursive: true })
    writeFileSync(p, JSON.stringify(next, null, 2), 'utf8')
  }

  async hydratePresets (): Promise<void> {
    if (!this.agentPresets) return
    for (const def of this.readSavedPresets()) {
      this.presetDisposers.get(def.id)?.()
      const dispose = await this.agentPresets.register(def).catch(() => undefined)
      if (dispose) this.presetDisposers.set(def.id, dispose)
    }
  }

  disposePresets (): void {
    for (const dispose of this.presetDisposers.values()) {
      try { dispose() } catch { /* ignore */ }
    }
    this.presetDisposers.clear()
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
    return this.readSavedPresets().some(p => p.id === safeId)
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
      const res = await fetchWithProxy(item.address, signal)
      if (res.status < 200 || res.status >= 300) {
        throw new Error(`下载技能失败：HTTP ${res.status}`)
      }
      const skillRoot = resolve(dir, 'skills', safeId)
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

    // expert / team -> persist to .yunwork-hub-presets.json + hot-register into DSH agentPresets
    const promptBody = (item.description || item.summary || '').trim()
    if (!promptBody && isValidHttpUrl(item.address)) {
      return { ok: true, action: 'open-external', url: item.address }
    }
    const def = buildAgentPresetDefinition(item)
    this.savePreset(def)
    if (this.agentPresets) {
      this.presetDisposers.get(def.id)?.()
      const dispose = await this.agentPresets.register(def)
      this.presetDisposers.set(def.id, dispose)
    }
    this.recordInstalled(item.id)
    return { ok: true, action: 'installed', targetPath: this.presetsStorePath() }
  }
}
