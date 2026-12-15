import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type {
  DigitalEmployeeApprovalPolicy,
  DigitalEmployeeProfile,
  DigitalEmployeeSecurityRuleView,
  DigitalEmployeeTaskApproval,
  DigitalEmployeeTaskRun,
  DigitalEmployeeTemplate,
  DigitalEmployeeTrigger,
  EmployeeDraftResult,
  EmployeeMemoryProposal,
  EmployeeModelOption,
  EmployeePendingQuestion,
  EmployeeSessionMessage,
  YunworkConnectorState,
  YunworkResourceItem,
} from '../../shared.js'
import {
  answerEmployeeQuestion,
  fetchEmployeeModels,
  fetchEmployeeSecurity,
  fetchEmployeeSessionMessages,
  triggerTask,
} from './api.js'
import { ConfirmModal } from './ConfirmModal.js'
import { DirectoryBrowser } from './DirectoryBrowser.js'
import { MemoryVersionDrawer } from './MemoryVersionDrawer.js'
import { EmployeeMemoryDrawer } from './EmployeeMemoryDrawer.js'
import { MarkdownView } from './MarkdownView.js'
import { ModelPicker } from './ModelPicker.js'
import type { ModelPickerStatus } from './ModelPicker.js'
import { PermissionSettingsView } from './PermissionSettingsView.js'
import { RoleAvatar, inferRoleKey } from './RoleAvatar.js'
import {
  TASK_STATUS_META,
  TRIGGER_TYPE_LABELS,
  buildWebhookUrl,
  formatDisplayTime,
  formatDuration,
  formatSecuritySeverity,
  formatTriggerHumanSummary,
  truncateMiddlePath,
} from './helpers.js'
import { useCopyFeedback } from './useCopyFeedback.js'

type ManageTab = 'profile' | 'capabilities' | 'memory' | 'triggers' | 'security'

interface EmployeeDirectoryViewProps {
  readonly employees: readonly DigitalEmployeeProfile[]
  readonly templates: readonly DigitalEmployeeTemplate[]
  readonly tasks: readonly DigitalEmployeeTaskRun[]
  readonly memoryProposals: readonly EmployeeMemoryProposal[]
  readonly skills: readonly YunworkResourceItem[]
  readonly connectors: readonly YunworkConnectorState[]
  readonly selectedEmployeeId: string | null
  readonly selectedTaskId?: string | null
  readonly initialManageTab?: 'memory' | null
  readonly onSelectEmployee: (id: string | null) => void
  readonly onSelectTask?: (taskId: string | null) => void
  readonly onSaveEmployee: (input: Partial<DigitalEmployeeProfile> & { name: string; roleTitle: string }) => Promise<unknown>
  readonly onDeleteEmployee: (id: string) => Promise<void>
  readonly onExportEmployee: (id: string) => Promise<void>
  readonly onDispatchTask: (employeeId: string, prompt: string) => Promise<void>
  readonly onApproveTask: (taskId: string, approved: boolean) => Promise<void>
  readonly onCancelTask: (taskId: string) => Promise<void>
  readonly onResolveProposal: (proposalId: string, decision: 'approved' | 'rejected') => Promise<void>
  readonly onOpenSession?: (sessionId: string) => void
  readonly onCopySessionId: (sessionId: string) => void
  readonly onNavigateMarket: () => void
  readonly onOpenEditor: (employee?: DigitalEmployeeProfile, draft?: EmployeeDraftResult) => void
  readonly onRefreshAll: () => Promise<void>
  readonly onToast: (message: string, kind?: 'info' | 'success' | 'error') => void
}

/** The last path segment, which is what a working-directory chip shows. */
function pathTail(path: string): string {
  const parts = path.split(/[\\/]+/).filter((part) => part !== '')
  return parts.length === 0 ? path : parts[parts.length - 1] ?? path
}

/** Props of the approval card drawn inside the message column. */
interface ApprovalCardProps {
  readonly approval: DigitalEmployeeTaskApproval | undefined
  /** The guard rule the approval names, once the security catalogue has been read. */
  readonly rule: DigitalEmployeeSecurityRuleView | undefined
  readonly onDecide: (approved: boolean) => void
}

/**
 * The inline approval request for a task that hit a guard.
 *
 * The record names a rule id and a severity; the human sentence the runner built
 * (`summary`) already carries the reason and, for guard hits, the remediation.
 * The catalogue adds the structured rule title, description and remediation, and
 * every one of those fields is optional here: a record without them renders the
 * sentence alone rather than a row of empty labels.
 */
function ApprovalCard({ approval, rule, onDecide }: ApprovalCardProps) {
  const severityCode = approval?.severity ?? rule?.severity
  const severity = formatSecuritySeverity(severityCode)
  const summary =
    approval?.summary ??
    approval?.toolName ??
    '该操作命中安全策略，请确认是否放行。'
  return (
    <div className="yunEmpApprovalBox emp-approval-card">
      <div className="emp-approval-head">
        <strong>需要安全审批</strong>
        {severity !== null && (
          <span className={severityCode === 'CRITICAL' ? 'emp-pill emp-pill-error' : 'emp-pill emp-pill-warn'}>
            严重级别：{severity}
          </span>
        )}
        {approval?.toolName !== undefined && approval.toolName !== '' && (
          <span className="emp-pill">{approval.toolName}</span>
        )}
      </div>
      <div className="emp-approval-summary">{summary}</div>
      {rule !== undefined && (
        <div className="emp-approval-rule">
          <span className="emp-approval-label">命中规则</span>
          <span>
            {rule.title}（{rule.id}）：{rule.description}
          </span>
        </div>
      )}
      {rule !== undefined && rule.remediation.trim() !== '' && (
        <div className="emp-approval-fix">
          <span className="emp-approval-label">修复建议</span>
          <span>{rule.remediation}</span>
        </div>
      )}
      <div className="emp-row-actions">
        <button type="button" className="emp-btn emp-btn-primary emp-btn-sm" onClick={() => onDecide(true)}>
          允许执行
        </button>
        <button type="button" className="emp-btn emp-btn-danger emp-btn-sm" onClick={() => onDecide(false)}>
          拒绝
        </button>
      </div>
    </div>
  )
}

