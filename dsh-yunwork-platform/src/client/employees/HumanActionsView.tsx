import React, { useMemo, useState } from 'react'
import type { HumanActionItem } from '../../shared.js'
import { formatDisplayTime } from './helpers.js'

interface HumanActionsViewProps {
  readonly items: readonly HumanActionItem[]
  readonly onApproveTask: (taskId: string, approved: boolean) => Promise<void>
  readonly onConfirmTeamRun: (runId: string, approved: boolean) => Promise<void>
  readonly onResolveProposal: (proposalId: string, decision: 'approved' | 'rejected') => Promise<void>
  readonly onIgnore: (id: string) => Promise<void>
  readonly onOpenTaskDetail: (taskId: string) => void
  readonly onOpenEmployeeChat: (employeeId: string, taskId?: string) => void
  readonly onOpenEmployeeMemory?: (employeeId: string) => void
}

const PAGE_SIZE = 10

export function HumanActionsView({
  items,
  onApproveTask,
  onConfirmTeamRun,
  onResolveProposal,
  onIgnore,
  onOpenTaskDetail,
  onOpenEmployeeChat,
  onOpenEmployeeMemory,
}: HumanActionsViewProps) {
  const [statusFilter, setStatusFilter] = useState<'pending' | 'resolved' | 'all'>('pending')
  const [kindFilter, setKindFilter] = useState<'all' | HumanActionItem['kind']>('all')
  const [page, setPage] = useState(1)
  const [busyId, setBusyId] = useState<string | null>(null)

  const filtered = useMemo(() => {
    return items.filter((item) => {
      if (statusFilter !== 'all' && item.status !== statusFilter) return false
      if (kindFilter !== 'all' && item.kind !== kindFilter) return false
      return true
    })
  }, [items, statusFilter, kindFilter])

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  const safePage = Math.min(page, totalPages)
  const slice = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE)

  const runAction = async (id: string, fn: () => Promise<void>) => {
    setBusyId(id)
    try {
      await fn()
    } finally {
      setBusyId(null)
    }
  }

  return (
    <div className="emp-container">
      <div className="emp-page-header">
        <div>
          <h1 className="emp-page-title">待人工处理</h1>
          <p className="emp-page-sub">
            集中处理高危操作审批、群组步骤确认与记忆沉淀提案，支持就地处理或直达详情。
          </p>
        </div>
      </div>

      <div className="emp-board-filters">
        <div className="emp-tabs" style={{ marginBottom: 0 }}>
          {(['pending', 'resolved', 'all'] as const).map((st) => (
            <button
              key={st}
              type="button"
              className={`emp-tab ${statusFilter === st ? 'active' : ''}`}
              onClick={() => {
                setStatusFilter(st)
                setPage(1)
              }}
            >
              {st === 'pending' ? '待处理' : st === 'resolved' ? '已处理' : '全部'}
            </button>
          ))}
        </div>
        <select
          className="emp-select emp-board-select"
          value={kindFilter}
          onChange={(e) => {
            setKindFilter(e.target.value as 'all' | HumanActionItem['kind'])
            setPage(1)
          }}
          aria-label="类别筛选"
        >
          <option value="all">全部类别</option>
          <option value="task_approval">任务审批</option>
          <option value="team_confirm">群组确认</option>
          <option value="memory_proposal">记忆提案</option>
        </select>
      </div>

      {slice.length === 0 ? (
        <div className="emp-empty">当前筛选条件下暂无待人工处理事项。</div>
      ) : (
        <div className="emp-list">
          {slice.map((item) => (
            <div key={item.id} className="emp-row-card">
              <div className="emp-row-top">
                <div style={{ minWidth: 0 }}>
                  <div className="emp-sec-tool-name">
                    <span>{item.title}</span>
                    {item.severity && (
                      <span className={`emp-pill ${item.severity === 'CRITICAL' ? 'emp-pill-error' : 'emp-pill-warn'}`}>
                        {item.severity}
                      </span>
                    )}
                    {item.ruleId && <span className="emp-pill">{item.ruleId}</span>}
                  </div>
                  <div className="emp-sec-tool-desc">{item.description}</div>
                  <div className="emp-sec-tool-desc" title={new Date(item.createdAt).toLocaleString()}>
                    {formatDisplayTime(item.createdAt)}
                  </div>
                </div>
                <div className="emp-row-actions">
                  {item.status === 'pending' && item.kind === 'task_approval' && item.taskId && (
                    <>
                      <button
                        type="button"
                        className="emp-btn emp-btn-primary emp-btn-sm"
                        disabled={busyId === item.id}
                        onClick={() => void runAction(item.id, () => onApproveTask(item.taskId!, true))}
                      >
                        批准
                      </button>
                      <button
                        type="button"
                        className="emp-btn emp-btn-danger emp-btn-sm"
                        disabled={busyId === item.id}
                        onClick={() => void runAction(item.id, () => onApproveTask(item.taskId!, false))}
                      >
                        拒绝
                      </button>
                    </>
                  )}
                  {item.status === 'pending' && item.kind === 'team_confirm' && item.teamRunId && (
                    <>
                      <button
                        type="button"
                        className="emp-btn emp-btn-primary emp-btn-sm"
                        disabled={busyId === item.id}
                        onClick={() => void runAction(item.id, () => onConfirmTeamRun(item.teamRunId!, true))}
                      >
                        确认继续
                      </button>
                      <button
                        type="button"
                        className="emp-btn emp-btn-danger emp-btn-sm"
                        disabled={busyId === item.id}
                        onClick={() => void runAction(item.id, () => onConfirmTeamRun(item.teamRunId!, false))}
                      >
                        驳回
                      </button>
                    </>
                  )}
                  {item.status === 'pending' && item.kind === 'memory_proposal' && item.proposalId && (
                    <>
                      <button
                        type="button"
                        className="emp-btn emp-btn-primary emp-btn-sm"
                        disabled={busyId === item.id}
                        onClick={() => void runAction(item.id, () => onResolveProposal(item.proposalId!, 'approved'))}
                      >
                        采纳
                      </button>
                      <button
                        type="button"
                        className="emp-btn emp-btn-sm"
                        disabled={busyId === item.id}
                        onClick={() => void runAction(item.id, () => onResolveProposal(item.proposalId!, 'rejected'))}
                      >
                        驳回
                      </button>
                    </>
                  )}
                  {item.status === 'pending' && (
                    <button
                      type="button"
                      className="emp-btn emp-btn-ghost emp-btn-sm"
                      disabled={busyId === item.id}
                      onClick={() => void runAction(item.id, () => onIgnore(item.id))}
                    >
                      忽略
                    </button>
                  )}
                  {item.taskId ? (
                    <button
                      type="button"
                      className="emp-btn emp-btn-sm"
                      onClick={() => onOpenTaskDetail(item.taskId!)}
                    >
                      去处理
                    </button>
                  ) : item.kind === 'memory_proposal' && item.employeeId && onOpenEmployeeMemory ? (
                    <button
                      type="button"
                      className="emp-btn emp-btn-sm"
                      onClick={() => onOpenEmployeeMemory(item.employeeId!)}
                    >
                      去处理
                    </button>
                  ) : item.employeeId ? (
                    <button
                      type="button"
                      className="emp-btn emp-btn-sm"
                      onClick={() => onOpenEmployeeChat(item.employeeId!)}
                    >
                      去处理
                    </button>
                  ) : null}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {filtered.length > PAGE_SIZE && (
        <div className="emp-board-pagination">
          <div className="emp-board-page-info">
            共 {filtered.length} 条 · 第 {safePage} / {totalPages} 页
          </div>
          <div className="emp-row-actions">
            <button
              type="button"
              className="emp-btn emp-btn-sm"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              上一页
            </button>
            <button
              type="button"
              className="emp-btn emp-btn-sm"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            >
              下一页
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
