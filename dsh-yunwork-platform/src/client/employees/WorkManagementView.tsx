import React, { useMemo, useState } from 'react'
import type {
  BoardTaskItem,
  DigitalEmployeeProfile,
  DigitalEmployeeTaskApproval,
  DigitalEmployeeTaskRun,
  DigitalEmployeeTeam,
  DigitalEmployeeTeamRun,
  DigitalEmployeeTriggerType,
  EmployeeMemoryProposal,
} from '../../shared.js'
import { BoardFilters, type BoardFiltersState } from './BoardFilters.js'
import { BoardLanes } from './BoardLanes.js'
import { BoardTable } from './BoardTable.js'
import {
  APPROVAL_POLICY_LABELS,
  MEMORY_PROPOSAL_ACTION_LABELS,
  TASK_STATUS_META,
  formatDisplayTime,
} from './helpers.js'

interface WorkManagementViewProps {
  readonly employees: readonly DigitalEmployeeProfile[]
  readonly tasks: readonly DigitalEmployeeTaskRun[]
  readonly teams: readonly DigitalEmployeeTeam[]
  readonly teamRuns: readonly DigitalEmployeeTeamRun[]
  readonly memoryProposals: readonly EmployeeMemoryProposal[]
  readonly onDispatchTask: (employeeId: string, prompt: string) => Promise<void>
  readonly onTriggerTeamRun?: (teamId: string, goal: string) => Promise<void>
  readonly onOpenTaskDetail?: (taskId: string) => void
  readonly onApproveTask: (taskId: string, approved: boolean) => Promise<void>
  readonly onCancelTask: (taskId: string) => Promise<void>
  readonly onRetryTask: (taskId: string) => Promise<void>
  readonly onConfirmTeamRun: (runId: string, approved: boolean) => Promise<void>
  readonly onResolveProposal: (proposalId: string, decision: 'approved' | 'rejected') => Promise<void>
  readonly onOpenSession?: (sessionId: string) => void
  readonly onOpenEmployeeTask?: (employeeId: string, taskId: string) => void
  readonly onNavigate: (tab: 'market' | 'directory' | 'work-center' | 'teams') => void
  readonly onCopySessionId: (sessionId: string) => void
}

function getStatusPillClass(status: DigitalEmployeeTaskRun['status']): string {
  switch (status) {
    case 'succeeded':
      return 'emp-pill emp-pill-success'
    case 'running':
      return 'emp-pill emp-pill-running'
    case 'waiting_approval':
    case 'queued':
      return 'emp-pill emp-pill-warn'
    case 'failed':
    case 'cancelled':
      return 'emp-pill emp-pill-error'
    default:
      return 'emp-pill'
  }
}

type TaskSourceFilter = 'all' | 'manual' | 'schedule' | 'webhook' | 'im'

const TASK_SOURCE_LABELS: Readonly<Record<DigitalEmployeeTriggerType, string>> = {
  manual: '手动派单',
  interval: '定时触发',
  cron: '定时触发',
  webhook: 'Webhook 触发',
  im: 'IM 接入',
}

const SOURCE_FILTERS: readonly { readonly id: TaskSourceFilter; readonly label: string }[] = [
  { id: 'all', label: '全部' },
  { id: 'manual', label: '手动派单' },
  { id: 'schedule', label: '定时触发' },
  { id: 'webhook', label: 'Webhook' },
  { id: 'im', label: 'IM 接入' },
]

const TASK_PAGE_SIZE = 20

function matchesSource(task: DigitalEmployeeTaskRun, filter: TaskSourceFilter): boolean {
  if (filter === 'all') return true
  if (filter === 'schedule') return task.triggerType === 'interval' || task.triggerType === 'cron'
  return task.triggerType === filter
}

/** Who decided an approval, in words the owner can act on. */
const DECIDED_BY_LABELS: Readonly<Record<NonNullable<DigitalEmployeeTaskApproval['decidedBy']>, string>> = {
  'tool-guard': '危险操作规则',
  'file-guard': '敏感文件保护',
  'tool-policy': '工具权限',
  'approval-policy': '审批策略',
  human: '人工审批',
}

