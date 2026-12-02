import { EventEmitter } from 'node:events'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { afterEach, expect, it, vi } from 'vitest'

const spawnMock = vi.fn()
const execFileMock = vi.fn()
vi.mock('node:child_process', () => {
  const fn = (...args: unknown[]) => execFileMock(...args)
  ;(fn as unknown as Record<symbol, unknown>)[promisify.custom] = (file: string, args: string[], opts: unknown) =>
    new Promise<{ stdout: string; stderr: string }>((resolve, reject) => {
      execFileMock(file, args, opts, (err: Error | null, stdout: string, stderr: string) => {
        if (err) reject(err)
        else resolve({ stdout, stderr })
      })
    })
  return {
    spawn: (...args: unknown[]) => spawnMock(...args),
    execFile: fn,
  }
})

import { assertNextMacBundle, assertNextWindowsInstaller, NextUpdateInstaller } from '../src/update-installer.ts'

const roots: string[] = []
afterEach(async () => {
  spawnMock.mockReset()
  execFileMock.mockReset()
  for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true })
})

function mockSpawnSuccess() {
  spawnMock.mockImplementation(() => {
    const child = new EventEmitter() as EventEmitter & { unref: ReturnType<typeof vi.fn> }
    child.unref = vi.fn()
    queueMicrotask(() => child.emit('spawn'))
    return child
  })
}

it('rejects Stable installers and an unexpected release even when the archive is valid', () => {
  expect(() => assertNextMacBundle('ai.deepseek.dsh.desktop.next', { name: 'dsh-desktop-next', version: '2.0.14-next' }, '2.0.14-next')).not.toThrow()
  expect(() => assertNextMacBundle('ai.deepseek.dsh.desktop', { name: 'dsh-desktop-next', version: '2.0.14-next' }, '2.0.14-next')).toThrow()
  expect(() => assertNextMacBundle('ai.deepseek.dsh.desktop.next', { name: 'dsh-desktop-next', version: '2.0.13-next' }, '2.0.14-next')).toThrow()
  expect(() => assertNextWindowsInstaller({ ProductName: 'DSH NEXT', ProductVersion: '2.0.14-next' }, '2.0.14-next')).not.toThrow()
  expect(() => assertNextWindowsInstaller({ ProductName: 'DSH Desktop', ProductVersion: '2.0.14-next' }, '2.0.14-next')).toThrow()
})

it('launches the Windows NSIS installer visibly without /S so progress is shown before auto-restarting', async () => {
  const root = await mkdtemp(join(tmpdir(), 'next-win-update-')); roots.push(root)
  const exe = join(root, 'DSH-NEXT-Setup-2.0.18-next.1.exe')
  await writeFile(exe, 'installer')
  execFileMock.mockImplementation((_file: string, _args: string[], _opts: unknown, callback: (err: Error | null, stdout: string, stderr: string) => void) => {
    callback(null, JSON.stringify({
      ProductName: 'DSH NEXT',
      ProductVersion: '2.0.18-next.1',
    }), '')
  })
  mockSpawnSuccess()
  const installer = new NextUpdateInstaller({
    platform: 'win32',
    executable: 'C:\\Users\\user\\AppData\\Local\\Programs\\DSH NEXT\\DSH NEXT.exe',
    log: vi.fn(),
  })
  await installer.prepare(exe, '2.0.18-next.1', root, new AbortController().signal)
  await installer.stage()
  await installer.launch()
  expect(spawnMock).toHaveBeenCalledOnce()
  expect(spawnMock).toHaveBeenCalledWith(
    exe,
    ['--updated', '--force-run'],
    // The installer renames the installation, so it must not inherit this application's working directory there.
    expect.objectContaining({ detached: true, stdio: 'ignore', windowsHide: false, cwd: tmpdir() }),
  )
})

it('notices a Windows installer removed from the temporary directory before the application quits for it', async () => {
  const root = await mkdtemp(join(tmpdir(), 'next-win-update-removed-')); roots.push(root)
  const exe = join(root, 'DSH-NEXT-Setup-2.0.18-next.1.exe')
  await writeFile(exe, 'installer')
  execFileMock.mockImplementation((_file: string, _args: string[], _opts: unknown, callback: (err: Error | null, stdout: string, stderr: string) => void) => {
    callback(null, JSON.stringify({ ProductName: 'DSH NEXT', ProductVersion: '2.0.18-next.1' }), '')
  })
  const installer = new NextUpdateInstaller({
    platform: 'win32',
    executable: 'C:\\Users\\user\\AppData\\Local\\Programs\\DSH NEXT\\DSH NEXT.exe',
    log: vi.fn(),
  })
  await installer.prepare(exe, '2.0.18-next.1', root, new AbortController().signal)
  await rm(exe)
  await expect(installer.stage()).rejects.toThrow()
  expect(spawnMock).not.toHaveBeenCalled()
})

