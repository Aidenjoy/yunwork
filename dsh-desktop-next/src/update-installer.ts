/** Native installer handoff: Windows launches the NSIS installer, macOS opens the downloaded disk image. */
import { execFile, spawn } from 'node:child_process'
import { constants } from 'node:fs'
import { access } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { brand } from './brand.ts'
import { sameYunworkVersion } from './yunwork-updates.ts'

const execute = promisify(execFile)
/** The bundle identity an update must carry: the same one the build is signed with. */
export const NEXT_APP_ID = brand.appId

/** Check both bundle identity and embedded SemVer before validating the signature. */
export function assertNextMacBundle(identifier: string, manifest: unknown, version: string): void {
  if (identifier.trim() !== NEXT_APP_ID || !manifest || typeof manifest !== 'object'
    || (manifest as { name?: unknown }).name !== 'dsh-desktop-next' || !sameYunworkVersion(String((manifest as { version?: unknown }).version ?? ''), version)) {
    throw new Error('The downloaded application does not match this Next release')
  }
}

export function assertNextWindowsInstaller(info: { ProductName?: unknown; ProductVersion?: unknown }, version: string): void {
  if (info.ProductName !== brand.productName || !sameYunworkVersion(String(info.ProductVersion ?? ''), version)) throw new Error('The installer does not match this Next release')
}

export class NextUpdateInstaller {
  private prepared?: { path: string; version: string }
  private nativeReady = false
  constructor(private readonly options: {
    platform: string
    executable: string
    language?: () => string
    log(error: unknown): void
    openPath?: (path: string) => Promise<string>
    showItemInFolder?: (path: string) => void
  }) {}
  async prepare(path: string, version: string, directory: string, signal: AbortSignal): Promise<void> {
    this.prepared = undefined; this.nativeReady = false
    if (this.options.platform === 'win32') {
      const script = '$ErrorActionPreference="Stop"; (Get-Item -LiteralPath $env:DSH_UPDATE_INSTALLER).VersionInfo | Select-Object ProductName,ProductVersion | ConvertTo-Json -Compress'
      const info = await execute(join(process.env.SystemRoot ?? 'C:\\Windows', 'System32/WindowsPowerShell/v1.0/powershell.exe'),
        ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')],
        { signal, timeout: 30_000, windowsHide: true, env: { ...process.env, DSH_UPDATE_INSTALLER: path }, maxBuffer: 16_384 })
      assertNextWindowsInstaller(JSON.parse(info.stdout.replace(/^\uFEFF/, '')), version)
      this.prepared = { path, version }; return
    }
    if (this.options.platform !== 'darwin') throw new Error('Unsupported update platform')
    if (!path.toLowerCase().endsWith('.dmg')) throw new Error('Expected a .dmg update package')
    await access(path, constants.R_OK)
    this.prepared = { path, version }
  }
  /** Validate that the prepared installer is still readable before shutting down the app. */
  async stage(): Promise<void> {
    const prepared = this.prepared
    if (!prepared) throw new Error('No prepared Next update')
    if (this.options.platform === 'win32') {
      // The installer waits in the system temporary directory, which cleanup tools empty. Notice before quitting for it.
      await access(prepared.path, constants.R_OK)
      return
    }
    if (this.nativeReady) return
    await access(prepared.path, constants.R_OK)
    this.nativeReady = true
  }
  /** Called after the Host and windows have finished shutting down. */
  async launch(): Promise<void> {
    if (this.options.platform === 'darwin') {
      const prepared = this.prepared
      if (!this.nativeReady || !prepared?.path) throw new Error('No prepared update installer')
      if (this.options.openPath) {
        const err = await this.options.openPath(prepared.path)
        if (err) this.options.showItemInFolder?.(prepared.path)
      } else {
        await execute('/usr/bin/open', [prepared.path], { timeout: 30_000 })
      }
      return
    }
    if (this.options.platform !== 'win32' || !this.prepared) throw new Error('No prepared update installer')
    await new Promise<void>((resolve, reject) => {
      // The installer renames the installation, which Windows refuses while any process works in it. This application
      // usually does: its shortcuts start it there, and an elevating installer keeps the directory it started in.
      const child = spawn(this.prepared!.path, ['--updated', '--force-run'], { detached: true, stdio: 'ignore', shell: false, windowsHide: false, cwd: tmpdir() })
      child.once('error', reject)
      child.once('spawn', () => { child.off('error', reject); child.on('error', this.options.log); child.unref(); resolve() })
    })
  }
}