function approvalBadge(record: DigitalEmployeeTaskApproval): { readonly label: string; readonly cls: string } {
  if (!record.decision) return { label: '等待授权', cls: 'emp-pill emp-pill-warn' }
  if (record.decision === 'approved') return { label: '已授权', cls: 'emp-pill emp-pill-success' }
  return { label: record.timedOut ? '已拒绝 · 超时' : '已拒绝', cls: 'emp-pill emp-pill-error' }
}

export function WorkManagementView({
  employees,
  tasks,
  teams,
  teamRuns,
  memoryProposals,
  onDispatchTask,
  onTriggerTeamRun,
  onOpenTaskDetail,
  onApproveTask,
  onCancelTask,
  onRetryTask,
  onConfirmTeamRun,
  onResolveProposal,
  onOpenSession,
  onOpenEmployeeTask,
  onNavigate,
  onCopySessionId,
}: WorkManagementViewProps) {
  const activeEmployees = employees.filter((e) => e.enabled)
  const [selectedEmployeeId, setSelectedEmployeeId] = useState<string>(
    activeEmployees[0]?.id ?? employees[0]?.id ?? '',
  )
  const [dispatchMode, setDispatchMode] = useState<'employee' | 'team'>('employee')
  const [selectedTeamId, setSelectedTeamId] = useState<string>(teams[0]?.id ?? '')
  const [boardView, setBoardView] = useState<'lanes' | 'table'>(() => {
    if (typeof localStorage === 'undefined') return 'lanes'
    return localStorage.getItem('yunwork:board:view') === 'table' ? 'table' : 'lanes'
  })
  const [boardFilters, setBoardFilters] = useState<BoardFiltersState>({
    q: '',
    status: 'all',
    source: 'all',
    assigneeId: 'all',
    range: 'all',
  })
  const [prompt, setPrompt] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [expandedTaskIds, setExpandedTaskIds] = useState<Record<string, boolean>>({})
  const [busyIds, setBusyIds] = useState<Record<string, boolean>>({})
  const [sourceFilter, setSourceFilter] = useState<TaskSourceFilter>('all')
  const [visibleCount, setVisibleCount] = useState(TASK_PAGE_SIZE)

  const effectiveEmployeeId =
    employees.some((e) => e.id === selectedEmployeeId)
      ? selectedEmployeeId
      : (activeEmployees[0]?.id ?? employees[0]?.id ?? '')

  const employeeNameMap = new Map(employees.map((e) => [e.id, e.name]))
  const teamNameMap = new Map(teams.map((t) => [t.id, t.name]))

  const pendingApprovals = tasks.filter((t) => t.status === 'waiting_approval')
  const pendingTeamConfirms = teamRuns.filter((r) => r.status === 'waiting_confirm')
  const pendingProposals = memoryProposals.filter((p) => p.status === 'pending')
  const inboxCount =
    pendingApprovals.length + pendingTeamConfirms.length + pendingProposals.length

  const filteredTasks = useMemo(
    () => tasks.filter((task) => matchesSource(task, sourceFilter)),
    [tasks, sourceFilter],
  )
  const visibleTasks = filteredTasks.slice(0, visibleCount)
  const remainingTasks = Math.max(0, filteredTasks.length - visibleTasks.length)

  const changeSourceFilter = (next: TaskSourceFilter) => {
    setSourceFilter(next)
    setVisibleCount(TASK_PAGE_SIZE)
  }

  const toggleExpand = (taskId: string) => {
    setExpandedTaskIds((prev) => ({ ...prev, [taskId]: !prev[taskId] }))
  }

  const runBusy = async (key: string, fn: () => Promise<void>) => {
    setBusyIds((prev) => ({ ...prev, [key]: true }))
    try {
      await fn()
    } finally {
      setBusyIds((prev) => ({ ...prev, [key]: false }))
    }
  }

  const handleDispatch = async () => {
    const trimmed = prompt.trim()
    if (!trimmed || !effectiveEmployeeId || submitting) return
    setSubmitting(true)
    try {
      await onDispatchTask(effectiveEmployeeId, trimmed)
      setPrompt('')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="emp-container">
      <div className="emp-hero">
        <h1 className="emp-hero-title">工作台</h1>
        <p className="emp-hero-sub">
          随时向数字员工派发任务，集中处理待确认事项与实时执行动态。
        </p>
      </div>

      {/* Inline Dispatch Card */}
      <div className="emp-dispatch-card">
        {employees.length === 0 ? (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
            <span style={{ color: 'var(--dsw-alias-label-secondary)' }}>
              还没有数字员工，先去招聘市场一键上岗一位吧。
            </span>
            <button
              type="button"
              className="emp-btn emp-btn-primary"
              onClick={() => onNavigate('market')}
            >
              前往招聘市场
            </button>
          </div>
        ) : (
          <>
            <textarea
              className="emp-dispatch-textarea"
              placeholder="输入任务指令，例如：帮我巡检今天的服务告警并汇总成简报…（Ctrl/Cmd + Enter 发送）"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              onKeyDown={(e) => {
                if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                  e.preventDefault()
                  void handleDispatch()
                }
              }}
            />
            <div className="emp-dispatch-footer">
              <div className="emp-dispatch-controls">
                <div className="emp-seg-switch" role="group" aria-label="派单模式">
                  <button
                    type="button"
                    className={`emp-seg-switch-btn ${dispatchMode === 'employee' ? 'active' : ''}`}
                    onClick={() => setDispatchMode('employee')}
                  >
                    员工
                  </button>
                  <button
                    type="button"
                    className={`emp-seg-switch-btn ${dispatchMode === 'team' ? 'active' : ''}`}
                    onClick={() => setDispatchMode('team')}
                  >
                    群组
                  </button>
                </div>
                {dispatchMode === 'employee' ? (
                  <select
                    className="emp-select-compact"
                    value={effectiveEmployeeId}
                    onChange={(e) => setSelectedEmployeeId(e.target.value)}
                  >
                    {employees.map((emp) => (
                      <option key={emp.id} value={emp.id}>
                        {emp.name}
                        {emp.enabled ? '' : ' (已停用)'}
                      </option>
                    ))}
                  </select>
                ) : (
                  <select
                    className="emp-select-compact"
                    value={selectedTeamId || teams[0]?.id || ''}
                    onChange={(e) => setSelectedTeamId(e.target.value)}
                  >
                    {teams.length === 0 ? (
                      <option value="">暂无群组</option>
                    ) : (
                      teams.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name}
                        </option>
                      ))
                    )}
                  </select>
                )}
              </div>
              <button
                type="button"
                className="emp-btn emp-btn-primary"
                disabled={
                  !prompt.trim() ||
                  submitting ||
                  (dispatchMode === 'employee' ? !effectiveEmployeeId : !(selectedTeamId || teams[0]?.id))
                }
                onClick={async () => {
                  if (dispatchMode === 'team' && onTriggerTeamRun) {
                    const tid = selectedTeamId || teams[0]?.id
                    if (!tid || !prompt.trim()) return
                    setSubmitting(true)
                    try {
                      await onTriggerTeamRun(tid, prompt.trim())
                      setPrompt('')
                    } finally {
                      setSubmitting(false)
                    }
                  } else {
                    await handleDispatch()
                  }
                }}
              >
                {submitting ? '派发中...' : dispatchMode === 'team' ? '发起群组任务' : '立即派发'}
              </button>
            </div>
          </>
        )}
      </div>

      {/* 4 Summary Stat Cards + Board View */}
      {(() => {
        const allBoardItems: BoardTaskItem[] = [
          ...tasks.map((t): BoardTaskItem => ({
            id: t.id,
            kind: 'task',
            title: t.prompt || t.summary || t.employeeName,
            status: t.status,
            lane:
              t.status === 'waiting_approval'
                ? 'pending'
                : t.status === 'running'
                  ? 'running'
                  : t.status === 'succeeded'
                    ? 'done'
                    : t.status === 'queued'
                      ? 'waiting'
                      : 'failed_cancelled',
            triggerType: t.triggerType,
            assigneeId: t.employeeId,
            assigneeName: t.employeeName,
            createdAt: t.createdAt,
            startedAt: t.startedAt,
            finishedAt: t.finishedAt,
            summary: t.summary,
            error: t.error,
            sessionId: t.sessionId,
            task: t,
          })),
          ...teamRuns.map((r): BoardTaskItem => ({
            id: r.id,
            kind: 'team_run',
            title: r.goal || r.teamName,
            status: r.status,
            lane:
              r.status === 'waiting_confirm'
                ? 'pending'
                : r.status === 'running'
                  ? 'running'
                  : r.status === 'succeeded'
                    ? 'done'
                    : r.status === 'queued'
                      ? 'waiting'
                      : 'failed_cancelled',
            triggerType: 'team',
            assigneeId: r.teamId,
            assigneeName: r.teamName,
            createdAt: r.createdAt,
            startedAt: r.startedAt,
            finishedAt: r.finishedAt,
            error: r.error,
            teamRun: r,
          })),
        ].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())

        const needle = boardFilters.q.trim().toLowerCase()
        const rangeDays =
          boardFilters.range === '7d' ? 7 : boardFilters.range === '30d' ? 30 : boardFilters.range === '90d' ? 90 : undefined
        const cutoffMs = rangeDays !== undefined ? Date.now() - rangeDays * 86_400_000 : undefined

        const filteredBoardItems = allBoardItems.filter((item) => {
          if (boardFilters.status !== 'all' && item.lane !== boardFilters.status && item.status !== boardFilters.status) {
            return false
          }
          if (boardFilters.source !== 'all') {
            if (boardFilters.source === 'schedule') {
              if (item.triggerType !== 'cron' && item.triggerType !== 'interval') return false
            } else if (item.triggerType !== boardFilters.source) {
              return false
            }
          }
          if (boardFilters.assigneeId !== 'all' && item.assigneeId !== boardFilters.assigneeId) return false
          if (cutoffMs !== undefined && new Date(item.createdAt).getTime() < cutoffMs) return false
          if (needle && !`${item.title} ${item.assigneeName} ${item.summary ?? ''}`.toLowerCase().includes(needle)) {
            return false
          }
          return true
        })

        const pendingCount = allBoardItems.filter((i) => i.lane === 'pending').length
        const runningCount = allBoardItems.filter((i) => i.lane === 'running').length
        const doneCount = allBoardItems.filter((i) => i.lane === 'done').length

        return (
          <div style={{ marginTop: 18 }}>
            <div className="emp-board-stats">
              <div className="emp-board-stat-card">
                <div className="emp-board-stat-label">全部任务</div>
                <div className="emp-board-stat-val">{allBoardItems.length}</div>
              </div>
              <div className="emp-board-stat-card">
                <div className="emp-board-stat-label">待处理</div>
                <div className="emp-board-stat-val">{pendingCount}</div>
              </div>
              <div className="emp-board-stat-card">
                <div className="emp-board-stat-label">执行中</div>
                <div className="emp-board-stat-val">{runningCount}</div>
              </div>
              <div className="emp-board-stat-card">
                <div className="emp-board-stat-label">已完成</div>
                <div className="emp-board-stat-val">{doneCount}</div>
              </div>
            </div>

            <div className="emp-section-header" style={{ marginTop: 14 }}>
              <h2 className="emp-section-title">任务看板</h2>
              <div className="emp-seg-switch" role="group" aria-label="看板视图切换">
                <button
                  type="button"
                  className={`emp-seg-switch-btn ${boardView === 'lanes' ? 'active' : ''}`}
                  onClick={() => {
                    setBoardView('lanes')
                    try { localStorage.setItem('yunwork:board:view', 'lanes') } catch {}
                  }}
                >
                  5 泳道看板
                </button>
                <button
                  type="button"
                  className={`emp-seg-switch-btn ${boardView === 'table' ? 'active' : ''}`}
                  onClick={() => {
                    setBoardView('table')
                    try { localStorage.setItem('yunwork:board:view', 'table') } catch {}
                  }}
                >
                  列表表格
                </button>
              </div>
            </div>

            <BoardFilters
              value={boardFilters}
              employees={employees}
              teams={teams}
              onChange={setBoardFilters}
            />

            {boardView === 'lanes' ? (
              <BoardLanes
                items={filteredBoardItems}
                onOpenTaskDetail={(tid) => onOpenTaskDetail?.(tid)}
                onOpenTeamRun={() => onNavigate('teams')}
              />
            ) : (
              <BoardTable
                items={filteredBoardItems}
                onOpenTaskDetail={(tid) => onOpenTaskDetail?.(tid)}
                onOpenTeamRun={() => onNavigate('teams')}
              />
            )}
          </div>
        )
      })()}

      {/* Needs Your Action Inbox */}
      <div className="emp-section-header">
        <h2 className="emp-section-title">
          需要你处理
          <span className={inboxCount > 0 ? 'emp-pill emp-pill-warn' : 'emp-pill'}>
            {inboxCount} 项
          </span>
        </h2>
      </div>

      {inboxCount === 0 ? (
        <div className="emp-card-subtle" style={{ color: 'var(--dsw-alias-label-caption)' }}>
          暂无待审批任务、群组确认或记忆提案。
        </div>
      ) : (
        <div className="emp-list">
          {pendingApprovals.map((task) => (
            <div key={`appr-${task.id}`} className="emp-row-card">
              <div className="emp-row-top">
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 500 }}>
                    [任务审批] {employeeNameMap.get(task.employeeId) ?? task.employeeId}
                  </div>
                  <div style={{ color: 'var(--dsw-alias-label-secondary)', marginTop: 4 }}>
                    {task.prompt}
                  </div>
                  <div className="emp-row-meta">
                    <span className="emp-pill emp-pill-warn">等待审批</span>
                    <span>创建于 {formatDisplayTime(task.createdAt)}</span>
                  </div>
                </div>
                <div className="emp-row-actions">
                  <button
                    type="button"
                    className="emp-btn emp-btn-primary emp-btn-sm"
                    disabled={busyIds[`appr-${task.id}`]}
                    onClick={() =>
                      void runBusy(`appr-${task.id}`, () => onApproveTask(task.id, true))
                    }
                  >
                    批准执行
                  </button>
                  <button
                    type="button"
                    className="emp-btn emp-btn-danger emp-btn-sm"
                    disabled={busyIds[`appr-${task.id}`]}
                    onClick={() =>
                      void runBusy(`appr-${task.id}`, () => onApproveTask(task.id, false))
                    }
                  >
                    拒绝
                  </button>
                </div>
              </div>
            </div>
          ))}

          {pendingTeamConfirms.map((run) => (
            <div key={`team-${run.id}`} className="emp-row-card">
              <div className="emp-row-top">
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 500 }}>
                    [群组确认] {teamNameMap.get(run.teamId) ?? run.teamId}
                  </div>
                  <div style={{ color: 'var(--dsw-alias-label-secondary)', marginTop: 4 }}>
                    {run.goal}
                  </div>
                  <div className="emp-row-meta">
                    <span className="emp-pill emp-pill-warn">等待确认</span>
                    <span>发起于 {formatDisplayTime(run.createdAt)}</span>
                  </div>
                </div>
                <div className="emp-row-actions">
                  <button
                    type="button"
                    className="emp-btn emp-btn-primary emp-btn-sm"
                    disabled={busyIds[`team-${run.id}`]}
                    onClick={() =>
                      void runBusy(`team-${run.id}`, () => onConfirmTeamRun(run.id, true))
                    }
                  >
                    确认继续
                  </button>
                  <button
                    type="button"
                    className="emp-btn emp-btn-danger emp-btn-sm"
                    disabled={busyIds[`team-${run.id}`]}
                    onClick={() =>
                      void runBusy(`team-${run.id}`, () => onConfirmTeamRun(run.id, false))
                    }
                  >
                    取消
                  </button>
                </div>
              </div>
            </div>
          ))}

          {pendingProposals.map((prop) => (
            <div key={`prop-${prop.id}`} className="emp-row-card">
              <div className="emp-row-top">
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 500 }}>
                    [记忆提案 · {MEMORY_PROPOSAL_ACTION_LABELS[prop.action] ?? prop.action}]{' '}
                    {employeeNameMap.get(prop.employeeId) ?? prop.employeeId}
                  </div>
                  <div style={{ color: 'var(--dsw-alias-label-secondary)', marginTop: 4 }}>
                    {prop.title}：{prop.content}
                  </div>
                  <div className="emp-row-meta">
                    <span className="emp-pill emp-pill-warn">待审核</span>
                    <span>提交于 {formatDisplayTime(prop.createdAt)}</span>
                  </div>
                </div>
                <div className="emp-row-actions">
                  <button
                    type="button"
                    className="emp-btn emp-btn-primary emp-btn-sm"
                    disabled={busyIds[`prop-${prop.id}`]}
                    onClick={() =>
                      void runBusy(`prop-${prop.id}`, () =>
                        onResolveProposal(prop.id, 'approved'),
                      )
                    }
                  >
                    采纳
                  </button>
                  <button
                    type="button"
                    className="emp-btn emp-btn-sm"
                    disabled={busyIds[`prop-${prop.id}`]}
                    onClick={() =>
                      void runBusy(`prop-${prop.id}`, () =>
                        onResolveProposal(prop.id, 'rejected'),
                      )
                    }
                  >
                    忽略
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Current Tasks */}
      <div className="emp-section-header">
        <h2 className="emp-section-title">
          当前任务
          <span className="emp-pill">{tasks.length}</span>
        </h2>
      </div>

      <div className="emp-sec-tool-toolbar">
        <div className="emp-seg">
          {SOURCE_FILTERS.map((option) => (
            <button
              key={option.id}
              type="button"
              className={`emp-seg-btn ${sourceFilter === option.id ? 'active' : ''}`}
              onClick={() => changeSourceFilter(option.id)}
            >
              {option.label}
            </button>
          ))}
        </div>
        <span className="emp-pill">
          共 {filteredTasks.length} 条 · 显示 {visibleTasks.length} 条
        </span>
      </div>

      {filteredTasks.length === 0 ? (
        <div className="emp-empty">
          {tasks.length === 0
            ? '还没有任务记录，在上方输入框向数字员工派发第一条任务吧。'
            : '该来源下还没有任务记录，换个筛选看看。'}
        </div>
      ) : (
        <>
        <div className="emp-list">
          {visibleTasks.map((task) => {
            const expanded = Boolean(expandedTaskIds[task.id])
            const meta = TASK_STATUS_META[task.status]
            const emp = employees.find((e) => e.id === task.employeeId)
            const hasDetail = Boolean(task.output || task.summary || task.error)
            return (
              <div key={task.id} className="emp-row-card">
                <div className="emp-row-top">
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ fontWeight: 500, wordBreak: 'break-word' }}>
                      {task.prompt}
                    </div>
                    <div className="emp-row-meta">
                      <span className={getStatusPillClass(task.status)}>
                        {meta?.label ?? task.status}
                      </span>
                      <span className="emp-pill">{TASK_SOURCE_LABELS[task.triggerType] ?? task.triggerType}</span>
                      <span>{emp?.name ?? task.employeeId}</span>
                      {emp && (
                        <span>
                          {APPROVAL_POLICY_LABELS[emp.approvalPolicy] ?? emp.approvalPolicy}
                        </span>
                      )}
                      <span>创建于 {formatDisplayTime(task.createdAt)}</span>
                      {task.finishedAt && (
                        <span>结束于 {formatDisplayTime(task.finishedAt)}</span>
                      )}
                      {task.delivery && task.delivery.status !== 'skipped' && (
                        <span>
                          结果交付：{task.delivery.status === 'sent' ? '已投递' : task.delivery.status === 'blocked' ? '已阻止' : '投递失败'}
                        </span>
                      )}
                    </div>
                    {task.pendingApproval && (
                      <div className="emp-row-meta">
                        <span className={approvalBadge(task.pendingApproval).cls}>
                          {approvalBadge(task.pendingApproval).label}
                        </span>
                        <span>
                          等待确认：{task.pendingApproval.summary}
                          {task.pendingApproval.ruleId ? `（规则 ${task.pendingApproval.ruleId}）` : ''}
                        </span>
                      </div>
                    )}
                  </div>
                  <div className="emp-row-actions">
                    {hasDetail && (
                      <button
                        type="button"
                        className="emp-btn emp-btn-ghost emp-btn-sm"
                        onClick={() => toggleExpand(task.id)}
                      >
                        {expanded ? '收起详情' : '查看详情'}
                      </button>
                    )}
                    {(task.status === 'queued' || task.status === 'running') && (
                      <button
                        type="button"
                        className="emp-btn emp-btn-danger emp-btn-sm"
                        disabled={busyIds[`cancel-${task.id}`]}
                        onClick={() =>
                          void runBusy(`cancel-${task.id}`, () => onCancelTask(task.id))
                        }
                      >
                        取消
                      </button>
                    )}
                    {(task.status === 'failed' || task.status === 'cancelled') && (
                      <button
                        type="button"
                        className="emp-btn emp-btn-sm"
                        disabled={busyIds[`retry-${task.id}`]}
                        onClick={() =>
                          void runBusy(`retry-${task.id}`, () => onRetryTask(task.id))
                        }
                      >
                        重试
                      </button>
                    )}
                    {task.sessionId && (
                      <button
                        type="button"
                        className="emp-btn emp-btn-sm"
                        onClick={() => {
                          if (onOpenEmployeeTask) {
                            onOpenEmployeeTask(task.employeeId, task.id)
                          } else if (onOpenSession) {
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

                {expanded && task.approvalHistory.length > 0 && (
                  <div className="emp-sec-list">
                    {task.approvalHistory.map((record) => {
                      const badge = approvalBadge(record)
                      return (
                        <div key={`${task.id}-${record.requestId}`} className="emp-sec-list-item">
                          <div className="emp-row-meta">
                            <span className={badge.cls}>{badge.label}</span>
                            {record.ruleId && <span className="emp-sec-rule-id">{record.ruleId}</span>}
                            {record.decidedBy && <span>{DECIDED_BY_LABELS[record.decidedBy]}</span>}
                            <span>{formatDisplayTime(record.decidedAt ?? record.requestedAt)}</span>
                          </div>
                          <div>{record.summary}</div>
                          {record.feedback && (
                            <div style={{ color: 'var(--dsw-alias-label-secondary)' }}>
                              说明：{record.feedback}
                            </div>
                          )}
                        </div>
                      )
                    })}
                  </div>
                )}
                {expanded && task.delivery && task.delivery.status !== 'skipped' && (
                  <div className={task.delivery.status === 'failed' || task.delivery.status === 'blocked' ? 'emp-error-box' : 'emp-card-subtle'}>
                    {task.delivery.status === 'sent'
                      ? `结果已投递到 ${task.delivery.channelIds.length} 个 IM 频道`
                      : task.delivery.status === 'blocked'
                        ? `结果未外发：${task.delivery.error ?? '本地安全模式已开启'}`
                        : `投递失败：${task.delivery.error ?? '未知原因'}`}
                  </div>
                )}
                {expanded && task.error && (
                  <div className="emp-error-box">{task.error}</div>
                )}
                {expanded && (task.output || task.summary) && (
                  <div className="emp-output-box">
                    {task.output || task.summary}
                  </div>
                )}
              </div>
            )
          })}
        </div>
        {remainingTasks > 0 && (
          <div className="emp-sec-tool-toolbar" style={{ justifyContent: 'center', marginTop: 10 }}>
            <button
              type="button"
              className="emp-btn emp-btn-sm"
              onClick={() => setVisibleCount((prev) => prev + TASK_PAGE_SIZE)}
            >
              加载更多（还有 {remainingTasks} 条）
            </button>
          </div>
        )}
        </>
      )}
    </div>
  )
}
