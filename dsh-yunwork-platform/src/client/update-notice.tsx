import { useCallback, useEffect, useState } from 'react'

export const DISMISSED_UPDATE_VERSION_KEY = 'yunwork:dismissed-update-version'

export interface DesktopUpdateSnapshot {
  readonly phase?: string
  readonly version?: string
  readonly notes?: string
  readonly disabled?: boolean
  readonly installable?: boolean
  readonly error?: string
  readonly downloadFailure?: string
  readonly received?: number
  readonly total?: number
}

export interface DesktopUpdateBridge {
  state?: () => Promise<{ readonly version?: string; readonly updates?: DesktopUpdateSnapshot }>
  onState?: (listener: (state: { readonly version?: string; readonly updates?: DesktopUpdateSnapshot }) => void) => () => void
  run?: (command: { readonly type: string }) => Promise<unknown>
}

export interface UpdateNoticeState {
  readonly hasUpdate: boolean
  readonly currentVersion?: string
  readonly latestVersion?: string
  readonly notes?: string
  readonly phase?: string
  readonly shouldShowToast: boolean
  readonly showModal: boolean
  readonly showPill: boolean
  readonly busy: boolean
  readonly progressPercent?: number
  readonly errorMessage?: string
}

const ACTIVE_PHASES = new Set(['available', 'checking', 'downloading', 'preparing', 'ready'])

export function formatUpdateErrorMessage (error?: string, downloadFailure?: string): string | undefined {
  if (!error && !downloadFailure) return undefined
  if (error === 'unsupported' || error === 'development') {
    return '当前安装包不支持应用内更新，请前往官网下载最新版本'
  }
  if (error === 'service') return '检查更新失败，请检查网络后重试'
  if (error === 'prepare') return '安装包校验失败，请重试'
  if (error === 'install') return '打开安装包失败，请前往下载目录手动安装'
  if (downloadFailure) return `下载更新失败（${downloadFailure}），请重试`
  return '下载更新失败，请检查网络后重试'
}

export function readDismissedUpdateVersion (storage: Pick<Storage, 'getItem'> | undefined = typeof localStorage !== 'undefined' ? localStorage : undefined): string | undefined {
  try {
    const value = storage?.getItem(DISMISSED_UPDATE_VERSION_KEY)?.trim()
    return value ? value : undefined
  } catch {
    return undefined
  }
}

export function writeDismissedUpdateVersion (version: string, storage: Pick<Storage, 'setItem'> | undefined = typeof localStorage !== 'undefined' ? localStorage : undefined): void {
  try {
    storage?.setItem(DISMISSED_UPDATE_VERSION_KEY, version)
  } catch {
    // Ignore storage quota or sandbox errors.
  }
}

export function deriveUpdateNoticeState (
  updates: DesktopUpdateSnapshot | undefined,
  dismissedVersion: string | undefined,
  actionError?: string,
  options?: { readonly currentVersion?: string; readonly forceModal?: boolean },
): UpdateNoticeState {
  const phase = updates?.phase
  const version = typeof updates?.version === 'string' && updates.version.trim() !== '' ? updates.version.trim() : undefined
  const notes = typeof updates?.notes === 'string' && updates.notes.trim() !== '' ? updates.notes.trim() : undefined
  const isError = phase === 'error'
  const hasUpdate = Boolean(
    updates
    && updates.disabled !== true
    && version !== undefined
    && (ACTIVE_PHASES.has(phase ?? '') || isError),
  )
  const errorMessage = actionError ?? (isError ? formatUpdateErrorMessage(updates?.error, updates?.downloadFailure) : undefined)
  const busy = phase === 'checking' || phase === 'downloading' || phase === 'preparing'
  const progressPercent = typeof updates?.total === 'number' && updates.total > 0
    ? Math.min(100, Math.max(0, Math.round(((updates.received ?? 0) / updates.total) * 100)))
    : undefined
  const isDismissed = version !== undefined && dismissedVersion === version
  const showModal = Boolean(
    (hasUpdate && (options?.forceModal === true || !isDismissed || busy || Boolean(errorMessage) || phase === 'ready'))
    || Boolean(actionError),
  )
  const showPill = Boolean(hasUpdate && !showModal)
  return {
    hasUpdate,
    ...(options?.currentVersion ? { currentVersion: options.currentVersion } : {}),
    ...(version === undefined ? {} : { latestVersion: version }),
    ...(notes === undefined ? {} : { notes }),
    ...(phase === undefined ? {} : { phase }),
    shouldShowToast: showModal,
    showModal,
    showPill,
    busy,
    ...(progressPercent === undefined ? {} : { progressPercent }),
    ...(errorMessage === undefined ? {} : { errorMessage }),
  }
}

