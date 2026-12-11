import React from 'react'
import type {
  DigitalEmployeeTaskRun,
  DigitalEmployeeTeamRun,
  EmployeePendingQuestion,
} from '../../shared.js'

/**
 * What the owner has to do before the employee can move again.
 *
 * Three shapes share one card: a tool-guard approval, a team step confirmation, and a clarifying
 * question. They are pure presentation — the caller owns the API calls and the refresh — so the
 * card can be rendered in tests without a task store.
 */
export interface TaskAttentionCardProps {
  readonly task: DigitalEmployeeTaskRun
  readonly teamRun?: DigitalEmployeeTeamRun
  readonly question?: EmployeePendingQuestion | null
  /** True when the owner still owes an answer to a question this task asked. */
  readonly blockedOnQuestion?: boolean
  readonly busy?: boolean
  readonly canApprove?: boolean
  readonly canConfirm?: boolean
  readonly onApprove?: (approved: boolean) => void
  readonly onConfirm?: (approved: boolean) => void
  readonly onOpenEmployeeChat: (employeeId: string, taskId: string) => void
}

export function TaskAttentionCard({
  task,
  teamRun,
  question,
  blockedOnQuestion = false,
  busy = false,
  canApprove = false,
  canConfirm = false,
  onApprove,
  onConfirm,
  onOpenEmployeeChat,
}: TaskAttentionCardProps) {
  const showApproval = task.status === 'waiting_approval' && Boolean(task.pendingApproval)
  const showConfirm = teamRun?.status === 'waiting_confirm'
  const showQuestion = blockedOnQuestion

  if (!showApproval && !showConfirm && !showQuestion) return null

  return (
    <div className="emp-attention-card">
      {showApproval && task.pendingApproval && (
        <div className="emp-attention-row">
          <div className="emp-attention-head">
            <span className="emp-pill emp-pill-warn">待审批</span>
            <strong className="emp-attention-title">数字员工需要你授权后继续</strong>
          </div>
          <div className="emp-attention-body">{task.pendingApproval.summary}</div>
          <div className="emp-attention-meta">
            {task.pendingApproval.ruleId
              ? `命中规则 ${task.pendingApproval.ruleId}`
              : '由当前审批策略拦截'}
          </div>
          <div className="emp-attention-actions">
            <button
              type="button"
              className="emp-btn emp-btn-primary emp-btn-sm"
              disabled={busy || !canApprove}
              onClick={() => onApprove?.(true)}
            >
              批准执行
            </button>
            <button
              type="button"
              className="emp-btn emp-btn-danger emp-btn-sm"
              disabled={busy || !canApprove}
              onClick={() => onApprove?.(false)}
            >
              拒绝并终止
            </button>
          </div>
        </div>
      )}

      {showConfirm && teamRun && (
        <div className="emp-attention-row">
          <div className="emp-attention-head">
            <span className="emp-pill emp-pill-info">待确认</span>
            <strong className="emp-attention-title">
              群组「{teamRun.teamName || teamRun.teamId}」等待你确认本步骤
            </strong>
          </div>
          <div className="emp-attention-body">{teamRun.goal}</div>
          <div className="emp-attention-meta">确认后继续执行后续步骤，取消则终止整条流程</div>
          <div className="emp-attention-actions">
            <button
              type="button"
              className="emp-btn emp-btn-primary emp-btn-sm"
              disabled={busy || !canConfirm}
              onClick={() => onConfirm?.(true)}
            >
              确认继续
            </button>
            <button
              type="button"
              className="emp-btn emp-btn-danger emp-btn-sm"
              disabled={busy || !canConfirm}
              onClick={() => onConfirm?.(false)}
            >
              取消群组运行
            </button>
          </div>
        </div>
      )}

      {showQuestion && (
        <div className="emp-attention-row">
          <div className="emp-attention-head">
            <span className="emp-pill emp-pill-info">待补充</span>
            <strong className="emp-attention-title">数字员工在等你补充信息</strong>
          </div>
          <div className="emp-attention-body">
            {question
              ? question.questions.map((item) => item.prompt).join('；')
              : '它提出了需要你确认的问题，回答后才会继续执行。'}
          </div>
          <div className="emp-attention-actions">
            <button
              type="button"
              className="emp-btn emp-btn-primary emp-btn-sm"
              onClick={() => onOpenEmployeeChat(task.employeeId, task.id)}
            >
              去员工会话回答
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
