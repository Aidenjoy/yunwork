import React, { useState } from 'react'
import type {
  DigitalEmployeeProfile,
  DigitalEmployeeTemplate,
  EmployeeDraftResult,
  YunworkResourceItem,
} from '../../shared.js'
import { APPROVAL_POLICY_LABELS, parseShareBundleJson } from './helpers.js'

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
  readonly onInstallTemplate: (template: DigitalEmployeeTemplate) => Promise<void>
  readonly onSaveEmployee: (input: Partial<DigitalEmployeeProfile> & { name: string; roleTitle: string }) => Promise<void>
  readonly onDraftEmployee: (goal: string) => Promise<EmployeeDraftResult>
  readonly onOpenEditor: (employee?: DigitalEmployeeProfile, draft?: EmployeeDraftResult) => void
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
  onInstallTemplate,
  onSaveEmployee,
  onDraftEmployee,
  onOpenEditor,
  onImportBundle,
  onToast,
}: RecruitmentMarketViewProps) {
  const [category, setCategory] = useState<CategoryFilter>('all')
  const [aiGoal, setAiGoal] = useState('')
  const [drafting, setDrafting] = useState(false)
  const [selectedTemplate, setSelectedTemplate] = useState<DigitalEmployeeTemplate | null>(null)
  const [installingId, setInstallingId] = useState<string | null>(null)

  const [showExpertModal, setShowExpertModal] = useState(false)
  const [showImportModal, setShowImportModal] = useState(false)
  const [importText, setImportText] = useState('')
  const [importing, setImporting] = useState(false)

  const filteredTemplates =
    category === 'all'
      ? templates
      : templates.filter((t) => (t.category ?? 'support_collab') === category)

  const handleAiDraft = async () => {
    const goal = aiGoal.trim()
    if (!goal || drafting) return
    setDrafting(true)
    try {
      const res = await onDraftEmployee(goal)
      setAiGoal('')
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
          <h1 className="emp-page-title">招聘市场</h1>
          <p className="emp-page-sub">
            点击岗位卡片查看能力详情与工作流，一键上岗或用一句话 AI 定制专属数字员工。
          </p>
        </div>
        <div className="emp-row-actions">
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

      {/* Inline AI Custom Role */}
      <div className="emp-dispatch-card">
        <div style={{ fontSize: 13, fontWeight: 500, marginBottom: 8 }}>
          一句话 AI 定制岗位
        </div>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
          <input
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

      {/* Category Tabs */}
      <div className="emp-tabs">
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

      {/* Template Grid */}
      {filteredTemplates.length === 0 ? (
        <div className="emp-empty">当前分类下暂无岗位模板，可尝试切换其他分类或使用上方 AI 定制岗位。</div>
      ) : (
        <div className="emp-grid-2">
          {filteredTemplates.map((tpl) => {
          const caps = splitLines(tpl.responsibilities).slice(0, 3)
          return (
            <div
              key={tpl.id}
              className="emp-card"
              style={{
                cursor: 'pointer',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                gap: 12,
              }}
              onClick={() => setSelectedTemplate(tpl)}
            >
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <div className="emp-avatar-badge">{tpl.name.slice(0, 1)}</div>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                      <div style={{ fontSize: 15, fontWeight: 600 }}>{tpl.name}</div>
                      <span className="emp-pill">
                        {APPROVAL_POLICY_LABELS[tpl.defaultApprovalPolicy] ?? tpl.defaultApprovalPolicy}
                      </span>
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--dsw-alias-label-secondary)', marginTop: 2 }}>
                      {tpl.roleTitle}
                    </div>
                  </div>
                </div>
                <div
                  style={{
                    fontSize: 13,
                    color: 'var(--dsw-alias-label-secondary)',
                    marginTop: 10,
                    display: '-webkit-box',
                    WebkitLineClamp: 2,
                    WebkitBoxOrient: 'vertical',
                    overflow: 'hidden',
                  }}
                >
                  {tpl.summary}
                </div>
              </div>

              <div className="emp-cap-list">
                {caps.map((c, idx) => (
                  <span key={idx} className="emp-pill">
                    {c.length > 14 ? `${c.slice(0, 14)}…` : c}
                  </span>
                ))}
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
                <div className="emp-avatar-badge">{selectedTemplate.name.slice(0, 1)}</div>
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
                <div className="emp-form-label">核心职责与能力</div>
                <div className="emp-list">
                  {splitLines(selectedTemplate.responsibilities).map((item, idx) => (
                    <div key={idx} className="emp-step-card">
                      {item}
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <div className="emp-form-label">工作风格</div>
                <div className="emp-cap-list">
                  <span className="emp-pill">结果导向</span>
                  <span className="emp-pill">证据驱动</span>
                  <span className="emp-pill">红线优先</span>
                  <span className="emp-pill">
                    {APPROVAL_POLICY_LABELS[selectedTemplate.defaultApprovalPolicy] ??
                      selectedTemplate.defaultApprovalPolicy}
                  </span>
                </div>
              </div>

              {selectedTemplate.workMode && (
                <div>
                  <div className="emp-form-label">工作模式</div>
                  <div className="emp-card-subtle" style={{ fontSize: 12, lineHeight: 1.7 }}>
                    {selectedTemplate.workMode}
                  </div>
                </div>
              )}

              {selectedTemplate.suggestedSkillIds.length > 0 && (
                <div>
                  <div className="emp-form-label">推荐技能</div>
                  <div className="emp-cap-list">
                    {selectedTemplate.suggestedSkillIds.map((id) => (
                      <span key={id} className="emp-pill">
                        {id}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {selectedTemplate.suggestedConnectorIds.length > 0 && (
                <div>
                  <div className="emp-form-label">推荐连接器</div>
                  <div className="emp-cap-list">
                    {selectedTemplate.suggestedConnectorIds.map((id) => (
                      <span key={id} className="emp-pill">
                        {id}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              <div>
                <div className="emp-form-label">标准工作流</div>
                <div className="emp-list">
                  {splitLines(selectedTemplate.workflow).map((step, idx) => (
                    <div key={idx} className="emp-step-card">
                      <span style={{ fontWeight: 600, marginRight: 6 }}>{idx + 1}.</span>
                      {step}
                    </div>
                  ))}
                </div>
              </div>

              {selectedTemplate.redlines && (
                <div>
                  <div className="emp-form-label">边界红线</div>
                  <div className="emp-card-subtle" style={{ fontSize: 12 }}>
                    {selectedTemplate.redlines}
                  </div>
                </div>
              )}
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
    </div>
  )
}
