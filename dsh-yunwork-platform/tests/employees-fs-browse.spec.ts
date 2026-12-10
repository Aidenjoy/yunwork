/**
 * The employee folder browser and the employee Workspace bootstrap.
 *
 * Both modules are the Host half of the recruitment wizard: the browser picks a
 * directory, and the picked directory becomes the Workspace every employee
 * session is filed under. The fences asserted here — fully qualified paths
 * only, single-segment names only, directories only — are what keeps a wire
 * value from reaching an unintended place on disk.
 *
 * The `platform` argument of the browse functions is a test seam used only for
 * the pure path-shape assertions; everything that touches the real filesystem
 * runs with `process.platform`, because the temporary directory it lists is a
 * real path of the machine running the suite.
 */
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { realpath } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  DEFAULT_ENTRY_LIMIT,
  FsBrowseError,
  createDirectory,
  fullyQualified,
  listDirectory,
  listRoots,
  resetDriveCache,
} from '../src/host/employees/fs-browse.js'
import {
  EMPLOYEE_WORKSPACE_TITLE,
  ensureEmployeeWorkspace,
  resetEmployeeWorkspaceCache,
  type WorkspaceRegistryLike,
} from '../src/host/employees/workspace.js'

const tempDirs: string[] = []

function makeTempDir(): string {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'yunwork-fs-browse-'))
  tempDirs.push(dir)
  return dir
}

/** Canonical spelling of a directory, as the module under test reports it. */
async function canonical(dir: string): Promise<string> {
  return await realpath(dir)
}

beforeEach(() => {
  resetDriveCache()
  resetEmployeeWorkspaceCache()
})

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()
    if (dir) rmSync(dir, { recursive: true, force: true })
  }
})

/** Collect the refusal a call is expected to throw, failing the test when it resolves instead. */
async function refusalOf(run: () => Promise<unknown>): Promise<FsBrowseError> {
  try {
    await run()
  } catch (error) {
    if (error instanceof FsBrowseError) return error
    throw error
  }
  throw new Error('expected the call to be refused')
}

describe('fullyQualified', () => {
  it('accepts POSIX absolute paths and refuses relative ones', () => {
    expect(fullyQualified('/', 'linux')).toBe(true)
    expect(fullyQualified('/home/alex/projects', 'linux')).toBe(true)
    expect(fullyQualified('projects', 'linux')).toBe(false)
    expect(fullyQualified('../projects', 'linux')).toBe(false)
  })

  it('requires a drive letter or a complete UNC prefix on win32', () => {
    expect(fullyQualified('C:\\Users\\alex', 'win32')).toBe(true)
    expect(fullyQualified('c:/Users/alex', 'win32')).toBe(true)
    expect(fullyQualified('\\\\server\\share\\folder', 'win32')).toBe(true)
    // Rooted but drive-less: resolves against the process's current drive.
    expect(fullyQualified('\\foo', 'win32')).toBe(false)
    expect(fullyQualified('/foo', 'win32')).toBe(false)
    expect(fullyQualified('\\\\server', 'win32')).toBe(false)
    expect(fullyQualified('folder\\sub', 'win32')).toBe(false)
  })
})

describe('listDirectory fences', () => {
  it('refuses relative paths, `..` traversal and NUL bytes', async () => {
    const traversal = await refusalOf(() => listDirectory({ path: '../../etc' }))
    expect(traversal.code).toBe('invalid-path')
    expect(traversal.status).toBe(400)

    const relative = await refusalOf(() => listDirectory({ path: 'documents' }))
    expect(relative.code).toBe('invalid-path')

    const nested = await refusalOf(() => listDirectory({ path: 'a/../../b' }))
    expect(nested.code).toBe('invalid-path')

    const nul = await refusalOf(() => listDirectory({ path: `${os.tmpdir()}\0/etc` }))
    expect(nul.code).toBe('invalid-path')
  })

  it('refuses a drive-less rooted path on win32', async () => {
    const refusal = await refusalOf(() => listDirectory({ path: '\\foo' }, 'win32'))
    expect(refusal.code).toBe('invalid-path')
  })

  it('refuses a POSIX-rooted path on win32 instead of resolving it against the current drive', async () => {
    // `/etc` passes `path.isAbsolute` on every platform, but on Windows it names
    // `<current drive>:\etc` — a location that depends on process state, which is
    // exactly what the fence exists to keep off the wire. Asserted at the
    // `listDirectory` boundary, not only on `fullyQualified`, because the fence
    // has to run before `resolve()` rewrites the spelling.
    for (const path of ['/etc', '/etc/passwd']) {
      const refusal = await refusalOf(() => listDirectory({ path }, 'win32'))
      expect(refusal.code).toBe('invalid-path')
      expect(refusal.status).toBe(400)
    }
  })

  it('refuses a file and a missing directory', async () => {
    const dir = makeTempDir()
    const file = path.join(dir, 'notes.txt')
    writeFileSync(file, 'hello')

    const notDirectory = await refusalOf(() => listDirectory({ path: file }))
    expect(notDirectory.code).toBe('not-a-directory')

    const missing = await refusalOf(() => listDirectory({ path: path.join(dir, 'absent') }))
    expect(missing.code).toBe('directory-unreadable')
  })
})

