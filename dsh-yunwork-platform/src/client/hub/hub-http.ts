import type { YunworkConnectorPhase, YunworkHubAttachment, YunworkResourceKind } from '../../shared.js'

export interface ComposerDockSnapshot {
  readonly open: boolean
  readonly revision: number
  readonly sessionId?: string
}

let dockSnapshot: ComposerDockSnapshot = { open: false, revision: 0 }
const dockListeners = new Set<(snap: ComposerDockSnapshot) => void>()
let composerTriggerEl: HTMLElement | null = null

export function setComposerTriggerElement (el: HTMLElement | null): void {
  composerTriggerEl = el
}

export function getComposerTriggerRect (): DOMRect | undefined {
  if (!composerTriggerEl || !composerTriggerEl.isConnected) return undefined
  return composerTriggerEl.getBoundingClientRect()
}

function publishDock (next: ComposerDockSnapshot): void {
  dockSnapshot = next
  for (const listener of dockListeners) listener(next)
}

export function getComposerDockSnapshot (): ComposerDockSnapshot {
  return dockSnapshot
}

export function subscribeComposerDock (listener: (snap: ComposerDockSnapshot) => void): () => void {
  dockListeners.add(listener)
  return () => { dockListeners.delete(listener) }
}

export function getActiveComposerSessionId (): string | undefined {
  return dockSnapshot.sessionId
}

let requestedHubTab: YunworkResourceKind | undefined
const hubTabListeners = new Set<(tab: YunworkResourceKind) => void>()

export function requestOpenHubTab (tab: YunworkResourceKind): void {
  requestedHubTab = tab
  for (const listener of hubTabListeners) listener(tab)
}

export function consumeRequestedHubTab (): YunworkResourceKind | undefined {
  const next = requestedHubTab
  requestedHubTab = undefined
  return next
}

export function subscribeRequestedHubTab (listener: (tab: YunworkResourceKind) => void): () => void {
  hubTabListeners.add(listener)
  return () => { hubTabListeners.delete(listener) }
}

export function reportComposerSession (sessionId: string | undefined): void {
  const normalized = sessionId?.trim() || undefined
  if (dockSnapshot.sessionId === normalized) return
  publishDock({ ...dockSnapshot, sessionId: normalized })
}

export function toggleComposerPicker (forceOpen?: boolean): void {
  const nextOpen = typeof forceOpen === 'boolean' ? forceOpen : !dockSnapshot.open
  publishDock({ ...dockSnapshot, open: nextOpen })
}

export function notifyComposerDockChanged (): void {
  publishDock({ ...dockSnapshot, revision: dockSnapshot.revision + 1 })
}

export function getComposerButtonPresentation (
  expert: YunworkHubAttachment | undefined,
  installedSkillsCount: number,
): { readonly label: string; readonly title: string } {
  const skillSuffix = installedSkillsCount > 0 ? ` · ${installedSkillsCount} 技能` : ''
  if (expert) {
    const kindLabel = expert.kind === 'team' ? '专家团' : '专家'
    return {
      label: `${expert.name}${skillSuffix}`,
      title: `当前${kindLabel}：${expert.name}${installedSkillsCount > 0 ? `（已启用 ${installedSkillsCount} 个技能）` : ''}`,
    }
  }
  if (installedSkillsCount > 0) {
    return {
      label: `专家${skillSuffix}`,
      title: `未选择专家，已启用 ${installedSkillsCount} 个技能`,
    }
  }
  return {
    label: '专家',
    title: '选择专家、专家团或查看已安装技能',
  }
}

export interface ConnectorStatusPresentation {
  readonly badgeLabel?: string
  readonly badgeVariant?: 'connected' | 'expired'
  readonly actionLabel: string
}

export function getConnectorStatusPresentation (
  status: YunworkConnectorPhase,
  busy = false,
): ConnectorStatusPresentation {
  if (status === 'connected') {
    return { badgeLabel: '已连接', badgeVariant: 'connected', actionLabel: '去试试' }
  }
  if (status === 'needs_restart') {
    return { badgeLabel: '待重启', badgeVariant: 'expired', actionLabel: '立即重启' }
  }
  if (status === 'authorizing') {
    return { actionLabel: '继续授权' }
  }
  if (status === 'expired') {
    return { badgeLabel: '授权已过期', badgeVariant: 'expired', actionLabel: busy ? '准备中…' : '重新连接' }
  }
  if (status === 'error') {
    return { badgeLabel: '连接失败', badgeVariant: 'expired', actionLabel: busy ? '准备中…' : '重试连接' }
  }
  return { actionLabel: busy || status === 'installing' ? '正在准备…' : '连接' }
}

export async function fetchHubJson<T> (url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init)
  const rawText = await res.text()
  let parsed: { result?: T; error?: { code?: string; detail?: string; message?: string } } | undefined
  if (rawText.trim().length > 0) {
    try {
      parsed = JSON.parse(rawText) as { result?: T; error?: { code?: string; detail?: string; message?: string } }
    } catch {
      throw new Error(`HTTP ${res.status}: ${rawText.trim().slice(0, 120) || res.statusText}`)
    }
  }
  if (!res.ok) {
    const errMsg = parsed?.error?.detail?.trim() || parsed?.error?.message?.trim()
    if (errMsg) throw new Error(errMsg)
    if (parsed?.error) throw new Error(`请求失败（${parsed.error.code || `HTTP ${res.status}`}）`)
    throw new Error(`HTTP ${res.status}: ${res.statusText || '请求失败'}`)
  }
  if (parsed?.result === undefined) {
    throw new Error('Empty response from host')
  }
  return parsed.result
}
