import dns from 'node:dns'
import { execFileSync } from 'node:child_process'
import { isIP } from 'node:net'
import http from 'node:http'
import https from 'node:https'
import tls from 'node:tls'
import type { IncomingHttpHeaders, IncomingMessage } from 'node:http'
import type { CatalogHttpClient, CatalogHttpRequestPolicy, CatalogHttpResponse } from '../contracts/types.js'
import { probeYunworkMarketContract } from '../yunwork-contract.js'
import {
  createBlockedAddresses,
  createSyntheticProxyAddresses,
} from './blocked-subnets.js'

const MAX_REDIRECTS = 5
const DEFAULT_SYNTHETIC_PROXY_HOSTNAMES = [
  'agent.yundashi.com',
  'api.dshfind.com',
  'dshfind.com',
  'deepseek1024.com',
  'registry.npmjs.org',
  'github.com',
  'api.github.com',
  'raw.githubusercontent.com',
  'codeload.github.com',
  'objects.githubusercontent.com',
  'avatars.githubusercontent.com',
] as const
const MAX_BODY_BYTES = 2 * 1024 * 1024
const CONNECT_TIMEOUT_MS = 8_000
const FIRST_BYTE_TIMEOUT_MS = 12_000
const TOTAL_TIMEOUT_MS = 30_000

export class CatalogNetworkError extends Error {
  constructor(readonly code: 'invalid-url' | 'blocked-address' | 'redirect' | 'timeout' | 'http' | 'response') {
    super(`catalog request failed: ${code}`)
    this.name = 'CatalogNetworkError'
  }
}

const blockedAddresses = createBlockedAddresses()

export interface PinnedAddress {
  readonly address: string
  readonly family: 4 | 6
}

interface RestrictedHttpResponse {
  readonly statusCode: number
  readonly headers: IncomingHttpHeaders
  readonly body: Buffer
}

export interface RestrictedHttpClientOptions {
  /**
   * Exact, reviewed hostnames that may resolve through a local proxy's
   * RFC 2544 fake-IP range. User-provided catalog hosts must never be added.
   */
  readonly syntheticProxyHostnames?: readonly string[]
  readonly lookupAddresses?: (hostname: string) => Promise<readonly PinnedAddress[]>
  readonly resolveAddress?: (hostname: string) => Promise<PinnedAddress>
  readonly request?: (
    url: URL,
    signal: AbortSignal,
    pinned: PinnedAddress,
  ) => Promise<RestrictedHttpResponse>
  readonly totalTimeoutMs?: number
  readonly maxBodyBytes?: number
  readonly allowedInsecureOrigin?: string | undefined
}

const syntheticProxyAddresses = createSyntheticProxyAddresses()

function assertSafeAddress(address: string, allowSyntheticProxyAddress = false): 4 | 6 {
  const normalized = address.replace(/^\[|\]$/gu, '').split('%', 1)[0]!
  const family = isIP(normalized)
  const addressFamily = family === 4 ? 'ipv4' : 'ipv6'
  const allowedSyntheticAddress = allowSyntheticProxyAddress
    && family === 4
    && syntheticProxyAddresses.check(normalized, 'ipv4')
  if (family === 0 || blockedAddresses.check(normalized, addressFamily) && !allowedSyntheticAddress) {
    throw new CatalogNetworkError('blocked-address')
  }
  return family as 4 | 6
}

export function pinnedLookupResult(options: { readonly all?: boolean | undefined }, pinned: PinnedAddress): PinnedAddress | PinnedAddress[] {
  return options.all ? [pinned] : pinned
}

function validateUrl(value: string, allowedInsecureOrigin?: string): URL {
  let url: URL
  try {
    url = new URL(value)
  } catch {
    throw new CatalogNetworkError('invalid-url')
  }
  const allowInsecure = allowedInsecureOrigin !== undefined && url.origin === allowedInsecureOrigin
  if (
    url.username
    || url.password
    || url.hash
    || (!allowInsecure && (url.protocol !== 'https:' || (url.port && url.port !== '443')))
    || (allowInsecure && url.protocol !== 'http:' && url.protocol !== 'https:')
  ) {
    throw new CatalogNetworkError('invalid-url')
  }
  return url
}

