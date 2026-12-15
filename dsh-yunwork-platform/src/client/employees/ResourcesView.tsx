import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { SemanticIconBadge, type SemanticIconKind } from './RoleAvatar.js'
import {
  sameResource,
  type DigitalEmployeeProfile,
  type DigitalEmployeeTeam,
  type YunworkConnectorState,
  type YunworkPluginItem,
  type YunworkPluginsResponse,
  type YunworkResourceItem,
} from '../../shared.js'
import {
  connectConnector,
  disconnectConnector,
  fetchPlugins,
  fetchResources,
  installResource,
  togglePlugin,
  uninstallResource,
  verifyConnector,
} from './api.js'

type ResourceBoard = 'plugins' | 'skills' | 'connectors' | 'experts' | 'teams'

type PluginFilter = 'all' | 'enabled' | 'disabled'
type InstalledFilter = 'all' | 'installed' | 'uninstalled'

/** Cards rendered before the list offers "加载更多" instead of growing the page forever. */
const CARD_PAGE_SIZE = 24

interface ResourcesViewProps {
  readonly skills: readonly YunworkResourceItem[]
  readonly connectors: readonly YunworkConnectorState[]
  readonly experts: readonly YunworkResourceItem[]
  readonly installedTeams: readonly YunworkResourceItem[]
  readonly teams: readonly DigitalEmployeeTeam[]
  readonly employees: readonly DigitalEmployeeProfile[]
  readonly onInstallExpert: (expert: YunworkResourceItem) => Promise<void>
  readonly onNavigateTeams: (teamId?: string) => void
  readonly onBindResource: (
    kind: 'skill' | 'connector',
    resourceId: string,
    employeeIds: readonly string[],
  ) => Promise<void>
  readonly onRefresh: () => void
  readonly onToast: (message: string, kind?: 'info' | 'success' | 'error') => void
}

const BOARD_DEFS: readonly {
  readonly id: ResourceBoard
  readonly label: string
  readonly hint: string
  readonly icon: SemanticIconKind
}[] = [
  { id: 'plugins', label: '插件', hint: '宿主插件包与启停', icon: 'plugin' },
  { id: 'skills', label: 'Skills', hint: '技能安装与绑定', icon: 'skill' },
  { id: 'connectors', label: '连接器', hint: '授权、连通性与绑定', icon: 'connector' },
  { id: 'experts', label: '专家与专家团', hint: '一键入职为数字员工', icon: 'expert' },
  { id: 'teams', label: '团队 SOP', hint: '协作流程编排', icon: 'team' },
]

const ICON_BY_BOARD: Readonly<Record<ResourceBoard, SemanticIconKind>> = {
  plugins: 'plugin',
  skills: 'skill',
  connectors: 'connector',
  experts: 'expert',
  teams: 'team',
}

const INSTALLED_FILTERS: readonly { readonly id: InstalledFilter; readonly label: string }[] = [
  { id: 'all', label: '全部' },
  { id: 'installed', label: '已安装' },
  { id: 'uninstalled', label: '未安装' },
]

function matchesQuery(query: string, ...fields: readonly (string | undefined)[]): boolean {
  const needle = query.trim().toLowerCase()
  if (!needle) return true
  return fields.some((field) => (field ?? '').toLowerCase().includes(needle))
}

function SearchIcon() {
  return (
    <svg
      className="emp-res-search-icon"
      width="14"
      height="14"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <circle cx="7" cy="7" r="4.4" />
      <path d="M10.4 10.4 14 14" />
    </svg>
  )
}

