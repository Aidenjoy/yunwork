import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  closeSync,
  cpSync,
  createWriteStream,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readdirSync,
  readFileSync,
  readSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import http from 'node:http'
import https from 'node:https'
import { homedir, tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { Readable, Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import tls from 'node:tls'
import { promisify } from 'node:util'
import { inflateRawSync } from 'node:zlib'
import {
  sameResource,
  type YunworkConnectorState,
  type YunworkHubAttachment,
  type YunworkHubAttachmentsResponse,
  type YunworkResourceInstallResult,
  type YunworkResourceItem,
  type YunworkResourcesResponse,
} from '../shared.js'

export { sameResource }

export interface ResolvedRecommendedSkill {
  readonly requestedId: string
  readonly matched: boolean
  readonly item?: YunworkResourceItem
  readonly statusLabel: '已就绪' | '未安装' | '推荐但未上架'
}

export interface ResolvedRecommendedConnector {
  readonly requestedId: string
  readonly matched: boolean
  readonly item?: YunworkResourceItem | YunworkConnectorState
  readonly statusLabel: '已连接' | '未连接' | '推荐但未上架'
}

export interface ResolvedRecommendedResult {
  readonly skills: readonly ResolvedRecommendedSkill[]
  readonly connectors: readonly ResolvedRecommendedConnector[]
  readonly resolvedSkillIds: readonly string[]
  readonly resolvedConnectorIds: readonly string[]
}

export function resolveRecommended(
  skillIds: readonly string[],
  connectorIds: readonly string[],
  availableSkills: readonly YunworkResourceItem[],
  availableConnectors: readonly (YunworkResourceItem | YunworkConnectorState)[],
): ResolvedRecommendedResult {
  const skills: ResolvedRecommendedSkill[] = []
  const resolvedSkillIds: string[] = []
  for (const reqId of skillIds) {
    const match = availableSkills.find(
      (s) => sameResource(s.id, reqId) || sameResource(s.name, reqId),
    )
    if (match) {
      resolvedSkillIds.push(match.id)
      skills.push({
        requestedId: reqId,
        matched: true,
        item: match,
        statusLabel: match.installed ? '已就绪' : '未安装',
      })
    } else {
      skills.push({
        requestedId: reqId,
        matched: false,
        statusLabel: '推荐但未上架',
      })
    }
  }

  const connectors: ResolvedRecommendedConnector[] = []
  const resolvedConnectorIds: string[] = []
  for (const reqId of connectorIds) {
    const match = availableConnectors.find(
      (c) => sameResource(c.id, reqId) || sameResource(c.name, reqId),
    )
    if (match) {
      resolvedConnectorIds.push(match.id)
      const isConnected = 'status' in match ? match.status === 'connected' : Boolean((match as YunworkResourceItem).installed)
      connectors.push({
        requestedId: reqId,
        matched: true,
        item: match,
        statusLabel: isConnected ? '已连接' : '未连接',
      })
    } else {
      connectors.push({
        requestedId: reqId,
        matched: false,
        statusLabel: '推荐但未上架',
      })
    }
  }

  return { skills, connectors, resolvedSkillIds, resolvedConnectorIds }
}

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
  readonly teamInfo?: unknown
  readonly installedAt: string
}

export interface NormalizedTeamMemberRecord {
  readonly name: string
  readonly role?: string
  readonly description?: string
}

function normalizeTeamInfoArray(teamInfo: unknown): NormalizedTeamMemberRecord[] {
  if (teamInfo == null) return []
  let rawList: unknown[] = []
  if (Array.isArray(teamInfo)) {
    rawList = teamInfo
  } else if (typeof teamInfo === 'object') {
    const obj = teamInfo as Record<string, unknown>
    const candidate = obj.members ?? obj.agents ?? obj.roles
    if (Array.isArray(candidate)) rawList = candidate
  }
  const out: NormalizedTeamMemberRecord[] = []
  for (let i = 0; i < rawList.length; i += 1) {
    const entry = rawList[i]
    if (typeof entry === 'string' && entry.trim()) {
      out.push({ name: entry.trim() })
    } else if (entry && typeof entry === 'object') {
      const rec = entry as Record<string, unknown>
      const name =
        typeof rec.name === 'string' && rec.name.trim()
          ? rec.name.trim()
          : typeof rec.id === 'string' && rec.id.trim()
            ? rec.id.trim()
            : `成员 #${i + 1}`
      const role = typeof rec.role === 'string' && rec.role.trim() ? rec.role.trim() : undefined
      const description =
        typeof rec.description === 'string' && rec.description.trim()
          ? rec.description.trim()
          : typeof rec.prompt === 'string' && rec.prompt.trim()
            ? rec.prompt.trim()
            : undefined
      out.push({ name, ...(role ? { role } : {}), ...(description ? { description } : {}) })
    }
  }
  return out
}

export function extractTeamMembers(
  record: Pick<InstalledExpertRecord, 'teamInfo' | 'promptBody' | 'name'>,
): readonly NormalizedTeamMemberRecord[] {
  if (record.teamInfo !== undefined) {
    const direct = normalizeTeamInfoArray(record.teamInfo)
    if (direct.length > 0) return direct
  }
  const marker = '## 专家团成员信息'
  const idx = record.promptBody.indexOf(marker)
  if (idx !== -1) {
    let tail = record.promptBody.slice(idx + marker.length).trim()
    const nextHeadingIdx = tail.search(/\r?\n##\s+/)
    if (nextHeadingIdx !== -1) {
      tail = tail.slice(0, nextHeadingIdx).trim()
    }
    const fenceMatch = /^```(?:json)?\s*\r?\n([\s\S]*?)\r?\n```$/i.exec(tail)
    if (fenceMatch) {
      tail = fenceMatch[1]!.trim()
    }
    try {
      const parsed = JSON.parse(tail) as unknown
      const fromJson = normalizeTeamInfoArray(parsed)
      if (fromJson.length > 0) return fromJson
    } catch {
      // Ignore malformed JSON tail
    }
  }
  return []
}

const execFileAsync = promisify(execFile)
const MAX_CACHE_TTL_MS = 30_000
const REQUEST_TIMEOUT_MS = 15_000
const MAX_ZIP_ENTRIES = 128
const MAX_DOWNLOAD_SAFETY_BYTES = 256 * 1024 * 1024

export interface ResourcesQuery {
  readonly kind?: string
  readonly q?: string
  readonly category?: string
  readonly recommended?: boolean
  readonly installed?: boolean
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
  redirectsLeft = 5,
  extraHeaders?: Record<string, string>,
): Promise<{ status: number; contentType: string; body: Buffer }> {
  const url = new URL(urlString)
  const proxyUrl = resolveProxyForUrl(url)
  const sanitizeRedirectHeaders = (nextUrl: URL): Record<string, string> | undefined => {
    if (!extraHeaders) return undefined
    if (nextUrl.origin === url.origin) return extraHeaders
    const next: Record<string, string> = {}
    for (const [k, v] of Object.entries(extraHeaders)) {
      const lower = k.toLowerCase()
      if (lower === 'authorization' || lower === 'cookie' || lower === 'proxy-authorization') continue
      next[k] = v
    }
    return Object.keys(next).length > 0 ? next : undefined
  }
  if (!proxyUrl) {
    let currentUrl = urlString
    let currentHeaders = extraHeaders
    for (let hop = 0; hop <= redirectsLeft; hop += 1) {
      const res = await fetch(currentUrl, {
        ...(currentHeaders ? { headers: currentHeaders } : {}),
        signal: signal ?? AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        redirect: 'manual',
      })
      const loc = res.headers.get('location')
      if (loc && [301, 302, 303, 307, 308].includes(res.status) && hop < redirectsLeft) {
        const prev = new URL(currentUrl)
        const nextUrl = new URL(loc, prev)
        if (currentHeaders && nextUrl.origin !== prev.origin) {
          const filtered: Record<string, string> = {}
          for (const [k, v] of Object.entries(currentHeaders)) {
            const lower = k.toLowerCase()
            if (lower === 'authorization' || lower === 'cookie' || lower === 'proxy-authorization') continue
            filtered[k] = v
          }
          currentHeaders = Object.keys(filtered).length > 0 ? filtered : undefined
        }
        currentUrl = nextUrl.toString()
        continue
      }
      const contentLenHeader = res.headers.get('content-length')
      const contentLen = contentLenHeader ? Number(contentLenHeader) : NaN
      if (Number.isFinite(contentLen) && contentLen > MAX_DOWNLOAD_SAFETY_BYTES) {
        throw new Error('下载文件体积超出 256MB 安全上限，已中止下载')
      }
      let bodyBuf: Buffer
      if (res.body) {
        const chunks: Buffer[] = []
        let totalBytes = 0
        for await (const chunk of Readable.fromWeb(res.body as unknown as import('node:stream/web').ReadableStream)) {
          const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as Uint8Array)
          totalBytes += buf.length
          if (totalBytes > MAX_DOWNLOAD_SAFETY_BYTES) {
            throw new Error('下载文件体积超出 256MB 安全上限，已中止下载')
          }
          chunks.push(buf)
        }
        bodyBuf = Buffer.concat(chunks, totalBytes)
      } else {
        const arr = new Uint8Array(await res.arrayBuffer())
        if (arr.byteLength > MAX_DOWNLOAD_SAFETY_BYTES) {
          throw new Error('下载文件体积超出 256MB 安全上限，已中止下载')
        }
        bodyBuf = Buffer.from(arr)
      }
      return {
        status: res.status,
        contentType: (res.headers.get('content-type') ?? '').toLowerCase(),
        body: bodyBuf,
      }
    }
    throw new Error('Too many redirects')
  }

  const response = await new Promise<{ status: number; contentType: string; location?: string; body: Buffer }>((resolvePromise, reject) => {
    const proxyTransport = proxyUrl.protocol === 'https:' ? https : http
    const finishResponse = (res: http.IncomingMessage) => {
      const status = res.statusCode ?? 0
      const rawLoc = res.headers.location
      const location = Array.isArray(rawLoc) ? rawLoc[0] : rawLoc
      if (location && [301, 302, 303, 307, 308].includes(status)) {
        res.resume()
        const rawCt = res.headers['content-type']
        resolvePromise({
          status,
          contentType: (Array.isArray(rawCt) ? rawCt[0] : rawCt ?? '').toLowerCase(),
          location,
          body: Buffer.alloc(0),
        })
        return
      }
      const rawLen = res.headers['content-length']
      const lenStr = Array.isArray(rawLen) ? rawLen[0] : rawLen
      const contentLen = lenStr ? Number(lenStr) : NaN
      if (Number.isFinite(contentLen) && contentLen > MAX_DOWNLOAD_SAFETY_BYTES) {
        res.destroy()
        reject(new Error('下载文件体积超出 256MB 安全上限，已中止下载'))
        return
      }
      const chunks: Buffer[] = []
      let totalBytes = 0
      res.on('data', (chunk: Buffer) => {
        totalBytes += chunk.length
        if (totalBytes > MAX_DOWNLOAD_SAFETY_BYTES) {
          res.destroy()
          reject(new Error('下载文件体积超出 256MB 安全上限，已中止下载'))
          return
        }
        chunks.push(chunk)
      })
      res.on('end', () => {
        const rawCt = res.headers['content-type']
        resolvePromise({
          status,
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
      const req = https.request({
        hostname: url.hostname,
        port: url.port || 443,
        path: `${url.pathname}${url.search}`,
        method: 'GET',
        agent: false,
        headers: {
          ...(extraHeaders ?? {}),
          host: url.host,
          'user-agent': 'dsh-yunwork-platform/0.1.0',
        },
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

  if (response.location && redirectsLeft > 0) {
    const nextUrl = new URL(response.location, url)
    return fetchWithProxy(nextUrl.toString(), signal, redirectsLeft - 1, sanitizeRedirectHeaders(nextUrl))
  }
  return { status: response.status, contentType: response.contentType, body: response.body }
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

export interface ParsedGitSource {
  readonly cloneUrl: string
  readonly ref?: string
  readonly subpath?: string
  readonly host?: string
  readonly owner?: string
  readonly repo?: string
}

const DIRECT_FILE_EXT_RE = /\.(?:zip|tar\.gz|tgz|json|md)$/i
const GIT_HOSTS = new Set(['github.com', 'gitcode.com', 'gitee.com', 'gitlab.com'])

export function parseGitSourceUrl (raw: string): ParsedGitSource | undefined {
  const trimmed = raw.trim()
  if (!trimmed || trimmed.startsWith('-') || /\s/.test(trimmed)) return undefined

  // Split optional #ref fragment
  const hashIdx = trimmed.indexOf('#')
  const basePart = hashIdx >= 0 ? trimmed.slice(0, hashIdx) : trimmed
  const refFragment = hashIdx >= 0 ? trimmed.slice(hashIdx + 1).trim() || undefined : undefined
  if (refFragment && refFragment.startsWith('-')) return undefined

  // Exclude direct archive / doc links
  const pathWithoutQuery = basePart.split('?')[0] ?? basePart
  if (DIRECT_FILE_EXT_RE.test(pathWithoutQuery)) return undefined

  // 1. SCP-style git@host:owner/repo(.git)?
  const scpMatch = /^git@([A-Za-z0-9.-]+):([A-Za-z0-9._-]+)\/([A-Za-z0-9._-]+?)(?:\.git)?\/?$/.exec(basePart)
  if (scpMatch) {
    const [, host, owner, repo] = scpMatch
    if (!host || !owner || !repo || host.startsWith('-')) return undefined
    return {
      cloneUrl: `git@${host}:${owner}/${repo}.git`,
      ...(refFragment ? { ref: refFragment } : {}),
      host: host.toLowerCase(),
      owner,
      repo,
    }
  }

  let u: URL
  try {
    u = new URL(basePart)
  } catch {
    return undefined
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:' && u.protocol !== 'ssh:') return undefined
  if (u.hostname.startsWith('-')) return undefined

  const host = u.hostname.toLowerCase()
  const cleanPath = u.pathname.replace(/^\/+|\/+$/g, '')
  const parts = cleanPath ? cleanPath.split('/') : []

  // 2. Explicit .git suffix
  if (cleanPath.toLowerCase().endsWith('.git')) {
    const cleanCloneUrl = (u.protocol === 'http:' || u.protocol === 'https:')
      ? `${u.origin}${u.pathname}`
      : (basePart.split('?')[0] ?? basePart)
    const owner = parts.length >= 2 ? parts[0] : undefined
    const rawRepo = parts.length >= 2 ? parts[1] : parts[0]
    const repo = rawRepo ? rawRepo.replace(/\.git$/i, '') : undefined
    return {
      cloneUrl: cleanCloneUrl,
      ...(refFragment ? { ref: refFragment } : {}),
      host,
      ...(owner ? { owner } : {}),
      ...(repo ? { repo } : {}),
    }
  }

  // 3. Known Git hosting platforms (root or /tree/<branch>/<subpath>)
  if (GIT_HOSTS.has(host) && parts.length >= 2) {
    const owner = parts[0]!
    const repo = parts[1]!.replace(/\.git$/i, '')
    if (!owner || !repo) return undefined
    if (parts.length === 2) {
      return {
        cloneUrl: `https://${host}/${owner}/${repo}.git`,
        ...(refFragment ? { ref: refFragment } : {}),
        host,
        owner,
        repo,
      }
    }
    if (parts[2] === 'tree' && parts.length >= 4 && parts[3]) {
      const ref = parts[3]
      if (ref.startsWith('-')) return undefined
      let subpath: string
      try {
        subpath = parts.slice(4).map(s => decodeURIComponent(s)).join('/')
      } catch {
        return undefined
      }
      if (subpath && (subpath.startsWith('/') || subpath.split('/').some(seg => seg === '..'))) {
        return undefined
      }
      return {
        cloneUrl: `https://${host}/${owner}/${repo}.git`,
        ref,
        ...(subpath ? { subpath } : {}),
        host,
        owner,
        repo,
      }
    }
  }

  return undefined
}

export type GitExecFileFn = (
  file: string,
  args: readonly string[],
  options: { readonly env?: NodeJS.ProcessEnv; readonly timeout?: number; readonly signal?: AbortSignal },
) => Promise<{ readonly stdout: string; readonly stderr: string }>

export async function fetchToTempFile (
  urlString: string,
  destPath: string,
  signal?: AbortSignal,
  redirectsLeft = 5,
): Promise<{ status: number; contentType: string }> {
  const url = new URL(urlString)
  const proxyUrl = resolveProxyForUrl(url)
  if (!proxyUrl) {
    let currentUrl = urlString
    for (let hop = 0; hop <= redirectsLeft; hop += 1) {
      const res = await fetch(currentUrl, {
        signal: signal ?? AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        redirect: 'manual',
      })
      const loc = res.headers.get('location')
      if (loc && [301, 302, 303, 307, 308].includes(res.status) && hop < redirectsLeft) {
        currentUrl = new URL(loc, currentUrl).toString()
        continue
      }
      const contentLenHeader = res.headers.get('content-length')
      const contentLen = contentLenHeader ? Number(contentLenHeader) : NaN
      if (Number.isFinite(contentLen) && contentLen > MAX_DOWNLOAD_SAFETY_BYTES) {
        throw new Error('下载文件体积超出 256MB 安全上限，已中止下载')
      }
      if (res.body) {
        let totalBytes = 0
        const limiter = new Transform({
          transform (chunk: Buffer, _encoding, cb) {
            totalBytes += chunk.length
            if (totalBytes > MAX_DOWNLOAD_SAFETY_BYTES) {
              cb(new Error('下载文件体积超出 256MB 安全上限，已中止下载'))
              return
            }
            cb(null, chunk)
          },
        })
        const ws = createWriteStream(destPath)
        try {
          await pipeline(
            Readable.fromWeb(res.body as unknown as import('node:stream/web').ReadableStream),
            limiter,
            ws,
          )
        } catch (err) {
          rmSync(destPath, { force: true })
          throw err
        }
      } else {
        const buf = Buffer.from(await res.arrayBuffer())
        if (buf.length > MAX_DOWNLOAD_SAFETY_BYTES) {
          throw new Error('下载文件体积超出 256MB 安全上限，已中止下载')
        }
        writeFileSync(destPath, buf)
      }
      return {
        status: res.status,
        contentType: (res.headers.get('content-type') ?? '').toLowerCase(),
      }
    }
    throw new Error('Too many redirects')
  }
  const res = await fetchWithProxy(urlString, signal, redirectsLeft)
  writeFileSync(destPath, res.body)
  return { status: res.status, contentType: res.contentType }
}

export async function cloneGitSourceToTempDir (
  parsed: ParsedGitSource,
  options: { readonly execFileFn?: GitExecFileFn; readonly signal?: AbortSignal } = {},
): Promise<{ readonly rootDir: string; readonly tmpDir: string }> {
  const tmpDir = mkdtempSync(join(tmpdir(), 'yunwork-git-'))
  const runExec: GitExecFileFn = options.execFileFn ?? ((file, args, opts) => execFileAsync(file, [...args], opts))
  try {
    const args = [
      'clone',
      '--depth',
      '1',
      ...(parsed.ref ? ['--branch', parsed.ref] : []),
      '--',
      parsed.cloneUrl,
      tmpDir,
    ]
    await runExec('git', args, {
      env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
      timeout: 120_000,
      signal: options.signal,
    })
    let rootDir = tmpDir
    if (parsed.subpath) {
      if (parsed.subpath.startsWith('/') || parsed.subpath.split('/').some(seg => seg === '..')) {
        throw new Error('Git 子目录路径包含非法穿越字符')
      }
      rootDir = resolve(tmpDir, parsed.subpath)
      if (!rootDir.startsWith(resolve(tmpDir))) {
        throw new Error('Git 子目录路径超出仓库范围')
      }
      if (!existsSync(rootDir)) {
        throw new Error(`Git 仓库中未找到子目录：${parsed.subpath}`)
      }
    }
    rmSync(join(tmpDir, '.git'), { recursive: true, force: true })
    return { rootDir, tmpDir }
  } catch (err) {
    const code = (err as NodeJS.ErrnoException)?.code
    if (code === 'ENOENT' && parsed.host && GIT_HOSTS.has(parsed.host) && parsed.owner && parsed.repo) {
      try {
        const branch = parsed.ref || 'main'
        const zipUrl = parsed.host === 'gitlab.com'
          ? `https://gitlab.com/${parsed.owner}/${parsed.repo}/-/archive/${encodeURIComponent(branch)}/${parsed.repo}-${encodeURIComponent(branch)}.zip`
          : `https://${parsed.host}/${parsed.owner}/${parsed.repo}/archive/refs/heads/${encodeURIComponent(branch)}.zip`
        const zipPath = join(tmpDir, 'archive.zip')
        const res = await fetchToTempFile(zipUrl, zipPath, options.signal)
        if (res.status < 200 || res.status >= 300) {
          throw new Error(`未检测到 git 命令，且归档下载失败：HTTP ${res.status}`)
        }
        const entries = extractZipEntries(readFileSync(zipPath))
        rmSync(zipPath, { force: true })
        const firstSegments = new Set(entries.map(e => e.name.split('/')[0]).filter(Boolean))
        const stripPrefix = firstSegments.size === 1 && entries.every(e => e.name.includes('/'))
          ? `${[...firstSegments][0]}/`
          : ''
        for (const entry of entries) {
          const rel = (stripPrefix && entry.name.startsWith(stripPrefix) ? entry.name.slice(stripPrefix.length) : entry.name).replace(/\\/g, '/')
          if (!rel || rel.startsWith('/') || rel.split('/').some(seg => seg === '..')) continue
          const dest = resolve(tmpDir, rel)
          if (!dest.startsWith(resolve(tmpDir))) continue
          mkdirSync(dirname(dest), { recursive: true })
          writeFileSync(dest, entry.data)
        }
        const rootDir = parsed.subpath ? resolve(tmpDir, parsed.subpath) : tmpDir
        return { rootDir, tmpDir }
      } catch (fallbackErr) {
        rmSync(tmpDir, { recursive: true, force: true })
        throw fallbackErr
      }
    }
    rmSync(tmpDir, { recursive: true, force: true })
    const detail = err instanceof Error ? err.message : String(err)
    throw new Error(`Git 克隆失败：${detail}`)
  }
}

export function resolveResourceAddress (item: YunworkResourceItem): string | undefined {
  const rec = item as unknown as Record<string, unknown>
  for (const key of ['address', 'downloadUrl', 'sourceUrl', 'repoUrl', 'gitUrl']) {
    const val = rec[key]
    if (typeof val === 'string' && val.trim()) return val.trim()
  }
  return undefined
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
      if (totalBytes > MAX_DOWNLOAD_SAFETY_BYTES) {
        throw new Error('下载文件体积超出 256MB 安全上限，已中止下载')
      }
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

const MAX_ZIP_UNCOMPRESSED_SAFETY_BYTES = 512 * 1024 * 1024
const MAX_ZIP_RATIO_THRESHOLD_BYTES = 10 * 1024 * 1024
const MAX_ZIP_COMPRESSION_RATIO = 100

function isZipMagicFile (filePath: string): boolean {
  const fd = openSync(filePath, 'r')
  try {
    const header = Buffer.alloc(2)
    const bytesRead = readSync(fd, header, 0, 2, 0)
    return bytesRead >= 2 && header[0] === 0x50 && header[1] === 0x4b
  } finally {
    closeSync(fd)
  }
}

export function copyDirWithoutSymlinks (srcDir: string, destDir: string): void {
  cpSync(srcDir, destDir, {
    recursive: true,
    filter: (src) => {
      if (src.endsWith('/.git') || src.endsWith('\\.git')) return false
      try {
        return !lstatSync(src).isSymbolicLink()
      } catch {
        return false
      }
    },
  })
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
    if (totalDeclaredUncompressed > MAX_ZIP_UNCOMPRESSED_SAFETY_BYTES) {
      throw new Error('ZIP archive exceeds safety uncompressed size limit')
    }
    if (declaredUncompressed > MAX_ZIP_RATIO_THRESHOLD_BYTES && compSize > 0 && declaredUncompressed / compSize > MAX_ZIP_COMPRESSION_RATIO) {
      throw new Error('ZIP archive compression ratio exceeds safety limit')
    }
    let data: Buffer | null = null
    if (method === 0) {
      data = rawData
    } else if (method === 8) {
      const remaining = Math.max(0, MAX_ZIP_UNCOMPRESSED_SAFETY_BYTES - totalUncompressed)
      try {
        data = inflateRawSync(rawData, { maxOutputLength: remaining })
      } catch (err) {
        const code = (err as { code?: string })?.code
        if (err instanceof RangeError || code === 'ERR_BUFFER_TOO_LARGE' || /maxOutputLength|buffer length|too large/i.test(String(err))) {
          throw new Error('压缩包解压后体积超出安全上限，已中止安装')
        }
        throw err
      }
    }
    if (!data) throw new Error(`Unsupported ZIP compression method: ${method}`)
    totalUncompressed += data.length
    if (totalUncompressed > MAX_ZIP_UNCOMPRESSED_SAFETY_BYTES) {
      throw new Error('ZIP archive exceeds safety uncompressed size limit')
    }
    if (data.length > MAX_ZIP_RATIO_THRESHOLD_BYTES && (compSize === 0 || data.length / compSize > MAX_ZIP_COMPRESSION_RATIO)) {
      throw new Error('ZIP archive compression ratio exceeds safety limit')
    }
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

const PENDING_NEW_SESSION_KEY = '__pending__'

interface InstalledSkillMeta {
  readonly id: string
  readonly name: string
  readonly summary?: string
  readonly icon?: string
}

const FRIENDLY_SKILL_FALLBACKS: Record<string, { readonly name: string; readonly summary: string }> = {
  'wecom-cli': { name: '企业微信套件', summary: '发送企业微信消息、查询通讯录与协同办公' },
  '3chat-customer-growth': { name: '3Chat 私域客户运营', summary: '私域客户标签、跟进与运营分析' },
}

function parseSkillFrontmatter (
  mdPath: string,
  fallbackId: string,
  metaOverride?: InstalledSkillMeta,
): { name: string; summary: string; icon?: string } {
  let content = ''
  try {
    content = readFileSync(mdPath, 'utf8')
  } catch {
    // ignore unreadable SKILL.md
  }
  let fmName = ''
  let fmDesc = ''
  let bodyStart = 0
  const fmMatch = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(content)
  if (fmMatch) {
    bodyStart = fmMatch[0].length
    for (const line of (fmMatch[1] ?? '').split(/\r?\n/)) {
      const colonIdx = line.indexOf(':')
      if (colonIdx <= 0) continue
      const key = line.slice(0, colonIdx).trim().toLowerCase()
      const rawVal = line.slice(colonIdx + 1).trim().replace(/^['"]|['"]$/g, '')
      if (key === 'name' && rawVal) fmName = rawVal
      else if (key === 'description' && rawVal) fmDesc = rawVal
    }
  }
  let firstLineDesc = ''
  if (!fmDesc && content) {
    for (const line of content.slice(bodyStart).split(/\r?\n/)) {
      const trimmed = line.trim()
      if (!trimmed || trimmed.startsWith('#')) continue
      firstLineDesc = trimmed.slice(0, 140)
      break
    }
  }
  const friendly = FRIENDLY_SKILL_FALLBACKS[fallbackId.toLowerCase()]
  const resolvedName = metaOverride?.name
    || (fmName && fmName.toLowerCase() !== fallbackId.toLowerCase() ? fmName : '')
    || friendly?.name
    || fmName
    || fallbackId
  const resolvedSummary = metaOverride?.summary
    || fmDesc
    || firstLineDesc
    || friendly?.summary
    || '本地已启用技能'
  return {
    name: resolvedName,
    summary: resolvedSummary,
    ...(metaOverride?.icon ? { icon: metaOverride.icon } : {}),
  }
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
    const targetSession = sessionId.trim()
    if (!targetSession) {
      this.writePersistedSession(PENDING_NEW_SESSION_KEY, expertId)
      return { id: expert.id, name: expert.name, kind: expert.kind }
    }
    this.detachExpert(targetSession, false)
    this.writePersistedSession(targetSession, expertId)
    const agent = this.agents?.get(targetSession)
    if (agent) {
      const entry = this.injectIntoAgent(agent, expert)
      this.attached.set(targetSession, entry)
    } else {
      this.pending.set(targetSession, expertId)
    }
    return { id: expert.id, name: expert.name, kind: expert.kind }
  }

  detachExpert (sessionId: string, clearPersisted = true): void {
    const targetSession = sessionId.trim()
    if (!targetSession) {
      if (clearPersisted) this.writePersistedSession(PENDING_NEW_SESSION_KEY, undefined)
      return
    }
    const existing = this.attached.get(targetSession)
    if (existing) {
      existing.disposeSection?.()
      existing.disposeSkill?.()
      this.attached.delete(targetSession)
    }
    this.pending.delete(targetSession)
    if (clearPersisted) this.writePersistedSession(targetSession, undefined)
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
    const persisted = this.readPersistedSessions()
    let expertId = this.pending.get(agent.id) ?? persisted[agent.id]
    if (!expertId && persisted[PENDING_NEW_SESSION_KEY]) {
      expertId = persisted[PENDING_NEW_SESSION_KEY]
      this.writePersistedSession(PENDING_NEW_SESSION_KEY, undefined)
      this.writePersistedSession(agent.id, expertId)
    }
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
    const targetSession = sessionId.trim()
    if (!targetSession) {
      const pendingNewId = this.readPersistedSessions()[PENDING_NEW_SESSION_KEY]
      if (pendingNewId) {
        const expert = this.readExpert(pendingNewId)
        if (expert) return { sessionId: '', expert: { id: expert.id, name: expert.name, kind: expert.kind } }
      }
      return { sessionId: '' }
    }
    const live = this.attached.get(targetSession)
    if (live) {
      return { sessionId: targetSession, expert: { id: live.expertId, name: live.name, kind: live.kind } }
    }
    const pendingId = this.pending.get(targetSession) ?? this.readPersistedSessions()[targetSession]
    if (pendingId) {
      const expert = this.readExpert(pendingId)
      if (expert) return { sessionId: targetSession, expert: { id: expert.id, name: expert.name, kind: expert.kind } }
    }
    return { sessionId: targetSession }
  }
}

export class YunworkResourcesService {
  private readonly cache = new Map<string, { expiresAt: number; data: YunworkResourcesResponse }>()
  readonly sessions: ExpertSessionManager
  private runtimeSkillsProvider: (() => ReadonlyArray<{ readonly name: string; readonly description?: string }>) | undefined
  private readonly includeGlobalSkillRoots: boolean
  private readonly gitExecFileFn: GitExecFileFn | undefined

  constructor (
    private readonly baseUrl: () => string | undefined,
    private readonly settings: SettingsMutator,
    private readonly profileDir: () => string | undefined,
    options?: { readonly includeGlobalSkillRoots?: boolean; readonly gitExecFileFn?: GitExecFileFn },
  ) {
    this.includeGlobalSkillRoots = options?.includeGlobalSkillRoots ?? true
    this.gitExecFileFn = options?.gitExecFileFn
    this.sessions = new ExpertSessionManager(profileDir, id => this.readExperts().find(e => e.id === id))
  }

  setRuntimeSkillsProvider (provider: (() => ReadonlyArray<{ readonly name: string; readonly description?: string }>) | undefined): void {
    this.runtimeSkillsProvider = provider
  }

  private skillsMetaPath (): string | undefined {
    const dir = this.profileDir()
    return dir ? join(dir, '.yunwork-hub-skills-meta.json') : undefined
  }

  private readSkillsMeta (): Record<string, InstalledSkillMeta> {
    const p = this.skillsMetaPath()
    if (!p || !existsSync(p)) return {}
    try {
      const parsed = JSON.parse(readFileSync(p, 'utf8')) as unknown
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {}
      return parsed as Record<string, InstalledSkillMeta>
    } catch {
      return {}
    }
  }

  private saveSkillMeta (safeId: string, item: Pick<YunworkResourceItem, 'id' | 'name' | 'summary' | 'description' | 'icon'>): void {
    const p = this.skillsMetaPath()
    if (!p) return
    const next = this.readSkillsMeta()
    const summary = (item.summary || item.description || '').trim()
    next[safeId] = {
      id: item.id,
      name: item.name,
      ...(summary ? { summary } : {}),
      ...(item.icon ? { icon: item.icon } : {}),
    }
    mkdirSync(dirname(p), { recursive: true })
    writeFileSync(p, JSON.stringify(next, null, 2), 'utf8')
  }

  private removeSkillMeta (safeId: string): void {
    const p = this.skillsMetaPath()
    if (!p || !existsSync(p)) return
    const next = this.readSkillsMeta()
    if (!(safeId in next)) return
    delete next[safeId]
    mkdirSync(dirname(p), { recursive: true })
    writeFileSync(p, JSON.stringify(next, null, 2), 'utf8')
  }

  private expertsStorePath (): string | undefined {
    const dir = this.profileDir()
    return dir ? join(dir, '.yunwork-hub-experts.json') : undefined
  }

  private readExperts (): InstalledExpertRecord[] {
    const dir = this.profileDir()
    if (!dir) return []
    const byId = new Map<string, InstalledExpertRecord>()
    const p = this.expertsStorePath()
    if (p && existsSync(p)) {
      try {
        const parsed = JSON.parse(readFileSync(p, 'utf8')) as unknown
        if (Array.isArray(parsed)) {
          for (const rec of parsed as InstalledExpertRecord[]) {
            if (rec && typeof rec.id === 'string') byId.set(rec.id, rec)
          }
        }
      } catch {
        // ignore
      }
    }
    const legacyPath = join(dir, '.yunwork-hub-presets.json')
    if (existsSync(legacyPath)) {
      try {
        const legacy = JSON.parse(readFileSync(legacyPath, 'utf8')) as unknown
        if (Array.isArray(legacy)) {
          for (const raw of legacy as Array<{ id?: string; name?: string; description?: string; plugins?: Array<{ config?: { prefix?: string } }> }>) {
            if (!raw || typeof raw.id !== 'string' || !raw.name || byId.has(raw.id)) continue
            const promptBody = raw.plugins?.[0]?.config?.prefix || raw.description || raw.name
            const isTeam = /team|专家团/i.test(raw.id) || /专家团/.test(raw.name)
            byId.set(raw.id, {
              id: raw.id,
              safeId: sanitizeResourceId(raw.id),
              kind: isTeam ? 'team' : 'expert',
              name: raw.name,
              ...(raw.description ? { summary: raw.description } : {}),
              promptBody,
              installedAt: new Date(0).toISOString(),
            })
          }
        }
      } catch {
        // ignore
      }
    }
    return [...byId.values()]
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

  private buildInstalledSnapshot (): {
    readonly manifest: Set<string>
    readonly servers: Record<string, unknown> | undefined
    readonly experts: readonly InstalledExpertRecord[]
    readonly profileDir: string | undefined
  } {
    const manifest = this.readManifest()
    const entry = this.settings.describe({ redactSecrets: true }).find(e => e.ns === 'mcp-manager')
    const servers = ((entry?.user ?? entry?.value) as { servers?: Record<string, unknown> } | undefined)?.servers
    const experts = this.readExperts()
    const profileDir = this.profileDir()
    return { manifest, servers, experts, profileDir }
  }

  private isInstalled (
    item: YunworkResourceItem,
    snapshot: {
      readonly manifest: Set<string>
      readonly servers: Record<string, unknown> | undefined
      readonly experts: readonly InstalledExpertRecord[]
      readonly profileDir: string | undefined
    },
  ): boolean {
    if (snapshot.manifest.has(item.id)) return true
    let safeId: string
    try {
      safeId = sanitizeResourceId(item.id)
    } catch {
      return false
    }
    if (item.kind === 'connector') {
      return Boolean(snapshot.servers && Object.prototype.hasOwnProperty.call(snapshot.servers, safeId))
    }
    if (!snapshot.profileDir) return false
    if (item.kind === 'skill') return existsSync(join(snapshot.profileDir, 'skills', safeId, 'SKILL.md'))
    return snapshot.experts.some(e => e.id === item.id || e.safeId === safeId)
  }

  private annotateResourceItem (item: YunworkResourceItem, installed: boolean): YunworkResourceItem {
    if (item.kind !== 'connector') {
      return { ...item, installed }
    }
    const servers = item.servers ?? []
    const hasHttpUrl = servers.some(s => typeof s.url === 'string' && /^https?:\/\//i.test(s.url.trim()))
    if (servers.length > 0 && !hasHttpUrl) {
      const hasStdio = servers.some(s => (s.transport ?? '').toLowerCase() === 'stdio')
      return {
        ...item,
        installed,
        requiresConfig: true,
        configHint: hasStdio
          ? '该连接器为 stdio 本地命令模式，需在配置中填写命令与参数'
          : '该连接器缺少 HTTP(S) 服务地址，需手动配置或授权',
      }
    }
    return { ...item, installed }
  }

  private deduplicateConnectors (items: readonly YunworkResourceItem[]): YunworkResourceItem[] {
    const out: YunworkResourceItem[] = []
    const indexByNorm = new Map<string, number>()
    for (const item of items) {
      if (item.kind !== 'connector') {
        out.push(item)
        continue
      }
      let key: string
      try {
        key = sanitizeResourceId(item.id).toLowerCase()
      } catch {
        key = item.id.toLowerCase()
      }
      // Also collapse *-cli / connector:* variants via sameResource
      const existingIdx = indexByNorm.get(key) ?? out.findIndex(o => o.kind === 'connector' && sameResource(o.id, item.id))
      if (existingIdx >= 0) {
        const prev = out[existingIdx]!
        if (!prev.installed && item.installed) {
          out[existingIdx] = item
        }
      } else {
        indexByNorm.set(key, out.length)
        out.push(item)
      }
    }
    return out
  }

  private listLocalInstalled (kind?: string): YunworkResourceItem[] {
    const out: YunworkResourceItem[] = []
    if (!kind || kind === 'expert' || kind === 'team') {
      for (const exp of this.readExperts()) {
        if (kind && exp.kind !== kind) continue
        out.push({
          id: exp.id,
          kind: exp.kind,
          name: exp.name,
          ...(exp.summary ? { summary: exp.summary, description: exp.summary } : {}),
          installed: true,
        })
      }
    }
    if (!kind || kind === 'skill') {
      const dir = this.profileDir()
      const home = homedir()
      const metaMap = this.readSkillsMeta()
      const seen = new Set<string>()
      const candidateRoots = [
        ...(dir ? [join(dir, 'skills')] : []),
        ...(this.includeGlobalSkillRoots
          ? [
              join(home, '.dsh', 'skills'),
              join(home, '.agents', 'skills'),
              join(home, '.yunwork', 'skills'),
              join(process.cwd(), '.dsh', 'skills'),
            ]
          : []),
      ]
      for (const skillsRoot of candidateRoots) {
        if (!existsSync(skillsRoot)) continue
        try {
          for (const entry of readdirSync(skillsRoot, { withFileTypes: true })) {
            if (entry.name.startsWith('.')) continue
            if (!entry.isDirectory() && !entry.isSymbolicLink()) continue
            const skillMd = join(skillsRoot, entry.name, 'SKILL.md')
            if (!existsSync(skillMd)) continue
            const dedupeKey = entry.name.toLowerCase()
            if (seen.has(dedupeKey)) continue
            seen.add(dedupeKey)
            const parsed = parseSkillFrontmatter(skillMd, entry.name, metaMap[entry.name])
            out.push({
              id: entry.name,
              kind: 'skill',
              name: parsed.name,
              summary: parsed.summary,
              description: parsed.summary,
              ...(parsed.icon ? { icon: parsed.icon } : {}),
              installed: true,
            })
          }
        } catch {
          // ignore unreadable skills directory
        }
      }
      if (this.runtimeSkillsProvider) {
        try {
          for (const rt of this.runtimeSkillsProvider()) {
            const name = rt?.name?.trim()
            if (!name) continue
            const dedupeKey = name.toLowerCase()
            if (seen.has(dedupeKey)) continue
            seen.add(dedupeKey)
            const meta = metaMap[name]
            const summary = meta?.summary || rt.description?.trim() || '运行时已启用技能'
            out.push({
              id: name,
              kind: 'skill',
              name: meta?.name || name,
              summary,
              description: summary,
              ...(meta?.icon ? { icon: meta.icon } : {}),
              installed: true,
            })
          }
        } catch {
          // ignore runtime skills lookup failures
        }
      }
    }
    return out
  }

  resolveLocalSkill (skillId: string): { name: string; description?: string; content: string } | undefined {
    const target = skillId.trim().toLowerCase()
    if (!target) return undefined

    const dir = this.profileDir()
    const home = homedir()
    const metaMap = this.readSkillsMeta()
    const candidateRoots = [
      ...(dir ? [join(dir, 'skills')] : []),
      ...(this.includeGlobalSkillRoots
        ? [
            join(home, '.dsh', 'skills'),
            join(home, '.agents', 'skills'),
            join(home, '.yunwork', 'skills'),
            join(process.cwd(), '.dsh', 'skills'),
          ]
        : []),
    ]

    for (const skillsRoot of candidateRoots) {
      if (!existsSync(skillsRoot)) continue
      try {
        for (const entry of readdirSync(skillsRoot, { withFileTypes: true })) {
          if (entry.name.startsWith('.')) continue
          if (!entry.isDirectory() && !entry.isSymbolicLink()) continue
          const skillMd = join(skillsRoot, entry.name, 'SKILL.md')
          if (!existsSync(skillMd)) continue
          const parsed = parseSkillFrontmatter(skillMd, entry.name, metaMap[entry.name])
          if (
            entry.name.toLowerCase() === target ||
            parsed.name.toLowerCase() === target
          ) {
            return {
              name: parsed.name,
              ...(parsed.summary ? { description: parsed.summary } : {}),
              content: readFileSync(skillMd, 'utf8'),
            }
          }
        }
      } catch {
        // ignore unreadable skills directory
      }
    }
    return undefined
  }

  async listResources (query: ResourcesQuery, signal?: AbortSignal): Promise<YunworkResourcesResponse> {
    if (query.installed === true) {
      const items = this.listLocalInstalled(query.kind)
      return { items, total: items.length }
    }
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

    const snapshot = this.buildInstalledSnapshot()
    const annotated = raw.items.map(item => this.annotateResourceItem(item, this.isInstalled(item, snapshot)))
    const deduped = this.deduplicateConnectors(annotated)
    if (query.installed === false) {
      const cloudOnly = deduped.filter(item => !item.installed)
      const removedCount = deduped.length - cloudOnly.length
      return {
        total: Math.max(cloudOnly.length, raw.total - removedCount),
        items: cloudOnly,
      }
    }
    return {
      total: raw.total,
      items: deduped,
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
      const address = resolveResourceAddress(item)
      if (!address) {
        throw new Error('该技能缺少有效的下载地址')
      }
      const skillRoot = resolve(dir, 'skills', safeId)
      const gitParsed = parseGitRepoUrl(address)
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
        this.saveSkillMeta(safeId, item)
        this.recordInstalled(item.id)
        return { ok: true, action: 'installed', targetPath: skillRoot }
      }
      const gitSource = parseGitSourceUrl(address)
      if (gitSource) {
        const { rootDir, tmpDir } = await cloneGitSourceToTempDir(gitSource, {
          signal,
          ...(this.gitExecFileFn ? { execFileFn: this.gitExecFileFn } : {}),
        })
        const skillsDir = dirname(skillRoot)
        mkdirSync(skillsDir, { recursive: true })
        const stagingDir = mkdtempSync(join(skillsDir, `.staging-${safeId}-`))
        let backupDir: string | undefined
        try {
          copyDirWithoutSymlinks(rootDir, stagingDir)
          if (!existsSync(join(stagingDir, 'SKILL.md'))) {
            throw new Error('技能目录中未找到 SKILL.md')
          }
          if (existsSync(skillRoot)) {
            backupDir = `${skillRoot}.bak-${Date.now()}`
            renameSync(skillRoot, backupDir)
          }
          renameSync(stagingDir, skillRoot)
          this.saveSkillMeta(safeId, item)
          this.recordInstalled(item.id)
          if (backupDir && existsSync(backupDir)) {
            rmSync(backupDir, { recursive: true, force: true })
          }
          return { ok: true, action: 'installed', targetPath: skillRoot }
        } catch (err) {
          if (backupDir && existsSync(backupDir)) {
            try {
              if (existsSync(skillRoot)) {
                rmSync(skillRoot, { recursive: true, force: true })
              }
              renameSync(backupDir, skillRoot)
            } catch {
              // ignore restore failure
            }
          }
          throw err
        } finally {
          if (existsSync(stagingDir)) {
            rmSync(stagingDir, { recursive: true, force: true })
          }
          rmSync(tmpDir, { recursive: true, force: true })
        }
      }
      if (!isValidHttpUrl(address)) {
        throw new Error('该技能缺少有效的下载地址')
      }
      const zipTmpDir = mkdtempSync(join(tmpdir(), 'yunwork-dl-'))
      try {
        const dlPath = join(zipTmpDir, 'package.bin')
        const res = await fetchToTempFile(address, dlPath, signal)
        if (res.status < 200 || res.status >= 300) {
          throw new Error(`下载技能失败：HTTP ${res.status}`)
        }
        if (isZipMagicFile(dlPath)) {
          const entries = extractZipEntries(readFileSync(dlPath))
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
          this.saveSkillMeta(safeId, item)
          this.recordInstalled(item.id)
          return { ok: true, action: 'installed', targetPath: skillRoot }
        }
        const text = readFileSync(dlPath, 'utf8')
        if (/^\s*<(?:!doctype|html)\b/i.test(text) || res.contentType.includes('text/html')) {
          return { ok: true, action: 'open-external', url: address }
        }
        mkdirSync(skillRoot, { recursive: true })
        const target = join(skillRoot, 'SKILL.md')
        writeFileSync(target, text, 'utf8')
      } finally {
        rmSync(zipTmpDir, { recursive: true, force: true })
      }
      this.saveSkillMeta(safeId, item)
      this.recordInstalled(item.id)
      return { ok: true, action: 'installed', targetPath: join(skillRoot, 'SKILL.md') }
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
      this.removeSkillMeta(safeId)
    } else {
      this.sessions.detachExpertEverywhere(item.id)
      this.removeExpertRecord(item.id)
    }
    this.removeFromManifest(item.id)
    return { ok: true }
  }
}