export async function runDesktopUpdateTrigger (
  bridge: DesktopUpdateBridge | undefined,
  updates: DesktopUpdateSnapshot | undefined,
): Promise<{ readonly ok: boolean; readonly error?: string }> {
  if (!bridge?.run) {
    return { ok: false, error: '当前环境不支持应用内更新，请前往官网下载最新版本' }
  }
  if (updates?.installable === false && updates?.phase !== 'ready') {
    return { ok: false, error: '当前安装包不支持应用内更新，请前往官网下载最新版本' }
  }
  const type = updates?.phase === 'ready' ? 'install-update' : 'download-update'
  try {
    await bridge.run({ type })
    return { ok: true }
  } catch (err) {
    return { ok: false, error: err instanceof Error && err.message ? err.message : '触发更新失败，请重试' }
  }
}

export function getDesktopUpdateBridge (): DesktopUpdateBridge | undefined {
  return (globalThis as { desktopNext?: DesktopUpdateBridge }).desktopNext
}

export function useDesktopUpdateNotice (bridge: DesktopUpdateBridge | undefined = getDesktopUpdateBridge()): UpdateNoticeState & {
  readonly dismissToast: () => void
  readonly reopenModal: () => void
  readonly triggerUpdate: () => void
  readonly checkForUpdates: () => void
} {
  const [updates, setUpdates] = useState<DesktopUpdateSnapshot | undefined>(undefined)
  const [currentVersion, setCurrentVersion] = useState<string | undefined>(undefined)
  const [dismissedVersion, setDismissedVersion] = useState<string | undefined>(() => readDismissedUpdateVersion())
  const [forceModal, setForceModal] = useState(false)
  const [actionError, setActionError] = useState<string | undefined>(undefined)

  useEffect(() => {
    if (bridge === undefined) return
    let active = true
    void bridge.state?.().then((snapshot) => {
      if (!active) return
      if (snapshot?.version) setCurrentVersion(snapshot.version)
      if (snapshot?.updates !== undefined) setUpdates(snapshot.updates)
    }).catch(() => {})
    const unsubscribe = bridge.onState?.((snapshot) => {
      if (snapshot?.version) setCurrentVersion(snapshot.version)
      if (snapshot?.updates !== undefined) setUpdates(snapshot.updates)
    })
    return () => {
      active = false
      unsubscribe?.()
    }
  }, [bridge])

  const derived = deriveUpdateNoticeState(updates, dismissedVersion, actionError, { currentVersion, forceModal })

  const dismissToast = useCallback(() => {
    setActionError(undefined)
    setForceModal(false)
    if (derived.latestVersion === undefined) return
    writeDismissedUpdateVersion(derived.latestVersion)
    setDismissedVersion(derived.latestVersion)
  }, [derived.latestVersion])

  const reopenModal = useCallback(() => {
    setForceModal(true)
  }, [])

  const triggerUpdate = useCallback(() => {
    setActionError(undefined)
    setForceModal(true)
    void runDesktopUpdateTrigger(bridge, updates).then((res) => {
      if (!res.ok && res.error) setActionError(res.error)
    })
  }, [bridge, updates])

  const checkForUpdates = useCallback(() => {
    setActionError(undefined)
    if (derived.hasUpdate) {
      setForceModal(true)
      triggerUpdate()
      return
    }
    void bridge?.run?.({ type: 'check-updates' }).catch((err: unknown) => {
      setActionError(err instanceof Error && err.message ? err.message : '检查更新失败，请重试')
    })
  }, [bridge, derived.hasUpdate, triggerUpdate])

  return {
    ...derived,
    dismissToast,
    reopenModal,
    triggerUpdate,
    checkForUpdates,
  }
}