export function ResourcesView({
  skills,
  connectors,
  experts,
  installedTeams,
  teams,
  employees,
  onInstallExpert,
  onNavigateTeams,
  onBindResource,
  onRefresh,
  onToast,
}: ResourcesViewProps) {
  const [board, setBoard] = useState<ResourceBoard>('skills')
  const [query, setQuery] = useState('')
  const [pluginFilter, setPluginFilter] = useState<PluginFilter>('all')
  const [installedFilter, setInstalledFilter] = useState<InstalledFilter>('all')
  const [busyId, setBusyId] = useState<string | null>(null)
  const [pluginState, setPluginState] = useState<YunworkPluginsResponse | null>(null)
  const [skillCatalog, setSkillCatalog] = useState<readonly YunworkResourceItem[]>(skills)
  const [skillTotal, setSkillTotal] = useState<number>(skills.length)
  const [loadingMoreSkills, setLoadingMoreSkills] = useState(false)
  const [skillLimit, setSkillLimit] = useState<number>(CARD_PAGE_SIZE)
  const [categoryFilter, setCategoryFilter] = useState<string>('all')
  const [bindSearch, setBindSearch] = useState('')
  const [binding, setBinding] = useState<{
    readonly kind: 'skill' | 'connector'
    readonly id: string
    readonly name: string
  } | null>(null)
  const [bindSelection, setBindSelection] = useState<readonly string[]>([])

  const loadPlugins = useCallback(async () => {
    try {
      setPluginState(await fetchPlugins())
    } catch (error) {
      setPluginState({
        items: [],
        available: false,
        note: error instanceof Error ? error.message : '读取插件列表失败',
      })
    }
  }, [])

  const loadSkills = useCallback(async (append = false, offset = 0) => {
    if (append) setLoadingMoreSkills(true)
    try {
      const response = await fetchResources({ kind: 'skill', limit: 100, offset })
      setSkillTotal(response.total)
      setSkillCatalog((prev) => (append ? [...prev, ...response.items] : response.items))
    } catch {
      // A deployment without a resources gateway still shows what is installed locally.
      if (!append) {
        setSkillCatalog(skills)
        setSkillTotal(skills.length)
      }
    } finally {
      if (append) setLoadingMoreSkills(false)
    }
  }, [skills])

  useEffect(() => {
    void loadPlugins()
  }, [loadPlugins])

  useEffect(() => {
    void loadSkills()
  }, [loadSkills])

  const filteredPlugins = useMemo(() => {
    const items = pluginState?.items ?? []
    return items.filter((item) => {
      if (pluginFilter === 'enabled' && !item.enabled) return false
      if (pluginFilter === 'disabled' && item.enabled) return false
      return matchesQuery(query, item.name, item.id, item.description, item.source)
    })
  }, [pluginState, pluginFilter, query])

  const filteredSkills = useMemo(() => {
    const byQuery = skillCatalog.filter((item) =>
      matchesQuery(query, item.name, item.id, item.description, item.summary),
    )
    if (installedFilter === 'installed') return byQuery.filter((item) => item.installed)
    if (installedFilter === 'uninstalled') return byQuery.filter((item) => !item.installed)
    return byQuery
  }, [skillCatalog, query, installedFilter])

  const filteredConnectors = useMemo(
    () => connectors.filter((item) => matchesQuery(query, item.name, item.id, item.description)),
    [connectors, query],
  )

  const filteredExperts = useMemo(
    () =>
      [...experts, ...installedTeams].filter((item) =>
        matchesQuery(query, item.name, item.id, item.description, item.summary),
      ),
    [experts, installedTeams, query],
  )

  const filteredTeams = useMemo(
    () => teams.filter((item) => matchesQuery(query, item.name, item.description)),
    [teams, query],
  )

  const counts: Record<ResourceBoard, number> = {
    plugins: pluginState?.items.length ?? 0,
    skills: skillCatalog.length,
    connectors: connectors.length,
    experts: experts.length + installedTeams.length,
    teams: teams.length,
  }

  const runBusy = async (key: string, action: () => Promise<void>) => {
    setBusyId(key)
    try {
      await action()
    } catch (error) {
      onToast(error instanceof Error ? error.message : '操作失败', 'error')
    } finally {
      setBusyId(null)
    }
  }

  const handleTogglePlugin = (item: YunworkPluginItem) =>
    runBusy(`plugin-${item.id}`, async () => {
      const next = await togglePlugin({ kind: 'bundle', id: item.id, enabled: !item.enabled })
      setPluginState(next)
      onToast(`${item.name} 已${item.enabled ? '停用' : '启用'}`, 'success')
    })

  const handleInstallSkill = (item: YunworkResourceItem) =>
    runBusy(`skill-${item.id}`, async () => {
      const result = await installResource(item)
      if (result.action === 'open-external' && result.url) {
        window.open(result.url, '_blank', 'noopener,noreferrer')
        onToast(`已在浏览器打开 ${item.name} 的配置页`, 'info')
      } else {
        onToast(`${item.name} 已安装`, 'success')
      }
      await loadSkills()
      onRefresh()
    })

  const handleUninstallSkill = (item: YunworkResourceItem) =>
    runBusy(`skill-${item.id}`, async () => {
      await uninstallResource({ id: item.id, kind: 'skill' })
      onToast(`${item.name} 已卸载`, 'info')
      await loadSkills()
      onRefresh()
    })

  const handleConnect = (connector: YunworkConnectorState) =>
    runBusy(`conn-${connector.id}`, async () => {
      const next = await connectConnector(connector.id)
      onToast(
        next.status === 'connected' ? `${connector.name} 已连接` : `${connector.name}：${next.auth?.message ?? next.status}`,
        next.status === 'connected' ? 'success' : 'info',
      )
      onRefresh()
    })

  const handleDisconnect = (connector: YunworkConnectorState) =>
    runBusy(`conn-${connector.id}`, async () => {
      await disconnectConnector(connector.id)
      onToast(`${connector.name} 已断开`, 'info')
      onRefresh()
    })

  const handleVerify = (connector: YunworkConnectorState) =>
    runBusy(`conn-${connector.id}`, async () => {
      const next = await verifyConnector(connector.id)
      onToast(
        next.status === 'connected' ? `${connector.name} 连通正常` : `${connector.name}：${next.error ?? next.status}`,
        next.status === 'connected' ? 'success' : 'error',
      )
      onRefresh()
    })

  const openBinding = (kind: 'skill' | 'connector', item: { id: string; name: string }) => {
    setBinding({ kind, id: item.id, name: item.name })
    setBindSelection([])
  }

  const confirmBinding = async () => {
    if (!binding || bindSelection.length === 0) return
    await runBusy(`bind-${binding.id}`, async () => {
      await onBindResource(binding.kind, binding.id, bindSelection)
      onToast(`已绑定到 ${bindSelection.length} 位数字员工`, 'success')
      setBinding(null)
      setBindSelection([])
    })
  }

  const skillsInCategory = useMemo(() => {
    if (categoryFilter === 'all') return filteredSkills
    return filteredSkills.filter((item) => (item.category || '未分类') === categoryFilter)
  }, [filteredSkills, categoryFilter])

  const visibleSkills = skillsInCategory.slice(0, skillLimit)
  const skillTotalForBoard =
    categoryFilter === 'all' && installedFilter === 'all'
      ? Math.max(skillTotal, skillsInCategory.length)
      : skillsInCategory.length

  const loadMoreSkills = async () => {
    if (skillLimit < skillsInCategory.length) {
      setSkillLimit((prev) => prev + CARD_PAGE_SIZE)
      return
    }
    if (categoryFilter === 'all' && skillCatalog.length < skillTotal) {
      setLoadingMoreSkills(true)
      try {
        await loadSkills(true, skillCatalog.length)
        setSkillLimit((prev) => prev + CARD_PAGE_SIZE)
      } finally {
        setLoadingMoreSkills(false)
      }
      return
    }
    setSkillLimit((prev) => prev + CARD_PAGE_SIZE)
  }

  const resetSkillPaging = () => {
    setSkillLimit(CARD_PAGE_SIZE)
  }

  const searchRow = (placeholderText: string) => (
    <div className="emp-sec-tool-toolbar">
      <div className="emp-res-search">
        <span className="emp-res-search-box">
          <SearchIcon />
          <input
            className="emp-res-search-input"
            placeholder={placeholderText}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value)
              resetSkillPaging()
            }}
          />
        </span>
        {board === 'skills' && (
          <div className="emp-seg">
            {INSTALLED_FILTERS.map((option) => (
              <button
                key={option.id}
                type="button"
                className={`emp-seg-btn ${installedFilter === option.id ? 'active' : ''}`}
                onClick={() => {
                  setInstalledFilter(option.id)
                  resetSkillPaging()
                }}
              >
                {option.label}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  )

  return (
    <div className="emp-container emp-res-page">
      <div className="emp-page-header">
        <div>
          <h1 className="emp-page-title">能力与资源</h1>
          <p className="emp-page-sub">
            插件、技能、连接器、专家与团队 SOP 统一管理；装好即可绑定到具体数字员工。
          </p>
        </div>
      </div>

      <div className="emp-res-seg-nav" role="tablist" aria-label="能力与资源分类">
        {BOARD_DEFS.map((def) => (
          <button
            key={def.id}
            type="button"
            role="tab"
            aria-selected={board === def.id}
            title={def.hint}
            className={`emp-res-seg-item ${board === def.id ? 'active' : ''}`}
            onClick={() => {
              setBoard(def.id)
              setCategoryFilter('all')
              resetSkillPaging()
            }}
          >
            <SemanticIconBadge kind={def.icon} size="sm" />
            <span className="emp-res-seg-label">{def.label}</span>
            <span className="emp-res-seg-count">{counts[def.id]}</span>
          </button>
        ))}
      </div>

      {board === 'plugins' && (
        <div className="emp-list">
          {searchRow('搜索插件名称或来源…')}
          <div className="emp-seg">
            {([
              { id: 'all', label: '全部' },
              { id: 'enabled', label: '已启用' },
              { id: 'disabled', label: '已停用' },
            ] as const).map((option) => (
              <button
                key={option.id}
                type="button"
                className={`emp-seg-btn ${pluginFilter === option.id ? 'active' : ''}`}
                onClick={() => setPluginFilter(option.id)}
              >
                {option.label}
              </button>
            ))}
          </div>

          {pluginState && !pluginState.available && (
            <div className="emp-card-subtle">{pluginState.note ?? '宿主未提供插件管理器'}</div>
          )}

          {filteredPlugins.length === 0 ? (
            <div className="emp-empty">
              {pluginState?.available
                ? '没有匹配的插件包。'
                : '插件板块需要宿主提供插件管理器，当前部署未启用。'}
            </div>
          ) : (
            filteredPlugins.map((item) => (
              <div key={item.id} className="emp-res-card">
                <span className="emp-res-card-icon">
                  <SemanticIconBadge kind="plugin" size="sm" />
                </span>
                <div className="emp-res-card-main">
                  <div className="emp-res-card-head">
                    <span className="emp-res-card-title">{item.name}</span>
                    {item.version && <span className="emp-pill">{item.version}</span>}
                    {item.official && <span className="emp-pill emp-pill-success">官方</span>}
                    {item.readOnlyReason && <span className="emp-pill emp-pill-warn">只读</span>}
                  </div>
                  <div className="emp-res-card-desc">{item.description || item.id}</div>
                  {item.source && <div className="emp-res-card-foot">来源：{item.source}</div>}
                </div>
                <div className="emp-res-card-actions">
                  <span className="emp-sec-rule-state">{item.enabled ? '已启用' : '已停用'}</span>
                  <button
                    type="button"
                    className="emp-btn emp-btn-sm"
                    disabled={busyId === `plugin-${item.id}` || Boolean(item.readOnlyReason)}
                    onClick={() => void handleTogglePlugin(item)}
                  >
                    {item.enabled ? '停用' : '启用'}
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {board === 'skills' && (() => {
        const skillCategories = Array.from(
          new Set(skillCatalog.map((s) => s.category || '未分类')),
        )
        // A catalogue that only has the fallback bucket needs no second row: "全部技能" says it.
        const showCategoryRows =
          skillCategories.length > 1 || (skillCategories[0] !== undefined && skillCategories[0] !== '未分类')
        return (
          <>
            {searchRow('搜索技能名称、描述或标识…')}
            <div className="emp-res-split">
              <aside className="emp-res-sidebar">
                <button
                  type="button"
                  className={`emp-res-cat-row ${categoryFilter === 'all' ? 'active' : ''}`}
                  onClick={() => {
                    setCategoryFilter('all')
                    resetSkillPaging()
                  }}
                >
                  <span>全部技能</span>
                  <span className="emp-res-cat-count">{filteredSkills.length}</span>
                </button>
                {showCategoryRows &&
                  skillCategories.map((cat) => {
                  const count = filteredSkills.filter((s) => (s.category || '未分类') === cat).length
                  return (
                    <button
                      key={cat}
                      type="button"
                      className={`emp-res-cat-row ${categoryFilter === cat ? 'active' : ''}`}
                      onClick={() => {
                        setCategoryFilter(cat)
                        resetSkillPaging()
                      }}
                    >
                      <span>{cat}</span>
                      <span className="emp-res-cat-count">{count}</span>
                    </button>
                  )
                })}
              </aside>
              <div className="emp-res-main">
                {skillsInCategory.length === 0 ? (
                  <div className="emp-empty-4part">
                    <svg width="72" height="72" viewBox="0 0 72 72" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
                      <rect x="14" y="14" width="44" height="44" rx="10" />
                      <path d="M26 36h20M36 26v20" strokeLinecap="round" />
                    </svg>
                    <div className="emp-empty-4part-title">没有匹配的技能</div>
                    <div className="emp-empty-4part-desc">尝试清空搜索词或切换左侧分类筛选。</div>
                    <button
                      type="button"
                      className="emp-btn emp-btn-sm"
                      onClick={() => {
                        setQuery('')
                        setCategoryFilter('all')
                        setInstalledFilter('all')
                        resetSkillPaging()
                      }}
                    >
                      重置筛选
                    </button>
                  </div>
                ) : (
                  <>
                    <div className="emp-res-grid">
                      {visibleSkills.map((item) => (
                        <div key={item.id} className="emp-res-card">
                          <span className="emp-res-card-icon">
                            <SemanticIconBadge kind="skill" size="sm" />
                          </span>
                          <div className="emp-res-card-main">
                            <div className="emp-res-card-head">
                              <span className="emp-res-card-title">{item.name}</span>
                              {item.installed && <span className="emp-pill emp-pill-success">已安装</span>}
                            </div>
                            <div className="emp-res-card-desc">{item.description || item.summary || item.id}</div>
                            {item.category && <div className="emp-res-card-foot">{item.category}</div>}
                          </div>
                          <div className="emp-res-card-actions">
                            {item.installed ? (
                              <>
                                <button
                                  type="button"
                                  className="emp-btn emp-btn-sm"
                                  disabled={busyId === `skill-${item.id}`}
                                  onClick={() => openBinding('skill', item)}
                                >
                                  绑定员工
                                </button>
                                <button
                                  type="button"
                                  className="emp-btn emp-btn-ghost emp-btn-sm"
                                  disabled={busyId === `skill-${item.id}`}
                                  onClick={() => void handleUninstallSkill(item)}
                                >
                                  卸载
                                </button>
                              </>
                            ) : (
                              <button
                                type="button"
                                className="emp-btn emp-btn-sm emp-res-install"
                                disabled={busyId === `skill-${item.id}`}
                                onClick={() => void handleInstallSkill(item)}
                              >
                                安装
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                    <div className="emp-res-pager">
                      <span>
                        已显示 {visibleSkills.length} / {skillTotalForBoard}
                      </span>
                      {(skillLimit < skillsInCategory.length ||
                        (categoryFilter === 'all' && skillCatalog.length < skillTotal)) && (
                        <button
                          type="button"
                          className="emp-btn emp-btn-sm"
                          disabled={loadingMoreSkills}
                          onClick={() => void loadMoreSkills()}
                        >
                          {loadingMoreSkills ? '加载中…' : '加载更多'}
                        </button>
                      )}
                    </div>
                  </>
                )}
              </div>
            </div>
          </>
        )
      })()}

      {board === 'connectors' && (
        <div className="emp-list">
          {searchRow('搜索连接器名称或描述…')}
          {filteredConnectors.length === 0 ? (
            <div className="emp-empty">暂无已配置的连接器。</div>
          ) : (
            filteredConnectors.map((connector) => {
              const ready = connector.status === 'connected'
              return (
                <div key={connector.id} className="emp-res-card">
                  <span className="emp-res-card-icon">
                    <SemanticIconBadge kind="connector" size="sm" />
                  </span>
                  <div className="emp-res-card-main">
                    <div className="emp-res-card-head">
                      <span className="emp-res-card-title">{connector.name}</span>
                      <span className={ready ? 'emp-pill emp-pill-success' : 'emp-pill emp-pill-warn'}>
                        {connector.status}
                      </span>
                    </div>
                    <div className="emp-res-card-desc">{connector.description || connector.id}</div>
                    {connector.error && <div className="emp-error-box">{connector.error}</div>}
                  </div>
                  <div className="emp-res-card-actions">
                    <button
                      type="button"
                      className="emp-btn emp-btn-sm"
                      disabled={busyId === `conn-${connector.id}`}
                      onClick={() => void handleVerify(connector)}
                    >
                      验证
                    </button>
                    <button
                      type="button"
                      className="emp-btn emp-btn-sm"
                      disabled={busyId === `conn-${connector.id}`}
                      onClick={() => openBinding('connector', connector)}
                    >
                      绑定员工
                    </button>
                    <button
                      type="button"
                      className={ready ? 'emp-btn emp-btn-ghost emp-btn-sm' : 'emp-btn emp-btn-sm emp-res-install'}
                      disabled={busyId === `conn-${connector.id}`}
                      onClick={() => void (ready ? handleDisconnect(connector) : handleConnect(connector))}
                    >
                      {ready ? '断开' : '连接'}
                    </button>
                  </div>
                </div>
              )
            })
          )}
        </div>
      )}

      {board === 'experts' && (
        <div className="emp-list">
          {searchRow('搜索专家或专家团…')}
          {filteredExperts.length === 0 ? (
            <div className="emp-empty">暂无已安装的专家或专家团。</div>
          ) : (
            filteredExperts.map((item) => {
              const isTeam = installedTeams.some((team) => team.id === item.id)
              return (
                <div key={`${isTeam ? 'team' : 'expert'}-${item.id}`} className="emp-res-card">
                  <span className="emp-res-card-icon">
                    <SemanticIconBadge kind={isTeam ? 'team' : 'expert'} size="sm" />
                  </span>
                  <div className="emp-res-card-main">
                    <div className="emp-res-card-head">
                      <span className="emp-res-card-title">{item.name}</span>
                      {isTeam && <span className="emp-pill">专家团</span>}
                    </div>
                    <div className="emp-res-card-desc">{item.description || item.summary || item.id}</div>
                  </div>
                  <div className="emp-res-card-actions">
                    {isTeam ? (
                      <button type="button" className="emp-btn emp-btn-sm" onClick={() => onNavigateTeams()}>
                        组建团队
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="emp-btn emp-btn-sm emp-res-install"
                        disabled={busyId === `expert-${item.id}`}
                        onClick={() =>
                          void runBusy(`expert-${item.id}`, async () => {
                            await onInstallExpert(item)
                          })
                        }
                      >
                        {busyId === `expert-${item.id}` ? '入职中...' : '一键入职'}
                      </button>
                    )}
                  </div>
                </div>
              )
            })
          )}
        </div>
      )}

      {board === 'teams' && (
        <div className="emp-list">
          {searchRow('搜索团队 SOP 名称…')}
          {filteredTeams.length === 0 ? (
            <div className="emp-empty">暂无已固化的团队 SOP，可前往「团队协作」新建。</div>
          ) : (
            filteredTeams.map((team) => (
              <div key={team.id} className="emp-res-card">
                <span className="emp-res-card-icon">
                  <SemanticIconBadge kind="team" size="sm" />
                </span>
                <div className="emp-res-card-main">
                  <div className="emp-res-card-head">
                    <span className="emp-res-card-title">{team.name}</span>
                    <span className="emp-pill">{team.steps.length} 步</span>
                  </div>
                  <div className="emp-res-card-desc">{team.description || '暂无描述'}</div>
                </div>
                <div className="emp-res-card-actions">
                  <button
                    type="button"
                    className="emp-btn emp-btn-sm"
                    onClick={() => onNavigateTeams(team.id)}
                  >
                    前往编排
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {binding && (
        <div className="emp-modal-backdrop" onClick={() => setBinding(null)}>
          <div className="emp-modal" onClick={(event) => event.stopPropagation()}>
            <div className="emp-modal-header">
              <h3 className="emp-modal-title">
                把「{binding.name}」绑定到数字员工
              </h3>
              <button type="button" className="emp-btn emp-btn-ghost emp-btn-sm" onClick={() => setBinding(null)}>
                关闭
              </button>
            </div>

            {employees.length === 0 ? (
              <div className="emp-empty">还没有数字员工，先到招聘市场上岗一位。</div>
            ) : (() => {
              const filteredEmployees = employees.filter((e) =>
                matchesQuery(bindSearch, e.name, e.roleTitle),
              )
              const allSelected =
                filteredEmployees.length > 0 &&
                filteredEmployees.every((e) => bindSelection.includes(e.id))
              return (
                <>
                  <div className="emp-sec-tool-toolbar" style={{ marginBottom: 10 }}>
                    <input
                      className="emp-input"
                      placeholder="搜索数字员工姓名或岗位…"
                      value={bindSearch}
                      onChange={(e) => setBindSearch(e.target.value)}
                    />
                    <button
                      type="button"
                      className="emp-btn emp-btn-sm"
                      onClick={() => {
                        if (allSelected) {
                          const visibleIds = new Set(filteredEmployees.map((e) => e.id))
                          setBindSelection((prev) => prev.filter((id) => !visibleIds.has(id)))
                        } else {
                          setBindSelection((prev) => Array.from(new Set([...prev, ...filteredEmployees.map((e) => e.id)])))
                        }
                      }}
                    >
                      {allSelected ? '取消全选' : '全选'}
                    </button>
                  </div>
                  <div className="emp-list">
                    {filteredEmployees.map((employee) => {
                      const already = binding.kind === 'skill'
                        ? employee.skillIds.some((id) => sameResource(id, binding.id))
                        : employee.connectorIds.some((id) => sameResource(id, binding.id))
                      const checked = bindSelection.includes(employee.id)
                      return (
                        <button
                          key={employee.id}
                          type="button"
                          className={`emp-sec-bind-row ${checked ? 'checked' : ''}`}
                          onClick={() =>
                            setBindSelection((prev) =>
                              prev.includes(employee.id)
                                ? prev.filter((id) => id !== employee.id)
                                : [...prev, employee.id],
                            )
                          }
                        >
                          <span className={`emp-check-badge ${checked ? 'done' : ''}`}>{checked ? '✓' : ''}</span>
                          <span className="emp-sec-tool-main">
                            <span className="emp-sec-tool-name">{employee.name}</span>
                            <span className="emp-sec-tool-desc">{employee.roleTitle}</span>
                          </span>
                          {already && <span className="emp-pill emp-pill-success">已绑定</span>}
                        </button>
                      )
                    })}
                  </div>
                </>
              )
            })()}

            <div className="emp-modal-footer">
              <button type="button" className="emp-btn" onClick={() => setBinding(null)}>
                取消
              </button>
              <button
                type="button"
                className="emp-btn emp-btn-primary"
                disabled={bindSelection.length === 0 || busyId === `bind-${binding.id}`}
                onClick={() => void confirmBinding()}
              >
                绑定到 {bindSelection.length} 位员工
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
