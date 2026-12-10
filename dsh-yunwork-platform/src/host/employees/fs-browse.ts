/**
 * Folder browser backend for the digital-employee surfaces: one level of
 * directories at a time, plus child-directory creation, over the Host
 * filesystem.
 *
 * The module is deliberately self-contained: it imports `node:fs/promises`,
 * `node:path` and `node:os` and nothing else at runtime, so the route layer can
 * expose it without dragging the plugin's own service graph (or any network /
 * process capability) into the request path. The wire shapes it returns are
 * declared in `shared.ts` and imported here as types only — a type-only import
 * is erased at build time and therefore adds no runtime dependency.
 *
 * @module
 */

import { access, mkdir, readdir, realpath, stat } from 'node:fs/promises'
import { basename, dirname, join, posix, resolve, win32 } from 'node:path'
import { homedir } from 'node:os'
import type {
  FsBrowseCrumb,
  FsBrowseEntry,
  FsBrowseErrorCode,
  FsBrowseListing,
  FsBrowseRoot,
} from '../../shared.js'

/** Default bound of one listing level; mirrors the GitHub web UI's 1,000-row cut. */
export const DEFAULT_ENTRY_LIMIT = 1000

/** How long a Windows drive-probe result stays usable. */
export const DRIVE_PROBE_TTL_MS = 30_000

/** Letters probed on Windows, in display order. */
const DRIVE_LETTERS: readonly string[] = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('')

/**
 * True when the path names one fixed filesystem location regardless of process
 * state: POSIX-absolute on POSIX; on Windows only drive-qualified (`C:\…`) or
 * complete UNC (`\\server\share…`) forms. Rooted drive-less forms (`\foo`,
 * `/foo`) and incomplete UNC prefixes (`\\`, `\\server`) pass `isAbsolute` yet
 * still resolve against the process's current drive, so they are refused.
 * @param path - candidate path.
 * @param platform - replaces `process.platform` for deterministic tests.
 * @returns whether the path is fully qualified on the platform.
 */
export function fullyQualified(path: string, platform: NodeJS.Platform = process.platform): boolean {
  return platform === 'win32'
    ? win32.isAbsolute(path) && /^(?:[A-Za-z]:[\\/]|[\\/]{2}[^\\/]+[\\/]+[^\\/]+)/.test(path)
    : posix.isAbsolute(path)
}

/**
 * A refusal the route layer turns into an HTTP status: `400` for anything the
 * caller could have sent differently, `409` for the one conflict (`exists`).
 */
export class FsBrowseError extends Error {
  /** Machine-readable reason, echoed as `error.code` on the wire. */
  readonly code: FsBrowseErrorCode
  /** HTTP status the route layer answers with. */
  readonly status: number

  /**
   * @param code - machine-readable reason.
   * @param message - human-readable sentence the page can show verbatim.
   */
  constructor(code: FsBrowseErrorCode, message: string) {
    super(message)
    this.name = 'FsBrowseError'
    this.code = code
    this.status = code === 'exists' ? 409 : 400
  }
}

/** Arguments of {@link listDirectory}. */
export interface ListDirectoryInput {
  /** Fully qualified directory to list; absent means the account's home directory. */
  readonly path?: string
  /** Whether dot-prefixed entries are returned (default: no). */
  readonly includeHidden?: boolean
  /** Row bound of this level (default: {@link DEFAULT_ENTRY_LIMIT}). */
  readonly limit?: number
}

/** Arguments of {@link createDirectory}. */
export interface CreateDirectoryInput {
  /** Fully qualified parent directory. */
  readonly path: string
  /** Name of the one level to create under `path`. */
  readonly name: string
}

/**
 * Ancestor chain from the filesystem root to `target` inclusive — the
 * breadcrumb rows of a listing, every one a jump target.
 * @param target - absolute, canonical directory path.
 * @returns the crumbs, root first.
 */
