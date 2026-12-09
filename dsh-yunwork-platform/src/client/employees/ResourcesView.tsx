import React, { useCallback, useEffect, useMemo, useState } from 'react'
import type {
  DigitalEmployeeProfile,
  DigitalEmployeeTeam,
  YunworkConnectorState,
  YunworkPluginItem,
  YunworkPluginsResponse,
  YunworkResourceItem,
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

const BOARD_DEFS: readonly { readonly id: ResourceBoard; readonly label: string; readonly hint: string }[] = [
  { id: 'plugins', label: '插件', hint: '宿主插件包与启停' },
  { id: 'skills', label: 'Skills', hint: '技能安装与绑定' },
  { id: 'connectors', label: '连接器', hint: '授权、连通性与绑定' },
  { id: 'experts', label: '专家与专家团', hint: '一键入职为数字员工' },
  { id: 'teams', label: '团队 SOP', hint: '协作流程编排' },
]

function matchesQuery (query: string, ...fields: readonly (string | undefined)[]): boolean {
  const needle = query.trim().toLowerCase()
  if (!needle) return true
  return fields.some((field) => (field ?? '').toLowerCase().includes(needle))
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
  const [busyId, setBusyId] = useState<string | null>(null)
  const [pluginState, setPluginState] = useState<YunworkPluginsResponse | null>(null)
  const [skillCatalog, setSkillCatalog] = useState<readonly YunworkResourceItem[]>(skills)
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

  const loadSkills = useCallback(async () => {
    try {
      const response = await fetchResources({ kind: 'skill', limit: 200 })
      setSkillCatalog(response.items)
    } catch {
      // A deployment without a resources gateway still shows what is installed locally.
      setSkillCatalog(skills)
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

  const filteredSkills = useMemo(
    () => skillCatalog.filter((item) => matchesQuery(query, item.name, item.id, item.description, item.summary)),
    [skillCatalog, query],
  )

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

  return (
    <div className="emp-container">
      <div className="emp-page-header">
        <div>
          <h1 className="emp-page-title">能力与资源</h1>
          <p className="emp-page-sub">
            插件、技能、连接器、专家与团队 SOP 统一管理；装好即可绑定到具体数字员工。
          </p>
        </div>
      </div>

      <div className="emp-res-cards">
        {BOARD_DEFS.map((def) => (
          <button
            key={def.id}
            type="button"
            className={`emp-res-card ${board === def.id ? 'active' : ''}`}
            onClick={() => setBoard(def.id)}
          >
            <div className="emp-res-card-label">{def.label}</div>
            <div className="emp-res-card-count">{counts[def.id]}</div>
            <div className="emp-res-card-hint">{def.hint}</div>
          </button>
        ))}
      </div>

      {board !== 'plugins' && (
        <div className="emp-sec-tool-toolbar">
          <input
            className="emp-input"
            placeholder="搜索名称、描述或标识…"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>
      )}

      {board === 'plugins' && (
        <div className="emp-list">
          <div className="emp-sec-tool-toolbar">
            <input
              className="emp-input"
              placeholder="搜索插件名称或来源…"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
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
              <div key={item.id} className="emp-row-card">
                <div className="emp-row-top">
                  <div style={{ minWidth: 0 }}>
                    <div className="emp-sec-tool-name">
                      {item.name}
                      {item.version && <span className="emp-pill">{item.version}</span>}
                      {item.official && <span className="emp-pill emp-pill-success">官方</span>}
                      {item.readOnlyReason && <span className="emp-pill emp-pill-warn">只读</span>}
                    </div>
                    <div className="emp-sec-tool-desc">{item.description || item.id}</div>
                    <div className="emp-row-meta">{item.source && <span>来源：{item.source}</span>}</div>
                  </div>
                  <div className="emp-row-actions">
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
              </div>
            ))
          )}
        </div>
      )}

      {board === 'skills' && (
        <div className="emp-list">
          {filteredSkills.length === 0 ? (
            <div className="emp-empty">没有匹配的技能。可在「专家·技能·连接器」面板安装更多。</div>
          ) : (
            filteredSkills.map((item) => (
              <div key={item.id} className="emp-row-card">
                <div className="emp-row-top">
                  <div style={{ minWidth: 0 }}>
                    <div className="emp-sec-tool-name">
                      {item.name}
                      {item.installed && <span className="emp-pill emp-pill-success">已安装</span>}
                    </div>
                    <div className="emp-sec-tool-desc">{item.description || item.summary || item.id}</div>
                  </div>
                  <div className="emp-row-actions">
                    {item.installed ? (
                      <button
                        type="button"
                        className="emp-btn emp-btn-sm"
                        disabled={busyId === `skill-${item.id}`}
                        onClick={() => openBinding('skill', item)}
                      >
                        绑定到员工
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="emp-btn emp-btn-primary emp-btn-sm"
                        disabled={busyId === `skill-${item.id}`}
                        onClick={() => void handleInstallSkill(item)}
                      >
                        安装
                      </button>
                    )}
                    {item.installed && (
                      <button
                        type="button"
                        className="emp-btn emp-btn-danger emp-btn-sm"
                        disabled={busyId === `skill-${item.id}`}
                        onClick={() => void handleUninstallSkill(item)}
                      >
                        卸载
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {board === 'connectors' && (
        <div className="emp-list">
          {filteredConnectors.length === 0 ? (
            <div className="emp-empty">暂无已配置的连接器。</div>
          ) : (
            filteredConnectors.map((connector) => {
              const ready = connector.status === 'connected'
              return (
                <div key={connector.id} className="emp-row-card">
                  <div className="emp-row-top">
                    <div style={{ minWidth: 0 }}>
                      <div className="emp-sec-tool-name">
                        {connector.name}
                        <span className={ready ? 'emp-pill emp-pill-success' : 'emp-pill emp-pill-warn'}>
                          {connector.status}
                        </span>
                      </div>
                      <div className="emp-sec-tool-desc">{connector.description || connector.id}</div>
                      {connector.error && <div className="emp-error-box">{connector.error}</div>}
                    </div>
                    <div className="emp-row-actions">
                      <button
                        type="button"
                        className="emp-btn emp-btn-sm"
                        disabled={busyId === `conn-${connector.id}`}
                        onClick={() => void handleVerify(connector)}
                      >
                        验证连通性
                      </button>
                      <button
                        type="button"
                        className="emp-btn emp-btn-sm"
                        disabled={busyId === `conn-${connector.id}`}
                        onClick={() => openBinding('connector', connector)}
                      >
                        绑定到员工
                      </button>
                      <button
                        type="button"
                        className={ready ? 'emp-btn emp-btn-danger emp-btn-sm' : 'emp-btn emp-btn-primary emp-btn-sm'}
                        disabled={busyId === `conn-${connector.id}`}
                        onClick={() => void (ready ? handleDisconnect(connector) : handleConnect(connector))}
                      >
                        {ready ? '断开' : '连接'}
                      </button>
                    </div>
                  </div>
                </div>
              )
            })
          )}
        </div>
      )}

      {board === 'experts' && (
        <div className="emp-list">
          {filteredExperts.length === 0 ? (
            <div className="emp-empty">暂无已安装的专家或专家团。</div>
          ) : (
            filteredExperts.map((item) => {
              const isTeam = installedTeams.some((team) => team.id === item.id)
              return (
                <div key={`${isTeam ? 'team' : 'expert'}-${item.id}`} className="emp-row-card">
                  <div className="emp-row-top">
                    <div style={{ minWidth: 0 }}>
                      <div className="emp-sec-tool-name">
                        {isTeam ? `[专家团] ${item.name}` : item.name}
                      </div>
                      <div className="emp-sec-tool-desc">{item.description || item.summary || item.id}</div>
                    </div>
                    <div className="emp-row-actions">
                      {isTeam ? (
                        <button type="button" className="emp-btn emp-btn-sm" onClick={() => onNavigateTeams()}>
                          组建团队
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="emp-btn emp-btn-primary emp-btn-sm"
                          disabled={busyId === `expert-${item.id}`}
                          onClick={() =>
                            void runBusy(`expert-${item.id}`, async () => {
                              await onInstallExpert(item)
                            })
                          }
                        >
                          {busyId === `expert-${item.id}` ? '入职中...' : '一键入职为员工'}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              )
            })
          )}
        </div>
      )}

      {board === 'teams' && (
        <div className="emp-list">
          {filteredTeams.length === 0 ? (
            <div className="emp-empty">暂无已固化的团队 SOP，可前往「群组与流程」新建。</div>
          ) : (
            filteredTeams.map((team) => (
              <div key={team.id} className="emp-row-card">
                <div className="emp-row-top">
                  <div style={{ minWidth: 0 }}>
                    <div className="emp-sec-tool-name">
                      {team.name}
                      <span className="emp-pill">{team.steps.length} 步</span>
                    </div>
                    <div className="emp-sec-tool-desc">{team.description || '暂无描述'}</div>
                  </div>
                  <div className="emp-row-actions">
                    <button
                      type="button"
                      className="emp-btn emp-btn-primary emp-btn-sm"
                      onClick={() => onNavigateTeams(team.id)}
                    >
                      前往编排
                    </button>
                  </div>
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
            ) : (
              <div className="emp-list">
                {employees.map((employee) => {
                  const already = binding.kind === 'skill'
                    ? employee.skillIds.includes(binding.id)
                    : employee.connectorIds.includes(binding.id)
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
            )}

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
