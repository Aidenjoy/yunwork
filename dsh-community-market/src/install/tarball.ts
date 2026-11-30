import { createHash, timingSafeEqual } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const TARBALL_PATH_RE = /\.(?:tgz|tar\.gz)$/iu

export interface TarballValidationOptions {
  /** Allowed http:// origin when insecure mode is active (e.g. from yunwork-runtime.json). */
  readonly insecureOrigin?: string | undefined
  /** Allow any http:// origin (for explicit test/dev overrides). */
  readonly allowAnyHttp?: boolean | undefined
}

/**
 * Validate a tarball URL for Path A installation (`pnpm add <url>`).
 * Enforces https:// in production (http:// only when matching insecureOrigin),
 * rejects userinfo and query strings (which break dsh-plugin-manager's TARBALL_SPEC),
 * and requires a `.tgz` or `.tar.gz` pathname suffix.
 */
export function validateTarballUrl(raw: string, options: TarballValidationOptions = {}): string {
  const trimmed = raw.trim()
  let parsed: URL
  try {
    parsed = new URL(trimmed)
  } catch {
    throw new Error(`Invalid tarballUrl: ${raw}`)
  }
  if (parsed.username || parsed.password) {
    throw new Error('tarballUrl must not contain credentials')
  }
  if (parsed.search) {
    throw new Error('tarballUrl must not contain query parameters')
  }
  if (parsed.protocol === 'https:') {
    // always allowed
  } else if (parsed.protocol === 'http:') {
    const allowed = options.allowAnyHttp === true || (options.insecureOrigin !== undefined && parsed.origin === options.insecureOrigin)
    if (!allowed) {
      throw new Error(`tarballUrl requires https:// (got ${parsed.protocol})`)
    }
  } else {
    throw new Error(`tarballUrl must use https:// or http:// (got ${parsed.protocol})`)
  }
  if (!TARBALL_PATH_RE.test(parsed.pathname)) {
    throw new Error(`tarballUrl must end with .tgz or .tar.gz: ${parsed.pathname}`)
  }
  return parsed.href
}

/**
 * Download and verify integrity (SRI `sha256-...`/`sha512-...`) or hex `sha256`
 * of a tarball before passing its URL to the host installer.
 */
export async function verifyTarballIntegrity(
  url: string,
  expected: { readonly integrity?: string | undefined; readonly sha256?: string | undefined },
  fetchFn: typeof fetch = fetch,
  signal?: AbortSignal,
): Promise<void> {
  if (!expected.integrity && !expected.sha256) return
  const response = await fetchFn(url, { method: 'GET', ...(signal ? { signal } : {}) })
  if (!response.ok) {
    throw new Error(`Failed to fetch tarball for integrity check: HTTP ${String(response.status)}`)
  }
  const buf = Buffer.from(await response.arrayBuffer())

  if (expected.sha256) {
    const actualHex = createHash('sha256').update(buf).digest('hex')
    const a = Buffer.from(actualHex, 'hex')
    const b = Buffer.from(expected.sha256.toLowerCase(), 'hex')
    if (a.length !== b.length || !timingSafeEqual(a, b)) {
      throw new Error(`Tarball sha256 mismatch: expected ${expected.sha256}, got ${actualHex}`)
    }
  }

  if (expected.integrity) {
    const [alg, expectedB64] = expected.integrity.split('-', 2)
    if (!alg || !expectedB64 || !['sha256', 'sha384', 'sha512'].includes(alg)) {
      throw new Error(`Unsupported tarball integrity format: ${expected.integrity}`)
    }
    const actualB64 = createHash(alg).update(buf).digest('base64')
    const a = Buffer.from(actualB64, 'utf8')
    const b = Buffer.from(expectedB64, 'utf8')
    if (a.length !== b.length || !timingSafeEqual(a, b)) {
      throw new Error(`Tarball integrity mismatch for ${alg}`)
    }
  }
}

/**
 * When `profiles/desktop/package.json` records a tarball URL as the dependency version,
 * read the real SemVer `version` from `<profileDir>/node_modules/<packageName>/package.json`.
 */
export function resolveInstalledTarballVersion(
  packageName: string,
  bundleVersion: string | undefined,
  profileDir: string | undefined,
): string | undefined {
  if (!bundleVersion || (!bundleVersion.startsWith('http://') && !bundleVersion.startsWith('https://') && !bundleVersion.startsWith('file:'))) {
    return bundleVersion
  }
  if (!profileDir) return bundleVersion
  try {
    const pkgPath = join(profileDir, 'node_modules', ...packageName.split('/'), 'package.json')
    const parsed = JSON.parse(readFileSync(pkgPath, 'utf8')) as { version?: unknown }
    if (typeof parsed.version === 'string' && parsed.version.trim() !== '') {
      return parsed.version.trim()
    }
  } catch {
    // fall back to bundleVersion
  }
  return bundleVersion
}

/** Compare installed SemVer (or URL) against catalog's `latestVersion`. */
export function isTarballUpdateAvailable(installedVersion: string | undefined, catalogVersion: string | undefined): boolean {
  if (!installedVersion || !catalogVersion) return false
  return installedVersion.trim() !== catalogVersion.trim()
}