function ancestryCrumbs(target: string): FsBrowseCrumb[] {
  const crumbs: FsBrowseCrumb[] = []
  let current = target
  for (;;) {
    const parent = dirname(current)
    // basename of a root is '' — label the root crumb by its full path ('/', 'C:\').
    crumbs.unshift({ name: parent === current ? current : basename(current), path: current })
    if (parent === current) return crumbs
    current = parent
  }
}

/** Windows drive-probe cache: the accessible roots, and when they were read. */
let driveCache: { readonly roots: readonly FsBrowseRoot[]; readonly readAt: number } | undefined

/**
 * Accessible filesystem roots of the Host.
 *
 * On Windows every drive letter is probed concurrently (26 `access` calls, an
 * acceptable cost behind a 30 s cache); elsewhere the POSIX root is the only
 * one there is.
 * @param platform - replaces `process.platform` for deterministic tests.
 * @param now - clock used for the cache stamp.
 * @returns the roots a browser may start from.
 */
export async function listRoots(
  platform: NodeJS.Platform = process.platform,
  now: () => number = () => Date.now(),
): Promise<FsBrowseRoot[]> {
  if (platform !== 'win32') return [{ name: '/', path: '/' }]
  const stamp = now()
  if (driveCache !== undefined && stamp - driveCache.readAt < DRIVE_PROBE_TTL_MS) {
    return [...driveCache.roots]
  }
  const probes = await Promise.all(
    DRIVE_LETTERS.map(async (letter): Promise<FsBrowseRoot | undefined> => {
      const root = `${letter}:\\`
      try {
        await access(root)
        return { name: `${letter}:`, path: root }
      } catch {
        // A letter with no media (or no permission) is simply not offered.
        return undefined
      }
    }),
  )
  const roots = probes.filter((root): root is FsBrowseRoot => root !== undefined)
  driveCache = { roots, readAt: stamp }
  return [...roots]
}

/** Drop the cached drive probe (tests, and the effect teardown of the plugin). */
export function resetDriveCache(): void {
  driveCache = undefined
}

/** The dirent facts this module reads; `readdir`'s own `Dirent` satisfies it. */
export interface DirentLike {
  readonly name: string
  isDirectory(): boolean
  isSymbolicLink(): boolean
}

/** A directory row collected before the hidden filter and the row bound apply. */
interface Candidate {
  readonly name: string
  readonly isDirectory: boolean
  readonly isSymlink: boolean
}

/**
 * One listing row for a dirent, following symlinks to directories; null for
 * non-directories and broken/cyclic links (skipped silently — the browser
 * shows what can be entered, and a broken link cannot).
 * @param parent - directory being listed.
 * @param dirent - the child's dirent facts.
 * @returns the candidate row, or null when the child is not enterable.
 */
async function candidateOf(parent: string, dirent: DirentLike): Promise<Candidate | null> {
  const isDirectory = dirent.isDirectory()
  const isSymlink = dirent.isSymbolicLink()
  if (!isDirectory && !isSymlink) return null
  if (isDirectory) return { name: dirent.name, isDirectory, isSymlink }
  try {
    // A link is only a row when it resolves to a directory; a broken or cyclic
    // link is skipped rather than reported as an error.
    const target = await stat(join(parent, dirent.name))
    if (!target.isDirectory()) return null
  } catch {
    return null
  }
  return { name: dirent.name, isDirectory: false, isSymlink }
}

/**
 * Refuse a caller-supplied path that cannot name one fixed location.
 * @param path - the wire value.
 * @param what - noun used in the message ('directory' / 'parent directory').
 * @param platform - replaces `process.platform` for deterministic tests.
 * @returns the path, for chaining.
 */
function requireFullyQualified(
  path: string,
  what: string,
  platform: NodeJS.Platform = process.platform,
): string {
  if (path.includes('\0')) {
    throw new FsBrowseError('invalid-path', `${what}路径包含非法字符`)
  }
  if (!fullyQualified(path, platform)) {
    throw new FsBrowseError('invalid-path', `${what}必须是绝对路径：${path}`)
  }
  return path
}

