import React, { useCallback, useEffect, useMemo, useState } from 'react'
import type {
  DigitalEmployeeProfile,
  DigitalEmployeeSecurityCatalog,
  DigitalEmployeeSecurityConfig,
  DigitalEmployeeSecurityRuleView,
  DigitalEmployeeToolPolicy,
  DigitalEmployeeToolView,
} from '../../shared.js'
import { fetchEmployeeSecurity, saveEmployeeSecurity } from './api.js'
import { DirectoryBrowser } from './DirectoryBrowser.js'
import { SemanticIconBadge, type SemanticIconKind } from './RoleAvatar.js'

type SecurityCard = 'toolGuard' | 'fileGuard' | 'toolPolicies' | 'localMode'

interface PermissionSettingsViewProps {
  readonly employee: DigitalEmployeeProfile
  readonly onToast: (message: string, kind?: 'info' | 'success' | 'error') => void
}

const TOOL_POLICY_LABELS: Record<DigitalEmployeeToolPolicy, string> = {
  allow: '直接使用',
  ask: '每次询问',
  deny: '不可使用',
}

const TOOL_POLICY_ORDER: readonly DigitalEmployeeToolPolicy[] = ['allow', 'ask', 'deny']

const TOOL_CATEGORY_LABELS: Readonly<Record<string, string>> = {
  shell: '命令执行',
  file: '文件读写',
  network: '网络访问',
  search: '搜索',
  planning: '计划与待办',
  media: '媒体生成',
  interaction: '交互确认',
  agent: '任务调度',
  general: '通用',
}

function cloneConfig(config: DigitalEmployeeSecurityConfig): DigitalEmployeeSecurityConfig {
  return {
    toolGuard: { enabled: config.toolGuard.enabled, disabledRuleIds: [...config.toolGuard.disabledRuleIds] },
    fileGuard: {
      enabled: config.fileGuard.enabled,
      protectedPaths: [...config.fileGuard.protectedPaths],
      imWorkspaceOnly: config.fileGuard.imWorkspaceOnly,
    },
    toolPolicies: { ...config.toolPolicies },
    localSecurityMode: config.localSecurityMode,
  }
}

function Switch({
  checked,
  disabled,
  label,
  onChange,
}: {
  readonly checked: boolean
  readonly disabled?: boolean
  readonly label: string
  readonly onChange: (next: boolean) => void
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      className={`emp-switch ${checked ? 'on' : ''}`}
      onClick={() => onChange(!checked)}
    >
      <span className="emp-switch-dot" />
    </button>
  )
}

function severityPillClass(severity: DigitalEmployeeSecurityRuleView['severity']): string {
  return severity === 'CRITICAL' ? 'emp-pill emp-pill-error' : 'emp-pill emp-pill-warn'
}

/** Whether a typed path names a directory, deciding the icon and the match semantics. */
function isDirectoryPath(path: string): boolean {
  return path.endsWith('/') || path.endsWith('\\')
}

