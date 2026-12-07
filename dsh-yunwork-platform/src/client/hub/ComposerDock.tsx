import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Button, IconAppsAddOutlineRegular, IconCloseOutlineRegular } from '@deepseek-ai/dsh-client-ui-primitives'
import {
  YUNWORK_ROUTES,
  type YunworkConnectorState,
  type YunworkConnectorsStatusResponse,
  type YunworkHubAttachmentsResponse,
  type YunworkResourceItem,
  type YunworkResourceKind,
  type YunworkResourcesResponse,
} from '../../shared.js'
import {
  fetchHubJson,
  getActiveComposerSessionId,
  getComposerButtonPresentation,
  getComposerDockSnapshot,
  getComposerTriggerRect,
  notifyComposerDockChanged,
  reportComposerSession,
  setComposerTriggerElement,
  subscribeComposerDock,
  toggleComposerPicker,
  type ComposerDockSnapshot,
} from './hub-http.js'

export {
  getActiveComposerSessionId,
  getComposerButtonPresentation,
  notifyComposerDockChanged,
  reportComposerSession,
  toggleComposerPicker,
}

type CascadeCategory = 'expert' | 'skill' | 'connector'

function SvgExpertIcon () {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="8" cy="5.2" r="2.6" />
      <path d="M3.2 13.4c.7-2.2 2.5-3.4 4.8-3.4s4.1 1.2 4.8 3.4" />
    </svg>
  )
}

function SvgTeamIcon () {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="6" cy="5.5" r="2.2" />
      <path d="M2.2 13c.5-1.8 1.9-2.8 3.8-2.8s3.3 1 3.8 2.8" />
      <circle cx="11.2" cy="6.2" r="1.7" />
      <path d="M10.8 10.4c1.4.2 2.5 1.1 3 2.6" />
    </svg>
  )
}

function SvgSkillIcon () {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M9.5 2.5 13.5 6.5 6 14H2v-4L9.5 2.5Z" />
      <path d="M7.8 4.2 11.8 8.2" />
    </svg>
  )
}

function SvgConnectorIcon () {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M6.5 9.5 9.5 6.5" />
      <path d="M8.5 4.8 10 3.3a2.1 2.1 0 0 1 3 3l-1.5 1.5" />
      <path d="M7.5 11.2 6 12.7a2.1 2.1 0 0 1-3-3l1.5-1.5" />
    </svg>
  )
}

function SvgSearchIcon () {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="7" cy="7" r="4.5" />
      <path d="m10.5 10.5 3 3" />
    </svg>
  )
}

function SvgSettingsIcon () {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="8" cy="8" r="2.2" />
      <path d="M8 1.8v1.4M8 12.8v1.4M1.8 8h1.4M12.8 8h1.4M3.6 3.6l1 1M11.4 11.4l1 1M12.4 3.6l-1 1M4.6 11.4l-1 1" />
    </svg>
  )
}

function SvgChevronRightIcon () {
  return (
    <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="m6 3.5 4.5 4.5L6 12.5" />
    </svg>
  )
}

function SvgCheckIcon () {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="m3.5 8.5 3 3 6-6.5" />
    </svg>
  )
}

function SvgCloseIcon () {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="m4 4 8 8M12 4l-8 8" />
    </svg>
  )
}