function readBody(response: IncomingMessage, maxBodyBytes: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = []
    let size = 0
    response.on('data', (chunk: Buffer | string) => {
      const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
      size += buffer.length
      if (size > maxBodyBytes) {
        response.destroy(new CatalogNetworkError('response'))
        return
      }
      chunks.push(buffer)
    })
    response.once('end', () => resolve(Buffer.concat(chunks)))
    response.once('error', reject)
  })
}

async function defaultLookupAddresses(hostname: string): Promise<readonly PinnedAddress[]> {
  const entries = await dns.promises.lookup(hostname, { all: true, verbatim: true })
  return entries.map(entry => ({
    address: entry.address,
    family: entry.family === 6 ? 6 : 4,
  }))
}

async function resolvePinnedAddress(
  hostname: string,
  lookupAddresses: (hostname: string) => Promise<readonly PinnedAddress[]>,
  syntheticProxyHostnames: ReadonlySet<string>,
  allowPrivateAddress = false,
): Promise<PinnedAddress> {
  const literal = hostname.replace(/^\[|\]$/gu, '')
  if (isIP(literal)) {
    const family = allowPrivateAddress ? (isIP(literal) as 4 | 6) : assertSafeAddress(literal)
    return { address: literal, family }
  }
  const addresses = await lookupAddresses(hostname)
  if (addresses.length === 0) throw new CatalogNetworkError('blocked-address')
  if (allowPrivateAddress) {
    const first = addresses[0]!
    return { address: first.address, family: first.family }
  }
  const allowSyntheticProxyAddress = syntheticProxyHostnames.has(hostname.toLowerCase())
  for (const entry of addresses) {
    if (entry.family !== assertSafeAddress(entry.address, allowSyntheticProxyAddress)) {
      throw new CatalogNetworkError('blocked-address')
    }
  }
  const first = addresses[0]!
  return { address: first.address, family: assertSafeAddress(first.address, allowSyntheticProxyAddress) }
}

function requestOnce(
  url: URL,
  signal: AbortSignal,
  pinned: PinnedAddress,
  maxBodyBytes: number,
): Promise<RestrictedHttpResponse> {
  return new Promise((resolve, reject) => {
    let settled = false
    let firstByteTimer: NodeJS.Timeout | undefined
    const finish = (callback: () => void) => {
      if (settled) return
      settled = true
      if (firstByteTimer !== undefined) clearTimeout(firstByteTimer)
      callback()
    }
    const transport = url.protocol === 'http:' ? http : https
    const request = transport.request(url, {
      method: 'GET',
      headers: {
        accept: 'application/json',
        'accept-encoding': 'identity',
        'cache-control': 'no-store',
        'user-agent': 'dsh-community-market/0.1',
      },
      ...(url.protocol === 'https:' ? { servername: url.hostname } : {}),
      lookup: (_hostname, options, callback) => {
        const result = pinnedLookupResult(options, pinned)
        if (Array.isArray(result)) callback(null, result)
        else callback(null, result.address, result.family)
      },
      signal,
      timeout: CONNECT_TIMEOUT_MS,
    }, response => {
      if (firstByteTimer !== undefined) {
        clearTimeout(firstByteTimer)
        firstByteTimer = undefined
      }
      void readBody(response, maxBodyBytes).then(
        body => finish(() => resolve({
          statusCode: response.statusCode ?? 0,
          headers: response.headers,
          body,
        })),
        cause => finish(() => reject(cause)),
      )
    })
    firstByteTimer = setTimeout(() => {
      request.destroy(new CatalogNetworkError('timeout'))
    }, FIRST_BYTE_TIMEOUT_MS)
    request.once('error', cause => finish(() => reject(cause)))
    request.once('timeout', () => request.destroy(new CatalogNetworkError('timeout')))
    request.end()
  })
}