it('opens the downloaded macOS disk image instead of replacing the installed application', async () => {
  const root = await mkdtemp(join(tmpdir(), 'next-mac-update-')); roots.push(root)
  const dmg = join(root, 'DSH-NEXT-2.0.18-next.1.dmg')
  await writeFile(dmg, 'dmg')
  const openPath = vi.fn(async () => '')
  const showItemInFolder = vi.fn()
  const installer = new NextUpdateInstaller({
    platform: 'darwin',
    executable: '/Applications/DSH NEXT.app/Contents/MacOS/DSH NEXT',
    openPath,
    showItemInFolder,
    log: vi.fn(),
  })
  await installer.prepare(dmg, '2.0.18-next.1', root, new AbortController().signal)
  await installer.stage()
  await installer.launch()

  expect(openPath).toHaveBeenCalledExactlyOnceWith(dmg)
  expect(showItemInFolder).not.toHaveBeenCalled()
  expect(spawnMock).not.toHaveBeenCalled()
  // Nothing is mounted, copied or signed off: the user drags the app out of the disk image.
  expect(execFileMock).not.toHaveBeenCalled()
})

it('reveals the macOS disk image in the file manager when the system cannot open it', async () => {
  const root = await mkdtemp(join(tmpdir(), 'next-mac-update-reveal-')); roots.push(root)
  const dmg = join(root, 'DSH-NEXT-2.0.18-next.1.dmg')
  await writeFile(dmg, 'dmg')
  const showItemInFolder = vi.fn()
  const installer = new NextUpdateInstaller({
    platform: 'darwin',
    executable: '/Applications/DSH NEXT.app/Contents/MacOS/DSH NEXT',
    openPath: async () => 'The application cannot be opened.',
    showItemInFolder,
    log: vi.fn(),
  })
  await installer.prepare(dmg, '2.0.18-next.1', root, new AbortController().signal)
  await installer.stage()
  await installer.launch()

  expect(showItemInFolder).toHaveBeenCalledExactlyOnceWith(dmg)
})

it('falls back to /usr/bin/open when the installer runs without Electron', async () => {
  const root = await mkdtemp(join(tmpdir(), 'next-mac-update-open-')); roots.push(root)
  const dmg = join(root, 'DSH-NEXT-2.0.18-next.1.dmg')
  await writeFile(dmg, 'dmg')
  execFileMock.mockImplementation((_file: string, _args: string[], _opts: unknown, callback: (err: Error | null, stdout: string, stderr: string) => void) => {
    callback(null, '', '')
  })
  const installer = new NextUpdateInstaller({
    platform: 'darwin',
    executable: '/Applications/DSH NEXT.app/Contents/MacOS/DSH NEXT',
    log: vi.fn(),
  })
  await installer.prepare(dmg, '2.0.18-next.1', root, new AbortController().signal)
  await installer.stage()
  await installer.launch()

  expect(execFileMock).toHaveBeenCalledTimes(1)
  expect(execFileMock.mock.calls[0]?.[0]).toBe('/usr/bin/open')
  expect(execFileMock.mock.calls[0]?.[1]).toEqual([dmg])
})

it('rejects a macOS update package that is not a disk image before quitting for it', async () => {
  const root = await mkdtemp(join(tmpdir(), 'next-mac-update-zip-')); roots.push(root)
  const archive = join(root, 'DSH-NEXT-2.0.18-next.1.zip')
  await writeFile(archive, 'zip')
  const installer = new NextUpdateInstaller({
    platform: 'darwin',
    executable: '/Applications/DSH NEXT.app/Contents/MacOS/DSH NEXT',
    log: vi.fn(),
  })
  await expect(installer.prepare(archive, '2.0.18-next.1', root, new AbortController().signal)).rejects.toThrow('Expected a .dmg update package')
  await expect(installer.stage()).rejects.toThrow('No prepared Next update')
})

