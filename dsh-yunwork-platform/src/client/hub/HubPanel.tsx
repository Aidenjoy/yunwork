import { useCallback, useEffect, useRef, useState } from 'react'
import { Button, IconAppsAddOutlineRegular, IconCloseOutlineRegular, Pill, Tag } from '@deepseek-ai/dsh-client-ui-primitives'
import {
  YUNWORK_ROUTES,
  type YunworkResourceInstallResult,
  type YunworkResourceItem,
  type YunworkResourceKind,
  type YunworkResourcesResponse,
} from '../../shared.js'
import { fetchHubJson } from './hub-http.js'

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

export function HubPanelIcon () {
  return <IconAppsAddOutlineRegular size={16} />
}

export interface HubPanelProps {
  readonly getActiveSessionId?: () => string | undefined
  readonly onAttachmentChanged?: () => void
}

export function HubPanel ({ getActiveSessionId, onAttachmentChanged }: HubPanelProps) {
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
  const [refreshNonce, setRefreshNonce] = useState(0)
  const pendingRefreshRef = useRef(false)
  const requestSeqRef = useRef(0)
  const abortRef = useRef<AbortController | undefined>(undefined)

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
      params.set('limit', '24')
      params.set('offset', String(targetOffset))
      if (forceRefresh) params.set('refresh', '1')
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
  }, [category, kind, offset, q, recommended])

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
    } catch (err) {
      setNotice(err instanceof Error ? err.message : '卸载失败')
    } finally {
      setBusyId(undefined)
    }
  }

  const handleAttachCurrentSession = async (item: YunworkResourceItem) => {
    const sessionId = getActiveSessionId?.()
    if (!sessionId) {
      setNotice('请先打开或新建一个对话，再启用专家')
      return
    }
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
      setNotice(`已在当前对话启用「${item.name}」`)
      onAttachmentChanged?.()
    } catch (err) {
      setNotice(err instanceof Error ? err.message : '启用失败')
    } finally {
      setBusyId(undefined)
    }
  }

  const visibleItems = items.filter((item) => {
    if (viewScope === 'installed') return item.installed === true
    if (viewScope === 'cloud') return item.installed !== true
    return true
  })
  const categories = [...new Set(items.map(i => i.category).filter((c): c is string => typeof c === 'string' && c.length > 0))]

  return (
    <div className="yunHubPage">
      <header className="yunHubHeader">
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
            <Pill active={viewScope === 'all'} onClick={() => setViewScope('all')}>全部</Pill>
            <Pill active={viewScope === 'installed'} onClick={() => setViewScope('installed')}>已安装</Pill>
            <Pill active={viewScope === 'cloud'} onClick={() => setViewScope('cloud')}>云端</Pill>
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
        ) : loading && items.length === 0 ? (
          <div className="yunHubEmpty">正在加载…</div>
        ) : visibleItems.length === 0 ? (
          <div className="yunHubEmpty">暂无匹配资源</div>
        ) : (
          <>
            <div className="yunHubGrid">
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

                      {item.installed ? (
                        <Button variant="outline" size="sm" disabled={busyId === item.id} onClick={() => void handleUninstall(item)}>
                          {busyId === item.id ? '处理中…' : '卸载'}
                        </Button>
                      ) : (
                        <Button variant="primary" size="sm" disabled={busyId === item.id || !canInstall} onClick={() => void handleInstall(item)}>
                          {busyId === item.id ? '安装中…' : '安装'}
                        </Button>
                      )}
                    </div>
                  </article>
                )
              })}
            </div>
            {items.length < total && viewScope === 'all' && (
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
                  <pre className="yunHubPre">{JSON.stringify(selected.servers, null, 2)}</pre>
                </div>
              )}
              {selected.kind === 'team' && selected.teamInfo != null && (
                <div>
                  <h3 style={{ fontSize: 13, marginBottom: 8 }}>专家团成员</h3>
                  <pre className="yunHubPre">{JSON.stringify(selected.teamInfo, null, 2)}</pre>
                </div>
              )}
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
    </div>
  )
}