function isLoopbackHost(hostname: string): boolean {
  const normalized = hostname.toLowerCase().replace(/^\[|\]$/g, '')
  return normalized === 'localhost' || normalized === '127.0.0.1' || normalized === '::1'
}

function matchesNoProxy(hostname: string, noProxyRaw: string | undefined): boolean {
  if (!noProxyRaw) return false
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '')
  for (const rawEntry of noProxyRaw.split(',')) {
    const entry = rawEntry.trim().toLowerCase().replace(/^\[|\]$/g, '')
    if (!entry) continue
    if (entry === '*') return true
    const clean = entry.startsWith('.') ? entry.slice(1) : entry
    if (host === clean || host.endsWith(`.${clean}`)) return true
  }
  return false
}

let winProxyCache: { expiresAt: number; server: string | undefined } | undefined

function readWindowsSystemProxy(protocol: string): string | undefined {
  if (process.platform !== 'win32') return undefined
  const now = Date.now()
  let raw: string | undefined
  if (winProxyCache === undefined || now >= winProxyCache.expiresAt) {
    try {
      const out = execFileSync(
        'reg',
        ['query', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings'],
        { encoding: 'utf8', windowsHide: true, timeout: 1500 },
      )
      const enabledMatch = /ProxyEnable\s+REG_DWORD\s+0x([0-9a-fA-F]+)/i.exec(out)
      const enabled = enabledMatch !== null && Number.parseInt(enabledMatch[1] ?? '0', 16) !== 0
      if (enabled) {
        const serverMatch = /ProxyServer\s+REG_SZ\s+([^\r\n]+)/i.exec(out)
        raw = serverMatch?.[1]?.trim() || undefined
      }
    } catch {
      raw = undefined
    }
    winProxyCache = { expiresAt: now + 5_000, server: raw }
  } else {
    raw = winProxyCache.server
  }
  if (!raw) return undefined
  let candidate = raw
  if (raw.includes('=')) {
    const scheme = protocol === 'https:' ? 'https' : 'http'
    const entries = raw.split(';').map(part => part.trim()).filter(Boolean)
    const matched = entries.find(part => part.toLowerCase().startsWith(`${scheme}=`))
      ?? entries.find(part => part.toLowerCase().startsWith('http='))
    if (!matched) return undefined
    candidate = matched.slice(matched.indexOf('=') + 1).trim()
  }
  if (!candidate) return undefined
  return /^[a-z]+:\/\//i.test(candidate) ? candidate : `http://${candidate}`
}

export function resolveProxyForUrl(
  target: URL,
  env: NodeJS.ProcessEnv = process.env,
  allowSystemProxy = true,
): URL | undefined {
  if (isLoopbackHost(target.hostname)) return undefined
  if (matchesNoProxy(target.hostname, env.NO_PROXY ?? env.no_proxy)) return undefined
  let raw = target.protocol === 'https:'
    ? (env.HTTPS_PROXY ?? env.https_proxy ?? env.ALL_PROXY ?? env.all_proxy)
    : (env.HTTP_PROXY ?? env.http_proxy ?? env.ALL_PROXY ?? env.all_proxy)
  if (!raw?.trim() && allowSystemProxy && env === process.env) {
    raw = readWindowsSystemProxy(target.protocol)
  }
  if (!raw?.trim()) return undefined
  try {
    const parsed = new URL(raw.trim())
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed
    }
    // SOCKS proxies (e.g. ALL_PROXY=socks5://...) are not supported by raw HTTP CONNECT; fall back to direct.
    return undefined
  } catch {
    return undefined
  }
}

function proxyAuthHeader(proxyUrl: URL): string | undefined {
  if (!proxyUrl.username && !proxyUrl.password) return undefined
  const token = Buffer.from(`${decodeURIComponent(proxyUrl.username)}:${decodeURIComponent(proxyUrl.password)}`).toString('base64')
  return `Basic ${token}`
}

