import React, { useRef, useState } from 'react'
import {
  sameResource,
  type DigitalEmployeeProfile,
  type DigitalEmployeeTemplate,
  type EmployeeDraftResult,
  type YunworkConnectorState,
  type YunworkResourceItem,
} from '../../shared.js'
import {
  APPROVAL_POLICY_LABELS,
  matchRecommendedResources,
  parseShareBundleJson,
} from './helpers.js'
import { RoleAvatar, RoleWatermark, SemanticIconBadge, inferRoleKey } from './RoleAvatar.js'

type CategoryFilter = 'all' | 'engineering' | 'product_design' | 'data_ops' | 'support_collab'

const CATEGORY_TABS: ReadonlyArray<{ id: CategoryFilter; label: string }> = [
  { id: 'all', label: '全部' },
  { id: 'engineering', label: '研发' },
  { id: 'product_design', label: '产品与设计' },
  { id: 'data_ops', label: '数据与运营' },
  { id: 'support_collab', label: '协同与答疑' },
]

interface RecruitmentMarketViewProps {
  readonly templates: readonly DigitalEmployeeTemplate[]
  readonly installedExperts: readonly YunworkResourceItem[]
  readonly skills: readonly YunworkResourceItem[]
  readonly connectors: readonly YunworkConnectorState[]
  readonly onInstallTemplate: (template: DigitalEmployeeTemplate) => Promise<void>
  readonly onSaveEmployee: (input: Partial<DigitalEmployeeProfile> & { name: string; roleTitle: string }) => Promise<void>
  readonly onDraftEmployee: (goal: string) => Promise<EmployeeDraftResult>
  readonly onOpenEditor: (employee?: DigitalEmployeeProfile, draft?: EmployeeDraftResult) => void
  readonly onNavigateResources: () => void
  readonly onImportBundle: (bundle: unknown) => Promise<void>
  readonly onToast: (message: string, kind?: 'info' | 'success' | 'error') => void
}

function splitLines(text: string): string[] {
  return text
    .split(/\r?\n|；|;/)
    .map((s) => s.replace(/^[-*•\d.]+\s*/, '').trim())
    .filter(Boolean)
}