/**
 * List one level of directories.
 * @param input - target directory, hidden-entry policy and row bound.
 * @param platform - replaces `process.platform` for deterministic tests.
 * @returns the listing level, its breadcrumbs and the filesystem roots.
 */
export async function listDirectory(
  input: ListDirectoryInput = {},
  platform: NodeJS.Platform = process.platform,
): Promise<FsBrowseListing> {
  const home = homedir()
  const requested = typeof input.path === 'string' ? input.path.trim() : ''
  if (requested !== '') requireFullyQualified(requested, '目录', platform)
  const includeHidden = input.includeHidden === true
  const rawLimit = typeof input.limit === 'number' && Number.isFinite(input.limit) ? Math.floor(input.limit) : DEFAULT_ENTRY_LIMIT
  const limit = rawLimit > 0 ? rawLimit : DEFAULT_ENTRY_LIMIT
  // resolve() only normalizes spelling; it never rebases a fully qualified path
  // under the cwd, which the fence above already refused.
  const target = resolve(requested === '' ? home : requested)

  let canonical: string
  try {
    canonical = await realpath(target)
  } catch {
    throw new FsBrowseError('directory-unreadable', `无法读取目录：${target}`)
  }
  let isDirectory = false
  try {
    isDirectory = (await stat(canonical)).isDirectory()
  } catch {
    throw new FsBrowseError('directory-unreadable', `无法读取目录：${target}`)
  }
  if (!isDirectory) {
    throw new FsBrowseError('not-a-directory', `不是目录：${target}`)
  }

  let dirents: DirentLike[]
  try {
    dirents = await readdir(canonical, { withFileTypes: true })
  } catch {
    throw new FsBrowseError('directory-unreadable', `无法读取目录：${target}`)
  }

  const probed = await Promise.all(dirents.map(async (dirent) => candidateOf(canonical, dirent)))
  const candidates = probed
    .filter((candidate): candidate is Candidate => candidate !== null)
    // POSIX hidden convention: a dot prefix. Windows' hidden attribute is not
    // exposed by dirents, so it cannot be filtered here.
    .filter((candidate) => includeHidden || !candidate.name.startsWith('.'))
    .sort((left, right) => left.name.localeCompare(right.name))

  const truncated = candidates.length > limit
  const entries: FsBrowseEntry[] = candidates.slice(0, limit).map((candidate) => ({
    name: candidate.name,
    path: join(canonical, candidate.name),
    isDirectory: true,
    isSymlink: candidate.isSymlink,
  }))

  return {
    path: canonical,
    home,
    roots: await listRoots(platform),
    crumbs: ancestryCrumbs(canonical),
    entries,
    truncated,
  }
}

/**
 * Create one child directory under `input.path`.
 * @param input - fully qualified parent and the single segment to create.
 * @param platform - replaces `process.platform` for deterministic tests.
 * @returns the absolute path of the created directory.
 */
export async function createDirectory(
  input: CreateDirectoryInput,
  platform: NodeJS.Platform = process.platform,
): Promise<string> {
  const parent = typeof input.path === 'string' ? input.path.trim() : ''
  requireFullyQualified(parent, '父目录', platform)
  const name = typeof input.name === 'string' ? input.name : ''
  if (name.trim() === '' || name === '.' || name === '..' || name.includes('\0') || /[/\\]/.test(name)) {
    throw new FsBrowseError('invalid-name', `"${name}" 不是合法的单层目录名`)
  }
  const target = join(resolve(parent), name)
  try {
    // Non-recursive on purpose: the parent is the directory the browser shows,
    // so a missing parent is a real failure rather than a level to invent.
    await mkdir(target)
  } catch (error: unknown) {
    const code = typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code)
      : ''
    if (code === 'EEXIST') {
      throw new FsBrowseError('exists', `目录已存在：${name}`)
    }
    throw new FsBrowseError('create-failed', `无法创建目录：${name}`)
  }
  try {
    // Report the canonical spelling, so the path the page sends back is the one
    // a later listing reports (Windows short names, symlinked parents).
    return await realpath(target)
  } catch {
    return target
  }
}