function requestViaHttpProxy(
  proxyUrl: URL,
  targetUrl: URL,
  signal: AbortSignal,
  maxBodyBytes: number,
): Promise<RestrictedHttpResponse> {
  return new Promise((resolve, reject) => {
    let settled = false
    let firstByteTimer: NodeJS.Timeout | undefined
    const finish = (callback: () => void) => {
      if (settled) return
      settled = true
      if (firstByteTimer !== undefined) clearTimeout(firstByteTimer)
      callback()
    }
    const auth = proxyAuthHeader(proxyUrl)
    const proxyTransport = proxyUrl.protocol === 'https:' ? https : http

    if (targetUrl.protocol === 'http:') {
      const headers: Record<string, string> = {
        accept: 'application/json',
        'accept-encoding': 'identity',
        'cache-control': 'no-store',
        'user-agent': 'dsh-community-market/0.1',
        host: targetUrl.host,
      }
      if (auth) headers['proxy-authorization'] = auth
      const req = proxyTransport.request({
        hostname: proxyUrl.hostname,
        port: proxyUrl.port || (proxyUrl.protocol === 'https:' ? 443 : 80),
        method: 'GET',
        path: targetUrl.href,
        headers,
        signal,
        timeout: CONNECT_TIMEOUT_MS,
      }, response => {
        if (firstByteTimer !== undefined) {
          clearTimeout(firstByteTimer)
          firstByteTimer = undefined
        }
        void readBody(response, maxBodyBytes).then(
          body => finish(() => resolve({
            statusCode: response.statusCode ?? 0,
            headers: response.headers,
            body,
          })),
          cause => finish(() => reject(cause)),
        )
      })
      firstByteTimer = setTimeout(() => req.destroy(new CatalogNetworkError('timeout')), FIRST_BYTE_TIMEOUT_MS)
      req.once('error', cause => finish(() => reject(cause)))
      req.once('timeout', () => req.destroy(new CatalogNetworkError('timeout')))
      req.end()
      return
    }

    const targetPort = targetUrl.port || '443'
    const connectHeaders: Record<string, string> = {
      host: `${targetUrl.hostname}:${targetPort}`,
    }
    if (auth) connectHeaders['proxy-authorization'] = auth
    const connectReq = proxyTransport.request({
      hostname: proxyUrl.hostname,
      port: proxyUrl.port || (proxyUrl.protocol === 'https:' ? 443 : 80),
      method: 'CONNECT',
      path: `${targetUrl.hostname}:${targetPort}`,
      headers: connectHeaders,
      signal,
      timeout: CONNECT_TIMEOUT_MS,
    })
    connectReq.once('connect', (res, socket) => {
      if (res.statusCode !== 200) {
        socket.destroy()
        finish(() => reject(new CatalogNetworkError('http')))
        return
      }
      const tlsSocket = tls.connect({
        socket,
        servername: targetUrl.hostname,
      })
      const req = https.request(targetUrl, {
        method: 'GET',
        headers: {
          accept: 'application/json',
          'accept-encoding': 'identity',
          'cache-control': 'no-store',
          'user-agent': 'dsh-community-market/0.1',
        },
        createConnection: () => tlsSocket,
        signal,
        timeout: CONNECT_TIMEOUT_MS,
      }, response => {
        if (firstByteTimer !== undefined) {
          clearTimeout(firstByteTimer)
          firstByteTimer = undefined
        }
        void readBody(response, maxBodyBytes).then(
          body => finish(() => resolve({
            statusCode: response.statusCode ?? 0,
            headers: response.headers,
            body,
          })),
          cause => finish(() => reject(cause)),
        )
      })
      firstByteTimer = setTimeout(() => req.destroy(new CatalogNetworkError('timeout')), FIRST_BYTE_TIMEOUT_MS)
      req.once('error', cause => finish(() => reject(cause)))
      req.once('timeout', () => req.destroy(new CatalogNetworkError('timeout')))
      req.end()
    })
    connectReq.once('error', cause => finish(() => reject(cause)))
    connectReq.once('timeout', () => connectReq.destroy(new CatalogNetworkError('timeout')))
    connectReq.end()
  })
}