function ResourceRowIcon ({ icon, kind }: { readonly icon?: string; readonly kind: 'expert' | 'team' | 'skill' | 'connector' }) {
  const [imgFailed, setImgFailed] = useState(false)
  const hasUrl = Boolean(icon && /^https?:\/\//i.test(icon) && !imgFailed)
  return (
    <span className="yunCascadeIcon">
      {hasUrl ? (
        <img src={icon} alt="" onError={() => setImgFailed(true)} />
      ) : kind === 'team' ? (
        <SvgTeamIcon />
      ) : kind === 'skill' ? (
        <SvgSkillIcon />
      ) : kind === 'connector' ? (
        <SvgConnectorIcon />
      ) : (
        <SvgExpertIcon />
      )}
    </span>
  )
}

export function useComposerDockState (): ComposerDockSnapshot {
  const [snap, setSnap] = useState<ComposerDockSnapshot>(getComposerDockSnapshot())
  useEffect(() => {
    setSnap(getComposerDockSnapshot())
    return subscribeComposerDock(setSnap)
  }, [])
  return snap
}

export interface ComposerDockProps {
  readonly sessionId?: string
  readonly revision?: number
  readonly onReportSession?: (sessionId: string) => void
  readonly onTogglePicker?: () => void
  readonly onChanged?: () => void
}

export function ComposerExpertChip ({ sessionId, revision: propRevision, onReportSession, onTogglePicker, onChanged }: ComposerDockProps) {
  const dock = useComposerDockState()
  const triggerRef = useRef<HTMLDivElement | null>(null)
  const effectiveSessionId = sessionId ?? ''
  const effectiveRevision = (propRevision ?? 0) + dock.revision
  const [data, setData] = useState<YunworkHubAttachmentsResponse | undefined>()
  const [skillsCount, setSkillsCount] = useState(0)

  useEffect(() => {
    setComposerTriggerElement(triggerRef.current)
    return () => {
      if (triggerRef.current) setComposerTriggerElement(null)
    }
  }, [])

  useEffect(() => {
    reportComposerSession(sessionId)
    if (sessionId) onReportSession?.(sessionId)
  }, [onReportSession, sessionId])

  useEffect(() => {
    let cancelled = false
    fetchHubJson<YunworkResourcesResponse>(`${YUNWORK_ROUTES.resources}?installed=true&kind=skill`)
      .then(res => {
        if (!cancelled) setSkillsCount(res.items.length)
      })
      .catch(() => {})
    return () => { cancelled = true }
  }, [effectiveRevision])

  useEffect(() => {
    let cancelled = false
    fetchHubJson<YunworkHubAttachmentsResponse>(`${YUNWORK_ROUTES.hubAttachments}?sessionId=${encodeURIComponent(effectiveSessionId)}`)
      .then(result => {
        if (!cancelled) setData(result)
      })
      .catch(() => {})
    return () => { cancelled = true }
  }, [effectiveRevision, effectiveSessionId])

  const handleDetach = async () => {
    await fetch(YUNWORK_ROUTES.hubDetach, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ sessionId: effectiveSessionId }),
    }).catch(() => {})
    notifyComposerDockChanged()
    onChanged?.()
  }

  const pres = getComposerButtonPresentation(data?.expert, skillsCount)

  return (
    <div ref={triggerRef} className="yunComposerDock">
      <Button
        variant={data?.expert || skillsCount > 0 ? 'outline' : 'ghost'}
        size="sm"
        title={pres.title}
        icon={<IconAppsAddOutlineRegular size={14} />}
        onClick={() => {
          setComposerTriggerElement(triggerRef.current)
          toggleComposerPicker()
          onTogglePicker?.()
        }}
      >
        <span className="yunExpertBtnLabel">{pres.label}</span>
      </Button>
      {data?.expert && (
        <button
          type="button"
          className="yunExpertChipClose"
          title="恢复默认（取消选中）"
          aria-label="恢复默认"
          onClick={() => void handleDetach()}
        >
          <IconCloseOutlineRegular size={12} />
        </button>
      )}
    </div>
  )
}

export interface ComposerPickerOverlayProps {
  readonly open?: boolean
  readonly sessionId?: string
  readonly onClose?: () => void
  readonly onChanged?: () => void
  readonly onOpenHub?: (tab?: YunworkResourceKind) => void
}

const CATEGORY_META: ReadonlyArray<{
  readonly key: CascadeCategory
  readonly label: string
  readonly searchPlaceholder: string
  readonly manageLabel: string
}> = [
  { key: 'expert', label: '专家', searchPlaceholder: '搜索专家或专家团', manageLabel: '管理专家 · 前往能力中心' },
  { key: 'skill', label: '技能', searchPlaceholder: '搜索技能', manageLabel: '管理技能 · 前往能力中心' },
  { key: 'connector', label: '连接器', searchPlaceholder: '搜索连接器', manageLabel: '管理连接器 · 前往能力中心' },
]

