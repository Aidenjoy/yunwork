import { useCallback, useEffect, useRef, useState } from 'react'
import { Button, IconAppsAddOutlineRegular, IconCloseOutlineRegular, Pill, Tag } from '@deepseek-ai/dsh-client-ui-primitives'
import {
  sameResource,
  YUNWORK_ROUTES,
  type YunworkConnectorsStatusResponse,
  type YunworkConnectorState,
  type YunworkResourceInstallResult,
  type YunworkResourceItem,
  type YunworkResourceKind,
  type YunworkResourcesResponse,
} from '../../shared.js'
import {
  consumeRequestedHubTab,
  fetchHubJson,
  getConnectorStatusPresentation,
  notifyComposerDockChanged,
  subscribeRequestedHubTab,
} from './hub-http.js'
import { ConnectorAuthModal } from './ConnectorAuthModal.tsx'

const TABS: Array<{ key: YunworkResourceKind; label: string }> = [
  { key: 'expert', label: '专家' },
  { key: 'team', label: '专家团' },
  { key: 'skill', label: '技能' },
  { key: 'connector', label: '连接器' },
]

const KIND_LABELS: Record<YunworkResourceKind, string> = {
  expert: '专家',
  team: '专家团',
  skill: '技能',
  connector: '连接器',
}

type ViewScope = 'all' | 'installed' | 'cloud'

