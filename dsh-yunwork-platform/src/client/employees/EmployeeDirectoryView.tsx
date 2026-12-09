import React, { useState } from 'react'
import type {
  DigitalEmployeeApprovalPolicy,
  DigitalEmployeeProfile,
  DigitalEmployeeTaskRun,
  DigitalEmployeeTrigger,
  EmployeeDraftResult,
  EmployeeMemoryProposal,
  YunworkConnectorState,
  YunworkResourceItem,
} from '../../shared.js'
import { ConfirmModal } from './ConfirmModal.js'
import { EmployeeMemoryDrawer } from './EmployeeMemoryDrawer.js'
import { PermissionSettingsView } from './PermissionSettingsView.js'
import {
  APPROVAL_POLICY_LABELS,
  TASK_STATUS_META,
  TRIGGER_TYPE_LABELS,
  buildWebhookUrl,
  formatDisplayTime,
} from './helpers.js'

type WorkspaceTab = 'tasks' | 'profile' | 'capabilities' | 'security' | 'memory' | 'triggers'

interface EmployeeDirectoryViewProps {
  readonly employees: readonly DigitalEmployeeProfile[]
  readonly tasks: readonly DigitalEmployeeTaskRun[]
  readonly memoryProposals: readonly EmployeeMemoryProposal[]
  readonly skills: readonly YunworkResourceItem[]
  readonly connectors: readonly YunworkConnectorState[]
  readonly selectedEmployeeId: string | null
  readonly onSelectEmployee: (id: string | null) => void
  readonly onSaveEmployee: (input: Partial<DigitalEmployeeProfile> & { name: string; roleTitle: string }) => Promise<void>
  readonly onDeleteEmployee: (id: string) => Promise<void>
  readonly onExportEmployee: (id: string) => Promise<void>
  readonly onDispatchTask: (employeeId: string, prompt: string) => Promise<void>
  readonly onCancelTask: (taskId: string) => Promise<void>
  readonly onRetryTask: (taskId: string) => Promise<void>
  readonly onResolveProposal: (proposalId: string, decision: 'approved' | 'rejected') => Promise<void>
  readonly onOpenSession?: (sessionId: string) => void
  readonly onCopySessionId: (sessionId: string) => void
  readonly onNavigateMarket: () => void
  readonly onOpenEditor: (employee?: DigitalEmployeeProfile, draft?: EmployeeDraftResult) => void
  readonly onToast: (message: string, kind?: 'info' | 'success' | 'error') => void
}