export function ComposerPickerOverlay ({ open: propOpen, sessionId, onClose, onChanged, onOpenHub }: ComposerPickerOverlayProps) {
  const dock = useComposerDockState()
  const portalRef = useRef<HTMLDivElement | null>(null)
  const isOpen = propOpen ?? dock.open
  const effectiveSessionId = sessionId ?? dock.sessionId ?? ''
  const [activeCategory, setActiveCategory] = useState<CascadeCategory>('expert')
  const [search, setSearch] = useState('')
  const [items, setItems] = useState<readonly YunworkResourceItem[]>([])
  const [connectors, setConnectors] = useState<readonly YunworkConnectorState[]>([])
  const [activeExpertId, setActiveExpertId] = useState<string | undefined>()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | undefined>()
  const [notice, setNotice] = useState<string | undefined>()
  const [coords, setCoords] = useState<{ readonly left: number; readonly bottom: number; readonly maxHeight: number }>({
    left: 24,
    bottom: 96,
    maxHeight: 420,
  })

  const closePicker = useCallback(() => {
    toggleComposerPicker(false)
    onClose?.()
  }, [onClose])

  const updatePosition = useCallback(() => {
    if (typeof window === 'undefined') return
    const rect = getComposerTriggerRect()
    const totalWidth = 468
    if (!rect) {
      setCoords({
        left: 24,
        bottom: 96,
        maxHeight: Math.min(420, Math.max(220, window.innerHeight - 160)),
      })
      return
    }
    const left = Math.min(Math.max(12, rect.left), Math.max(12, window.innerWidth - totalWidth - 12))
    const bottom = Math.max(12, window.innerHeight - rect.top + 8)
    const maxHeight = Math.min(420, Math.max(220, rect.top - 24))
    setCoords({ left, bottom, maxHeight })
  }, [])

  useEffect(() => {
    if (!isOpen || typeof window === 'undefined') return
    updatePosition()
    const onResize = () => updatePosition()
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closePicker()
    }
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node | null
      if (!target) return
      if (portalRef.current?.contains(target)) return
      const triggerRect = getComposerTriggerRect()
      if (triggerRect) {
        const insideTrigger = e.clientX >= triggerRect.left && e.clientX <= triggerRect.right
          && e.clientY >= triggerRect.top && e.clientY <= triggerRect.bottom
        if (insideTrigger) return
      }
      closePicker()
    }
    window.addEventListener('resize', onResize)
    window.addEventListener('keydown', onKeyDown)
    document.addEventListener('mousedown', onPointerDown)
    return () => {
      window.removeEventListener('resize', onResize)
      window.removeEventListener('keydown', onKeyDown)
      document.removeEventListener('mousedown', onPointerDown)
    }
  }, [closePicker, isOpen, updatePosition])

  const loadInstalled = useCallback(async () => {
    setLoading(true)
    setError(undefined)
    try {
      const [installedRes, attachRes, connRes] = await Promise.all([
        fetchHubJson<YunworkResourcesResponse>(`${YUNWORK_ROUTES.resources}?installed=true`),
        fetchHubJson<YunworkHubAttachmentsResponse>(`${YUNWORK_ROUTES.hubAttachments}?sessionId=${encodeURIComponent(effectiveSessionId)}`).catch(() => undefined),
        fetchHubJson<YunworkConnectorsStatusResponse>(YUNWORK_ROUTES.connectorsStatus).catch(() => ({ items: [] })),
      ])
      setItems(installedRes.items)
      setActiveExpertId(attachRes?.expert?.id)
      setConnectors(connRes.items ?? [])
    } catch (err) {
      setItems([])
      setConnectors([])
      setError(err instanceof Error ? err.message : '加载已安装能力失败')
    } finally {
      setLoading(false)
    }
  }, [effectiveSessionId])

  useEffect(() => {
    if (isOpen) {
      setSearch('')
      void loadInstalled()
    }
  }, [isOpen, loadInstalled, dock.revision])

  const q = search.trim().toLowerCase()
  const { teams, experts, skills, filteredConnectors } = useMemo(() => {
    const matchText = (name: string, desc?: string) =>
      !q || name.toLowerCase().includes(q) || (desc?.toLowerCase().includes(q) ?? false)
    const allExperts = items.filter(i => (i.kind === 'expert' || i.kind === 'team') && matchText(i.name, i.summary || i.description))
    return {
      teams: allExperts.filter(i => i.kind === 'team'),
      experts: allExperts.filter(i => i.kind === 'expert'),
      skills: items.filter(i => i.kind === 'skill' && matchText(i.name, i.summary || i.description)),
      filteredConnectors: connectors.filter(c => matchText(c.name, c.description)),
    }
  }, [connectors, items, q])

  if (!isOpen || typeof document === 'undefined') return null

  const handleSelectExpert = async (item: YunworkResourceItem) => {
    setError(undefined)
    try {
      await fetchHubJson(YUNWORK_ROUTES.hubAttach, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ sessionId: effectiveSessionId, expertId: item.id }),
      })
      notifyComposerDockChanged()
      onChanged?.()
      closePicker()
    } catch (err) {
      setError(err instanceof Error ? err.message : '切换专家失败')
    }
  }

  const handleSelectSkill = async (item: YunworkResourceItem) => {
    const cmd = `/${item.id} `
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(cmd)
        setNotice(`已复制 ${cmd.trim()}，请在输入框粘贴使用`)
        setTimeout(() => { setNotice(undefined); closePicker() }, 700)
        return
      }
    } catch {
      // fall through to manual hint
    }
    setNotice(`请手动输入 ${cmd.trim()}`)
  }

  const handleSelectConnector = async (conn: YunworkConnectorState) => {
    if (conn.status === 'connected' && conn.samplePrompt) {
      try {
        if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(conn.samplePrompt)
          setNotice('已复制示例提示词，请在输入框粘贴使用')
          setTimeout(() => { setNotice(undefined); closePicker() }, 700)
          return
        }
      } catch {
        // fall through to open hub
      }
    }
    onOpenHub?.('connector')
    closePicker()
  }

  const handleDetach = async () => {
    await fetch(YUNWORK_ROUTES.hubDetach, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ sessionId: effectiveSessionId }),
    }).catch(() => {})
    notifyComposerDockChanged()
    onChanged?.()
    closePicker()
  }

  const activeMeta = CATEGORY_META.find(c => c.key === activeCategory) ?? CATEGORY_META[0]!

  const renderNavIcon = (key: CascadeCategory) => {
    if (key === 'skill') return <SvgSkillIcon />
    if (key === 'connector') return <SvgConnectorIcon />
    return <SvgExpertIcon />
  }

  return (
    <div
      ref={portalRef}
      className="yunCascadePortal"
      style={{ left: coords.left, bottom: coords.bottom }}
      role="dialog"
      aria-label="选择专家、技能与连接器"
    >
      <div className="yunCascadeLeftCard">
        {CATEGORY_META.map(cat => (
          <button
            key={cat.key}
            type="button"
            className={`yunCascadeNavItem${activeCategory === cat.key ? ' is-active' : ''}`}
            onMouseEnter={() => { setActiveCategory(cat.key); setSearch('') }}
            onClick={() => { setActiveCategory(cat.key); setSearch('') }}
          >
            <span className="yunCascadeNavLabel">
              {renderNavIcon(cat.key)}
              <span>{cat.label}</span>
            </span>
            <span className="yunCascadeNavArrow"><SvgChevronRightIcon /></span>
          </button>
        ))}
      </div>

      <div className="yunCascadeRightCard" style={{ maxHeight: coords.maxHeight }}>
        <div className="yunCascadeSearch">
          <span style={{ display: 'inline-flex', color: 'var(--dsw-alias-label-secondary)' }}>
            <SvgSearchIcon />
          </span>
          <input
            type="search"
            className="yunCascadeSearchInput"
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder={activeMeta.searchPlaceholder}
            aria-label={activeMeta.searchPlaceholder}
          />
          <button
            type="button"
            className="yunCascadeFooterBtn"
            aria-label="关闭"
            onClick={closePicker}
            style={{ display: 'inline-flex', alignItems: 'center', padding: 4 }}
          >
            <SvgCloseIcon />
          </button>
        </div>

        {error && <div className="yunPickerEmpty" style={{ color: 'var(--dsw-alias-state-error-primary)' }}>{error}</div>}
        {notice && <div className="yunPickerEmpty" style={{ color: 'var(--dsw-alias-state-success-primary, var(--dsw-alias-label-primary))', padding: '6px 10px' }}>{notice}</div>}

        <div className="yunCascadeList">
          {loading ? (
            <div className="yunPickerEmpty">加载中…</div>
          ) : activeCategory === 'expert' ? (
            teams.length === 0 && experts.length === 0 ? (
              <div className="yunPickerEmpty">暂无已安装专家或专家团</div>
            ) : (
              <>
                {teams.length > 0 && <div className="yunCascadeSectionLabel">专家团</div>}
                {teams.map(item => (
                  <button
                    key={`team:${item.id}`}
                    type="button"
                    className={`yunCascadeRow${item.id === activeExpertId ? ' is-selected' : ''}`}
                    onClick={() => void handleSelectExpert(item)}
                  >
                    <ResourceRowIcon icon={item.icon} kind="team" />
                    <span className="yunCascadeText">
                      <span className="yunCascadeTitle">{item.name}</span>
                      <span className="yunCascadeDesc">{item.summary || item.description || '多专家协作预设'}</span>
                    </span>
                    {item.id === activeExpertId && <span className="yunCascadeCheck"><SvgCheckIcon /></span>}
                  </button>
                ))}
                {experts.length > 0 && <div className="yunCascadeSectionLabel">专家</div>}
                {experts.map(item => (
                  <button
                    key={`expert:${item.id}`}
                    type="button"
                    className={`yunCascadeRow${item.id === activeExpertId ? ' is-selected' : ''}`}
                    onClick={() => void handleSelectExpert(item)}
                  >
                    <ResourceRowIcon icon={item.icon} kind="expert" />
                    <span className="yunCascadeText">
                      <span className="yunCascadeTitle">{item.name}</span>
                      <span className="yunCascadeDesc">{item.summary || item.description || '领域专家预设'}</span>
                    </span>
                    {item.id === activeExpertId && <span className="yunCascadeCheck"><SvgCheckIcon /></span>}
                  </button>
                ))}
              </>
            )
          ) : activeCategory === 'skill' ? (
            skills.length === 0 ? (
              <div className="yunPickerEmpty">暂无已安装技能</div>
            ) : (
              skills.map(item => (
                <button
                  key={`skill:${item.id}`}
                  type="button"
                  className="yunCascadeRow is-selected"
                  onClick={() => handleSelectSkill(item)}
                >
                  <ResourceRowIcon icon={item.icon} kind="skill" />
                  <span className="yunCascadeText">
                    <span className="yunCascadeTitle">{item.name}</span>
                    <span className="yunCascadeDesc">{item.summary || item.description || '本地已启用技能'}</span>
                  </span>
                  <span className="yunCascadeCheck"><SvgCheckIcon /></span>
                </button>
              ))
            )
          ) : filteredConnectors.length === 0 ? (
            <div className="yunPickerEmpty">暂无匹配连接器</div>
          ) : (
            filteredConnectors.map(conn => {
              const connected = conn.status === 'connected'
              return (
                <button
                  key={`conn:${conn.id}`}
                  type="button"
                  className={`yunCascadeRow${connected ? ' is-selected' : ''}`}
                  onClick={() => handleSelectConnector(conn)}
                >
                  <ResourceRowIcon kind="connector" />
                  <span className="yunCascadeText">
                    <span className="yunCascadeTitle">{conn.name}</span>
                    <span className="yunCascadeDesc">{conn.description}</span>
                  </span>
                  <span className="yunCascadeCheck">{connected ? <SvgCheckIcon /> : '未连接'}</span>
                </button>
              )
            })
          )}
        </div>

        <div className="yunCascadeFooter">
          <button
            type="button"
            className="yunCascadeFooterBtn"
            style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}
            onClick={() => {
              onOpenHub?.(activeCategory)
              closePicker()
            }}
          >
            <SvgSettingsIcon />
            <span>{activeMeta.manageLabel}</span>
          </button>
          {activeCategory === 'expert' && activeExpertId && (
            <button type="button" className="yunCascadeFooterBtn" onClick={() => void handleDetach()}>
              恢复默认
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