export function PermissionSettingsView({ employee, onToast }: PermissionSettingsViewProps) {
  const [loading, setLoading] = useState(true)
  const [catalog, setCatalog] = useState<DigitalEmployeeSecurityCatalog | null>(null)
  const [config, setConfig] = useState<DigitalEmployeeSecurityConfig | null>(null)
  const [dirty, setDirty] = useState(false)
  const [saving, setSaving] = useState(false)
  const [card, setCard] = useState<SecurityCard>('toolGuard')
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({})
  const [expandedRuleId, setExpandedRuleId] = useState<string | null>(null)
  const [toolQuery, setToolQuery] = useState('')
  const [newPath, setNewPath] = useState('')
  const [showPathPicker, setShowPathPicker] = useState(false)
  const [pathError, setPathError] = useState<string | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const response = await fetchEmployeeSecurity(employee.id)
      setCatalog(response.catalog)
      setConfig(cloneConfig(response.security))
      setDirty(false)
    } catch (error) {
      onToast(error instanceof Error ? error.message : '读取安全配置失败', 'error')
    } finally {
      setLoading(false)
    }
  }, [employee.id, onToast])

  useEffect(() => {
    void load()
  }, [load])

  const update = useCallback((next: DigitalEmployeeSecurityConfig) => {
    setConfig(next)
    setDirty(true)
  }, [])

  const rulesByCategory = useMemo(() => {
    const groups = new Map<string, DigitalEmployeeSecurityRuleView[]>()
    for (const rule of catalog?.rules ?? []) {
      const list = groups.get(rule.category) ?? []
      list.push(rule)
      groups.set(rule.category, list)
    }
    return groups
  }, [catalog])

  const toolsByCategory = useMemo(() => {
    const query = toolQuery.trim().toLowerCase()
    const groups = new Map<string, DigitalEmployeeToolView[]>()
    for (const tool of catalog?.tools ?? []) {
      if (query && !`${tool.name} ${tool.description}`.toLowerCase().includes(query)) continue
      const list = groups.get(tool.category) ?? []
      list.push(tool)
      groups.set(tool.category, list)
    }
    return groups
  }, [catalog, toolQuery])

  const policyCounts = useMemo(() => {
    const counts: Record<DigitalEmployeeToolPolicy, number> = { allow: 0, ask: 0, deny: 0 }
    for (const tool of catalog?.tools ?? []) {
      const policy = config?.toolPolicies[tool.name] ?? 'allow'
      counts[policy] += 1
    }
    return counts
  }, [catalog, config])

  const ruleStats = useMemo(() => {
    const all = catalog?.rules ?? []
    const disabled = new Set(config?.toolGuard.disabledRuleIds ?? [])
    const enabled = all.filter((rule) => !disabled.has(rule.id)).length
    return { total: all.length, enabled }
  }, [catalog, config])

  if (loading) {
    return (
      <div className="emp-sec-root">
        <div className="emp-empty">正在读取安全配置…</div>
      </div>
    )
  }

  if (!config || !catalog) {
    return (
      <div className="emp-sec-root">
        <div className="emp-empty">
          <div>安全配置暂时不可用。</div>
          <div style={{ marginTop: 10 }}>
            <button type="button" className="emp-btn emp-btn-primary emp-btn-sm" onClick={() => void load()}>
              重新读取
            </button>
          </div>
        </div>
      </div>
    )
  }

  const toggleRule = (ruleId: string, enabled: boolean) => {
    const disabled = new Set(config.toolGuard.disabledRuleIds)
    if (enabled) disabled.delete(ruleId)
    else disabled.add(ruleId)
    update({
      ...config,
      toolGuard: { ...config.toolGuard, disabledRuleIds: [...disabled] },
    })
  }

  const addPath = () => {
    const candidate = newPath.trim()
    if (!candidate) return
    if (!candidate.startsWith('/') && !candidate.startsWith('~') && !/^[A-Za-z]:[\\/]/.test(candidate)) {
      setPathError('请填写绝对路径，例如 /etc/passwd 或 C:\\Users\\me\\.ssh\\')
      return
    }
    const normalized = isDirectoryPath(candidate) ? candidate.replace(/\/+$/, '') + '/' : candidate
    if (config.fileGuard.protectedPaths.includes(normalized)) {
      setPathError('该路径已在保护列表中')
      return
    }
    setPathError(null)
    setNewPath('')
    update({
      ...config,
      fileGuard: { ...config.fileGuard, protectedPaths: [...config.fileGuard.protectedPaths, normalized] },
    })
  }

  const removePath = (path: string) => {
    update({
      ...config,
      fileGuard: {
        ...config.fileGuard,
        protectedPaths: config.fileGuard.protectedPaths.filter((item) => item !== path),
      },
    })
  }

  const setToolPolicy = (toolName: string, policy: DigitalEmployeeToolPolicy) => {
    update({
      ...config,
      toolPolicies: { ...config.toolPolicies, [toolName]: policy },
    })
  }

  const resetToolPolicies = () => {
    update({ ...config, toolPolicies: {} })
  }

  const handleSave = async () => {
    setSaving(true)
    try {
      await saveEmployeeSecurity(employee.id, config)
      setDirty(false)
      onToast('安全与权限已保存', 'success')
    } catch (error) {
      onToast(error instanceof Error ? error.message : '保存失败', 'error')
    } finally {
      setSaving(false)
    }
  }

  const cards: readonly {
    readonly id: SecurityCard
    readonly title: string
    readonly status: string
    readonly on: boolean
    readonly detail: string
  }[] = [
    {
      id: 'toolGuard',
      title: '危险操作确认',
      on: config.toolGuard.enabled,
      status: config.toolGuard.enabled ? '已开启' : '已关闭',
      detail: `已启用 ${ruleStats.enabled}/${ruleStats.total} 条规则`,
    },
    {
      id: 'fileGuard',
      title: '敏感文件保护',
      on: config.fileGuard.enabled,
      status: config.fileGuard.enabled ? '已开启' : '已关闭',
      detail: `${config.fileGuard.protectedPaths.length} 个受保护路径`,
    },
    {
      id: 'toolPolicies',
      title: '工具使用权限',
      on: Object.keys(config.toolPolicies).length > 0,
      status: `${Object.keys(config.toolPolicies).length} 项自定义`,
      detail: `${policyCounts.allow} 直接使用 · ${policyCounts.ask} 询问 · ${policyCounts.deny} 不可使用`,
    },
    {
      id: 'localMode',
      title: '企业安全模式',
      on: config.localSecurityMode,
      status: config.localSecurityMode ? '已开启' : '已关闭',
      detail: '强制 workspace-write 沙箱，禁止结果外发',
    },
  ]

  return (
    <div className="emp-sec-root">
      <div className="emp-sec-toolbar">
        <div>
          <div className="emp-sec-toolbar-title">安全与权限策略</div>
          <div className="emp-sec-toolbar-sub">
            控制 {employee.name} 能做什么，以及遇到风险操作时如何处理。命中规则会进入工作台待办，等你确认。
          </div>
        </div>
        <div className="emp-row-actions">
          <button type="button" className="emp-btn emp-btn-sm" disabled={!dirty || saving} onClick={() => void load()}>
            放弃修改
          </button>
          <button
            type="button"
            className="emp-btn emp-btn-primary emp-btn-sm"
            disabled={!dirty || saving}
            onClick={() => void handleSave()}
          >
            {saving ? '保存中...' : dirty ? '保存配置' : '已保存'}
          </button>
        </div>
      </div>

      <div className="emp-sec-cards">
        {cards.map((item) => (
          <button
            key={item.id}
            type="button"
            className={`emp-sec-card ${card === item.id ? 'active' : ''}`}
            onClick={() => setCard(item.id)}
          >
            <div className="emp-sec-card-top">
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                <SemanticIconBadge
                  kind={
                    (
                      {
                        dangerous: 'shield',
                        files: 'fileLock',
                        tools: 'wrench',
                        local: 'lock',
                      } as Record<string, SemanticIconKind>
                    )[item.id] ?? 'shield'
                  }
                  size="sm"
                />
                <span className="emp-sec-card-title">{item.title}</span>
              </span>
              <span className={item.on ? 'emp-pill emp-pill-success' : 'emp-pill'}>{item.status}</span>
            </div>
            <div className="emp-sec-card-detail">{item.detail}</div>
          </button>
        ))}
      </div>

      {card === 'toolGuard' && (
        <div className="emp-card">
          <div className="emp-sec-master">
            <div>
              <div className="emp-sec-master-title">危险操作需要确认</div>
              <div className="emp-sec-master-sub">
                命中下列任一规则时，先暂停并向你确认；关闭单条规则后该条不再拦截。共 {ruleStats.total} 条规则。
              </div>
            </div>
            <Switch
              checked={config.toolGuard.enabled}
              label="危险操作确认总开关"
              onChange={(next) => update({ ...config, toolGuard: { ...config.toolGuard, enabled: next } })}
            />
          </div>

          <div className="emp-sec-groups">
            {(catalog.categories ?? []).map((category) => {
              const rules = rulesByCategory.get(category.id) ?? []
              if (rules.length === 0) return null
              const disabled = new Set(config.toolGuard.disabledRuleIds)
              const enabledCount = rules.filter((rule) => !disabled.has(rule.id)).length
              const expanded = expandedGroups[category.id] !== false
              return (
                <div key={category.id} className="emp-sec-group">
                  <button
                    type="button"
                    className="emp-sec-group-head"
                    onClick={() =>
                      setExpandedGroups((prev) => ({ ...prev, [category.id]: !expanded }))
                    }
                  >
                    <span className="emp-sec-group-title">
                      {expanded ? '▾' : '▸'} {category.label}
                      <span className="emp-sec-group-count">
                        已启用 {enabledCount}/{rules.length}
                      </span>
                    </span>
                    <span className="emp-sec-group-hint">{rules[0]?.category}</span>
                  </button>
                  {expanded && (
                    <div className="emp-list">
                      {rules.map((rule) => {
                        const ruleOn = !disabled.has(rule.id)
                        const open = expandedRuleId === rule.id
                        return (
                          <div key={rule.id} className="emp-sec-rule">
                            <div className="emp-row-top">
                              <button
                                type="button"
                                className="emp-sec-rule-main"
                                onClick={() => setExpandedRuleId(open ? null : rule.id)}
                              >
                                <span className="emp-sec-rule-title">{rule.title}</span>
                                <span className={severityPillClass(rule.severity)}>
                                  {catalog.severities.find((item) => item.id === rule.severity)?.label ?? rule.severity}
                                </span>
                                <span className="emp-sec-rule-id">{rule.id}</span>
                              </button>
                              <div className="emp-sec-rule-actions">
                                <span className="emp-sec-rule-state">{ruleOn ? '确认后执行' : '不检查'}</span>
                                <Switch
                                  checked={ruleOn}
                                  label={`${rule.title} 拦截开关`}
                                  disabled={!config.toolGuard.enabled}
                                  onChange={(next) => toggleRule(rule.id, next)}
                                />
                              </div>
                            </div>
                            {open && (
                              <div className="emp-sec-rule-detail">
                                <div>{rule.description}</div>
                                <div className="emp-sec-rule-fix">建议：{rule.remediation}</div>
                              </div>
                            )}
                          </div>
                        )
                      })}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </div>
      )}

      {card === 'fileGuard' && (
        <div className="emp-card">
          <div className="emp-sec-master">
            <div>
              <div className="emp-sec-master-title">访问敏感路径时需要确认</div>
              <div className="emp-sec-master-sub">
                员工读取、修改或删除下列文件与目录前，会暂停并向你确认。以 / 或 \ 结尾视为目录。
              </div>
            </div>
            <Switch
              checked={config.fileGuard.enabled}
              label="敏感文件保护总开关"
              onChange={(next) => update({ ...config, fileGuard: { ...config.fileGuard, enabled: next } })}
            />
          </div>

          <div className="emp-sec-path-add">
            <input
              className="emp-input"
              placeholder="如 /etc/passwd 或 ~/.ssh/"
              value={newPath}
              onChange={(event) => {
                setNewPath(event.target.value)
                setPathError(null)
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault()
                  addPath()
                }
              }}
            />
            <button type="button" className="emp-btn emp-btn-sm" onClick={() => setShowPathPicker(true)}>
              选择文件夹...
            </button>
            <button type="button" className="emp-btn emp-btn-sm" onClick={addPath}>
              新增路径
            </button>
          </div>
          <DirectoryBrowser
            open={showPathPicker}
            title="选择受保护文件夹"
            variant="dialog"
            onPick={(pickedPath) => {
              const sep = pickedPath.includes('\\') ? '\\' : '/'
              const normalizedDir = `${pickedPath.replace(/[/\\]+$/, '')}${sep}`
              setNewPath(normalizedDir)
              setShowPathPicker(false)
            }}
            onClose={() => setShowPathPicker(false)}
          />
          {pathError && <div className="emp-sec-path-error">{pathError}</div>}

          {config.fileGuard.protectedPaths.length === 0 ? (
            <div className="emp-empty">还没有受保护路径。添加绝对路径后，命中即进入审批。</div>
          ) : (
            <div className="emp-list">
              {config.fileGuard.protectedPaths.map((path) => (
                <div key={path} className="emp-sec-path-row">
                  <span className="emp-sec-path-icon">{isDirectoryPath(path) ? '目录' : '文件'}</span>
                  <code className="yunEmpCode">{path}</code>
                  <button
                    type="button"
                    className="emp-btn emp-btn-danger emp-btn-sm"
                    onClick={() => removePath(path)}
                  >
                    删除
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="emp-sec-master emp-sec-master-inline">
            <div>
              <div className="emp-sec-master-title">IM 聊天任务仅限当前工作目录与临时目录</div>
              <div className="emp-sec-master-sub">关闭后，IM 触发的任务可访问任意路径。</div>
            </div>
            <Switch
              checked={config.fileGuard.imWorkspaceOnly}
              label="IM 聊天任务工作区限制"
              onChange={(next) => update({ ...config, fileGuard: { ...config.fileGuard, imWorkspaceOnly: next } })}
            />
          </div>
        </div>
      )}

      {card === 'toolPolicies' && (
        <div className="emp-card">
          <div className="emp-sec-master">
            <div>
              <div className="emp-sec-master-title">工具使用权限</div>
              <div className="emp-sec-master-sub">
                逐工具决定「直接使用 / 每次询问 / 不可使用」，清单来自宿主当前可调用的工具。
              </div>
            </div>
            <button type="button" className="emp-btn emp-btn-sm" onClick={resetToolPolicies}>
              一键重置默认
            </button>
          </div>

          <div className="emp-sec-tool-toolbar">
            <input
              className="emp-input"
              placeholder="搜索工具名称…"
              value={toolQuery}
              onChange={(event) => setToolQuery(event.target.value)}
            />
            <span className="emp-pill">{catalog.tools.length} 个工具</span>
          </div>

          {catalog.tools.length === 0 ? (
            <div className="emp-empty">宿主尚未公布工具清单，稍后重新读取即可。</div>
          ) : toolsByCategory.size === 0 ? (
            <div className="emp-empty">未找到匹配「{toolQuery}」的工具，请尝试其他关键词。</div>
          ) : (
            <div className="emp-list">
              {[...toolsByCategory.entries()].map(([category, tools]) => (
                <div key={category} className="emp-sec-group">
                  <div className="emp-sec-group-head emp-sec-group-head-static">
                    <span className="emp-sec-group-title">
                      {TOOL_CATEGORY_LABELS[category] ?? category}
                      <span className="emp-sec-group-count">{tools.length} 项</span>
                    </span>
                  </div>
                  {tools.map((tool) => {
                    const policy = config.toolPolicies[tool.name] ?? 'allow'
                    return (
                      <div key={tool.name} className="emp-sec-tool-row">
                        <div className="emp-sec-tool-main">
                          <div className="emp-sec-tool-name">{tool.name}</div>
                          <div className="emp-sec-tool-desc">{tool.description || '暂无描述'}</div>
                        </div>
                        <div className="emp-sec-seg">
                          {TOOL_POLICY_ORDER.map((value) => (
                            <button
                              key={value}
                              type="button"
                              className={`emp-sec-seg-btn ${policy === value ? 'active' : ''} ${value === 'deny' ? 'danger' : ''}`}
                              onClick={() => setToolPolicy(tool.name, value)}
                            >
                              {TOOL_POLICY_LABELS[value]}
                            </button>
                          ))}
                        </div>
                      </div>
                    )
                  })}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {card === 'localMode' && (
        <div className="emp-card">
          <div className="emp-sec-master">
            <div>
              <div className="emp-sec-master-title">企业安全模式</div>
              <div className="emp-sec-master-sub">
                开启后，该员工的所有任务固定运行在 workspace-write 沙箱内，且结果不会外发到任何 Webhook 或 IM 频道。
              </div>
            </div>
            <Switch
              checked={config.localSecurityMode}
              label="企业安全模式"
              onChange={(next) => update({ ...config, localSecurityMode: next })}
            />
          </div>
          <div className="emp-sec-list">
            <div className="emp-sec-list-item">文件写入被限制在当前工作目录内，越界写入会被沙箱拒绝。</div>
            <div className="emp-sec-list-item">自动任务的「投递到 IM」会被跳过，并在任务记录里标记为「已阻止」。</div>
            <div className="emp-sec-list-item">任务结果只保留在本机，不参与任何跨设备同步。</div>
          </div>
        </div>
      )}
    </div>
  )
}