async function fetchJson(
  start: string,
  signal: AbortSignal,
  resolveAddress: (hostname: string, urlOrigin?: string) => Promise<PinnedAddress>,
  request: (url: URL, signal: AbortSignal, pinned: PinnedAddress) => Promise<RestrictedHttpResponse>,
  allowedOrigin: string | undefined,
  insecureOrigin: string | undefined,
  useSystemProxy: boolean,
  redirectCount = 0,
): Promise<CatalogHttpResponse> {
  if (signal.aborted) throw new CatalogNetworkError('timeout')
  const url = validateUrl(start, insecureOrigin)
  if (allowedOrigin !== undefined && url.origin !== allowedOrigin) throw new CatalogNetworkError('redirect')
  if (redirectCount > MAX_REDIRECTS) throw new CatalogNetworkError('redirect')
  const proxyUrl = resolveProxyForUrl(url, process.env, useSystemProxy)
  let response: RestrictedHttpResponse
  if (proxyUrl !== undefined) {
    const bareHost = url.hostname.startsWith('[') && url.hostname.endsWith(']')
      ? url.hostname.slice(1, -1)
      : url.hostname
    if (isIP(bareHost) !== 0) {
      await resolveAddress(url.hostname, url.origin)
    }
    response = await requestViaHttpProxy(proxyUrl, url, signal, MAX_BODY_BYTES)
  } else {
    const pinned = await resolveAddress(url.hostname, url.origin)
    if (signal.aborted) throw new CatalogNetworkError('timeout')
    response = await request(url, signal, pinned)
  }
  const status = response.statusCode
  if (status >= 300 && status < 400) {
    const location = response.headers.location
    if (location === undefined) throw new CatalogNetworkError('redirect')
    return await fetchJson(
      new URL(location, url).href,
      signal,
      resolveAddress,
      request,
      allowedOrigin,
      insecureOrigin,
      useSystemProxy,
      redirectCount + 1,
    )
  }
  if (status < 200 || status >= 300) throw new CatalogNetworkError('http')
  const contentType = response.headers['content-type'] ?? ''
  const encoding = response.headers['content-encoding']
  if (!/^(?:application\/json|application\/[^;]+\+json)(?:;|$)/iu.test(contentType)
    || encoding !== undefined && encoding !== 'identity') {
    throw new CatalogNetworkError('response')
  }
  let value: unknown
  try {
    value = JSON.parse(response.body.toString('utf8')) as unknown
  } catch {
    throw new CatalogNetworkError('response')
  }
  return { value, finalUrl: url.href }
}

