import { useCallback, useEffect, useState } from 'react'

export const DISMISSED_UPDATE_VERSION_KEY = 'yunwork:dismissed-update-version'

export interface DesktopUpdateSnapshot {
  readonly phase?: string
  readonly version?: string
  readonly disabled?: boolean
  readonly installable?: boolean
}

export interface DesktopUpdateBridge {
  state?: () => Promise<{ readonly updates?: DesktopUpdateSnapshot }>
  onState?: (listener: (state: { readonly updates?: DesktopUpdateSnapshot }) => void) => () => void
  run?: (command: { readonly type: string }) => Promise<unknown>
}

export interface UpdateNoticeState {
  readonly hasUpdate: boolean
  readonly latestVersion?: string
  readonly phase?: string
  readonly shouldShowToast: boolean
}

export function readDismissedUpdateVersion(storage: Pick<Storage, 'getItem'> | undefined = typeof localStorage !== 'undefined' ? localStorage : undefined): string | undefined {
  try {
    const value = storage?.getItem(DISMISSED_UPDATE_VERSION_KEY)?.trim()
    return value ? value : undefined
  } catch {
    return undefined
  }
}

export function writeDismissedUpdateVersion(version: string, storage: Pick<Storage, 'setItem'> | undefined = typeof localStorage !== 'undefined' ? localStorage : undefined): void {
  try {
    storage?.setItem(DISMISSED_UPDATE_VERSION_KEY, version)
  } catch {
    // Ignore storage quota or sandbox errors.
  }
}

export function deriveUpdateNoticeState(
  updates: DesktopUpdateSnapshot | undefined,
  dismissedVersion: string | undefined,
): UpdateNoticeState {
  const hasUpdate = Boolean(
    updates
    && updates.disabled !== true
    && (updates.phase === 'available' || updates.phase === 'ready')
    && typeof updates.version === 'string'
    && updates.version.trim() !== '',
  )
  const latestVersion = hasUpdate ? updates?.version?.trim() : undefined
  const shouldShowToast = Boolean(hasUpdate && latestVersion !== undefined && dismissedVersion !== latestVersion)
  return {
    hasUpdate,
    ...(latestVersion === undefined ? {} : { latestVersion }),
    ...(updates?.phase === undefined ? {} : { phase: updates.phase }),
    shouldShowToast,
  }
}

export function getDesktopUpdateBridge(): DesktopUpdateBridge | undefined {
  return (globalThis as { desktopNext?: DesktopUpdateBridge }).desktopNext
}

export function useDesktopUpdateNotice(bridge: DesktopUpdateBridge | undefined = getDesktopUpdateBridge()): UpdateNoticeState & {
  readonly dismissToast: () => void
  readonly triggerUpdate: () => void
  readonly checkForUpdates: () => void
} {
  const [updates, setUpdates] = useState<DesktopUpdateSnapshot | undefined>(undefined)
  const [dismissedVersion, setDismissedVersion] = useState<string | undefined>(() => readDismissedUpdateVersion())

  useEffect(() => {
    if (bridge === undefined) return
    let active = true
    void bridge.state?.().then((snapshot) => {
      if (active && snapshot?.updates !== undefined) setUpdates(snapshot.updates)
    }).catch(() => {})
    const unsubscribe = bridge.onState?.((snapshot) => {
      if (snapshot?.updates !== undefined) setUpdates(snapshot.updates)
    })
    return () => {
      active = false
      unsubscribe?.()
    }
  }, [bridge])

  const derived = deriveUpdateNoticeState(updates, dismissedVersion)

  const dismissToast = useCallback(() => {
    if (derived.latestVersion === undefined) return
    writeDismissedUpdateVersion(derived.latestVersion)
    setDismissedVersion(derived.latestVersion)
  }, [derived.latestVersion])

  const triggerUpdate = useCallback(() => {
    const type = derived.phase === 'ready' ? 'install-update' : 'download-update'
    void bridge?.run?.({ type }).catch(() => {})
  }, [bridge, derived.phase])

  const checkForUpdates = useCallback(() => {
    if (derived.hasUpdate) {
      const type = derived.phase === 'ready' ? 'install-update' : 'download-update'
      void bridge?.run?.({ type }).catch(() => {})
      return
    }
    void bridge?.run?.({ type: 'check-updates' }).catch(() => {})
  }, [bridge, derived.hasUpdate, derived.phase])

  return {
    ...derived,
    dismissToast,
    triggerUpdate,
    checkForUpdates,
  }
}
