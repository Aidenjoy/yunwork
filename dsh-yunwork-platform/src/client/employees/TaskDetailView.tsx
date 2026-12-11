import React, { useEffect, useState } from 'react'
import type {
  DigitalEmployeeProfile,
  DigitalEmployeeTaskRun,
  DigitalEmployeeTeamRun,
  EmployeePendingQuestion,
} from '../../shared.js'
import { fetchEmployeeSessionMessages, fetchTaskDetail } from './api.js'
import { ConfirmModal } from './ConfirmModal.js'
import { TASK_STATUS_META, formatDisplayTime, pendingTeamConfirmForTask } from './helpers.js'
import { MarkdownView } from './MarkdownView.js'
import { TaskAttentionCard } from './TaskAttentionCard.js'
import { useCopyFeedback } from './useCopyFeedback.js'

interface TaskDetailViewProps {
  readonly taskId: string
  readonly onBack: () => void
  readonly onRetryTask: (taskId: string) => Promise<void>
  readonly onCancelTask: (taskId: string, reason?: string) => Promise<void>
  readonly onOpenEmployeeChat: (employeeId: string, taskId: string) => void
  /** Team runs, so a task spawned by a team can surface its step confirmation here. */
  readonly teamRuns?: readonly DigitalEmployeeTeamRun[]
  /** Tasks that are blocked on a clarifying question. */
  readonly pendingQuestionTaskIds?: readonly string[]
  readonly onApproveTask?: (taskId: string, approved: boolean) => Promise<void>
  readonly onConfirmTeamRun?: (runId: string, approved: boolean) => Promise<void>
}

function formatDuration(startedAt?: string, finishedAt?: string): string {
  if (!startedAt || !finishedAt) return '-'
  const ms = Math.max(0, new Date(finishedAt).getTime() - new Date(startedAt).getTime())
  if (ms < 1000) return `${ms} ms`
  const sec = Math.round(ms / 1000)
  if (sec < 60) return `${sec} 秒`
  return `${Math.floor(sec / 60)} 分 ${sec % 60} 秒`
}

