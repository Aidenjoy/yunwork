import { useCallback, useEffect, useRef, useState } from 'react'
import { Button, IconCloseOutlineRegular, Pill, Tag } from '@deepseek-ai/dsh-client-ui-primitives'
import {
  YUNWORK_ROUTES,
  type YunworkResourceInstallResult,
  type YunworkResourceItem,
  type YunworkResourceKind,
  type YunworkResourcesResponse,
} from '../../shared.js'
import { useHubStore, type HubViewStore } from './hub-store.js'
import { ResourceDetailModal } from './ResourceDetailModal.js'

const TABS: Array<{ key: 'all' | YunworkResourceKind; label: string }> = [
  { key: 'all', label: '全部' },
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

function hasValidConnectorUrl (item: YunworkResourceItem): boolean {
  if (item.kind !== 'connector') return true
  return (item.servers ?? []).some(s => typeof s.url === 'string' && /^https?:\/\//i.test(s.url.trim()))
}

export interface HubOverlayProps {
  readonly store: HubViewStore
}

export function HubOverlay ({ store }: HubOverlayProps) {
  const { open } = useHubStore(store)
  const [kind, setKind] = useState<'all' | YunworkResourceKind>('all')
  const [searchInput, setSearchInput] = useState('')
  const [q, setQ] = useState('')
  const [category, setCategory] = useState('')
  const [recommended, setRecommended] = useState(false)
  const [offset, setOffset] = useState(0)
  const [items, setItems] = useState<readonly YunworkResourceItem[]>([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | undefined>()
  const [installingId, setInstallingId] = useState<string | undefined>()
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
    }, 300)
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
      if (kind !== 'all') params.set('kind', kind)
      if (q) params.set('q', q)
      if (category) params.set('category', category)
      if (recommended) params.set('recommended', 'true')
      params.set('limit', '24')
      params.set('offset', String(targetOffset))
      if (forceRefresh) params.set('refresh', '1')
      const res = await fetch(`${YUNWORK_ROUTES.resources}?${params.toString()}`, { signal: controller.signal })
      const body = await res.json() as { result?: YunworkResourcesResponse; error?: { detail?: string } }
      if (seq !== requestSeqRef.current) return
      if (!res.ok || !body.result) {
        throw new Error(body.error?.detail ?? '加载能力广场失败')
      }
      setTotal(body.result.total)
      setItems(prev => (append ? [...prev, ...body.result!.items] : body.result!.items))
    } catch (err) {
      if (controller.signal.aborted || seq !== requestSeqRef.current) return
      setError(err instanceof Error ? err.message : '加载能力广场失败')
    } finally {
      if (seq === requestSeqRef.current) setLoading(false)
    }
  }, [category, kind, offset, q, recommended])

  useEffect(() => {
    if (!open) return
    const forceRefresh = pendingRefreshRef.current
    pendingRefreshRef.current = false
    void load(forceRefresh, offset > 0 && !forceRefresh, offset)
    return () => { abortRef.current?.abort() }
  }, [load, offset, open, refreshNonce])

  useEffect(() => {
    if (!open) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      if (selected) setSelected(undefined)
      else store.close()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [open, selected, store])

  const handleInstall = async (item: YunworkResourceItem) => {
    setInstallingId(item.id)
    setNotice(undefined)
    try {
      const res = await fetch(YUNWORK_ROUTES.resourceInstall, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(item),
      })
      const body = await res.json() as { result?: YunworkResourceInstallResult; error?: { detail?: string } }
      if (!res.ok || !body.result) {
        throw new Error(body.error?.detail ?? '接入失败')
      }
      if (body.result.action === 'open-external' && body.result.url) {
        window.open(body.result.url, '_blank', 'noopener,noreferrer')
        setNotice(`已在浏览器打开「${item.name}」`)
      } else {
        setNotice(`已接入「${item.name}」`)
        setItems(prev => prev.map(x => (x.id === item.id ? { ...x, installed: true } : x)))
        if (selected?.id === item.id) setSelected({ ...selected, installed: true })
      }
    } catch (err) {
      setNotice(err instanceof Error ? err.message : '接入失败')
    } finally {
      setInstallingId(undefined)
    }
  }

  if (!open) return null
  const categories = [...new Set(items.map(i => i.category).filter((c): c is string => typeof c === 'string' && c.length > 0))]

  return (
    <div className="yunHubOverlay" role="dialog" aria-modal="true" aria-label="专家·技能·连接器">
      <button className="yunHubMask" type="button" aria-label="关闭" onClick={() => store.close()} />
      <section className="yunHubPanel">
        <header className="yunHubHeader">
          <div>
            <h1>专家·技能·连接器</h1>
            <p>一键接入云大师生态专家预设、本地技能与 MCP 连接器</p>
          </div>
          <Button variant="ghost" size="sm" aria-label="关闭" icon={<IconCloseOutlineRegular />} onClick={() => store.close()} />
        </header>

        <div className="yunHubToolbar">
          <div className="yunHubTabsRow">
            <div className="yunHubTabs">
              {TABS.map(tab => (
                <Pill
                  key={tab.key}
                  active={kind === tab.key}
                  onClick={() => { setKind(tab.key); setOffset(0) }}
                >
                  {tab.label}
                </Pill>
              ))}
            </div>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <Pill active={recommended} onClick={() => { setRecommended(v => !v); setOffset(0) }}>
                仅看推荐
              </Pill>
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
          {notice && <div style={{ fontSize: 12, color: '#2D97D3' }}>{notice}</div>}
        </div>

        <div className="yunHubBody">
          {error ? (
            <div style={{ textAlign: 'center', padding: 40 }}>
              <p>{error}</p>
              <Button variant="outline" size="sm" onClick={() => void load(true, false)}>重试</Button>
            </div>
          ) : loading && items.length === 0 ? (
            <div style={{ textAlign: 'center', padding: 40 }}>正在加载…</div>
          ) : items.length === 0 ? (
            <div style={{ textAlign: 'center', padding: 40 }}>暂无匹配资源</div>
          ) : (
            <>
              <div className="yunHubGrid">
                {items.map(item => {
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
                            </div>
                          </div>
                        </div>
                        <p className="yunHubSummary">{item.summary || item.description || ''}</p>
                      </div>

                      <div className="yunHubCardFoot" onClick={e => e.stopPropagation()}>
                        {typeof item.address === 'string' && item.address ? (
                          <Button variant="ghost" size="sm" onClick={() => window.open(item.address, '_blank', 'noopener,noreferrer')}>
                            打开链接
                          </Button>
                        ) : <span />}
                        <Button
                          variant={item.installed ? 'outline' : 'primary'}
                          size="sm"
                          disabled={installingId === item.id || !canInstall}
                          onClick={() => void handleInstall(item)}
                        >
                          {installingId === item.id ? '接入中…' : item.installed ? '已安装' : '一键接入'}
                        </Button>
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
      </section>

      {selected && (
        <ResourceDetailModal
          item={selected}
          installing={installingId === selected.id}
          canInstall={hasValidConnectorUrl(selected)}
          onInstall={item => void handleInstall(item)}
          onClose={() => setSelected(undefined)}
        />
      )}
    </div>
  )
}