export function EmployeeDirectoryView({
  employees,
  tasks,
  memoryProposals,
  skills,
  connectors,
  selectedEmployeeId,
  onSelectEmployee,
  onSaveEmployee,
  onDeleteEmployee,
  onExportEmployee,
  onDispatchTask,
  onCancelTask,
  onRetryTask,
  onResolveProposal,
  onOpenSession,
  onCopySessionId,
  onNavigateMarket,
  onOpenEditor,
  onToast,
}: EmployeeDirectoryViewProps) {
  const [subTab, setSubTab] = useState<WorkspaceTab>('tasks')
  const [dispatchPrompt, setDispatchPrompt] = useState('')
  const [dispatching, setDispatching] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<DigitalEmployeeProfile | null>(null)
  const [showMemoryDrawer, setShowMemoryDrawer] = useState(false)

  const selected = employees.find((e) => e.id === selectedEmployeeId) ?? null

  const [editName, setEditName] = useState('')
  const [editTitle, setEditTitle] = useState('')
  const [editPrompt, setEditPrompt] = useState('')
  const [editPolicy, setEditPolicy] = useState<DigitalEmployeeApprovalPolicy>('auto_approve')
  const [savingProfile, setSavingProfile] = useState(false)

  const syncProfileForm = (emp: DigitalEmployeeProfile) => {
    setEditName(emp.name)
    setEditTitle(emp.roleTitle)
    setEditPrompt(emp.responsibilities)
    setEditPolicy(emp.approvalPolicy)
  }

  if (!selected) {
    return (
      <div className="emp-container">
        <div className="emp-page-header">
          <div>
            <h1 className="emp-page-title">数字员工</h1>
            <p className="emp-page-sub">
              管理已上岗的数字员工，查看每位员工的任务记录、记忆与触发器。
            </p>
          </div>
          <button type="button" className="emp-btn emp-btn-primary" onClick={onNavigateMarket}>
            去招聘市场
          </button>
        </div>

        {employees.length === 0 ? (
          <div className="emp-empty">
            还没有数字员工，点击右上角「去招聘市场」一键上岗。
          </div>
        ) : (
          <div className="emp-grid-3">
            {employees.map((emp) => {
              const empTasks = tasks.filter((t) => t.employeeId === emp.id)
              const runningCount = empTasks.filter((t) => t.status === 'running').length
              return (
                <div
                  key={emp.id}
                  className="emp-card"
                  style={{ cursor: 'pointer', display: 'flex', flexDirection: 'column', gap: 10 }}
                  onClick={() => {
                    syncProfileForm(emp)
                    setSubTab('tasks')
                    onSelectEmployee(emp.id)
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                      <span
                        className={`emp-nav-dot ${
                          runningCount > 0 ? 'busy' : emp.enabled ? 'online' : ''
                        }`}
                      />
                      <span style={{ fontSize: 15, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {emp.name}
                      </span>
                    </div>
                    <span className="emp-pill">
                      {emp.enabled ? '已启用' : '已停用'}
                    </span>
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--dsw-alias-label-caption)' }}>
                    {emp.roleTitle || '数字员工'}
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--dsw-alias-label-secondary)' }}>
                    任务 {empTasks.length} · 触发器 {emp.triggers.length} · 更新于{' '}
                    {formatDisplayTime(emp.updatedAt)}
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>
    )
  }

  const empTasks = tasks.filter((t) => t.employeeId === selected.id)
  const empProposals = memoryProposals.filter(
    (p) => p.employeeId === selected.id && p.status === 'pending',
  )
  const runningCount = empTasks.filter((t) => t.status === 'running').length

  return (
    <div className="emp-container">
      <div className="emp-breadcrumb">
        <button
          type="button"
          className="emp-breadcrumb-link"
          onClick={() => onSelectEmployee(null)}
        >
          数字员工
        </button>
        <span>/</span>
        <span>{selected.name}</span>
      </div>

      <div className="emp-page-header">
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span
              className={`emp-nav-dot ${
                runningCount > 0 ? 'busy' : selected.enabled ? 'online' : ''
              }`}
              style={{ width: 8, height: 8 }}
            />
            <h1 className="emp-page-title">{selected.name}</h1>
            <span className="emp-pill">
              {APPROVAL_POLICY_LABELS[selected.approvalPolicy] ?? selected.approvalPolicy}
            </span>
          </div>
          <p className="emp-page-sub">{selected.roleTitle || '数字员工'}</p>
        </div>

        <div className="emp-row-actions">
          <button
            type="button"
            className="emp-btn emp-btn-sm"
            onClick={() =>
              void onSaveEmployee({
                ...selected,
                enabled: !selected.enabled,
              })
            }
          >
            {selected.enabled ? '停用' : '启用'}
          </button>
          <button
            type="button"
            className="emp-btn emp-btn-sm"
            onClick={() => void onExportEmployee(selected.id)}
          >
            导出员工包
          </button>
          <button
            type="button"
            className="emp-btn emp-btn-danger emp-btn-sm"
            onClick={() => setDeleteTarget(selected)}
          >
            移除
          </button>
        </div>
      </div>

      {/* Inline Dispatch */}
      <div className="emp-dispatch-card">
        <textarea
          className="emp-dispatch-textarea"
          placeholder={`向 ${selected.name} 派发任务…（Ctrl/Cmd + Enter 发送）`}
          value={dispatchPrompt}
          onChange={(e) => setDispatchPrompt(e.target.value)}
          onKeyDown={(e) => {
            if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
              e.preventDefault()
              if (dispatchPrompt.trim() && !dispatching) {
                setDispatching(true)
                void onDispatchTask(selected.id, dispatchPrompt.trim()).finally(() => {
                  setDispatchPrompt('')
                  setDispatching(false)
                })
              }
            }
          }}
        />
        <div className="emp-dispatch-footer">
          <span style={{ fontSize: 12, color: 'var(--dsw-alias-label-caption)' }}>
            最近更新：{formatDisplayTime(selected.updatedAt)}
          </span>
          <button
            type="button"
            className="emp-btn emp-btn-primary emp-btn-sm"
            disabled={!dispatchPrompt.trim() || dispatching}
            onClick={() => {
              setDispatching(true)
              void onDispatchTask(selected.id, dispatchPrompt.trim()).finally(() => {
                setDispatchPrompt('')
                setDispatching(false)
              })
            }}
          >
            {dispatching ? '派发中...' : '派发任务'}
          </button>
        </div>
      </div>

      {/* 2px Underline Sub-tabs */}
      <div className="emp-tabs">
        <button
          type="button"
          className={`emp-tab ${subTab === 'tasks' ? 'active' : ''}`}
          onClick={() => setSubTab('tasks')}
        >
          任务记录 ({empTasks.length})
        </button>
        <button
          type="button"
          className={`emp-tab ${subTab === 'profile' ? 'active' : ''}`}
          onClick={() => {
            syncProfileForm(selected)
            setSubTab('profile')
          }}
        >
          岗位档案
        </button>
        <button
          type="button"
          className={`emp-tab ${subTab === 'capabilities' ? 'active' : ''}`}
          onClick={() => setSubTab('capabilities')}
        >
          技能与连接器 ({selected.skillIds.length + selected.connectorIds.length})
        </button>
        <button
          type="button"
          className={`emp-tab ${subTab === 'security' ? 'active' : ''}`}
          onClick={() => setSubTab('security')}
        >
          安全与权限
        </button>
        <button
          type="button"
          className={`emp-tab ${subTab === 'memory' ? 'active' : ''}`}
          onClick={() => setSubTab('memory')}
        >
          记忆与提案 ({empProposals.length})
        </button>
        <button
          type="button"
          className={`emp-tab ${subTab === 'triggers' ? 'active' : ''}`}
          onClick={() => setSubTab('triggers')}
        >
          触发器 ({selected.triggers.length})
        </button>
      </div>

      {subTab === 'tasks' && (
        <div className="emp-list">
          {empTasks.length === 0 ? (
            <div className="emp-empty">该员工暂无任务记录。</div>
          ) : (
            empTasks.map((task) => (
              <div key={task.id} className="emp-row-card">
                <div className="emp-row-top">
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ fontWeight: 500 }}>{task.prompt}</div>
                    <div className="emp-row-meta">
                      <span className="emp-pill">
                        {TASK_STATUS_META[task.status]?.label ?? task.status}
                      </span>
                      <span>创建于 {formatDisplayTime(task.createdAt)}</span>
                      {task.finishedAt && <span>结束于 {formatDisplayTime(task.finishedAt)}</span>}
                    </div>
                  </div>
                  <div className="emp-row-actions">
                    {(task.status === 'queued' || task.status === 'running') && (
                      <button
                        type="button"
                        className="emp-btn emp-btn-danger emp-btn-sm"
                        onClick={() => void onCancelTask(task.id)}
                      >
                        取消
                      </button>
                    )}
                    {(task.status === 'failed' || task.status === 'cancelled') && (
                      <button
                        type="button"
                        className="emp-btn emp-btn-sm"
                        onClick={() => void onRetryTask(task.id)}
                      >
                        重试
                      </button>
                    )}
                    {task.sessionId && (
                      <button
                        type="button"
                        className="emp-btn emp-btn-sm"
                        onClick={() => {
                          if (onOpenSession) {
                            onOpenSession(task.sessionId!)
                          } else {
                            onCopySessionId(task.sessionId!)
                          }
                        }}
                      >
                        打开对话
                      </button>
                    )}
                  </div>
                </div>
                {task.error && <div className="emp-error-box">{task.error}</div>}
                {(task.output || task.summary) && (
                  <div className="emp-output-box">{task.output || task.summary}</div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {subTab === 'profile' && (
        <div className="emp-card">
          <div className="emp-form-field">
            <label className="emp-form-label">员工名称</label>
            <input
              className="emp-input"
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
            />
          </div>
          <div className="emp-form-field">
            <label className="emp-form-label">岗位头衔</label>
            <input
              className="emp-input"
              value={editTitle}
              onChange={(e) => setEditTitle(e.target.value)}
            />
          </div>
          <div className="emp-form-field">
            <label className="emp-form-label">审批策略</label>
            <select
              className="emp-select"
              value={editPolicy}
              onChange={(e) =>
                setEditPolicy(e.target.value as DigitalEmployeeApprovalPolicy)
              }
            >
              <option value="auto_approve">自动执行</option>
              <option value="ask_high_risk">高风险审批</option>
              <option value="ask_all">每次需审批</option>
            </select>
          </div>
          <div className="emp-form-field">
            <label className="emp-form-label">岗位职责 / System Prompt</label>
            <textarea
              className="emp-textarea"
              rows={6}
              value={editPrompt}
              onChange={(e) => setEditPrompt(e.target.value)}
            />
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
            <button
              type="button"
              className="emp-btn"
              onClick={() => onOpenEditor(selected)}
            >
              完整配置（含技能/连接器/触发器）
            </button>
            <button
              type="button"
              className="emp-btn emp-btn-primary"
              disabled={!editName.trim() || savingProfile}
              onClick={async () => {
                setSavingProfile(true)
                try {
                  await onSaveEmployee({
                    ...selected,
                    name: editName.trim(),
                    roleTitle: editTitle.trim() || '数字员工',
                    responsibilities: editPrompt.trim(),
                    approvalPolicy: editPolicy,
                  })
                  onToast('岗位档案已保存', 'success')
                } finally {
                  setSavingProfile(false)
                }
              }}
            >
              {savingProfile ? '保存中...' : '保存修改'}
            </button>
          </div>
        </div>
      )}

      {subTab === 'capabilities' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <button
              type="button"
              className="emp-btn emp-btn-primary emp-btn-sm"
              onClick={() => onOpenEditor(selected)}
            >
              配置技能与连接器
            </button>
          </div>

          <div className="emp-card">
            <div style={{ fontWeight: 600, marginBottom: 8 }}>
              已绑定技能 ({selected.skillIds.length})
            </div>
            {selected.skillIds.length === 0 ? (
              <div style={{ fontSize: 12, color: 'var(--dsw-alias-label-secondary)' }}>
                暂未绑定技能。
              </div>
            ) : (
              <div className="emp-cap-list">
                {selected.skillIds.map((id) => {
                  const sk = skills.find((s) => s.id === id)
                  return (
                    <span key={id} className="emp-pill">
                      {sk?.name ?? id}
                    </span>
                  )
                })}
              </div>
            )}
          </div>

          <div className="emp-card">
            <div style={{ fontWeight: 600, marginBottom: 8 }}>
              关联连接器 ({selected.connectorIds.length})
            </div>
            {selected.connectorIds.length === 0 ? (
              <div style={{ fontSize: 12, color: 'var(--dsw-alias-label-secondary)' }}>
                暂未关联连接器。
              </div>
            ) : (
              <div className="emp-list">
                {selected.connectorIds.map((id) => {
                  const conn = connectors.find((c) => c.id === id)
                  const ready = conn ? conn.status === 'connected' : false
                  return (
                    <div key={id} className="emp-row-card">
                      <div className="emp-row-top">
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <span className={`emp-nav-dot ${ready ? 'online' : ''}`} />
                          <span>{conn?.name ?? id}</span>
                        </div>
                        <span className={ready ? 'emp-pill emp-pill-success' : 'emp-pill emp-pill-warn'}>
                          {conn?.status ?? '未检测'}
                        </span>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {subTab === 'security' && (
        <PermissionSettingsView employee={selected} onToast={onToast} />
      )}

      {subTab === 'memory' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div className="emp-card" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div>
              <div style={{ fontWeight: 500 }}>长期记忆库</div>
              <div style={{ fontSize: 12, color: 'var(--dsw-alias-label-secondary)' }}>
                查看、编辑或回滚 {selected.name} 的长期记忆条目。
              </div>
            </div>
            <button
              type="button"
              className="emp-btn emp-btn-primary emp-btn-sm"
              onClick={() => setShowMemoryDrawer(true)}
            >
              打开记忆抽屉
            </button>
          </div>

          {empProposals.length === 0 ? (
            <div className="emp-empty">暂无待审核的记忆提案。</div>
          ) : (
            <div className="emp-list">
              {empProposals.map((p) => (
                <div key={p.id} className="emp-row-card">
                  <div className="emp-row-top">
                    <div>
                      <div style={{ fontWeight: 500 }}>{p.title}</div>
                      <div style={{ fontSize: 12, color: 'var(--dsw-alias-label-secondary)', marginTop: 4 }}>
                        {p.content}
                      </div>
                      <div className="emp-row-meta">
                        <span>提交于 {formatDisplayTime(p.createdAt)}</span>
                      </div>
                    </div>
                    <div className="emp-row-actions">
                      <button
                        type="button"
                        className="emp-btn emp-btn-primary emp-btn-sm"
                        onClick={() => void onResolveProposal(p.id, 'approved')}
                      >
                        采纳
                      </button>
                      <button
                        type="button"
                        className="emp-btn emp-btn-sm"
                        onClick={() => void onResolveProposal(p.id, 'rejected')}
                      >
                        忽略
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {subTab === 'triggers' && (
        <div className="emp-list">
          <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 4 }}>
            <button
              type="button"
              className="emp-btn emp-btn-primary emp-btn-sm"
              onClick={() => onOpenEditor(selected)}
            >
              + 新增 / 管理触发器
            </button>
          </div>
          {selected.triggers.length === 0 ? (
            <div className="emp-empty">
              <div>该员工暂未配置定时或 Webhook 触发器。</div>
              <div style={{ marginTop: 10 }}>
                <button
                  type="button"
                  className="emp-btn emp-btn-primary emp-btn-sm"
                  onClick={() => onOpenEditor(selected)}
                >
                  + 新增 / 管理触发器
                </button>
              </div>
            </div>
          ) : (
            selected.triggers.map((trg: DigitalEmployeeTrigger) => (
              <div key={trg.id} className="emp-row-card">
                <div className="emp-row-top">
                  <div>
                    <div style={{ fontWeight: 500 }}>
                      {trg.label || TRIGGER_TYPE_LABELS[trg.type] || trg.type}
                    </div>
                    <div className="emp-row-meta">
                      <span className="emp-pill">{trg.enabled ? '已启用' : '已停用'}</span>
                      {trg.cronExpr && <span>Cron: {trg.cronExpr}</span>}
                      {trg.nextRunAt && <span>下次执行: {formatDisplayTime(trg.nextRunAt)}</span>}
                      {trg.type === 'webhook' && (
                        <span>Webhook: {buildWebhookUrl(selected.id, trg.id)}</span>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="emp-btn emp-btn-sm"
                    onClick={() =>
                      void onDispatchTask(
                        selected.id,
                        trg.promptTemplate || `手动试跑触发器：${trg.label || trg.id}`,
                      )
                    }
                  >
                    立即试跑
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {showMemoryDrawer && (
        <EmployeeMemoryDrawer
          employee={selected}
          onClose={() => setShowMemoryDrawer(false)}
          onProposalsChanged={() => onToast('记忆已更新', 'success')}
        />
      )}

      {deleteTarget && (
        <ConfirmModal
          title="移除数字员工"
          message={`确定要移除「${deleteTarget.name}」吗？该操作不可恢复。`}
          confirmLabel="确认移除"
          onCancel={() => setDeleteTarget(null)}
          onConfirm={async () => {
            await onDeleteEmployee(deleteTarget.id)
            setDeleteTarget(null)
            onSelectEmployee(null)
          }}
        />
      )}
    </div>
  )
}
