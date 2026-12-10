import type {
  BoardLaneId,
  BoardSummary,
  BoardTaskItem,
  DigitalEmployeeTaskRun,
  DigitalEmployeeTeamRun,
  EmployeeMemoryProposal,
  HumanActionItem,
} from '../../shared.js'

export interface BoardFilter {
  readonly q?: string
  readonly status?: string
  readonly source?: string
  readonly assigneeId?: string
  readonly range?: '7d' | '30d' | '90d' | 'all'
}

export function laneOf(status: string): BoardLaneId {
  switch (status) {
    case 'waiting_approval':
    case 'waiting_confirm':
      return 'pending'
    case 'running':
      return 'running'
    case 'succeeded':
      return 'done'
    case 'queued':
    case 'pending':
      return 'waiting'
    case 'failed':
    case 'cancelled':
    default:
      return 'failed_cancelled'
  }
}

export function toBoardTasks(
  tasks: readonly DigitalEmployeeTaskRun[],
  teamRuns: readonly DigitalEmployeeTeamRun[],
): BoardTaskItem[] {
  const items: BoardTaskItem[] = []
  for (const t of tasks) {
    items.push({
      id: t.id,
      kind: 'task',
      title: t.prompt || t.summary || t.employeeName,
      status: t.status,
      lane: laneOf(t.status),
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
    })
  }
  for (const r of teamRuns) {
    items.push({
      id: r.id,
      kind: 'team_run',
      title: r.goal || r.teamName,
      status: r.status,
      lane: laneOf(r.status),
      triggerType: 'team',
      assigneeId: r.teamId,
      assigneeName: r.teamName,
      createdAt: r.createdAt,
      startedAt: r.startedAt,
      finishedAt: r.finishedAt,
      error: r.error,
      teamRun: r,
    })
  }
  items.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
  return items
}

export function filterBoardTasks(
  items: readonly BoardTaskItem[],
  filter: BoardFilter,
  now = new Date(),
): BoardTaskItem[] {
  const needle = filter.q?.trim().toLowerCase() ?? ''
  const rangeDays =
    filter.range === '7d' ? 7 : filter.range === '30d' ? 30 : filter.range === '90d' ? 90 : undefined
  const cutoffMs = rangeDays !== undefined ? now.getTime() - rangeDays * 86_400_000 : undefined

  return items.filter((item) => {
    if (filter.status && filter.status !== 'all' && item.status !== filter.status && item.lane !== filter.status) {
      return false
    }
    if (filter.source && filter.source !== 'all') {
      if (filter.source === 'schedule') {
        if (item.triggerType !== 'cron' && item.triggerType !== 'interval') return false
      } else if (item.triggerType !== filter.source) {
        return false
      }
    }
    if (filter.assigneeId && filter.assigneeId !== 'all' && item.assigneeId !== filter.assigneeId) {
      return false
    }
    if (cutoffMs !== undefined) {
      const ts = new Date(item.createdAt).getTime()
      if (Number.isFinite(ts) && ts < cutoffMs) return false
    }
    if (needle) {
      const hay = `${item.title} ${item.assigneeName} ${item.summary ?? ''} ${item.error ?? ''}`.toLowerCase()
      if (!hay.includes(needle)) return false
    }
    return true
  })
}

export function summarizeBoard(items: readonly BoardTaskItem[]): BoardSummary {
  let pending = 0
  let running = 0
  let done = 0
  let waiting = 0
  let failed_cancelled = 0
  for (const item of items) {
    switch (item.lane) {
      case 'pending':
        pending += 1
        break
      case 'running':
        running += 1
        break
      case 'done':
        done += 1
        break
      case 'waiting':
        waiting += 1
        break
      case 'failed_cancelled':
        failed_cancelled += 1
        break
    }
  }
  return {
    total: items.length,
    pending,
    running,
    done,
    waiting,
    failed_cancelled,
  }
}

export function collectHumanActions(
  tasks: readonly DigitalEmployeeTaskRun[],
  teamRuns: readonly DigitalEmployeeTeamRun[],
  proposals: readonly EmployeeMemoryProposal[],
  ignoredIds?: ReadonlySet<string>,
): HumanActionItem[] {
  const out: HumanActionItem[] = []

  for (const task of tasks) {
    if (task.status === 'waiting_approval' && task.pendingApproval) {
      const id = `task:${task.id}`
      if (!ignoredIds?.has(id)) {
        out.push({
          id,
          kind: 'task_approval',
          status: 'pending',
          title: `${task.employeeName} · 高危操作审批`,
          description: task.pendingApproval.summary || task.prompt,
          employeeId: task.employeeId,
          employeeName: task.employeeName,
          taskId: task.id,
          sessionId: task.sessionId,
          createdAt: task.pendingApproval.requestedAt || task.createdAt,
          severity: task.pendingApproval.severity,
          ruleId: task.pendingApproval.ruleId,
        })
      }
    } else if (task.approvalHistory.length > 0) {
      const last = task.approvalHistory[task.approvalHistory.length - 1]!
      out.push({
        id: `task-resolved:${task.id}`,
        kind: 'task_approval',
        status: 'resolved',
        title: `${task.employeeName} · ${last.decision === 'approved' ? '已批准' : '已拒绝'}`,
        description: last.summary || task.prompt,
        employeeId: task.employeeId,
        employeeName: task.employeeName,
        taskId: task.id,
        sessionId: task.sessionId,
        createdAt: last.decidedAt || last.requestedAt || task.createdAt,
        severity: last.severity,
        ruleId: last.ruleId,
      })
    }
  }

  for (const run of teamRuns) {
    if (run.status === 'waiting_confirm') {
      const id = `team:${run.id}`
      if (!ignoredIds?.has(id)) {
        out.push({
          id,
          kind: 'team_confirm',
          status: 'pending',
          title: `${run.teamName} · 群组步骤确认`,
          description: run.goal,
          teamRunId: run.id,
          createdAt: run.startedAt || run.createdAt,
        })
      }
    }
  }

  for (const prop of proposals) {
    const isPending = prop.status === 'pending'
    const id = `proposal:${prop.id}`
    if (isPending && ignoredIds?.has(id)) continue
    out.push({
      id,
      kind: 'memory_proposal',
      status: isPending ? 'pending' : 'resolved',
      title: `${prop.employeeName} · 记忆提案（${prop.title}）`,
      description: prop.content,
      employeeId: prop.employeeId,
      employeeName: prop.employeeName,
      proposalId: prop.id,
      ...(prop.taskId ? { taskId: prop.taskId } : {}),
      createdAt: prop.resolvedAt || prop.createdAt,
    })
  }

  out.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
  return out
}