function hasValidConnectorUrl (item: YunworkResourceItem): boolean {
  if (item.kind !== 'connector') return true
  return (item.servers ?? []).some(s => typeof s.url === 'string' && /^https?:\/\//i.test(s.url.trim()))
}

interface NormalizedTeamMember {
  readonly name: string
  readonly role?: string
  readonly description?: string
}

function normalizeTeamMembers (teamInfo: unknown): NormalizedTeamMember[] {
  if (teamInfo == null) return []
  let rawList: unknown[] = []
  if (Array.isArray(teamInfo)) {
    rawList = teamInfo
  } else if (typeof teamInfo === 'object') {
    const obj = teamInfo as Record<string, unknown>
    const candidate = obj.members ?? obj.agents ?? obj.roles
    if (Array.isArray(candidate)) rawList = candidate
  }
  const out: NormalizedTeamMember[] = []
  for (let i = 0; i < rawList.length; i += 1) {
    const entry = rawList[i]
    if (typeof entry === 'string' && entry.trim()) {
      out.push({ name: entry.trim() })
    } else if (entry && typeof entry === 'object') {
      const rec = entry as Record<string, unknown>
      const name = typeof rec.name === 'string' && rec.name.trim()
        ? rec.name.trim()
        : typeof rec.id === 'string' && rec.id.trim()
          ? rec.id.trim()
          : `成员 #${i + 1}`
      const role = typeof rec.role === 'string' && rec.role.trim()
        ? rec.role.trim()
        : typeof rec.title === 'string' && rec.title.trim()
          ? rec.title.trim()
          : undefined
      const description = typeof rec.description === 'string' && rec.description.trim()
        ? rec.description.trim()
        : typeof rec.summary === 'string' && rec.summary.trim()
          ? rec.summary.trim()
          : undefined
      out.push({ name, role, description })
    }
  }
  return out
}

export function HubPanelIcon () {
  return <IconAppsAddOutlineRegular size={16} />
}

export interface HubPanelProps {
  readonly getActiveSessionId?: () => string | undefined
  readonly onAttachmentChanged?: () => void
  readonly onTryConnector?: (samplePrompt: string) => void
}

export function HubPanel ({ getActiveSessionId, onAttachmentChanged, onTryConnector }: HubPanelProps) {
  const [kind, setKind] = useState<YunworkResourceKind>('expert')
  const [viewScope, setViewScope] = useState<ViewScope>('all')
  const [searchInput, setSearchInput] = useState('')
  const [q, setQ] = useState('')
  const [category, setCategory] = useState('')
  const [recommended, setRecommended] = useState(false)
  const [offset, setOffset] = useState(0)
  const [items, setItems] = useState<readonly YunworkResourceItem[]>([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | undefined>()
  const [busyId, setBusyId] = useState<string | undefined>()
  const [notice, setNotice] = useState<string | undefined>()
  const [selected, setSelected] = useState<YunworkResourceItem | undefined>()
  const [connectors, setConnectors] = useState<readonly YunworkConnectorState[]>([])
  const [selectedConnector, setSelectedConnector] = useState<YunworkConnectorState | undefined>()
  const [authModalConnector, setAuthModalConnector] = useState<YunworkConnectorState | undefined>()
  const [copiedKey, setCopiedKey] = useState<string | undefined>()
  const [refreshNonce, setRefreshNonce] = useState(0)
  const pendingRefreshRef = useRef(false)
  const requestSeqRef = useRef(0)
  const abortRef = useRef<AbortController | undefined>(undefined)

  useEffect(() => {
    const initialTab = consumeRequestedHubTab()
    if (initialTab) setKind(initialTab)
    return subscribeRequestedHubTab((tab) => {
      setKind(tab)
      setSelected(undefined)
      setSelectedConnector(undefined)
    })
  }, [])

  useEffect(() => {
    const timer = setTimeout(() => {
      setQ(searchInput.trim().slice(0, 200))
      setOffset(0)
    }, 250)
    return () => clearTimeout(timer)
  }, [searchInput])

  const load = useCallback(async (forceRefresh = false, append = false, targetOffset = offset) => {
    abortRef.current?.abort()
    const controller = new AbortController()
    abortRef.current = controller
    const seq = ++requestSeqRef.current
    setLoading(true)
    setError(undefined)
    try {
      const params = new URLSearchParams()
      params.set('kind', kind)
      if (q) params.set('q', q)
      if (category) params.set('category', category)
      if (recommended) params.set('recommended', 'true')
      if (viewScope === 'installed') params.set('installed', 'true')
      if (viewScope === 'cloud') params.set('installed', 'false')
      params.set('limit', '24')
      params.set('offset', String(targetOffset))
      if (forceRefresh) params.set('refresh', '1')

      if (kind === 'connector') {
        const [resourcesOutcome, statusOutcome] = await Promise.allSettled([
          fetchHubJson<YunworkResourcesResponse>(`${YUNWORK_ROUTES.resources}?${params.toString()}`, { signal: controller.signal }),
          fetchHubJson<YunworkConnectorsStatusResponse>(YUNWORK_ROUTES.connectorsStatus, { signal: controller.signal }),
        ])
        if (seq !== requestSeqRef.current) return
        if (statusOutcome.status === 'fulfilled') {
          const nextConnectors = statusOutcome.value.items
          setConnectors(nextConnectors)
          setSelectedConnector(prev => (prev ? nextConnectors.find(c => c.id === prev.id) ?? prev : undefined))
        }
        if (resourcesOutcome.status === 'fulfilled') {
          setTotal(resourcesOutcome.value.total)
          setItems(prev => (append ? [...prev, ...resourcesOutcome.value.items] : resourcesOutcome.value.items))
        } else {
          setTotal(0)
          if (!append) setItems([])
          if (statusOutcome.status === 'rejected') {
            throw resourcesOutcome.reason
          }
        }
        return
      }

      const result = await fetchHubJson<YunworkResourcesResponse>(`${YUNWORK_ROUTES.resources}?${params.toString()}`, { signal: controller.signal })
      if (seq !== requestSeqRef.current) return
      setTotal(result.total)
      setItems(prev => (append ? [...prev, ...result.items] : result.items))
    } catch (err) {
      if (controller.signal.aborted || seq !== requestSeqRef.current) return
      setError(err instanceof Error ? err.message : '加载能力广场失败')
    } finally {
      if (seq === requestSeqRef.current) setLoading(false)
    }
  }, [category, kind, offset, q, recommended, viewScope])

  useEffect(() => {
    const forceRefresh = pendingRefreshRef.current
    pendingRefreshRef.current = false
    void load(forceRefresh, offset > 0 && !forceRefresh, offset)
    return () => { abortRef.current?.abort() }
  }, [load, offset, refreshNonce])

  useEffect(() => {
    if (!selected) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSelected(undefined)
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [selected])

  const handleInstall = async (item: YunworkResourceItem) => {
    setBusyId(item.id)
    setNotice(undefined)
    try {
      const result = await fetchHubJson<YunworkResourceInstallResult>(YUNWORK_ROUTES.resourceInstall, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(item),
      })
      if (result.action === 'open-external' && result.url) {
        window.open(result.url, '_blank', 'noopener,noreferrer')
        setNotice(`已在浏览器打开「${item.name}」`)
      } else {
        setNotice(`已安装「${item.name}」`)
        setItems(prev => prev.map(x => (x.id === item.id ? { ...x, installed: true } : x)))
        if (selected?.id === item.id) setSelected({ ...selected, installed: true })
        onAttachmentChanged?.()
        notifyComposerDockChanged()
      }
    } catch (err) {
      setNotice(err instanceof Error ? err.message : '接入失败')
    } finally {
      setBusyId(undefined)
    }
  }

  const handleUninstall = async (item: YunworkResourceItem) => {
    setBusyId(item.id)
    setNotice(undefined)
    try {
      await fetchHubJson<{ ok: true }>(YUNWORK_ROUTES.resourceUninstall, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ id: item.id, kind: item.kind }),
      })
      setNotice(`已卸载「${item.name}」`)
      setItems(prev => prev.map(x => (x.id === item.id ? { ...x, installed: false } : x)))
      if (selected?.id === item.id) setSelected({ ...selected, installed: false })
      onAttachmentChanged?.()
      notifyComposerDockChanged()
    } catch (err) {
      setNotice(err instanceof Error ? err.message : '卸载失败')
    } finally {
      setBusyId(undefined)
    }
  }

  const handleAttachCurrentSession = async (item: YunworkResourceItem) => {
    const sessionId = getActiveSessionId?.() ?? ''
    setBusyId(item.id)
    setNotice(undefined)
    try {
      if (!item.installed) {
        await handleInstall(item)
      }
      await fetchHubJson(YUNWORK_ROUTES.hubAttach, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ sessionId, expertId: item.id }),
      })
      setNotice(sessionId ? `已在当前对话启用「${item.name}」` : `已预选「${item.name}」，新建对话时自动生效`)
      onAttachmentChanged?.()
      notifyComposerDockChanged()
    } catch (err) {
      setNotice(err instanceof Error ? err.message : '启用失败')
    } finally {
      setBusyId(undefined)
    }
  }

  const updateConnectorItem = useCallback((next: YunworkConnectorState) => {
    setConnectors(prev => prev.map(x => (x.id === next.id ? next : x)))
    setSelectedConnector(prev => (prev?.id === next.id ? next : prev))
    setAuthModalConnector(prev => (prev?.id === next.id ? next : prev))
  }, [])

  const handleConnectorConnect = async (c: YunworkConnectorState) => {
    setBusyId(c.id)
    setNotice(undefined)
    updateConnectorItem({ ...c, status: 'installing', error: undefined })
    try {
      const next = await fetchHubJson<YunworkConnectorState>(YUNWORK_ROUTES.connectorConnect, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ id: c.id, name: c.name, description: c.description }),
      })
      updateConnectorItem(next)
      if ((next.status === 'authorizing' || next.status === 'needs_restart') && next.auth) {
        setAuthModalConnector(next)
      } else if (next.status === 'connected') {
        setNotice(`已连接「${c.name}」`)
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : '连接失败'
      updateConnectorItem({ ...c, status: 'error', error: msg })
    } finally {
      setBusyId(undefined)
    }
  }

  const handleConnectorVerify = async (c: YunworkConnectorState) => {
    setBusyId(c.id)
    setNotice(undefined)
    try {
      const next = await fetchHubJson<YunworkConnectorState>(YUNWORK_ROUTES.connectorVerify, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ id: c.id }),
      })
      updateConnectorItem(next)
      setNotice(next.status === 'connected' ? `「${c.name}」连接正常` : (next.error ?? `「${c.name}」尚未连接`))
    } catch (err) {
      setNotice(err instanceof Error ? err.message : '验证失败')
    } finally {
      setBusyId(undefined)
    }
  }

  const handleConnectorDisconnect = async (c: YunworkConnectorState) => {
    setBusyId(c.id)
    setNotice(undefined)
    try {
      const next = await fetchHubJson<YunworkConnectorState>(YUNWORK_ROUTES.connectorDisconnect, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ id: c.id }),
      })
      updateConnectorItem(next)
      setNotice(`已解绑「${c.name}」`)
    } catch (err) {
      setNotice(err instanceof Error ? err.message : '解绑失败')
    } finally {
      setBusyId(undefined)
    }
  }

  const visibleConnectors = kind === 'connector'
    ? connectors.filter((c, idx, arr) => {
        if (arr.findIndex(other => sameResource(other.id, c.id)) !== idx) return false
        if (viewScope === 'installed') return c.status === 'connected'
        if (viewScope === 'cloud') return c.status !== 'connected'
        if (!q) return true
        const needle = q.toLowerCase()
        return c.name.toLowerCase().includes(needle) || c.description.toLowerCase().includes(needle) || c.id.toLowerCase().includes(needle)
      })
    : []

  const visibleItems = items.filter((item, idx, arr) => {
    if (item.kind === 'connector' && arr.findIndex(other => other.kind === 'connector' && sameResource(other.id, item.id)) !== idx) {
      return false
    }
    if (viewScope === 'installed') return item.installed === true
    if (viewScope === 'cloud') return item.installed !== true
    return true
  })
  const categories = [...new Set(items.map(i => i.category).filter((c): c is string => typeof c === 'string' && c.length > 0))]

  return (
    <div className="yunHubPage">
      <header className="yunHubHeader" data-window-drag>
        <div>
          <h1>专家·技能·连接器</h1>
          <p>浏览并接入云大师生态专家预设、本地技能与 MCP 连接器</p>
        </div>
        <div className="yunHubHeaderActions">
          <Button
            variant="outline"
            size="sm"
            disabled={loading}
            onClick={() => {
              pendingRefreshRef.current = true
              setOffset(0)
              setRefreshNonce(n => n + 1)
            }}
          >
            刷新
          </Button>
        </div>
      </header>

      <div className="yunHubToolbar">
        <div className="yunHubTabsRow">
          <div className="yunHubTabs">
            {TABS.map(tab => (
              <Pill
                key={tab.key}
                active={kind === tab.key}
                onClick={() => { setKind(tab.key); setCategory(''); setOffset(0) }}
              >
                {tab.label}
              </Pill>
            ))}
          </div>
          <div className="yunHubTabs">
            <Pill active={viewScope === 'all'} onClick={() => { setViewScope('all'); setOffset(0) }}>全部</Pill>
            <Pill active={viewScope === 'installed'} onClick={() => { setViewScope('installed'); setOffset(0) }}>已安装</Pill>
            <Pill active={viewScope === 'cloud'} onClick={() => { setViewScope('cloud'); setOffset(0) }}>云端</Pill>
            <Pill active={recommended} onClick={() => { setRecommended(v => !v); setOffset(0) }}>仅看推荐</Pill>
          </div>
        </div>

        <div className="yunHubSearchRow">
          <input
            className="yunHubSearchInput"
            type="search"
            placeholder="搜索专家、技能或连接器…"
            maxLength={200}
            value={searchInput}
            onChange={e => setSearchInput(e.target.value)}
          />
          {categories.length > 0 && (
            <div className="yunHubTabs">
              <Pill active={category === ''} onClick={() => { setCategory(''); setOffset(0) }}>全部分类</Pill>
              {categories.map(cat => (
                <Pill key={cat} active={category === cat} onClick={() => { setCategory(cat); setOffset(0) }}>{cat}</Pill>
              ))}
            </div>
          )}
        </div>
        {notice && <div className="yunHubNotice">{notice}</div>}
      </div>

      <div className="yunHubBody">
        {error ? (
          <div className="yunHubEmpty">
            <p>{error}</p>
            <Button variant="outline" size="sm" onClick={() => {
              pendingRefreshRef.current = true
              setOffset(0)
              setRefreshNonce(n => n + 1)
            }}>重试</Button>
          </div>
        ) : loading && items.length === 0 && visibleConnectors.length === 0 ? (
          <div className="yunHubEmpty">正在加载…</div>
        ) : visibleItems.length === 0 && visibleConnectors.length === 0 ? (
          <div className="yunHubEmpty">暂无匹配资源</div>
        ) : (
          <>
            <div className="yunHubGrid">
              {visibleConnectors.map((c) => {
                const isConnected = c.status === 'connected'
                const isNeedsRestart = c.status === 'needs_restart'
                const isInstalling = c.status === 'installing' || busyId === c.id
                const isAuthorizing = c.status === 'authorizing'
                const pres = getConnectorStatusPresentation(c.status, isInstalling)
                return (
                  <article key={c.id} className="yunHubCard" onClick={() => setSelectedConnector(c)}>
                    <div>
                      <div className="yunHubCardHead">
                        <div className="yunHubIcon">{c.name.slice(0, 1)}</div>
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                            <strong style={{ fontSize: 14 }}>{c.name}</strong>
                            {pres.badgeLabel && pres.badgeVariant === 'connected' && (
                              <span className="yunConnectorStatusConnected">
                                <span className="yunConnectorDot" aria-hidden="true" />
                                {pres.badgeLabel}
                              </span>
                            )}
                            {pres.badgeLabel && pres.badgeVariant === 'expired' && (
                              <span className="yunConnectorStatusExpired">{pres.badgeLabel}</span>
                            )}
                          </div>
                          <div style={{ display: 'flex', gap: 4, marginTop: 4, flexWrap: 'wrap' }}>
                            <Tag>连接器</Tag>
                            {c.accountName && <Tag>{c.accountName}</Tag>}
                          </div>
                        </div>
                      </div>
                      <p className="yunHubSummary">
                        {isInstalling
                          ? '正在准备运行环境…'
                          : isNeedsRestart
                            ? (c.auth?.message || '插件已安装完成，重启应用后自动进入授权')
                            : isAuthorizing
                              ? '等待授权确认…'
                              : (c.error || c.description)}
                      </p>
                    </div>

                    <div className="yunHubCardFoot" onClick={e => e.stopPropagation()}>
                      <span />
                      {isConnected ? (
                        <Button
                          variant="primary"
                          size="sm"
                          onClick={() => onTryConnector?.(c.samplePrompt || `请使用 ${c.name} 帮我处理任务`)}
                        >
                          {pres.actionLabel}
                        </Button>
                      ) : isNeedsRestart ? (
                        <Button variant="primary" size="sm" onClick={() => setAuthModalConnector(c)}>
                          {pres.actionLabel}
                        </Button>
                      ) : isAuthorizing ? (
                        <Button variant="outline" size="sm" onClick={() => setAuthModalConnector(c)}>
                          {pres.actionLabel}
                        </Button>
                      ) : (
                        <Button variant="primary" size="sm" disabled={isInstalling} onClick={() => void handleConnectorConnect(c)}>
                          {pres.actionLabel}
                        </Button>
                      )}
                    </div>
                  </article>
                )
              })}
              {visibleItems.map(item => {
                const canInstall = hasValidConnectorUrl(item)
                return (
                  <article key={item.id} className="yunHubCard" onClick={() => setSelected(item)}>
                    <div>
                      <div className="yunHubCardHead">
                        <div className="yunHubIcon">
                          {typeof item.icon === 'string' && /^https?:\/\//i.test(item.icon)
                            ? <img src={item.icon} alt="" />
                            : item.name.slice(0, 1)}
                        </div>
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                            <strong style={{ fontSize: 14 }}>{item.name}</strong>
                            {item.recommended && <Tag>推荐</Tag>}
                          </div>
                          <div style={{ display: 'flex', gap: 4, marginTop: 4, flexWrap: 'wrap' }}>
                            <Tag>{KIND_LABELS[item.kind]}</Tag>
                            {typeof item.version === 'string' && item.version && <Tag>v{item.version}</Tag>}
                            {item.installed && <Tag>已安装</Tag>}
                          </div>
                        </div>
                      </div>
                      <p className="yunHubSummary">{item.summary || item.description || ''}</p>
                    </div>

                    <div className="yunHubCardFoot" onClick={e => e.stopPropagation()}>
                      {(item.kind === 'expert' || item.kind === 'team') ? (
                        <Button variant="ghost" size="sm" disabled={busyId === item.id} onClick={() => void handleAttachCurrentSession(item)}>
                          在当前会话启用
                        </Button>
                      ) : typeof item.address === 'string' && item.address ? (
                        <Button variant="ghost" size="sm" onClick={() => window.open(item.address, '_blank', 'noopener,noreferrer')}>
                          打开链接
                        </Button>
                      ) : <span />}

                      {item.requiresConfig ? (
                        <Tag>{item.configHint ? '需授权 / 需配置' : '需配置'}</Tag>
                      ) : null}
                      {item.installed ? (
                        <Button variant="outline" size="sm" disabled={busyId === item.id} onClick={() => void handleUninstall(item)}>
                          {busyId === item.id ? '处理中…' : '卸载'}
                        </Button>
                      ) : (
                        <Button
                          variant="primary"
                          size="sm"
                          disabled={busyId === item.id || !canInstall}
                          title={!canInstall ? (item.configHint || '该资源当前不可一键安装，请点击详情查看配置说明') : undefined}
                          onClick={() => void handleInstall(item)}
                        >
                          {busyId === item.id ? '安装中…' : item.requiresConfig ? '需配置' : '安装'}
                        </Button>
                      )}
                    </div>
                  </article>
                )
              })}
            </div>
            {items.length < total && (
              <div style={{ textAlign: 'center', marginTop: 18 }}>
                <Button variant="outline" size="sm" disabled={loading} onClick={() => setOffset(items.length)}>
                  {loading ? '加载中…' : `加载更多（${items.length}/${total}）`}
                </Button>
              </div>
            )}
          </>
        )}
      </div>

      {selected && (
        <div className="yunHubDrawerMask" onClick={() => setSelected(undefined)}>
          <aside className="yunHubDrawer" onClick={e => e.stopPropagation()}>
            <header className="yunHubDrawerHead">
              <div>
                <h2 style={{ margin: 0, fontSize: 18 }}>{selected.name}</h2>
                <div style={{ display: 'flex', gap: 6, marginTop: 6, flexWrap: 'wrap' }}>
                  <Tag>{KIND_LABELS[selected.kind]}</Tag>
                  {selected.category && <Tag>{selected.category}</Tag>}
                  {selected.version && <Tag>v{selected.version}</Tag>}
                  {selected.installed && <Tag>已安装</Tag>}
                </div>
              </div>
              <Button variant="ghost" size="sm" aria-label="关闭" icon={<IconCloseOutlineRegular />} onClick={() => setSelected(undefined)} />
            </header>

            <div className="yunHubDrawerBody">
              <p style={{ marginTop: 0, whiteSpace: 'pre-wrap', lineHeight: 1.6 }}>
                {selected.description || selected.summary || '暂无详细说明'}
              </p>
              {selected.kind === 'connector' && selected.servers && selected.servers.length > 0 && (
                <div>
                  <h3 style={{ fontSize: 13, marginBottom: 8 }}>MCP 服务配置</h3>
                  <div className="yunHubDetailList">
                    {selected.servers.map((srv, idx) => {
                      const srvName = typeof srv.name === 'string' && srv.name.trim() ? srv.name.trim() : `MCP 服务 #${idx + 1}`
                      const transport = typeof srv.transport === 'string' && srv.transport.trim() ? srv.transport.trim() : 'streamable-http'
                      const srvUrl = typeof srv.url === 'string' ? srv.url.trim() : ''
                      const copyId = `${selected.id}:srv:${idx}`
                      return (
                        <div key={copyId} className="yunHubDetailCard">
                          <div className="yunHubDetailCardHead">
                            <strong style={{ fontSize: 13 }}>{srvName}</strong>
                            <Tag>{transport}</Tag>
                          </div>
                          {srvUrl ? (
                            <div className="yunHubDetailUrlRow">
                              <code className="yunHubDetailUrl">{srvUrl}</code>
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => {
                                  void navigator.clipboard?.writeText(srvUrl).then(() => {
                                    setCopiedKey(copyId)
                                    setTimeout(() => setCopiedKey(prev => (prev === copyId ? undefined : prev)), 1500)
                                  }).catch(() => {})
                                }}
                              >
                                {copiedKey === copyId ? '已复制' : '复制地址'}
                              </Button>
                            </div>
                          ) : (
                            <div className="yunHubDetailMuted">未提供服务端点 URL，暂不支持直连</div>
                          )}
                        </div>
                      )
                    })}
                  </div>
                  <details className="yunHubRawDetails">
                    <summary>查看原始配置</summary>
                    <pre className="yunHubPre">{JSON.stringify(selected.servers, null, 2)}</pre>
                  </details>
                </div>
              )}
              {selected.kind === 'team' && selected.teamInfo != null && (() => {
                const members = normalizeTeamMembers(selected.teamInfo)
                return (
                  <div>
                    <h3 style={{ fontSize: 13, marginBottom: 8 }}>专家团成员</h3>
                    {members.length > 0 ? (
                      <div className="yunHubDetailList">
                        {members.map((m, idx) => (
                          <div key={`${selected.id}:member:${idx}`} className="yunHubDetailCard">
                            <div className="yunHubDetailCardHead">
                              <strong style={{ fontSize: 13 }}>{m.name}</strong>
                              {m.role && <Tag>{m.role}</Tag>}
                            </div>
                            {m.description && <p className="yunHubDetailMuted" style={{ margin: '6px 0 0' }}>{m.description}</p>}
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="yunHubDetailMuted">暂无结构化成员信息</div>
                    )}
                    <details className="yunHubRawDetails">
                      <summary>查看原始配置</summary>
                      <pre className="yunHubPre">{JSON.stringify(selected.teamInfo, null, 2)}</pre>
                    </details>
                  </div>
                )
              })()}
            </div>

            <footer className="yunHubDrawerFoot">
              {(selected.kind === 'expert' || selected.kind === 'team') && (
                <Button variant="outline" size="sm" disabled={busyId === selected.id} onClick={() => void handleAttachCurrentSession(selected)}>
                  在当前会话启用
                </Button>
              )}
              {selected.installed ? (
                <Button variant="outline" size="sm" disabled={busyId === selected.id} onClick={() => void handleUninstall(selected)}>
                  {busyId === selected.id ? '处理中…' : '卸载'}
                </Button>
              ) : (
                <Button variant="primary" size="sm" disabled={busyId === selected.id || !hasValidConnectorUrl(selected)} onClick={() => void handleInstall(selected)}>
                  {busyId === selected.id ? '安装中…' : '安装'}
                </Button>
              )}
            </footer>
          </aside>
        </div>
      )}

      {selectedConnector && (
        <div className="yunHubDrawerMask" onClick={() => setSelectedConnector(undefined)}>
          <aside className="yunHubDrawer" onClick={e => e.stopPropagation()}>
            <header className="yunHubDrawerHead">
              <div>
                <h2 style={{ margin: 0, fontSize: 18 }}>{selectedConnector.name}</h2>
                <div style={{ display: 'flex', gap: 6, marginTop: 6, flexWrap: 'wrap' }}>
                  <Tag>连接器</Tag>
                  <Tag>{selectedConnector.driver}</Tag>
                  {selectedConnector.status === 'connected' && <Tag>已连接</Tag>}
                  {selectedConnector.accountName && <Tag>{selectedConnector.accountName}</Tag>}
                </div>
              </div>
              <Button variant="ghost" size="sm" aria-label="关闭" icon={<IconCloseOutlineRegular />} onClick={() => setSelectedConnector(undefined)} />
            </header>

            <div className="yunHubDrawerBody">
              <p style={{ marginTop: 0, whiteSpace: 'pre-wrap', lineHeight: 1.6 }}>{selectedConnector.description}</p>
              {selectedConnector.error && <div className="yw-updateErrorBox" role="alert">{selectedConnector.error}</div>}
              {selectedConnector.samplePrompt && (
                <div className="yunHubDetailCard" style={{ marginTop: 12 }}>
                  <div className="yunHubDetailCardHead"><strong style={{ fontSize: 13 }}>引导示例词</strong></div>
                  <p className="yunHubDetailMuted" style={{ margin: '6px 0 0' }}>{selectedConnector.samplePrompt}</p>
                </div>
              )}
            </div>

            <footer className="yunHubDrawerFoot">
              {selectedConnector.status === 'connected' ? (
                <>
                  <Button variant="outline" size="sm" disabled={busyId === selectedConnector.id} onClick={() => void handleConnectorVerify(selectedConnector)}>
                    重新验证
                  </Button>
                  <Button variant="outline" size="sm" disabled={busyId === selectedConnector.id} onClick={() => void handleConnectorDisconnect(selectedConnector)}>
                    解绑
                  </Button>
                  <Button variant="primary" size="sm" onClick={() => onTryConnector?.(selectedConnector.samplePrompt || '')}>
                    去试试
                  </Button>
                </>
              ) : selectedConnector.status === 'needs_restart' ? (
                <Button variant="primary" size="sm" onClick={() => setAuthModalConnector(selectedConnector)}>
                  立即重启
                </Button>
              ) : (
                <Button variant="primary" size="sm" disabled={busyId === selectedConnector.id} onClick={() => void handleConnectorConnect(selectedConnector)}>
                  {selectedConnector.status === 'expired' ? '重新连接' : selectedConnector.status === 'error' ? '重试连接' : '连接'}
                </Button>
              )}
            </footer>
          </aside>
        </div>
      )}

      {authModalConnector && (
        <ConnectorAuthModal
          connector={authModalConnector}
          onClose={() => setAuthModalConnector(undefined)}
          onUpdated={updateConnectorItem}
        />
      )}
    </div>
  )
}