export function createRestrictedHttpClient(
  options: RestrictedHttpClientOptions = {},
): CatalogHttpClient {
  const hasExplicitSynthetic = options.syntheticProxyHostnames !== undefined
  const baseSyntheticProxyHostnames = new Set(
    (options.syntheticProxyHostnames ?? []).map(hostname => hostname.toLowerCase()),
  )
  const lookupAddresses = options.lookupAddresses ?? defaultLookupAddresses
  const resolveAddress = options.resolveAddress
    ?? (async (hostname: string, urlOrigin?: string) => {
      const currentContract = probeYunworkMarketContract()
      const currentInsecure = 'allowedInsecureOrigin' in options
        ? options.allowedInsecureOrigin
        : currentContract.insecureOrigin
      const allowPrivate = currentInsecure !== undefined && urlOrigin === currentInsecure
      const hostSet = new Set(baseSyntheticProxyHostnames)
      if (!hasExplicitSynthetic && options.lookupAddresses === undefined && options.resolveAddress === undefined) {
        for (const host of DEFAULT_SYNTHETIC_PROXY_HOSTNAMES) {
          hostSet.add(host)
        }
        if (currentContract.manifestUrl !== undefined) {
          try {
            hostSet.add(new URL(currentContract.manifestUrl).hostname.toLowerCase())
          } catch {
            // ignore
          }
        }
      }
      return await resolvePinnedAddress(hostname, lookupAddresses, hostSet, allowPrivate)
    })
  const maxBodyBytes = options.maxBodyBytes ?? MAX_BODY_BYTES
  const request = options.request
    ?? (async (url, signal, pinned) => await requestOnce(url, signal, pinned, maxBodyBytes))
  const totalTimeoutMs = options.totalTimeoutMs ?? TOTAL_TIMEOUT_MS

  return {
    async getJson(start, signal, policy: CatalogHttpRequestPolicy = {}) {
      if (signal.aborted) throw new CatalogNetworkError('timeout')
      const totalController = new AbortController()
      let rejectAbort!: (cause: unknown) => void
      const aborted = new Promise<never>((_resolve, reject) => { rejectAbort = reject })
      const onAbort = () => {
        const cause = signal.reason ?? new DOMException('The operation was aborted', 'AbortError')
        totalController.abort(cause)
        rejectAbort(cause)
      }
      signal.addEventListener('abort', onAbort, { once: true })
      let totalTimer!: NodeJS.Timeout
      const timedOut = new Promise<never>((_resolve, reject) => {
        totalTimer = setTimeout(() => {
          const cause = new CatalogNetworkError('timeout')
          totalController.abort(cause)
          reject(cause)
        }, totalTimeoutMs)
      })
      const effectiveInsecureOrigin = 'allowedInsecureOrigin' in options
        ? options.allowedInsecureOrigin
        : probeYunworkMarketContract().insecureOrigin
      const useSystemProxy = options.request === undefined
        && options.resolveAddress === undefined
        && options.lookupAddresses === undefined
      const operation = fetchJson(
        start,
        totalController.signal,
        resolveAddress,
        request,
        policy.allowedOrigin,
        effectiveInsecureOrigin,
        useSystemProxy,
      )
      try {
        return await Promise.race([operation, aborted, timedOut])
      } finally {
        clearTimeout(totalTimer)
        signal.removeEventListener('abort', onAbort)
      }
    },
  }
}

export interface CachedCatalogHttpClientOptions {
  readonly ttlMs?: number
  readonly now?: () => number
  readonly maxEntries?: number
}

interface CachedCatalogResponse {
  response?: CatalogHttpResponse
  savedAt?: number
  inFlight?: Promise<CatalogHttpResponse>
  inFlightController?: AbortController
  waiters: number
}

/**
 * Drop expired or abandoned entries first, then the least recently used ones,
 * until the cache is back within bounds. Entries whose request is still in
 * flight are skipped so concurrent reads of the same URL keep collapsing into
 * one delegate request; their object graph is collected once the last waiter
 * settles if they were already removed.
 */
function isCachedEntryFresh(
  entry: CachedCatalogResponse,
  now: () => number,
  ttlMs: number,
): boolean {
  return entry.response !== undefined && entry.savedAt !== undefined && now() - entry.savedAt < ttlMs
}

function evictCachedEntries(
  cache: Map<string, CachedCatalogResponse>,
  maxEntries: number,
  now: () => number,
  ttlMs: number,
): void {
  if (cache.size <= maxEntries) return
  for (const [key, entry] of cache) {
    if (entry.inFlight !== undefined) continue
    if (entry.response === undefined || !isCachedEntryFresh(entry, now, ttlMs)) cache.delete(key)
  }
  for (const [key, entry] of cache) {
    if (cache.size <= maxEntries) return
    if (entry.inFlight !== undefined) continue
    cache.delete(key)
  }
}

