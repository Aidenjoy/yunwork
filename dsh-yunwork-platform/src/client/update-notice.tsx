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
  command?: (command: { readonly type: string }) => Promise<unknown>
  run?: (command: { readonly type: string }) => Promise<unknown>
}

function hasBridgeCommand (bridge: DesktopUpdateBridge | undefined): boolean {
  return Boolean(bridge?.command || bridge?.run)
}

async function invokeBridgeCommand (
  bridge: DesktopUpdateBridge,
  cmd: { readonly type: string },
): Promise<unknown> {
  if (bridge.command) return await bridge.command(cmd)
  if (bridge.run) return await bridge.run(cmd)
  return undefined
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
  readonly statusText?: string
}

const ACTIVE_PHASES = new Set(['available', 'checking', 'downloading', 'preparing', 'ready'])

function isVersionNewer (candidate: string, current: string): boolean {
  const parse = (raw: string) => raw.trim().replace(/^v/i, '').split('-')[0]!.split('.').map(n => Number.parseInt(n, 10) || 0)
  const a = parse(candidate)
  const b = parse(current)
  const len = Math.max(a.length, b.length)
  for (let i = 0; i < len; i += 1) {
    const diff = (a[i] ?? 0) - (b[i] ?? 0)
    if (diff !== 0) return diff > 0
  }
  return false
}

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
  options?: { readonly currentVersion?: string; readonly forceModal?: boolean; readonly manualCheck?: boolean },
): UpdateNoticeState {
  const phase = updates?.phase
  const version = typeof updates?.version === 'string' && updates.version.trim() !== '' ? updates.version.trim() : undefined
  const notes = typeof updates?.notes === 'string' && updates.notes.trim() !== '' ? updates.notes.trim() : undefined
  const isError = phase === 'error'
  const isNewerThanCurrent = version !== undefined
    && (!options?.currentVersion || isVersionNewer(version, options.currentVersion))
  const hasUpdate = Boolean(
    updates
    && updates.disabled !== true
    && version !== undefined
    && isNewerThanCurrent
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
    || Boolean(actionError)
    || options?.manualCheck === true,
  )
  const showPill = Boolean(hasUpdate && !showModal)
  let statusText: string | undefined
  if (!hasUpdate) {
    if (updates?.disabled === true) {
      statusText = '当前为开发环境或未打包版本，未启用应用内自动更新'
    } else if (phase === 'checking') {
      statusText = '正在检查更新…'
    } else if (!errorMessage) {
      statusText = options?.currentVersion
        ? `当前已是最新版本（v${options.currentVersion}）`
        : '当前已是最新版本'
    }
  }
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
    ...(statusText === undefined ? {} : { statusText }),
  }
}

export async function runDesktopUpdateTrigger (
  bridge: DesktopUpdateBridge | undefined,
  updates: DesktopUpdateSnapshot | undefined,
): Promise<{ readonly ok: boolean; readonly error?: string }> {
  if (!bridge || !hasBridgeCommand(bridge)) {
    return { ok: false, error: '当前环境不支持应用内更新，请前往官网下载最新版本' }
  }
  if (updates?.installable === false && updates?.phase !== 'ready') {
    return { ok: false, error: '当前安装包不支持应用内更新，请前往官网下载最新版本' }
  }
  const type = updates?.phase === 'ready' ? 'install-update' : 'download-update'
  try {
    await invokeBridgeCommand(bridge, { type })
    return { ok: true }
  } catch (err) {
    return { ok: false, error: err instanceof Error && err.message ? err.message : '触发更新失败，请重试' }
  }
}

export function getDesktopUpdateBridge (): DesktopUpdateBridge | undefined {
  return (globalThis as { desktopNext?: DesktopUpdateBridge }).desktopNext
}

export function useDesktopUpdateNotice (
  bridge: DesktopUpdateBridge | undefined = getDesktopUpdateBridge(),
  preferredVersion?: string,
): UpdateNoticeState & {
  readonly dismissToast: () => void
  readonly reopenModal: () => void
  readonly triggerUpdate: () => void
  readonly checkForUpdates: () => void
} {
  const [updates, setUpdates] = useState<DesktopUpdateSnapshot | undefined>(undefined)
  const [currentVersion, setCurrentVersion] = useState<string | undefined>(undefined)
  const [dismissedVersion, setDismissedVersion] = useState<string | undefined>(() => readDismissedUpdateVersion())
  const [forceModal, setForceModal] = useState(false)
  const [manualCheck, setManualCheck] = useState(false)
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

  const effectiveVersion = preferredVersion?.trim() || currentVersion
  const derived = deriveUpdateNoticeState(updates, dismissedVersion, actionError, { currentVersion: effectiveVersion, forceModal, manualCheck })

  const refreshBridgeState = useCallback(async () => {
    if (!bridge?.state) return
    try {
      const snapshot = await bridge.state()
      if (snapshot?.version) setCurrentVersion(snapshot.version)
      if (snapshot?.updates !== undefined) setUpdates(snapshot.updates)
    } catch {
      // Ignore transient state refresh errors.
    }
  }, [bridge])

  useEffect(() => {
    if (!derived.busy || !bridge?.state || bridge.onState) return
    const timer = setInterval(() => {
      void refreshBridgeState()
    }, 1500)
    return () => clearInterval(timer)
  }, [bridge, derived.busy, refreshBridgeState])

  const dismissToast = useCallback(() => {
    setActionError(undefined)
    setForceModal(false)
    setManualCheck(false)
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
    void runDesktopUpdateTrigger(bridge, updates).then(async (res) => {
      if (!res.ok && res.error) setActionError(res.error)
      await refreshBridgeState()
    })
  }, [bridge, refreshBridgeState, updates])

  const checkForUpdates = useCallback(() => {
    setActionError(undefined)
    setManualCheck(true)
    setForceModal(true)
    if (!bridge || !hasBridgeCommand(bridge)) {
      setActionError('当前环境不支持应用内更新，请前往官网下载最新版本')
      return
    }
    if (derived.hasUpdate) {
      triggerUpdate()
      return
    }
    void invokeBridgeCommand(bridge, { type: 'check-updates' })
      .then(() => refreshBridgeState())
      .catch((err: unknown) => {
        setActionError(err instanceof Error && err.message ? err.message : '检查更新失败，请重试')
      })
  }, [bridge, derived.hasUpdate, refreshBridgeState, triggerUpdate])

  return {
    ...derived,
    dismissToast,
    reopenModal,
    triggerUpdate,
    checkForUpdates,
  }
}