export function RecruitmentMarketView({
  templates,
  installedExperts,
  skills,
  connectors,
  onInstallTemplate,
  onSaveEmployee,
  onDraftEmployee,
  onOpenEditor,
  onNavigateResources,
  onImportBundle,
  onToast,
}: RecruitmentMarketViewProps) {
  const [category, setCategory] = useState<CategoryFilter>('all')
  const [searchQuery, setSearchQuery] = useState('')
  const [showAiModal, setShowAiModal] = useState(false)
  const [aiGoal, setAiGoal] = useState('')
  const [drafting, setDrafting] = useState(false)
  const [selectedTemplate, setSelectedTemplate] = useState<DigitalEmployeeTemplate | null>(null)
  const [installingId, setInstallingId] = useState<string | null>(null)

  const [showExpertModal, setShowExpertModal] = useState(false)
  const [showImportModal, setShowImportModal] = useState(false)
  const [importText, setImportText] = useState('')
  const [importing, setImporting] = useState(false)
  const aiInputRef = useRef<HTMLInputElement | null>(null)

  const filteredTemplates = templates.filter((t) => {
    if (category !== 'all' && (t.category ?? 'support_collab') !== category) return false
    const needle = searchQuery.trim().toLowerCase()
    if (!needle) return true
    return (
      t.name.toLowerCase().includes(needle) ||
      t.roleTitle.toLowerCase().includes(needle) ||
      t.summary.toLowerCase().includes(needle) ||
      (t.shortTags ?? []).some((tag) => tag.toLowerCase().includes(needle))
    )
  })

  const handleAiDraft = async () => {
    const goal = aiGoal.trim()
    if (!goal || drafting) return
    setDrafting(true)
    try {
      const res = await onDraftEmployee(goal)
      setAiGoal('')
      setShowAiModal(false)
      onOpenEditor(undefined, res)
    } catch (err) {
      onToast(err instanceof Error ? err.message : '生成岗位草案失败', 'error')
    } finally {
      setDrafting(false)
    }
  }

  const handleImport = async () => {
    const parsed = parseShareBundleJson(importText, 'yunwork-employee-bundle')
    if (!parsed.ok) {
      onToast(parsed.error, 'error')
      return
    }
    setImporting(true)
    try {
      await onImportBundle(parsed.data)
      setShowImportModal(false)
      setImportText('')
    } finally {
      setImporting(false)
    }
  }

  return (
    <div className="emp-container">
      <div className="emp-page-header">
        <div>
          <div className="emp-market-breadcrumb">员工管理 › 创建数字员工</div>
          <h1 className="emp-page-title">招聘市场</h1>
          <p className="emp-page-sub">
            点击岗位卡片查看能力详情与工作流，一键上岗或用 AI 定制专属数字员工。
          </p>
        </div>
        <div className="emp-row-actions">
          <button
            type="button"
            className="emp-btn emp-btn-primary"
            onClick={() => onOpenEditor()}
          >
            + 自定义员工
          </button>
          <button
            type="button"
            className="emp-btn"
            onClick={() => setShowExpertModal(true)}
          >
            从已安装专家入职
          </button>
          <button
            type="button"
            className="emp-btn"
            onClick={() => setShowImportModal(true)}
          >
            导入员工包
          </button>
        </div>
      </div>

      {/* Category Tabs + Search */}
      <div className="emp-market-filter-bar">
        <div className="emp-tabs" style={{ marginBottom: 0 }}>
          {CATEGORY_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              className={`emp-tab ${category === tab.id ? 'active' : ''}`}
              onClick={() => setCategory(tab.id)}
            >
              {tab.label}
            </button>
          ))}
        </div>
        <input
          className="emp-input emp-market-search"
          placeholder="搜索岗位名称、职责或标签…"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
        />
      </div>

      {/* Template Grid */}
      {filteredTemplates.length === 0 ? (
        <div className="emp-empty-4part">
          <svg width="72" height="72" viewBox="0 0 72 72" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
            <circle cx="32" cy="32" r="16" />
            <path d="M44 44l12 12" strokeLinecap="round" />
          </svg>
          <div className="emp-empty-4part-title">当前分类下暂无匹配岗位</div>
          <div className="emp-empty-4part-desc">可以切换其他分类、清空搜索词，或直接用 AI 定制专属员工。</div>
          <button type="button" className="emp-btn emp-btn-primary emp-btn-sm" onClick={() => setShowAiModal(true)}>
            AI 定制专属员工
          </button>
        </div>
      ) : (
        <div className="emp-market-grid">
          {category === 'all' && !searchQuery.trim() && (
            <div
              className="emp-market-hero-card"
              tabIndex={0}
              onClick={() => {
                setShowAiModal(true)
                setTimeout(() => aiInputRef.current?.focus(), 50)
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault()
                  setShowAiModal(true)
                  setTimeout(() => aiInputRef.current?.focus(), 50)
                }
              }}
            >
              <span className="emp-pill emp-market-hero-badge">AI 定制</span>
              <RoleAvatar roleKey="ai" name="AI 定制" size="lg" />
              <div className="emp-market-hero-title">一句话定制员工</div>
              <div className="emp-market-hero-desc">
                描述你的业务场景与期望职责，AI 自动生成岗位档案与推荐工作流。
              </div>
            </div>
          )}

          {filteredTemplates.map((tpl) => {
            const roleKey = inferRoleKey({ templateId: tpl.id, roleTitle: tpl.roleTitle, name: tpl.name })
            const tags = (tpl.shortTags && tpl.shortTags.length > 0
              ? tpl.shortTags
              : splitLines(tpl.responsibilities).map((s) => (s.length > 6 ? s.slice(0, 6) : s))
            ).slice(0, 4)

            return (
              <div
                key={tpl.id}
                className="emp-market-card"
                tabIndex={0}
                onClick={() => setSelectedTemplate(tpl)}
              >
                <div className="emp-market-banner">
                  <RoleWatermark roleKey={roleKey} />
                  <div className="emp-market-avatar-wrap">
                    <RoleAvatar roleKey={roleKey} name={tpl.name} size="lg" />
                  </div>
                </div>

                <div className="emp-market-body">
                  <div className="emp-market-title">{tpl.name}</div>
                  <div className="emp-market-summary">{tpl.summary}</div>
                </div>

                <div className="emp-market-foot">
                  <div className="emp-cap-list">
                    {tags.map((tag, idx) => (
                      <span key={idx} className="emp-pill">
                        {tag}
                      </span>
                    ))}
                  </div>
                  <div className="emp-market-hover-bar" onClick={(e) => e.stopPropagation()}>
                    <button
                      type="button"
                      className="emp-btn emp-btn-sm"
                      onClick={() => setSelectedTemplate(tpl)}
                    >
                      查看详情
                    </button>
                    <button
                      type="button"
                      className="emp-btn emp-btn-primary emp-btn-sm"
                      disabled={installingId === tpl.id}
                      onClick={async () => {
                        setInstallingId(tpl.id)
                        try {
                          await onInstallTemplate(tpl)
                        } finally {
                          setInstallingId(null)
                        }
                      }}
                    >
                      {installingId === tpl.id ? '上岗中...' : '一键上岗'}
                    </button>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* Right Slide-Over Detail Drawer */}
      {selectedTemplate && (
        <div className="emp-drawer-backdrop" onClick={() => setSelectedTemplate(null)}>
          <aside className="emp-drawer" onClick={(e) => e.stopPropagation()}>
            <div className="emp-drawer-head">
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
                <RoleAvatar
                  roleKey={inferRoleKey({
                    templateId: selectedTemplate.id,
                    roleTitle: selectedTemplate.roleTitle,
                    name: selectedTemplate.name,
                  })}
                  name={selectedTemplate.name}
                  size="lg"
                />
                <div style={{ minWidth: 0 }}>
                  <h2 style={{ margin: 0, fontSize: 18, fontWeight: 600 }}>
                    {selectedTemplate.name}
                  </h2>
                  <div style={{ fontSize: 12, color: 'var(--dsw-alias-label-secondary)', marginTop: 2 }}>
                    {selectedTemplate.roleTitle} · {selectedTemplate.summary}
                  </div>
                </div>
              </div>
              <div className="emp-row-actions">
                <button
                  type="button"
                  className="emp-btn emp-btn-sm"
                  onClick={() => setSelectedTemplate(null)}
                >
                  返回列表
                </button>
                <button
                  type="button"
                  className="emp-btn emp-btn-primary emp-btn-sm"
                  disabled={installingId === selectedTemplate.id}
                  onClick={async () => {
                    setInstallingId(selectedTemplate.id)
                    try {
                      await onInstallTemplate(selectedTemplate)
                      setSelectedTemplate(null)
                    } finally {
                      setInstallingId(null)
                    }
                  }}
                >
                  {installingId === selectedTemplate.id ? '上岗中...' : '就他了！'}
                </button>
              </div>
            </div>

            <div className="emp-drawer-body">
              <div>
                <div className="emp-form-label">① 核心能力 ({splitLines(selectedTemplate.responsibilities).length})</div>
                <div className="emp-list">
                  {splitLines(selectedTemplate.responsibilities).map((item, idx) => (
                    <div key={idx} className="emp-step-card" style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <SemanticIconBadge kind="skill" size="sm" />
                      <span>{item}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <div className="emp-form-label">② 工作风格</div>
                <div className="emp-cap-list">
                  {(selectedTemplate.workStyles && selectedTemplate.workStyles.length > 0
                    ? selectedTemplate.workStyles
                    : ['结果导向', '证据驱动', '红线优先']
                  ).map((style) => (
                    <span key={style} className="emp-pill">{style}</span>
                  ))}
                  <span className="emp-pill">
                    {APPROVAL_POLICY_LABELS[selectedTemplate.defaultApprovalPolicy] ??
                      selectedTemplate.defaultApprovalPolicy}
                  </span>
                </div>
              </div>

              <div>
                <div className="emp-form-label">③ 工作模式</div>
                <div className="emp-drawer-mode-grid">
                  <div className="emp-card-subtle">
                    <div className="emp-drawer-mode-label">协作方式</div>
                    <div className="emp-drawer-mode-val">{selectedTemplate.workMode || '自主拆解并交付可验证结果'}</div>
                  </div>
                  <div className="emp-card-subtle">
                    <div className="emp-drawer-mode-label">审批策略</div>
                    <div className="emp-drawer-mode-val">
                      {APPROVAL_POLICY_LABELS[selectedTemplate.defaultApprovalPolicy] ?? selectedTemplate.defaultApprovalPolicy}
                    </div>
                  </div>
                </div>
              </div>

              <div>
                <div className="emp-form-label">④ 工作流程</div>
                <div className="emp-list">
                  {splitLines(selectedTemplate.workflow).map((step, idx) => (
                    <div key={idx} className="emp-step-card">
                      <span style={{ fontWeight: 600, marginRight: 6 }}>{idx + 1}.</span>
                      {step}
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <div className="emp-form-label">⑤ 技能 ({selectedTemplate.suggestedSkillIds.length})</div>
                {selectedTemplate.suggestedSkillIds.length === 0 ? (
                  <div className="emp-card-subtle" style={{ fontSize: 12 }}>暂无预设推荐技能</div>
                ) : (
                  <div className="emp-drawer-tool-grid">
                    {selectedTemplate.suggestedSkillIds.map((reqId) => {
                      const match = skills.find((s) => sameResource(s.id, reqId) || sameResource(s.name, reqId))
                      return (
                        <div key={reqId} className="emp-drawer-tool-card">
                          <div className="emp-drawer-tool-title">{match?.name ?? reqId}</div>
                          <div className="emp-drawer-tool-status">
                            {match ? (match.installed ? '已就绪' : '未安装') : '推荐但未上架'}
                          </div>
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>

              <div>
                <div className="emp-form-label">⑥ 连接器 ({selectedTemplate.suggestedConnectorIds.length})</div>
                {selectedTemplate.suggestedConnectorIds.length === 0 ? (
                  <div className="emp-card-subtle" style={{ fontSize: 12 }}>暂无预设推荐连接器</div>
                ) : (
                  <div className="emp-drawer-tool-grid">
                    {selectedTemplate.suggestedConnectorIds.map((reqId) => {
                      const match = connectors.find((c) => sameResource(c.id, reqId) || sameResource(c.name, reqId))
                      return (
                        <div key={reqId} className="emp-drawer-tool-card">
                          <div className="emp-drawer-tool-title">{match?.name ?? reqId}</div>
                          <div className="emp-drawer-tool-status">
                            {match ? (match.status === 'connected' ? '已连接' : '未连接') : '推荐但未上架'}
                          </div>
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>

              {selectedTemplate.redlines && (
                <details className="emp-drawer-redlines">
                  <summary className="emp-form-label" style={{ cursor: 'pointer', marginBottom: 0 }}>
                    边界红线（点击展开）
                  </summary>
                  <div className="emp-card-subtle" style={{ fontSize: 12, marginTop: 8 }}>
                    {selectedTemplate.redlines}
                  </div>
                </details>
              )}

              <div>
                <div className="emp-form-label">推荐技能与连接器（按当前资源库匹配）</div>
                {(() => {
                  const matchedSkills = matchRecommendedResources(
                    selectedTemplate.suggestedSkillIds,
                    skills,
                  )
                  const matchedConnectors = matchRecommendedResources(
                    selectedTemplate.suggestedConnectorIds,
                    connectors,
                  )
                  if (matchedSkills.length === 0 && matchedConnectors.length === 0) {
                    return (
                      <div className="emp-card-subtle" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                        <span style={{ fontSize: 12, color: 'var(--dsw-alias-label-secondary)' }}>
                          当前资源库暂无匹配项，可前往「能力与资源」安装技能或连接器
                        </span>
                        <button
                          type="button"
                          className="emp-btn emp-btn-sm"
                          onClick={() => {
                            setSelectedTemplate(null)
                            onNavigateResources()
                          }}
                        >
                          前往能力与资源
                        </button>
                      </div>
                    )
                  }
                  return (
                    <div className="emp-list">
                      {matchedSkills.map((sk) => (
                        <div key={sk.id} className="emp-step-card" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                          <span>[技能] {sk.name}</span>
                          <span className="emp-pill emp-pill-success">已就绪</span>
                        </div>
                      ))}
                      {matchedConnectors.map((conn) => (
                        <div key={conn.id} className="emp-step-card" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                          <span>[连接器] {conn.name}</span>
                          <span className={conn.status === 'connected' ? 'emp-pill emp-pill-success' : 'emp-pill emp-pill-warn'}>
                            {conn.status === 'connected' ? '已就绪' : '去连接'}
                          </span>
                        </div>
                      ))}
                    </div>
                  )
                })()}
              </div>
            </div>

            <div className="emp-drawer-foot">
              <button
                type="button"
                className="emp-btn"
                onClick={() => {
                  const tpl = selectedTemplate
                  setSelectedTemplate(null)
                  onOpenEditor(undefined, {
                    draft: {
                      name: tpl.name,
                      roleTitle: tpl.roleTitle,
                      responsibilities: tpl.responsibilities,
                      workflow: tpl.workflow,
                      redlines: tpl.redlines ?? '',
                      approvalPolicy: tpl.defaultApprovalPolicy,
                      skillIds: [...tpl.suggestedSkillIds],
                      connectorIds: [...tpl.suggestedConnectorIds],
                    },
                    source: 'heuristic',
                  })
                }}
              >
                自定义配置后入职
              </button>
              <button
                type="button"
                className="emp-btn emp-btn-primary"
                disabled={installingId === selectedTemplate.id}
                onClick={async () => {
                  setInstallingId(selectedTemplate.id)
                  try {
                    await onInstallTemplate(selectedTemplate)
                    setSelectedTemplate(null)
                  } finally {
                    setInstallingId(null)
                  }
                }}
              >
                {installingId === selectedTemplate.id ? '上岗中...' : '就他了！'}
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Installed Experts Modal */}
      {showExpertModal && (
        <div className="emp-modal-backdrop" onClick={() => setShowExpertModal(false)}>
          <div className="emp-modal" onClick={(e) => e.stopPropagation()}>
            <div className="emp-modal-header">
              <h3 className="emp-modal-title">从已安装专家入职</h3>
              <button type="button" className="emp-btn emp-btn-ghost emp-btn-sm" onClick={() => setShowExpertModal(false)}>
                关闭
              </button>
            </div>
            {installedExperts.length === 0 ? (
              <div className="emp-empty">当前没有已安装的专家技能。</div>
            ) : (
              <div className="emp-list">
                {installedExperts.map((exp) => (
                  <div key={exp.id} className="emp-row-card">
                    <div className="emp-row-top">
                      <div>
                        <div style={{ fontWeight: 500 }}>{exp.name}</div>
                        <div style={{ fontSize: 12, color: 'var(--dsw-alias-label-secondary)', marginTop: 2 }}>
                          {exp.description || exp.id}
                        </div>
                      </div>
                      <button
                        type="button"
                        className="emp-btn emp-btn-primary emp-btn-sm"
                        onClick={async () => {
                          await onSaveEmployee({
                            name: exp.name,
                            roleTitle: '专家数字员工',
                            responsibilities: exp.description || `基于专家 ${exp.name} 执行任务`,
                            sourceExpertId: exp.id,
                            enabled: true,
                          })
                          setShowExpertModal(false)
                        }}
                      >
                        入职
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Import Bundle Modal */}
      {showImportModal && (
        <div className="emp-modal-backdrop" onClick={() => setShowImportModal(false)}>
          <div className="emp-modal" onClick={(e) => e.stopPropagation()}>
            <div className="emp-modal-header">
              <h3 className="emp-modal-title">导入员工包</h3>
              <button type="button" className="emp-btn emp-btn-ghost emp-btn-sm" onClick={() => setShowImportModal(false)}>
                关闭
              </button>
            </div>
            <div className="emp-form-field">
              <label className="emp-form-label">粘贴脱敏员工包 JSON</label>
              <textarea
                className="emp-textarea"
                rows={8}
                placeholder='{"kind":"yunwork-employee-bundle", ...}'
                value={importText}
                onChange={(e) => setImportText(e.target.value)}
              />
            </div>
            <div className="emp-modal-footer">
              <button type="button" className="emp-btn" onClick={() => setShowImportModal(false)}>
                取消
              </button>
              <button
                type="button"
                className="emp-btn emp-btn-primary"
                disabled={!importText.trim() || importing}
                onClick={() => void handleImport()}
              >
                {importing ? '导入中...' : '确认导入'}
              </button>
            </div>
          </div>
        </div>
      )}
      {showAiModal && (
        <div className="emp-modal-backdrop" onClick={() => setShowAiModal(false)}>
          <div className="emp-modal" onClick={(e) => e.stopPropagation()}>
            <div className="emp-modal-header">
              <h3 className="emp-modal-title">一句话 AI 定制专属员工</h3>
              <button type="button" className="emp-btn emp-btn-ghost emp-btn-sm" onClick={() => setShowAiModal(false)}>
                关闭
              </button>
            </div>
            <div className="emp-form-field">
              <label className="emp-form-label">描述你希望这位数字员工负责的工作</label>
              <input
                ref={aiInputRef}
                className="emp-input"
                placeholder="例如：帮我配一个每天早上汇总 GitHub PR 和报错日志的研发值班员"
                value={aiGoal}
                onChange={(e) => setAiGoal(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    void handleAiDraft()
                  }
                }}
              />
            </div>
            <div className="emp-modal-footer">
              <button type="button" className="emp-btn" onClick={() => setShowAiModal(false)}>
                取消
              </button>
              <button
                type="button"
                className="emp-btn emp-btn-primary"
                disabled={!aiGoal.trim() || drafting}
                onClick={() => void handleAiDraft()}
              >
                {drafting ? '生成中...' : 'AI 生成岗位'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
