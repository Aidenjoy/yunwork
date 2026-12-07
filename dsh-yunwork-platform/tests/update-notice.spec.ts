import { describe, expect, it, vi } from 'vitest'
import {
  DISMISSED_UPDATE_VERSION_KEY,
  deriveUpdateNoticeState,
  readDismissedUpdateVersion,
  runDesktopUpdateTrigger,
  writeDismissedUpdateVersion,
} from '../src/client/update-notice.tsx'

function memoryStorage (): Storage {
  const map = new Map<string, string>()
  return {
    get length () { return map.size },
    clear: () => map.clear(),
    getItem: (key: string) => map.get(key) ?? null,
    key: (index: number) => Array.from(map.keys())[index] ?? null,
    removeItem: (key: string) => { map.delete(key) },
    setItem: (key: string, value: string) => { map.set(key, value) },
  }
}

describe('update-notice', () => {
  it('shows centered modal on first detected update', () => {
    const state = deriveUpdateNoticeState({ phase: 'available', version: '2.1.2', notes: '修复若干问题' }, undefined, undefined, { currentVersion: '2.1.1' })
    expect(state).toEqual({
      hasUpdate: true,
      currentVersion: '2.1.1',
      latestVersion: '2.1.2',
      notes: '修复若干问题',
      phase: 'available',
      shouldShowToast: true,
      showModal: true,
      showPill: false,
      busy: false,
    })
  })

  it('switches to persistent pill when dismissed ("稍后提醒") and reopens via forceModal', () => {
    const storage = memoryStorage()
    writeDismissedUpdateVersion('2.1.2', storage)
    expect(readDismissedUpdateVersion(storage)).toBe('2.1.2')
    expect(storage.getItem(DISMISSED_UPDATE_VERSION_KEY)).toBe('2.1.2')

    const collapsed = deriveUpdateNoticeState(
      { phase: 'available', version: '2.1.2' },
      readDismissedUpdateVersion(storage),
    )
    expect(collapsed.hasUpdate).toBe(true)
    expect(collapsed.showModal).toBe(false)
    expect(collapsed.showPill).toBe(true)

    const reopened = deriveUpdateNoticeState(
      { phase: 'available', version: '2.1.2' },
      readDismissedUpdateVersion(storage),
      undefined,
      { forceModal: true },
    )
    expect(reopened.showModal).toBe(true)
    expect(reopened.showPill).toBe(false)

    const newerVersion = deriveUpdateNoticeState(
      { phase: 'available', version: '2.1.3' },
      readDismissedUpdateVersion(storage),
    )
    expect(newerVersion.showModal).toBe(true)
    expect(newerVersion.showPill).toBe(false)
  })

  it('hides update indicators when disabled or already current', () => {
    expect(deriveUpdateNoticeState({ phase: 'current', version: '2.1.2' }, undefined).hasUpdate).toBe(false)
    expect(deriveUpdateNoticeState({ phase: 'available', version: '2.1.2', disabled: true }, undefined).hasUpdate).toBe(false)
  })

  it('keeps modal visible with progress during downloading/preparing and triggers download/install', async () => {
    const downloading = deriveUpdateNoticeState({ phase: 'downloading', version: '2.1.2', received: 50, total: 100, installable: true }, '2.1.2')
    expect(downloading.showModal).toBe(true)
    expect(downloading.busy).toBe(true)
    expect(downloading.progressPercent).toBe(50)

    const run = vi.fn(async () => undefined)
    const dlRes = await runDesktopUpdateTrigger({ run }, { phase: 'available', version: '2.1.2', installable: true })
    expect(dlRes).toEqual({ ok: true })
    expect(run).toHaveBeenCalledWith({ type: 'download-update' })

    const instRes = await runDesktopUpdateTrigger({ run }, { phase: 'ready', version: '2.1.2', installable: true })
    expect(instRes).toEqual({ ok: true })
    expect(run).toHaveBeenCalledWith({ type: 'install-update' })
  })

  it('surfaces visible error feedback when bridge is missing, un-installable, or update fails', async () => {
    const noBridge = await runDesktopUpdateTrigger(undefined, { phase: 'available', version: '2.1.2' })
    expect(noBridge.ok).toBe(false)
    expect(noBridge.error).toContain('不支持应用内更新')

    const notInstallable = await runDesktopUpdateTrigger({ run: vi.fn() }, { phase: 'available', version: '2.1.2', installable: false })
    expect(notInstallable.ok).toBe(false)
    expect(notInstallable.error).toContain('不支持应用内更新')

    const failed = deriveUpdateNoticeState({ phase: 'error', version: '2.1.2', error: 'download', downloadFailure: 'network' }, '2.1.2')
    expect(failed.showModal).toBe(true)
    expect(failed.errorMessage).toContain('network')
  })

  it('shows modal feedback on manual check when disabled, checking, up-to-date, or error without version', () => {
    const disabled = deriveUpdateNoticeState({ disabled: true }, undefined, undefined, { manualCheck: true })
    expect(disabled.showModal).toBe(true)
    expect(disabled.statusText).toContain('开发环境')

    const checking = deriveUpdateNoticeState({ phase: 'checking' }, undefined, undefined, { manualCheck: true })
    expect(checking.showModal).toBe(true)
    expect(checking.busy).toBe(true)
    expect(checking.statusText).toBe('正在检查更新…')

    const upToDate = deriveUpdateNoticeState({ phase: 'up-to-date' }, undefined, undefined, { currentVersion: '2.1.2', manualCheck: true })
    expect(upToDate.showModal).toBe(true)
    expect(upToDate.statusText).toBe('当前已是最新版本（v2.1.2）')

    const errNoVersion = deriveUpdateNoticeState({ phase: 'error', error: 'service' }, undefined, undefined, { manualCheck: true })
    expect(errNoVersion.showModal).toBe(true)
    expect(errNoVersion.errorMessage).toContain('检查更新失败')
  })

  it('invokes DesktopBridge.command when run is absent', async () => {
    const command = vi.fn(async () => true)
    const dlRes = await runDesktopUpdateTrigger({ command }, { phase: 'available', version: '2.1.2', installable: true })
    expect(dlRes).toEqual({ ok: true })
    expect(command).toHaveBeenCalledWith({ type: 'download-update' })
  })

  it('treats same or older version as up-to-date rather than available update', () => {
    const same = deriveUpdateNoticeState({ phase: 'available', version: '2.1.2' }, undefined, undefined, { currentVersion: '2.1.2', manualCheck: true })
    expect(same.hasUpdate).toBe(false)
    expect(same.statusText).toBe('当前已是最新版本（v2.1.2）')

    const newer = deriveUpdateNoticeState({ phase: 'available', version: '2.1.3' }, undefined, undefined, { currentVersion: '2.1.2', manualCheck: true })
    expect(newer.hasUpdate).toBe(true)
  })
})