describe('listDirectory rows', () => {
  it('returns directories only, name-sorted, with breadcrumbs and roots', async () => {
    const dir = makeTempDir()
    mkdirSync(path.join(dir, 'charlie'))
    mkdirSync(path.join(dir, 'alpha'))
    mkdirSync(path.join(dir, 'bravo'))
    writeFileSync(path.join(dir, 'readme.md'), '# readme')
    const real = await canonical(dir)

    const listing = await listDirectory({ path: dir })

    expect(listing.path).toBe(real)
    expect(listing.entries.map((entry) => entry.name)).toEqual(['alpha', 'bravo', 'charlie'])
    expect(listing.entries.every((entry) => entry.isDirectory)).toBe(true)
    expect(listing.entries.every((entry) => entry.isSymlink === false)).toBe(true)
    expect(listing.entries[0]?.path).toBe(path.join(real, 'alpha'))
    expect(listing.truncated).toBe(false)
    expect(listing.home).toBe(os.homedir())
    expect(listing.roots).toEqual(await listRoots(process.platform))
    // The last crumb is the listed directory itself, the first is the filesystem root.
    expect(listing.crumbs[listing.crumbs.length - 1]?.path).toBe(real)
    expect(listing.crumbs[0]?.path).toBe(path.parse(real).root)
  })

  it('hides dot-prefixed directories unless asked for them', async () => {
    const dir = makeTempDir()
    mkdirSync(path.join(dir, '.cache'))
    mkdirSync(path.join(dir, 'src'))

    const hidden = await listDirectory({ path: dir })
    expect(hidden.entries.map((entry) => entry.name)).toEqual(['src'])

    const shown = await listDirectory({ path: dir, includeHidden: true })
    expect(shown.entries.map((entry) => entry.name)).toEqual(['.cache', 'src'])
  })

  it('flags a level cut by the limit and never returns more rows than asked', async () => {
    const dir = makeTempDir()
    mkdirSync(path.join(dir, 'a'))
    mkdirSync(path.join(dir, 'b'))
    mkdirSync(path.join(dir, 'c'))

    const cut = await listDirectory({ path: dir, limit: 2 })
    expect(cut.entries.map((entry) => entry.name)).toEqual(['a', 'b'])
    expect(cut.truncated).toBe(true)

    const whole = await listDirectory({ path: dir, limit: 3 })
    expect(whole.entries).toHaveLength(3)
    expect(whole.truncated).toBe(false)

    // A non-positive limit falls back to the default bound.
    const fallback = await listDirectory({ path: dir, limit: 0 })
    expect(fallback.entries).toHaveLength(3)
    expect(DEFAULT_ENTRY_LIMIT).toBe(1000)
  })

  it('follows a symlink to a directory and drops one that points at a file', async () => {
    const dir = makeTempDir()
    const target = makeTempDir()
    mkdirSync(path.join(target, 'inside'))
    const file = path.join(dir, 'plain.txt')
    writeFileSync(file, 'x')
    try {
      symlinkSync(path.join(target, 'inside'), path.join(dir, 'link-dir'), 'dir')
      symlinkSync(file, path.join(dir, 'link-file'), 'file')
      symlinkSync(path.join(dir, 'nowhere'), path.join(dir, 'link-broken'), 'dir')
    } catch {
      // Windows without the symlink privilege: nothing to assert.
      return
    }

    const listing = await listDirectory({ path: dir })
    const names = listing.entries.map((entry) => entry.name)
    expect(names).toContain('link-dir')
    expect(names).not.toContain('link-file')
    expect(names).not.toContain('link-broken')
    expect(listing.entries.find((entry) => entry.name === 'link-dir')?.isSymlink).toBe(true)
  })

  it('defaults to the home directory when no path is given', async () => {
    const listing = await listDirectory({ limit: 5 })
    expect(listing.path).toBe(await canonical(os.homedir()))
  })
})

describe('listRoots', () => {
  it('offers the POSIX root elsewhere and probes drive letters on win32', async () => {
    expect(await listRoots('linux')).toEqual([{ name: '/', path: '/' }])

    const winRoots = await listRoots('win32')
    expect(Array.isArray(winRoots)).toBe(true)
    for (const root of winRoots) {
      expect(root.path).toMatch(/^[A-Z]:\\$/)
      expect(root.name).toBe(root.path.slice(0, 2))
    }
  })

  it('serves a repeated win32 probe from the cache', async () => {
    const clock = { now: 1_000 }
    const first = await listRoots('win32', () => clock.now)
    // A second read inside the TTL must not re-probe: the clock moved, the answer did not.
    clock.now += 1
    const second = await listRoots('win32', () => clock.now)
    expect(second).toEqual(first)
  })
})