function awaitCachedResponse(
  promise: Promise<CatalogHttpResponse>,
  signal: AbortSignal,
  release: () => void,
): Promise<CatalogHttpResponse> {
  const abortReason = () => signal.reason ?? new DOMException('The operation was aborted', 'AbortError')
  if (signal.aborted) {
    release()
    return Promise.reject(abortReason())
  }
  return new Promise((resolve, reject) => {
    let settled = false
    const finish = (callback: () => void) => {
      if (settled) return
      settled = true
      signal.removeEventListener('abort', onAbort)
      release()
      callback()
    }
    const onAbort = () => finish(() => reject(abortReason()))
    signal.addEventListener('abort', onAbort, { once: true })
    void promise.then(
      response => finish(() => resolve(response)),
      cause => finish(() => reject(cause)),
    )
  })
}

/** Cache completed catalog responses and collapse concurrent reads by URL. */
export function createCachedCatalogHttpClient(
  delegate: CatalogHttpClient,
  options: CachedCatalogHttpClientOptions = {},
): CatalogHttpClient {
  const ttlMs = options.ttlMs ?? 5 * 60 * 1000
  const now = options.now ?? Date.now
  const maxEntries = options.maxEntries ?? 256
  const cache = new Map<string, CachedCatalogResponse>()
  return {
    async getJson(url, signal, policy: CatalogHttpRequestPolicy = {}) {
      if (signal.aborted) {
        throw signal.reason ?? new DOMException('The operation was aborted', 'AbortError')
      }
      const key = `${policy.allowedOrigin ?? ''}\0${url}`
      let entry = cache.get(key)
      if (entry === undefined || policy.cacheMode === 'reload') {
        entry = { waiters: 0 }
        cache.set(key, entry)
      } else if (isCachedEntryFresh(entry, now, ttlMs)) {
        // Refresh insertion order so eviction removes the least recently used entry.
        cache.delete(key)
        cache.set(key, entry)
      }
      const cachedResponse = isCachedEntryFresh(entry, now, ttlMs) ? entry.response : undefined
      if (cachedResponse !== undefined) {
        return cachedResponse
      }
      if (entry.inFlight === undefined) {
        const inFlightController = new AbortController()
        entry.inFlightController = inFlightController
        const request = delegate.getJson(url, inFlightController.signal, policy)
        entry.inFlight = request
        // Evict only once the new entry is in flight: entries without a
        // response and without an in-flight request are eviction candidates,
        // and the freshly created one must not sweep itself.
        evictCachedEntries(cache, maxEntries, now, ttlMs)
        void request.then(
          response => {
            if (entry.inFlight !== request || inFlightController.signal.aborted) return
            entry.response = response
            entry.savedAt = now()
            // A URL that just paid a network refetch is recently used; move
            // it to the back of the LRU order unless eviction already
            // removed it (re-inserting would resurrect a dead entry).
            if (cache.get(key) === entry) {
              cache.delete(key)
              cache.set(key, entry)
            }
          },
          () => {},
        ).finally(() => {
          if (entry.inFlight === request) {
            delete entry.inFlight
            delete entry.inFlightController
          }
          // Eviction at request start skips in-flight entries, so a burst of
          // concurrent requests can leave the cache over the limit once they
          // all settle. Re-run eviction here so the bound holds without
          // waiting for the next request to come in.
          evictCachedEntries(cache, maxEntries, now, ttlMs)
        })
      }
      entry.waiters += 1
      let released = false
      return await awaitCachedResponse(entry.inFlight, signal, () => {
        if (released) return
        released = true
        entry.waiters -= 1
        if (entry.waiters === 0 && entry.inFlightController !== undefined) {
          const abandoned = entry.inFlight
          entry.inFlightController.abort()
          if (entry.inFlight === abandoned) {
            delete entry.inFlight
            delete entry.inFlightController
          }
        }
      })
    },
  }
}

export const restrictedHttpClient: CatalogHttpClient = createRestrictedHttpClient()