export function TaskDetailView({
  taskId,
  onBack,
  onRetryTask,
  onCancelTask,
  onOpenEmployeeChat,
  teamRuns = [],
  pendingQuestionTaskIds = [],
  onApproveTask,
  onConfirmTeamRun,
}: TaskDetailViewProps) {
  const [task, setTask] = useState<DigitalEmployeeTaskRun | null>(null)
  const [employee, setEmployee] = useState<DigitalEmployeeProfile | undefined>()
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [cancelReason, setCancelReason] = useState('')
  const [showCancelModal, setShowCancelModal] = useState(false)
  const [busy, setBusy] = useState(false)
  const [question, setQuestion] = useState<EmployeePendingQuestion | null>(null)
  const { copiedKey, copy } = useCopyFeedback()

  const load = async () => {
    setLoading(true)
    setError(null)
    try {
      const res = await fetchTaskDetail(taskId)
      setTask(res.task)
      setEmployee(res.employee)
    } catch (err) {
      setError(err instanceof Error ? err.message : '加载任务详情失败')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void load()
  }, [taskId])

  // A task that stopped to ask something keeps `running` in the task file, so the only
  // signal that the owner has to step in is the id list served by /tasks.
  const blockedOnQuestion = Boolean(task && pendingQuestionTaskIds.includes(task.id))

  useEffect(() => {
    if (!task || !blockedOnQuestion) {
      setQuestion(null)
      return
    }
    let cancelled = false
    void fetchEmployeeSessionMessages({ employeeId: task.employeeId, taskId: task.id })
      .then((res) => {
        if (!cancelled) setQuestion(res.pendingQuestion ?? null)
      })
      .catch(() => {
        if (!cancelled) setQuestion(null)
      })
    return () => {
      cancelled = true
    }
  }, [task?.id, task?.employeeId, blockedOnQuestion])

  if (loading && !task) {
    return (
      <div className="emp-container">
        <button type="button" className="emp-btn emp-btn-sm" onClick={onBack}>
          ← 返回工作台
        </button>
        <div className="emp-empty" style={{ marginTop: 16 }}>正在加载任务详情…</div>
      </div>
    )
  }

  if (error || !task) {
    return (
      <div className="emp-container">
        <button type="button" className="emp-btn emp-btn-sm" onClick={onBack}>
          ← 返回工作台
        </button>
        <div className="emp-empty" style={{ marginTop: 16 }}>{error || '任务不存在'}</div>
      </div>
    )
  }

  const statusMeta = TASK_STATUS_META[task.status]
  const canCancel = task.status === 'queued' || task.status === 'running' || task.status === 'waiting_approval'
  const canRetry = task.status === 'failed' || task.status === 'cancelled'
  const execId = task.executionId || task.id
  const teamRun = pendingTeamConfirmForTask(task, teamRuns)

  const runAction = async (fn?: () => Promise<void>) => {
    if (!fn || busy) return
    setBusy(true)
    try {
      await fn()
      await load()
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="emp-container">
      <div className="emp-page-header">
        <div>
          <button type="button" className="emp-btn emp-btn-ghost emp-btn-sm" onClick={onBack} style={{ marginBottom: 6 }}>
            ← 返回工作台
          </button>
          <h1 className="emp-page-title">{task.employeeName} · 任务详情</h1>
          <p className="emp-page-sub">{task.prompt}</p>
        </div>
        <div className="emp-row-actions">
          <button
            type="button"
            className="emp-btn"
            onClick={() => onOpenEmployeeChat(task.employeeId, task.id)}
          >
            进入员工对话
          </button>
          {canRetry && (
            <button
              type="button"
              className="emp-btn emp-btn-primary"
              disabled={busy}
              onClick={async () => {
                setBusy(true)
                try {
                  await onRetryTask(task.id)
                  await load()
                } finally {
                  setBusy(false)
                }
              }}
            >
              重新执行
            </button>
          )}
          {canCancel && (
            <button
              type="button"
              className="emp-btn emp-btn-danger"
              disabled={busy}
              onClick={() => setShowCancelModal(true)}
            >
              取消任务
            </button>
          )}
        </div>
      </div>

      {/* 需要我处理：审批 / 群组确认 / 补充信息，都在任务详情里就地完成 */}
      <TaskAttentionCard
        task={task}
        teamRun={teamRun}
        question={question}
        blockedOnQuestion={blockedOnQuestion}
        busy={busy}
        canApprove={Boolean(onApproveTask)}
        canConfirm={Boolean(onConfirmTeamRun)}
        onApprove={(approved) => {
          void runAction(() => onApproveTask?.(task.id, approved) ?? Promise.resolve())
        }}
        onConfirm={(approved) => {
          if (!teamRun) return
          void runAction(() => onConfirmTeamRun?.(teamRun.id, approved) ?? Promise.resolve())
        }}
        onOpenEmployeeChat={onOpenEmployeeChat}
      />

      {/* 概览 */}
      <div className="emp-detail-section">
        <h3 className="emp-detail-section-title">概览</h3>
        <div className="emp-detail-kv-grid">
          <div className="emp-card-subtle">
            <div className="emp-drawer-mode-label">状态</div>
            <div className="emp-drawer-mode-val">{statusMeta.label}</div>
          </div>
          <div className="emp-card-subtle">
            <div className="emp-drawer-mode-label">触发来源</div>
            <div className="emp-drawer-mode-val">{task.triggerType}</div>
          </div>
          <div className="emp-card-subtle">
            <div className="emp-drawer-mode-label">耗时</div>
            <div className="emp-drawer-mode-val">{formatDuration(task.startedAt, task.finishedAt)}</div>
          </div>
          <div className="emp-card-subtle">
            <div className="emp-drawer-mode-label">执行 ID</div>
            <div className="emp-drawer-mode-val" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span>{execId}</span>
              <button
                type="button"
                className="emp-btn emp-btn-ghost emp-btn-sm"
                onClick={() => void copy('execId', execId)}
              >
                {copiedKey === 'execId' ? '已复制' : '复制'}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* 执行步骤与时间线 */}
      {(task.steps?.length || task.events?.length) ? (
        <div className="emp-detail-section">
          <h3 className="emp-detail-section-title">执行步骤与时间线</h3>
          <div className="emp-list">
            {(task.steps ?? []).map((step) => (
              <div key={step.id} className="emp-step-card">
                <strong>{step.title}</strong> · <span>{step.status}</span>
                {step.detail && <div className="emp-sec-tool-desc">{step.detail}</div>}
              </div>
            ))}
            {(task.events ?? []).map((ev) => (
              <div key={ev.id} className="emp-step-card">
                <span title={new Date(ev.time).toLocaleString()}>{formatDisplayTime(ev.time)}</span> · {ev.message}
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {/* 审批流水 */}
      {task.approvalHistory.length > 0 && (
        <div className="emp-detail-section">
          <h3 className="emp-detail-section-title">审批流水</h3>
          <div className="emp-list">
            {task.approvalHistory.map((ap) => (
              <div key={ap.requestId} className="emp-row-card">
                <div className="emp-row-top">
                  <div>
                    <div className="emp-sec-tool-name">
                      <span>{ap.summary}</span>
                      {ap.ruleId && <span className="emp-pill">{ap.ruleId}</span>}
                      <span
                        className={`emp-pill ${
                          ap.decision === 'approved'
                            ? 'emp-pill-success'
                            : ap.decision === 'rejected'
                              ? 'emp-pill-error'
                              : 'emp-pill-warn'
                        }`}
                      >
                        {ap.decision === 'approved' ? '已批准' : ap.decision === 'rejected' ? '已拒绝' : '待审批'}
                      </span>
                    </div>
                    <div className="emp-sec-tool-desc" title={new Date(ap.requestedAt).toLocaleString()}>
                      {formatDisplayTime(ap.requestedAt)}
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 结果交付状态 */}
      {task.delivery && (
        <div className="emp-detail-section">
          <h3 className="emp-detail-section-title">结果交付状态</h3>
          <div className="emp-card-subtle">
            交付方式：{task.delivery.kind} · 状态：{task.delivery.status}
            {task.delivery.error ? `（${task.delivery.error}）` : ''}
          </div>
        </div>
      )}

      {/* 错误详情 */}
      {(task.error || task.cancelReason) && (
        <div className="emp-detail-section">
          <h3 className="emp-detail-section-title">异常与取消说明</h3>
          <div className="emp-card-subtle">
            {task.error && <div>错误：{task.error}</div>}
            {task.failureReason && <div>原因码：{task.failureReason}</div>}
            {task.cancelReason && <div>取消原因：{task.cancelReason}</div>}
          </div>
        </div>
      )}

      {/* 完整输出 */}
      <div className="emp-detail-section">
        <h3 className="emp-detail-section-title">产出物与完整输出</h3>
        {task.output ? (
          <div className="emp-card-subtle">
            <MarkdownView source={task.output} />
          </div>
        ) : (
          <div className="emp-empty">暂无输出内容{employee ? `（${employee.name}）` : ''}。</div>
        )}
      </div>

      {showCancelModal && (
        <div className="emp-modal-backdrop" onClick={() => setShowCancelModal(false)}>
          <div className="emp-modal" onClick={(e) => e.stopPropagation()}>
            <div className="emp-modal-header">
              <h3 className="emp-modal-title">取消任务</h3>
              <button type="button" className="emp-btn emp-btn-ghost emp-btn-sm" onClick={() => setShowCancelModal(false)}>
                关闭
              </button>
            </div>
            <p className="emp-page-sub">确认取消当前任务？可选填写取消原因：</p>
            <input
              className="emp-input"
              placeholder="取消原因（可选）"
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              style={{ marginTop: 10 }}
            />
            <div className="emp-modal-footer">
              <button type="button" className="emp-btn" onClick={() => setShowCancelModal(false)}>
                返回
              </button>
              <button
                type="button"
                className="emp-btn emp-btn-danger"
                disabled={busy}
                onClick={async () => {
                  setBusy(true)
                  try {
                    await onCancelTask(task.id, cancelReason)
                    setShowCancelModal(false)
                    await load()
                  } finally {
                    setBusy(false)
                  }
                }}
              >
                确认取消
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