describe('createDirectory', () => {
  it('creates one level and refuses to reuse the name', async () => {
    const dir = makeTempDir()
    const created = await createDirectory({ path: dir, name: 'projects' })
    expect(created).toBe(path.join(await canonical(dir), 'projects'))
    expect(await canonical(created)).toBe(created)

    const duplicate = await refusalOf(() => createDirectory({ path: dir, name: 'projects' }))
    expect(duplicate.code).toBe('exists')
    expect(duplicate.status).toBe(409)
  })

  it('refuses names that are not a single path segment', async () => {
    const dir = makeTempDir()
    for (const name of ['', '   ', '.', '..', 'a/b', 'a\\b', `bad\0name`]) {
      const refusal = await refusalOf(() => createDirectory({ path: dir, name }))
      expect(refusal.code).toBe('invalid-name')
      expect(refusal.status).toBe(400)
    }
  })

  it('refuses a relative or drive-less parent', async () => {
    const relative = await refusalOf(() => createDirectory({ path: 'projects', name: 'x' }))
    expect(relative.code).toBe('invalid-path')

    const driveLess = await refusalOf(() => createDirectory({ path: '\\foo', name: 'x' }, 'win32'))
    expect(driveLess.code).toBe('invalid-path')
  })
})

describe('ensureEmployeeWorkspace', () => {
  /** A registry double that records what it was handed. */
  function makeRegistry(existing?: { readonly id: string }): WorkspaceRegistryLike & {
    readonly resolveByPath: ReturnType<typeof vi.fn>
    readonly create: ReturnType<typeof vi.fn>
  } {
    return {
      resolveByPath: vi.fn(async () => existing),
      create: vi.fn(async () => ({ id: 'ws-created' })),
    } as unknown as WorkspaceRegistryLike & {
      readonly resolveByPath: ReturnType<typeof vi.fn>
      readonly create: ReturnType<typeof vi.fn>
    }
  }

  it('creates the directory, canonicalizes it, and registers the realpath with the title', async () => {
    const parent = makeTempDir()
    const dir = path.join(parent, 'employees', 'workspace')
    const registry = makeRegistry()

    const id = await ensureEmployeeWorkspace({ workspaceRegistry: registry }, dir)

    expect(id).toBe('ws-created')
    expect(registry.resolveByPath).toHaveBeenCalledWith(await canonical(dir))
    expect(registry.create).toHaveBeenCalledWith(await canonical(dir), EMPLOYEE_WORKSPACE_TITLE)
    expect(EMPLOYEE_WORKSPACE_TITLE).toBe('数字员工')
  })

  it('reuses the Workspace already registered for the directory', async () => {
    const dir = makeTempDir()
    const registry = makeRegistry({ id: 'ws-existing' })

    const id = await ensureEmployeeWorkspace({ workspaceRegistry: registry }, dir, '自定义标题')

    expect(id).toBe('ws-existing')
    expect(registry.resolveByPath).toHaveBeenCalledWith(await canonical(dir))
    expect(registry.create).not.toHaveBeenCalled()
  })

  it('caches the resolved id so a second session skips the registry round trip', async () => {
    const dir = makeTempDir()
    const registry = makeRegistry({ id: 'ws-existing' })

    expect(await ensureEmployeeWorkspace({ workspaceRegistry: registry }, dir)).toBe('ws-existing')
    expect(await ensureEmployeeWorkspace({ workspaceRegistry: registry }, dir)).toBe('ws-existing')
    expect(registry.resolveByPath).toHaveBeenCalledTimes(1)
  })

  it('returns undefined instead of throwing when isolation is unavailable', async () => {
    const relative = makeRegistry()
    expect(await ensureEmployeeWorkspace({ workspaceRegistry: relative }, 'employees')).toBeUndefined()
    expect(relative.resolveByPath).not.toHaveBeenCalled()

    const empty = makeRegistry()
    expect(await ensureEmployeeWorkspace({ workspaceRegistry: empty }, '   ')).toBeUndefined()

    expect(await ensureEmployeeWorkspace(undefined, makeTempDir())).toBeUndefined()
    expect(await ensureEmployeeWorkspace({}, makeTempDir())).toBeUndefined()
  })

  it('swallows a registry failure so the employee can still run on cwd', async () => {
    const dir = makeTempDir()
    const registry: WorkspaceRegistryLike = {
      resolveByPath: vi.fn(async () => { throw new Error('registry offline') }),
      create: vi.fn(async () => ({ id: 'unused' })),
    }
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})

    expect(await ensureEmployeeWorkspace({ workspaceRegistry: registry }, dir)).toBeUndefined()
    expect(warn).toHaveBeenCalled()
    warn.mockRestore()
  })
})