export function EmployeeDirectoryView({
  employees,
  templates,
  tasks,
  memoryProposals,
  skills,
  connectors,
  selectedEmployeeId,
  selectedTaskId: externalTaskId,
  initialManageTab,
  onSelectEmployee,
  onSelectTask,
  onSaveEmployee,
  onDeleteEmployee,
  onExportEmployee,
  onDispatchTask,
  onApproveTask,
  onCancelTask,
  onResolveProposal,
  onOpenSession,
  onCopySessionId,
  onNavigateMarket,
  onOpenEditor,
  onRefreshAll,
  onToast,
}: EmployeeDirectoryViewProps) {
  const [viewMode, setViewMode] = useState<'chat' | 'manage'>('chat')
  const [manageTab, setManageTab] = useState<ManageTab>('profile')
  useEffect(() => {
    if (initialManageTab === 'memory') {
      setViewMode('manage')
      setManageTab('memory')
    }
  }, [initialManageTab, selectedEmployeeId])
  const [showVersionDrawer, setShowVersionDrawer] = useState(false)
  const [taskListTab, setTaskListTab] = useState<'chat' | 'auto'>('chat')
  const [taskQuery, setTaskQuery] = useState('')
  const [activeTaskId, setActiveTaskId] = useState<string | null>(externalTaskId ?? null)
  const [messages, setMessages] = useState<readonly EmployeeSessionMessage[]>([])
  const [pendingQuestion, setPendingQuestion] = useState<EmployeePendingQuestion | null>(null)
  const [questionSelections, setQuestionSelections] = useState<Record<string, string[]>>({})
  const [questionCustom, setQuestionCustom] = useState<Record<string, string>>({})
  const [submittingQuestion, setSubmittingQuestion] = useState(false)
  const [loadingMessages, setLoadingMessages] = useState(false)
  const [composerText, setComposerText] = useState('')
  const [cwdPath, setCwdPath] = useState('')
  const [showDirBrowser, setShowDirBrowser] = useState(false)
  const [showCapMenu, setShowCapMenu] = useState(false)
  const [showPolicyMenu, setShowPolicyMenu] = useState(false)
  const [models, setModels] = useState<readonly EmployeeModelOption[]>([])
  const [modelStatus, setModelStatus] = useState<ModelPickerStatus>('loading')
  const [modelError, setModelError] = useState('')
  const [selectedModel, setSelectedModel] = useState('')
  const [securityRules, setSecurityRules] = useState<readonly DigitalEmployeeSecurityRuleView[]>([])
  const [sending, setSending] = useState(false)

  const [deleteTarget, setDeleteTarget] = useState<DigitalEmployeeProfile | null>(null)
  const [showMemoryDrawer, setShowMemoryDrawer] = useState(false)

  const selected = employees.find((e) => e.id === selectedEmployeeId) ?? null
  const empTasks = selected ? tasks.filter((t) => t.employeeId === selected.id) : []
  const activeTask = activeTaskId ? empTasks.find((t) => t.id === activeTaskId) ?? null : null
  const generating =
    activeTask !== null && (activeTask.status === 'running' || activeTask.status === 'queued')
  /** Once a task exists the session has a working directory of its own: it is locked. */
  const cwdLocked = activeTask !== null

  const [editName, setEditName] = useState('')
  const [editTitle, setEditTitle] = useState('')
  const [editPrompt, setEditPrompt] = useState('')
  const [editPolicy, setEditPolicy] = useState<DigitalEmployeeApprovalPolicy>('auto_approve')
  const [savingProfile, setSavingProfile] = useState(false)

  const composerRef = useRef<HTMLTextAreaElement | null>(null)
  const { copiedKey, copy } = useCopyFeedback()

  useEffect(() => {
    if (externalTaskId !== undefined) {
      setActiveTaskId(externalTaskId)
      setViewMode('chat')
    }
  }, [externalTaskId])

  useEffect(() => {
    setViewMode('chat')
    setCwdPath(selected?.cwd ?? '')
    setShowCapMenu(false)
    setShowDirBrowser(false)
  }, [selected?.id, selected?.cwd])

  /** Read the account's models; the picker distinguishes the three outcomes. */
  const loadModels = useCallback(async () => {
    setModelStatus('loading')
    setModelError('')
    try {
      const res = await fetchEmployeeModels()
      const items = res.items ?? []
      setModels(items)
      setSelectedModel((prev) => {
        if (prev && items.some((m) => m.id === prev)) return prev
        if (res.defaultModelId && items.some((m) => m.id === res.defaultModelId)) return res.defaultModelId
        return items[0]?.id || ''
      })
      setModelStatus('ready')
    } catch (err) {
      setModels([])
      setModelStatus('error')
      setModelError(err instanceof Error ? err.message : '模型列表加载失败')
    }
  }, [])

  useEffect(() => {
    void loadModels()
  }, [loadModels])

  /**
   * The guard catalogue, read only while an approval is on screen: the approval
   * record carries the rule id but not the rule's remediation, and the catalogue
   * is the only place that sentence exists.
   */
  useEffect(() => {
    if (activeTask?.status !== 'waiting_approval' || selected === null) return
    let cancelled = false
    void fetchEmployeeSecurity(selected.id)
      .then((res) => {
        if (cancelled) return
        setSecurityRules(res.catalog.rules ?? [])
      })
      .catch(() => {
        if (cancelled) return
        setSecurityRules([])
      })
    return () => {
      cancelled = true
    }
  }, [activeTask?.status, selected?.id])

  const syncProfileForm = (emp: DigitalEmployeeProfile) => {
    setEditName(emp.name)
    setEditTitle(emp.roleTitle)
    setEditPrompt(emp.responsibilities)
    setEditPolicy(emp.approvalPolicy)
  }

  const loadMessages = useCallback(async (silent = false) => {
    if (!selected || !activeTask) {
      setMessages([])
      setPendingQuestion(null)
      return
    }
    if (!silent) setLoadingMessages(true)
    try {
      const res = await fetchEmployeeSessionMessages({
        employeeId: selected.id,
        ...(activeTask.sessionId ? { sessionId: activeTask.sessionId } : { taskId: activeTask.id }),
      })
      setMessages(res.items)
      setPendingQuestion(res.pendingQuestion ?? null)
    } catch {
      if (!silent) setMessages([])
    } finally {
      if (!silent) setLoadingMessages(false)
    }
  }, [selected, activeTask?.id, activeTask?.sessionId, activeTask?.status, activeTask?.output])

  useEffect(() => {
    void loadMessages(false)
  }, [loadMessages])

  useEffect(() => {
    if (!activeTask || (activeTask.status !== 'running' && activeTask.status !== 'queued')) return
    const timer = window.setInterval(() => {
      void loadMessages(true)
    }, 1000)
    return () => window.clearInterval(timer)
  }, [activeTask?.id, activeTask?.status, loadMessages])

  const effectiveModel = useMemo(
    () => models.find((m) => m.id === selectedModel) ?? models[0],
    [models, selectedModel],
  )

  const handleSendChat = useCallback(async () => {
    if (!selected || !composerText.trim() || sending) return
    const text = composerText.trim()
    setSending(true)
    try {
      const res = await triggerTask({
        employeeId: selected.id,
        prompt: text,
        ...(activeTask?.id ? { reuseTaskId: activeTask.id } : {}),
        ...(activeTask?.sessionId ? { reuseSessionId: activeTask.sessionId } : {}),
        ...(cwdPath.trim() ? { cwd: cwdPath.trim() } : {}),
        // The model rides with each send rather than being stored on the employee:
        // switching it changes the next task, not the session's history.
        ...(effectiveModel ? { model: effectiveModel.id, provider: effectiveModel.provider } : {}),
      })
      setComposerText('')
      setActiveTaskId(res.task.id)
      onSelectTask?.(res.task.id)
      await onRefreshAll()
    } catch (err) {
      onToast(err instanceof Error ? err.message : '发送失败', 'error')
    } finally {
      setSending(false)
      composerRef.current?.focus()
    }
  }, [
    selected,
    composerText,
    sending,
    effectiveModel,
    activeTask?.id,
    activeTask?.sessionId,
    cwdPath,
    onSelectTask,
    onRefreshAll,
    onToast,
  ])

  const canRetryActiveTask =
    activeTask !== null && (activeTask.status === 'failed' || activeTask.status === 'cancelled')

  const handleRetryActiveTask = useCallback(async () => {
    if (!selected || !canRetryActiveTask || !activeTask || sending || generating) return
    setSending(true)
    try {
      const res = await triggerTask({
        employeeId: selected.id,
        prompt: activeTask.prompt,
        reuseTaskId: activeTask.id,
        ...(activeTask.sessionId ? { reuseSessionId: activeTask.sessionId } : {}),
        retry: true,
        ...(cwdPath.trim() ? { cwd: cwdPath.trim() } : {}),
        ...(effectiveModel ? { model: effectiveModel.id, provider: effectiveModel.provider } : {}),
      })
      setActiveTaskId(res.task.id)
      onSelectTask?.(res.task.id)
      await onRefreshAll()
      void loadMessages(true)
    } catch (err) {
      onToast(err instanceof Error ? err.message : '重试失败', 'error')
    } finally {
      setSending(false)
      composerRef.current?.focus()
    }
  }, [
    selected,
    activeTask,
    sending,
    generating,
    cwdPath,
    effectiveModel,
    onSelectTask,
    onRefreshAll,
    loadMessages,
    onToast,
  ])

  const lastAssistantId = useMemo(() => {
    for (let index = messages.length - 1; index >= 0; index -= 1) {
      const message = messages[index]
      if (message !== undefined && message.role === 'assistant') return message.id
    }
    return null
  }, [messages])

  if (!selected) {
    return (
      <div className="emp-container">
        <div className="emp-page-header">
          <div>
            <h1 className="emp-page-title">数字员工</h1>
            <p className="emp-page-sub">
              选择一位数字员工进入独立对话空间，或前往招聘市场一键上岗新员工。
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
              const list = tasks.filter((t) => t.employeeId === emp.id)
              const runningCount = list.filter((t) => t.status === 'running').length
              const proposalCount = memoryProposals.filter(
                (p) => p.employeeId === emp.id && p.status === 'pending',
              ).length
              return (
                <div
                  key={emp.id}
                  className="emp-card"
                  style={{ cursor: 'pointer', display: 'flex', flexDirection: 'column', gap: 10 }}
                  onClick={() => {
                    syncProfileForm(emp)
                    setActiveTaskId(null)
                    onSelectEmployee(emp.id)
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                      <RoleAvatar roleKey={inferRoleKey(emp)} name={emp.name} size="md" />
                      <div style={{ minWidth: 0 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <span
                            className={`emp-nav-dot ${
                              runningCount > 0 ? 'busy' : emp.enabled ? 'online' : ''
                            }`}
                          />
                          <span style={{ fontSize: 15, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {emp.name}
                          </span>
                        </div>
                        <div style={{ fontSize: 12, color: 'var(--dsw-alias-label-secondary)' }}>
                          {emp.roleTitle || '数字员工'}
                        </div>
                      </div>
                    </div>
                    <span className="emp-pill">{emp.enabled ? '已启用' : '已停用'}</span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <span style={{ fontSize: 12, color: 'var(--dsw-alias-label-secondary)' }}>
                      任务 {list.length} · 触发器 {emp.triggers.length} · 更新于{' '}
                      {formatDisplayTime(emp.updatedAt)}
                    </span>
                    {proposalCount > 0 && (
                      <button
                        type="button"
                        className="emp-memory-badge"
                        title="该员工有待审核的记忆提案，点击查看"
                        onClick={(e) => {
                          e.stopPropagation()
                          syncProfileForm(emp)
                          setActiveTaskId(null)
                          setViewMode('manage')
                          setManageTab('memory')
                          onSelectEmployee(emp.id)
                        }}
                      >
                        待审记忆
                        <span className="emp-memory-badge-count">{proposalCount}</span>
                      </button>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>
    )
  }

  const roleKey = inferRoleKey(selected)
  const matchedTemplate = templates.find(
    (t) => t.id === selected.templateId || inferRoleKey({ templateId: t.id, roleTitle: t.roleTitle, name: t.name }) === roleKey,
  )
  const starterPrompts = matchedTemplate?.starterPrompts ?? [
    `帮我梳理当前工作的优先级与下一步行动建议`,
    `总结最近一次任务的关键结论与风险点`,
    `根据你的岗位职责，为我制定一份执行方案`,
  ]
  const empProposals = memoryProposals.filter(
    (p) => p.employeeId === selected.id && p.status === 'pending',
  )
  const runningCount = empTasks.filter((t) => t.status === 'running').length

  if (viewMode === 'manage') {
    return (
      <div className="emp-container">
        <div className="emp-breadcrumb">
          <button type="button" className="emp-breadcrumb-link" onClick={() => onSelectEmployee(null)}>
            数字员工
          </button>
          <span>/</span>
          <button type="button" className="emp-breadcrumb-link" onClick={() => setViewMode('chat')}>
            {selected.name}
          </button>
          <span>/</span>
          <span>管理</span>
        </div>

        <div className="emp-page-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <RoleAvatar roleKey={roleKey} name={selected.name} size="md" />
            <div>
              <h1 className="emp-page-title">{selected.name} · 管理</h1>
              <p className="emp-page-sub">{selected.roleTitle || '数字员工'}</p>
            </div>
          </div>
          <div className="emp-row-actions">
            <button type="button" className="emp-btn emp-btn-primary emp-btn-sm" onClick={() => setViewMode('chat')}>
              ← 返回对话
            </button>
            <button
              type="button"
              className="emp-btn emp-btn-sm"
              onClick={() => void onSaveEmployee({ ...selected, enabled: !selected.enabled })}
            >
              {selected.enabled ? '停用' : '启用'}
            </button>
            <button type="button" className="emp-btn emp-btn-sm" onClick={() => void onExportEmployee(selected.id)}>
              导出员工包
            </button>
            <button type="button" className="emp-btn emp-btn-danger emp-btn-sm" onClick={() => setDeleteTarget(selected)}>
              移除
            </button>
          </div>
        </div>

        <div className="emp-tabs">
          <button
            type="button"
            className={`emp-tab ${manageTab === 'profile' ? 'active' : ''}`}
            onClick={() => {
              syncProfileForm(selected)
              setManageTab('profile')
            }}
          >
            岗位档案
          </button>
          <button
            type="button"
            className={`emp-tab ${manageTab === 'capabilities' ? 'active' : ''}`}
            onClick={() => setManageTab('capabilities')}
          >
            技能与连接器 ({selected.skillIds.length + selected.connectorIds.length})
          </button>
          <button
            type="button"
            className={`emp-tab ${manageTab === 'memory' ? 'active' : ''}`}
            onClick={() => setManageTab('memory')}
          >
            记忆与提案
            {empProposals.length > 0 && <span className="emp-tab-badge">{empProposals.length}</span>}
          </button>
          <button
            type="button"
            className={`emp-tab ${manageTab === 'triggers' ? 'active' : ''}`}
            onClick={() => setManageTab('triggers')}
          >
            触发器 ({selected.triggers.length})
          </button>
          <button
            type="button"
            className={`emp-tab ${manageTab === 'security' ? 'active' : ''}`}
            onClick={() => setManageTab('security')}
          >
            安全与权限
          </button>
        </div>

        {manageTab === 'profile' && (
          <div className="emp-card">
            <div className="emp-form-field">
              <label className="emp-form-label">员工名称</label>
              <input className="emp-input" value={editName} onChange={(e) => setEditName(e.target.value)} />
            </div>
            <div className="emp-form-field">
              <label className="emp-form-label">岗位头衔</label>
              <input className="emp-input" value={editTitle} onChange={(e) => setEditTitle(e.target.value)} />
            </div>
            <div className="emp-form-field">
              <label className="emp-form-label">审批策略</label>
              <select
                className="emp-select"
                value={editPolicy}
                onChange={(e) => setEditPolicy(e.target.value as DigitalEmployeeApprovalPolicy)}
              >
                <option value="auto_approve">自动执行</option>
                <option value="ask_high_risk">高风险审批</option>
                <option value="ask_all">每次需审批</option>
              </select>
            </div>
            <div className="emp-form-field">
              <label className="emp-form-label">岗位职责</label>
              <textarea className="emp-textarea" rows={6} value={editPrompt} onChange={(e) => setEditPrompt(e.target.value)} />
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
              <button type="button" className="emp-btn" onClick={() => onOpenEditor(selected)}>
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

        {manageTab === 'capabilities' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button type="button" className="emp-btn emp-btn-primary emp-btn-sm" onClick={() => onOpenEditor(selected)}>
                配置技能与连接器
              </button>
            </div>
            <div className="emp-card">
              <div style={{ fontWeight: 600, marginBottom: 8 }}>已绑定技能 ({selected.skillIds.length})</div>
              {selected.skillIds.length === 0 ? (
                <div style={{ fontSize: 12, color: 'var(--dsw-alias-label-secondary)' }}>暂未绑定技能。</div>
              ) : (
                <div className="emp-cap-list">
                  {selected.skillIds.map((id) => {
                    const sk = skills.find((s) => s.id === id)
                    return <span key={id} className="emp-pill">{sk?.name ?? id}</span>
                  })}
                </div>
              )}
            </div>
            <div className="emp-card">
              <div style={{ fontWeight: 600, marginBottom: 8 }}>关联连接器 ({selected.connectorIds.length})</div>
              {selected.connectorIds.length === 0 ? (
                <div style={{ fontSize: 12, color: 'var(--dsw-alias-label-secondary)' }}>暂未关联连接器。</div>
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

        {manageTab === 'memory' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div className="emp-card" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div>
                <div style={{ fontWeight: 500 }}>长期记忆库</div>
                <div style={{ fontSize: 12, color: 'var(--dsw-alias-label-secondary)' }}>
                  查看、编辑或回滚 {selected.name} 的长期记忆条目。
                </div>
              </div>
              <div className="emp-row-actions">
                <button type="button" className="emp-btn emp-btn-sm" onClick={() => setShowVersionDrawer(true)}>
                  版本历史与整份编辑
                </button>
                <button type="button" className="emp-btn emp-btn-primary emp-btn-sm" onClick={() => setShowMemoryDrawer(true)}>
                  打开记忆抽屉
                </button>
              </div>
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
                        <div style={{ fontSize: 12, color: 'var(--dsw-alias-label-secondary)', marginTop: 4 }}>{p.content}</div>
                        <div className="emp-row-meta">
                          <span>提交于 {formatDisplayTime(p.createdAt)}</span>
                        </div>
                      </div>
                      <div className="emp-row-actions">
                        <button type="button" className="emp-btn emp-btn-primary emp-btn-sm" onClick={() => void onResolveProposal(p.id, 'approved')}>
                          采纳
                        </button>
                        <button type="button" className="emp-btn emp-btn-sm" onClick={() => void onResolveProposal(p.id, 'rejected')}>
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

        {manageTab === 'triggers' && (
          <div className="emp-list">
            <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 4 }}>
              <button type="button" className="emp-btn emp-btn-primary emp-btn-sm" onClick={() => onOpenEditor(selected)}>
                + 新增 / 管理触发器
              </button>
            </div>
            {selected.triggers.length === 0 ? (
              <div className="emp-empty">该员工暂未配置定时或 Webhook 触发器。</div>
            ) : (
              selected.triggers.map((trg: DigitalEmployeeTrigger) => (
                <div key={trg.id} className="emp-row-card">
                  <div className="emp-row-top">
                    <div>
                      <div style={{ fontWeight: 500 }}>{trg.label || TRIGGER_TYPE_LABELS[trg.type] || trg.type}</div>
                      <div className="emp-row-meta">
                        <span className="emp-pill">{trg.enabled ? '已启用' : '已停用'}</span>
                        {trg.cronExpr && <span>Cron: {trg.cronExpr}</span>}
                        {trg.nextRunAt && <span>下次执行: {formatDisplayTime(trg.nextRunAt)}</span>}
                        {trg.type === 'webhook' && <span>Webhook: {buildWebhookUrl(selected.id, trg.id)}</span>}
                      </div>
                    </div>
                    <button
                      type="button"
                      className="emp-btn emp-btn-sm"
                      onClick={() => void onDispatchTask(selected.id, trg.promptTemplate || `手动试跑触发器：${trg.label || trg.id}`)}
                    >
                      立即试跑
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {manageTab === 'security' && (
          <PermissionSettingsView employee={selected} onToast={onToast} />
        )}

        {showMemoryDrawer && (
          <EmployeeMemoryDrawer
            employee={selected}
            onClose={() => setShowMemoryDrawer(false)}
            onProposalsChanged={() => onToast('记忆已更新', 'success')}
          />
        )}

        {showVersionDrawer && (
          <MemoryVersionDrawer
            employeeId={selected.id}
            memoryTitle={selected.name}
            onClose={() => setShowVersionDrawer(false)}
            onChanged={() => onToast('记忆已更新', 'success')}
            onToast={onToast}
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

  const taskNeedle = taskQuery.trim().toLowerCase()
  const visibleTasks =
    taskNeedle === ''
      ? empTasks
      : empTasks.filter((task) => {
          const hay = `${task.prompt} ${task.summary ?? ''} ${task.error ?? ''} ${
            TASK_STATUS_META[task.status]?.label ?? task.status
          }`.toLowerCase()
          return hay.includes(taskNeedle)
        })
  const visibleTriggers =
    taskNeedle === ''
      ? selected.triggers
      : selected.triggers.filter((trigger) => {
          const hay = `${trigger.label ?? ''} ${formatTriggerHumanSummary(trigger)} ${trigger.promptTemplate ?? ''}`.toLowerCase()
          return hay.includes(taskNeedle)
        })

  const approvalRule =
    activeTask?.pendingApproval?.ruleId !== undefined
      ? securityRules.find((rule) => rule.id === activeTask?.pendingApproval?.ruleId)
      : undefined
  const taskDuration = formatDuration(activeTask?.startedAt, activeTask?.finishedAt)

  const cwdLabel = cwdPath.trim() === '' ? '工作目录' : truncateMiddlePath(pathTail(cwdPath.trim()), 24)
  const cwdTitle = cwdPath.trim() === '' ? '未指定，使用默认主目录；点击选择' : `工作目录：${cwdPath.trim()}`

  const composerReady = composerText.trim() !== ''
  /**
   * Only a *confirmed* empty catalogue blocks a send.
   *
   * `model` is an optional field on the task trigger, so a failed listing is not
   * the same thing as "no model": the Host falls back to the account default.
   * Blocking on `models.length === 0` would lock the whole conversation the
   * first time the listing request failed, with no recovery path inside the
   * panel. The three states are therefore kept apart — reading (send), failed
   * (send, with the picker's own retry), ready-and-empty (blocked, with the
   * reason spelled out).
   */
  const catalogueEmpty = modelStatus === 'ready' && models.length === 0
  const canSend = !sending && !generating && composerReady && !catalogueEmpty
  const sendBlockedReason = generating
    ? '正在生成，可点击停止'
    : sending
      ? '正在发送…'
      : catalogueEmpty
        ? '暂无可用模型，请先在设置中配置'
        : composerReady
          ? ''
          : '请输入任务内容'

  const onComposerKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    // An IME uses Enter to accept the candidate it is showing; sending on that
    // key would ship half a sentence. Both the flags are checked because older
    // WebKit reports the composition only through keyCode 229.
    const native = event.nativeEvent as KeyboardEvent
    if (native.isComposing || native.keyCode === 229) return
    if (event.key !== 'Enter') return
    if (event.shiftKey) return
    event.preventDefault()
    void handleSendChat()
  }

  const handlePickCwd = (path: string) => {
    setCwdPath(path)
    if (path === (selected.cwd ?? '')) return
    void onSaveEmployee({ ...selected, cwd: path })
      .then(() => onToast('工作目录已更新', 'success'))
      .catch((err: unknown) => onToast(err instanceof Error ? err.message : '工作目录保存失败', 'error'))
  }

  return (
    <div className="emp-ws-shell">
      {/* Middle Column (240px): Employee Task & Auto-Task Sidebar */}
      <aside className="emp-ws-sidebar">
        <select
          className="emp-select"
          style={{ fontSize: 12, padding: '5px 8px' }}
          aria-label="切换当前员工"
          value={selected.id}
          onChange={(e) => {
            setActiveTaskId(null)
            onSelectEmployee(e.target.value)
          }}
        >
          {employees.map((emp) => (
            <option key={emp.id} value={emp.id}>
              {emp.name}（{emp.roleTitle}）
            </option>
          ))}
        </select>
        <div className="emp-ws-sidebar-head">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
            <RoleAvatar roleKey={roleKey} name={selected.name} size="sm" />
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 13, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {selected.name}
              </div>
              <div style={{ fontSize: 11, color: 'var(--dsw-alias-label-secondary)' }}>
                {runningCount > 0 ? '执行中' : selected.enabled ? '在线' : '已停用'}
              </div>
            </div>
          </div>
          <button
            type="button"
            className="emp-btn emp-btn-sm"
            onClick={() => {
              syncProfileForm(selected)
              setViewMode('manage')
            }}
          >
            管理
          </button>
        </div>

        <div className="emp-seg" style={{ width: '100%' }}>
          <button
            type="button"
            className={`emp-seg-btn ${taskListTab === 'chat' ? 'active' : ''}`}
            style={{ flex: 1 }}
            onClick={() => setTaskListTab('chat')}
          >
            对话任务
          </button>
          <button
            type="button"
            className={`emp-seg-btn ${taskListTab === 'auto' ? 'active' : ''}`}
            style={{ flex: 1 }}
            onClick={() => setTaskListTab('auto')}
          >
            自动任务
          </button>
        </div>

        <input
          className="emp-ws-search"
          type="search"
          aria-label="搜索任务"
          placeholder={taskListTab === 'chat' ? '搜索对话任务…' : '搜索自动任务…'}
          value={taskQuery}
          onChange={(e) => setTaskQuery(e.target.value)}
        />

        {taskListTab === 'chat' ? (
          <>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 12, color: 'var(--dsw-alias-label-secondary)' }}>
              <span>
                {taskNeedle === '' ? `共 ${empTasks.length} 个任务` : `匹配 ${visibleTasks.length} / ${empTasks.length}`}
              </span>
              <button
                type="button"
                className="emp-btn emp-btn-primary emp-btn-sm"
                onClick={() => {
                  setActiveTaskId(null)
                  onSelectTask?.(null)
                }}
              >
                + 新建
              </button>
            </div>

            <div className="emp-ws-task-list">
              {visibleTasks.length === 0 ? (
                <div style={{ fontSize: 12, color: 'var(--dsw-alias-label-secondary)', padding: '12px 4px' }}>
                  {taskNeedle === '' ? '暂无对话任务' : '没有匹配的任务'}
                </div>
              ) : (
                visibleTasks.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    className={`emp-ws-task-item ${activeTask?.id === t.id ? 'active' : ''}`}
                    onClick={() => {
                      setActiveTaskId(t.id)
                      onSelectTask?.(t.id)
                    }}
                  >
                    <div className="emp-ws-task-title">{t.prompt}</div>
                    <div className="emp-ws-task-meta">
                      <span>{TASK_STATUS_META[t.status]?.label ?? t.status}</span>
                      <span>{formatDisplayTime(t.createdAt)}</span>
                    </div>
                  </button>
                ))
              )}
            </div>
          </>
        ) : (
          <div className="emp-ws-task-list">
            {visibleTriggers.length === 0 ? (
              <div style={{ fontSize: 12, color: 'var(--dsw-alias-label-secondary)', padding: '12px 4px' }}>
                {taskNeedle === '' ? '暂无自动任务' : '没有匹配的自动任务'}
              </div>
            ) : (
              visibleTriggers.map((trg) => (
                <div key={trg.id} className="emp-ws-task-item">
                  <div className="emp-ws-task-title">{trg.label || formatTriggerHumanSummary(trg)}</div>
                  <div className="emp-ws-task-meta">
                    <span>{formatTriggerHumanSummary(trg)}</span>
                    <span>{trg.enabled ? '已启用' : '已停用'}</span>
                  </div>
                </div>
              ))
            )}
          </div>
        )}
      </aside>

      {/* Right Main Area: Immersive Employee Chat */}
      <section className="emp-ws-chat">
        <header className="emp-ws-chat-head">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
            <span style={{ fontWeight: 600, fontSize: 14, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {activeTask ? activeTask.prompt : '新建任务'}
            </span>
            <span className="emp-pill">{selected.roleTitle}</span>
            {activeTask && (
              <span className="emp-pill">
                {TASK_STATUS_META[activeTask.status]?.label ?? activeTask.status}
              </span>
            )}
          </div>
          <div className="emp-row-actions">
            {activeTask && (activeTask.status === 'queued' || activeTask.status === 'running') && (
              <button type="button" className="emp-btn emp-btn-danger emp-btn-sm" onClick={() => void onCancelTask(activeTask.id)}>
                取消
              </button>
            )}
            {canRetryActiveTask && (
              <button
                type="button"
                className="emp-btn emp-btn-sm"
                disabled={sending || generating}
                onClick={() => void handleRetryActiveTask()}
              >
                重试
              </button>
            )}
          </div>
        </header>

        <div className="emp-ws-chat-body">
          {!activeTask ? (
            <div className="emp-ws-welcome">
              <RoleAvatar roleKey={roleKey} name={selected.name} size="xl" />
              <h2 className="emp-ws-welcome-title">
                你好，我是 {selected.name}，今天想让我做什么？
              </h2>
              <p className="emp-ws-welcome-sub">
                {selected.roleTitle}。直接输入任务指令，或挑一张下方卡片快速开始。
              </p>
              <div className="emp-ws-starter-grid">
                {starterPrompts.slice(0, 3).map((sp, idx) => (
                  <button
                    key={idx}
                    type="button"
                    className="emp-ws-starter-card"
                    onClick={() => {
                      // Fill and focus only: the reader still decides to send.
                      setComposerText(sp)
                      composerRef.current?.focus()
                    }}
                  >
                    {sp}
                  </button>
                ))}
              </div>
            </div>
          ) : loadingMessages && messages.length === 0 ? (
            <div className="emp-empty">正在加载对话记录…</div>
          ) : (
            <div className="emp-ws-messages">
              {messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`emp-ws-msg ${msg.role === 'user' ? 'user' : 'assistant'}`}
                >
                  {msg.role === 'assistant' && (
                    <RoleAvatar roleKey={roleKey} name={selected.name} size="sm" />
                  )}
                  <div className="emp-ws-bubble">
                    {msg.role === 'assistant' ? (
                      <MarkdownView source={msg.content} />
                    ) : (
                      <div className="emp-ws-user-text">{msg.content}</div>
                    )}
                    {msg.error && <div className="emp-error-box">{msg.error}</div>}
                    <div className="emp-msg-actions">
                      <button
                        type="button"
                        className="emp-msg-action"
                        title="复制这条消息"
                        onClick={() => copy(`msg-${msg.id}`, msg.content)}
                      >
                        {copiedKey === `msg-${msg.id}` ? '已复制' : '复制'}
                      </button>
                      {canRetryActiveTask && msg.role === 'assistant' && (
                        <button
                          type="button"
                          className="emp-msg-action"
                          title="在当前任务原地重试"
                          disabled={sending}
                          onClick={() => void handleRetryActiveTask()}
                        >
                          重试
                        </button>
                      )}
                      {msg.role === 'assistant' && msg.id === lastAssistantId && taskDuration !== null && (
                        <span className="emp-msg-duration">耗时 {taskDuration}</span>
                      )}
                      <span className="emp-msg-time">{formatDisplayTime(msg.createdAt)}</span>
                    </div>
                  </div>
                </div>
              ))}

              {pendingQuestion && (
                <div className="emp-question-card">
                  <div style={{ fontWeight: 600, fontSize: 13 }}>确认意图</div>
                  {pendingQuestion.questions.map((q) => {
                    const selectedOpts = questionSelections[q.id] ?? []
                    return (
                      <div key={q.id} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                        <div style={{ fontSize: 13 }}>{q.prompt}</div>
                        {q.options && q.options.length > 0 && (
                          <div className="emp-cap-list">
                            {q.options.map((opt) => {
                              const picked = selectedOpts.includes(opt.id)
                              return (
                                <button
                                  key={opt.id}
                                  type="button"
                                  className={`emp-btn emp-btn-sm ${picked ? 'emp-btn-primary' : ''}`}
                                  onClick={() => {
                                    setQuestionSelections((prev) => ({
                                      ...prev,
                                      [q.id]: picked
                                        ? selectedOpts.filter((x) => x !== opt.id)
                                        : [...selectedOpts, opt.id],
                                    }))
                                  }}
                                >
                                  {opt.label}
                                </button>
                              )
                            })}
                          </div>
                        )}
                        {q.allowCustom !== false && (
                          <input
                            className="emp-input"
                            placeholder="或输入你的补充说明…"
                            value={questionCustom[q.id] ?? ''}
                            onChange={(e) =>
                              setQuestionCustom((prev) => ({ ...prev, [q.id]: e.target.value }))
                            }
                          />
                        )}
                      </div>
                    )
                  })}
                  <div className="emp-row-actions" style={{ justifyContent: 'flex-end' }}>
                    <button
                      type="button"
                      className="emp-btn emp-btn-sm"
                      disabled={submittingQuestion}
                      onClick={async () => {
                        setSubmittingQuestion(true)
                        try {
                          await answerEmployeeQuestion({ taskId: pendingQuestion.taskId, skipped: true })
                          setPendingQuestion(null)
                          void loadMessages(true)
                        } finally {
                          setSubmittingQuestion(false)
                        }
                      }}
                    >
                      跳过
                    </button>
                    <button
                      type="button"
                      className="emp-btn emp-btn-primary emp-btn-sm"
                      disabled={submittingQuestion}
                      onClick={async () => {
                        setSubmittingQuestion(true)
                        try {
                          await answerEmployeeQuestion({
                            taskId: pendingQuestion.taskId,
                            answers: pendingQuestion.questions.map((q) => ({
                              id: q.id,
                              selected: questionSelections[q.id] ?? [],
                              ...(questionCustom[q.id]?.trim()
                                ? { custom: questionCustom[q.id]!.trim() }
                                : {}),
                            })),
                          })
                          setPendingQuestion(null)
                          void loadMessages(true)
                        } finally {
                          setSubmittingQuestion(false)
                        }
                      }}
                    >
                      {submittingQuestion ? '提交中...' : '提交回答'}
                    </button>
                  </div>
                </div>
              )}

              {activeTask.status === 'waiting_approval' && (
                <ApprovalCard
                  approval={activeTask.pendingApproval}
                  rule={approvalRule}
                  onDecide={(approved) => void onApproveTask(activeTask.id, approved)}
                />
              )}
            </div>
          )}
        </div>

        <footer className="emp-ws-chat-composer">
          <textarea
            ref={composerRef}
            className="emp-dispatch-textarea"
            placeholder={`向 ${selected.name} 发送任务或继续对话…（Enter 发送，Shift + Enter 换行）`}
            value={composerText}
            onChange={(e) => setComposerText(e.target.value)}
            onKeyDown={onComposerKeyDown}
          />
          <div className="emp-dispatch-footer">
            <div className="emp-dispatch-controls" style={{ flex: 1, minWidth: 220 }}>
              {/* The wrapper is the picker's anchor: .emp-fsb opens upward off a
                  .emp-popover-wrap, and it must be the trigger's own parent. */}
              <div className="emp-popover-wrap">
                <span
                  className="emp-tip-wrap"
                  title={cwdLocked ? '会话已开始，工作目录不可更改' : cwdTitle}
                >
                  <button
                    type="button"
                    className="emp-composer-pill"
                    disabled={cwdLocked}
                    aria-label="选择工作目录"
                    aria-expanded={showDirBrowser}
                    onClick={() => setShowDirBrowser((prev) => !prev)}
                  >
                    <span aria-hidden="true">📁</span>
                    <span>{cwdLabel}</span>
                  </button>
                </span>
                <DirectoryBrowser
                  open={showDirBrowser}
                  {...(cwdPath.trim() === '' ? {} : { initialPath: cwdPath.trim() })}
                  title="选择文件夹"
                  variant="dialog"
                  onPick={handlePickCwd}
                  onClose={() => setShowDirBrowser(false)}
                />
              </div>

              <div className="emp-popover-wrap">
                <button
                  type="button"
                  className="emp-composer-pill"
                  aria-label="审批策略"
                  aria-expanded={showPolicyMenu}
                  onClick={() => {
                    setShowPolicyMenu((v) => !v)
                    setShowCapMenu(false)
                  }}
                >
                  <span aria-hidden="true">🛡</span>
                  <span>
                    {selected.approvalPolicy === 'ask_high_risk'
                      ? '高危人工审批'
                      : selected.approvalPolicy === 'ask_all'
                        ? '全部人工审批'
                        : '全自动执行'}
                  </span>
                </button>
                {showPolicyMenu && (
                  <div className="emp-popover" style={{ minWidth: 180 }}>
                    <div className="emp-popover-title">审批策略</div>
                    {(
                      [
                        ['ask_high_risk', '高危人工审批'],
                        ['ask_all', '全部人工审批'],
                        ['auto_approve', '全自动执行'],
                      ] as const
                    ).map(([policy, label]) => (
                      <button
                        key={policy}
                        type="button"
                        className="emp-popover-item"
                        onClick={() => {
                          setShowPolicyMenu(false)
                          if (selected.approvalPolicy !== policy) {
                            void onSaveEmployee({
                              ...selected,
                              approvalPolicy: policy,
                            })
                          }
                        }}
                      >
                        {selected.approvalPolicy === policy ? `✓ ${label}` : label}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="emp-popover-wrap">
                <button
                  type="button"
                  className="emp-composer-pill"
                  onClick={() => {
                    setShowCapMenu((v) => !v)
                    setShowPolicyMenu(false)
                  }}
                >
                  技能与连接器 ({selected.skillIds.length + selected.connectorIds.length})
                </button>
                {showCapMenu && (
                  <div className="emp-popover" style={{ minWidth: 260 }}>
                    <div className="emp-popover-title">已安装技能</div>
                    {skills.length === 0 ? (
                      <div style={{ fontSize: 11, color: 'var(--dsw-alias-label-secondary)' }}>暂无已安装技能</div>
                    ) : (
                      skills.map((sk) => {
                        const checked = selected.skillIds.includes(sk.id)
                        return (
                          <label key={sk.id} className="emp-popover-check">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(e) => {
                                const next = e.target.checked
                                  ? [...selected.skillIds, sk.id]
                                  : selected.skillIds.filter((x) => x !== sk.id)
                                void onSaveEmployee({ ...selected, skillIds: next })
                              }}
                            />
                            <span>{sk.name}</span>
                          </label>
                        )
                      })
                    )}
                    <div className="emp-popover-title" style={{ marginTop: 8 }}>连接器</div>
                    {connectors.length === 0 ? (
                      <div style={{ fontSize: 11, color: 'var(--dsw-alias-label-secondary)' }}>暂无连接器</div>
                    ) : (
                      connectors.map((c) => {
                        const checked = selected.connectorIds.includes(c.id)
                        return (
                          <label key={c.id} className="emp-popover-check">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(e) => {
                                const next = e.target.checked
                                  ? [...selected.connectorIds, c.id]
                                  : selected.connectorIds.filter((x) => x !== c.id)
                                void onSaveEmployee({ ...selected, connectorIds: next })
                              }}
                            />
                            <span>{c.name}</span>
                          </label>
                        )
                      })
                    )}
                  </div>
                )}
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <ModelPicker
                models={models}
                value={effectiveModel?.id ?? selectedModel}
                status={modelStatus}
                errorMessage={modelError}
                disabled={generating}
                onChange={setSelectedModel}
                onRetry={() => void loadModels()}
                onConfigure={() => {
                  // The account's model list is configured in the app's own
                  // Settings → 模型 page; this panel has no route of its own into
                  // it, so the button says where to look instead of pretending.
                  onToast('模型由账号统一配置：请打开左下角「设置 → 模型」后重试', 'info')
                  void loadModels()
                }}
              />
              {generating && activeTask !== null ? (
                <button
                  type="button"
                  className="emp-send-circle emp-send-circle-stop"
                  title="停止生成"
                  aria-label="停止生成"
                  onClick={() => void onCancelTask(activeTask.id)}
                >
                  ■
                </button>
              ) : (
                <span className="emp-tip-wrap" title={sendBlockedReason === '' ? '发送（Enter）' : sendBlockedReason}>
                  <button
                    type="button"
                    className="emp-send-circle"
                    aria-label={sending ? '正在发送' : '发送'}
                    disabled={!canSend}
                    onClick={() => void handleSendChat()}
                  >
                    {sending ? '…' : '↑'}
                  </button>
                </span>
              )}
            </div>
          </div>
        </footer>
      </section>
    </div>
  )
}
