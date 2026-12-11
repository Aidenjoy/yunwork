import {
  YUNWORK_IM_BRIDGE_PREFIX,
  YUNWORK_WEBHOOK_PREFIX,
  type BoardAttention,
  type BoardLaneId,
  type BoardTaskItem,
  type DigitalEmployeeApprovalPolicy,
  type DigitalEmployeeTaskRun,
  type DigitalEmployeeTaskStatus,
  type DigitalEmployeeTeamMode,
  type DigitalEmployeeTeamRun,
  type DigitalEmployeeTriggerType,
  type EmployeeMemoryCategory,
  type EmployeeMemoryProposal,
  type ImChannelPlatform,
  type MemoryProposalAction,
  type TeamRunStatus,
} from '../../shared.js'

export type TaskStatusTone = 'neutral' | 'info' | 'warning' | 'success' | 'danger'

export const TASK_STATUS_META: Record<
  DigitalEmployeeTaskStatus,
  { readonly label: string; readonly tone: TaskStatusTone }
> = {
  queued: { label: '排队中', tone: 'neutral' },
  running: { label: '执行中', tone: 'info' },
  waiting_approval: { label: '待审批', tone: 'warning' },
  succeeded: { label: '已完成', tone: 'success' },
  failed: { label: '失败', tone: 'danger' },
  cancelled: { label: '已取消', tone: 'neutral' },
}

export const TRIGGER_TYPE_LABELS: Record<DigitalEmployeeTriggerType, string> = {
  manual: '手动派单',
  interval: '固定间隔',
  cron: 'Cron 定时',
  webhook: 'Webhook',
  im: 'IM 消息',
}

export const APPROVAL_POLICY_LABELS: Record<DigitalEmployeeApprovalPolicy, string> = {
  auto_approve: '自动放行',
  ask_high_risk: '高危人工审批',
  ask_all: '全量审批',
}

export const MEMORY_CATEGORY_LABELS: Record<EmployeeMemoryCategory, string> = {
  guideline: '岗位口径',
  preference: '偏好',
  fact: '事实',
  lesson: '经验',
}

export const TEAM_MODE_LABELS: Record<DigitalEmployeeTeamMode, string> = {
  sequential: '顺序流水线',
  parallel: '并行汇总',
}

export const TEAM_RUN_STATUS_LABELS: Record<TeamRunStatus, string> = {
  queued: '排队中',
  running: '协作中',
  waiting_confirm: '待人工确认',
  succeeded: '已完成',
  failed: '失败',
  cancelled: '已取消',
}

export const MEMORY_PROPOSAL_ACTION_LABELS: Record<MemoryProposalAction, string> = {
  add: '新增',
  update: '更新冲突',
  deprecate: '建议淘汰',
}

export const IM_PLATFORM_LABELS: Record<ImChannelPlatform, string> = {
  wecom: '企业微信',
  feishu: '飞书',
  dingtalk: '钉钉',
  threechat: '3Chat',
  generic: '通用',
}

export function countPendingProposals(proposals: readonly EmployeeMemoryProposal[]): number {
  return proposals.filter((p) => p.status === 'pending').length
}

export function buildImInboundUrl(origin: string, channelId: string): string {
  const cleanOrigin = origin.trim().replace(/\/+$/, '')
  const cleanChannelId = encodeURIComponent(channelId.trim())
  return `${cleanOrigin}${YUNWORK_IM_BRIDGE_PREFIX}/${cleanChannelId}`
}

export function formatDraftSourceLabel(source: 'llm' | 'heuristic'): string {
  return source === 'llm' ? '模型生成' : '智能模板草案'
}

export type ShareBundleKind = 'yunwork-employee-bundle' | 'yunwork-team-bundle'

export function parseShareBundleJson(
  rawText: string,
  expectedKind: ShareBundleKind,
): { readonly ok: true; readonly data: unknown } | { readonly ok: false; readonly error: string } {
  const trimmed = rawText.trim()
  if (!trimmed) {
    return { ok: false, error: '请先粘贴或选择分享包 JSON 内容' }
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(trimmed)
  } catch {
    return { ok: false, error: 'JSON 格式无效，请检查语法' }
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, error: '分享包必须是 JSON 对象' }
  }
  const rec = parsed as Record<string, unknown>
  if (rec.schemaVersion !== 1) {
    return { ok: false, error: `不支持的分享包版本：${String(rec.schemaVersion ?? '未知')}` }
  }
  if (rec.kind !== expectedKind) {
    return {
      ok: false,
      error: `分享包类型不匹配：期望 ${expectedKind}，实际为 ${String(rec.kind ?? '未知')}`,
    }
  }
  return { ok: true, data: parsed }
}

export function buildShareBundleFilename(kind: ShareBundleKind, name: string): string {
  const prefix = kind === 'yunwork-employee-bundle' ? 'employee' : 'team'
  const safeName =
    name
      .trim()
      .replace(/[\\/:*?"<>|\s]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'bundle'
  return `yunwork-${prefix}-${safeName}.json`
}

export interface TaskBoardSummary {
  readonly total: number
  readonly running: number
  readonly waitingApproval: number
  readonly succeeded: number
  readonly failed: number
  readonly hasActive: boolean
}

export function summarizeTasks(tasks: readonly DigitalEmployeeTaskRun[]): TaskBoardSummary {
  let running = 0
  let waitingApproval = 0
  let succeeded = 0
  let failed = 0

  for (const task of tasks) {
    if (task.status === 'queued' || task.status === 'running') {
      running += 1
    } else if (task.status === 'waiting_approval') {
      waitingApproval += 1
    } else if (task.status === 'succeeded') {
      succeeded += 1
    } else if (task.status === 'failed' || task.status === 'cancelled') {
      failed += 1
    }
  }

  return {
    total: tasks.length,
    running,
    waitingApproval,
    succeeded,
    failed,
    hasActive: running > 0 || waitingApproval > 0,
  }
}

export interface TaskBoardFilter {
  readonly employeeId?: string
  readonly status?: DigitalEmployeeTaskStatus | 'all'
  readonly triggerType?: DigitalEmployeeTriggerType | 'all'
  readonly query?: string
}

export function filterTasks(
  tasks: readonly DigitalEmployeeTaskRun[],
  filter: TaskBoardFilter,
): readonly DigitalEmployeeTaskRun[] {
  const query = filter.query?.trim().toLowerCase() ?? ''
  return tasks.filter((task) => {
    if (filter.employeeId && filter.employeeId !== 'all' && task.employeeId !== filter.employeeId) {
      return false
    }
    if (filter.status && filter.status !== 'all' && task.status !== filter.status) {
      return false
    }
    if (filter.triggerType && filter.triggerType !== 'all' && task.triggerType !== filter.triggerType) {
      return false
    }
    if (query) {
      const hay = `${task.employeeName} ${task.prompt} ${task.summary ?? ''} ${task.error ?? ''}`.toLowerCase()
      if (!hay.includes(query)) return false
    }
    return true
  })
}

/**
 * Why a run is waiting for its owner, and how that reads on the board.
 *
 * The three cases share one lane: a person, not the employee, is what unblocks them, so the board
 * must not scatter them across "running" and "finished" just because the underlying task status
 * differs.
 */
export const BOARD_ATTENTION_META: Record<
  BoardAttention,
  { readonly label: string; readonly pillClass: string }
> = {
  approval: { label: '待审批', pillClass: 'emp-pill emp-pill-warn' },
  question: { label: '待补充', pillClass: 'emp-pill emp-pill-info' },
  confirm: { label: '待确认', pillClass: 'emp-pill emp-pill-info' },
}

/** The lane a task status belongs to once nothing is waiting on a person. */
export function boardLaneOfTaskStatus(status: DigitalEmployeeTaskStatus): BoardLaneId {
  switch (status) {
    case 'running':
      return 'running'
    case 'succeeded':
      return 'done'
    case 'queued':
      return 'waiting'
    case 'failed':
    case 'cancelled':
      return 'failed_cancelled'
    case 'waiting_approval':
    default:
      return 'pending'
  }
}

/** The lane a team run status belongs to once nothing is waiting on a person. */
export function boardLaneOfTeamStatus(status: TeamRunStatus): BoardLaneId {
  switch (status) {
    case 'running':
      return 'running'
    case 'succeeded':
      return 'done'
    case 'queued':
      return 'waiting'
    case 'failed':
    case 'cancelled':
      return 'failed_cancelled'
    case 'waiting_confirm':
    default:
      return 'pending'
  }
}

/** Whether a task is blocked on an approval or a question, and which. */
export function taskAttention(
  task: DigitalEmployeeTaskRun,
  pendingQuestionTaskIds: readonly string[] = [],
): BoardAttention | undefined {
  if (task.status === 'waiting_approval') return 'approval'
  if (pendingQuestionTaskIds.includes(task.id)) return 'question'
  return undefined
}

/** Whether a team run stopped for its owner to confirm the step it just produced. */
export function teamRunAttention(run: DigitalEmployeeTeamRun): BoardAttention | undefined {
  return run.status === 'waiting_confirm' ? 'confirm' : undefined
}

/**
 * The team run holding a task at a human-confirmation gate.
 *
 * A task spawned by a team keeps its own status while the run waits, so the run — not the
 * task — is what the detail page has to read to know it can offer 确认继续 / 取消.
 */
export function pendingTeamConfirmForTask(
  task: Pick<DigitalEmployeeTaskRun, 'teamRunId'>,
  teamRuns: readonly DigitalEmployeeTeamRun[],
): DigitalEmployeeTeamRun | undefined {
  if (!task.teamRunId) return undefined
  const run = teamRuns.find((item) => item.id === task.teamRunId)
  return run && teamRunAttention(run) ? run : undefined
}

/**
 * Project tasks and team runs into board cards.
 *
 * A card whose `attention` is set always lands in the `pending` lane, whatever its raw status says:
 * an employee that asked a clarifying question is still `running` in the task file, but on the
 * board it is something only the owner can move.
 */
export function buildBoardItems(
  tasks: readonly DigitalEmployeeTaskRun[],
  teamRuns: readonly DigitalEmployeeTeamRun[],
  pendingQuestionTaskIds: readonly string[] = [],
): BoardTaskItem[] {
  const items: BoardTaskItem[] = []

  for (const task of tasks) {
    const attention = taskAttention(task, pendingQuestionTaskIds)
    items.push({
      id: task.id,
      kind: 'task',
      title: task.prompt || task.summary || task.employeeName,
      status: task.status,
      lane: attention ? 'pending' : boardLaneOfTaskStatus(task.status),
      ...(attention ? { attention } : {}),
      triggerType: task.triggerType,
      assigneeId: task.employeeId,
      assigneeName: task.employeeName,
      createdAt: task.createdAt,
      startedAt: task.startedAt,
      finishedAt: task.finishedAt,
      summary: task.summary,
      error: task.error,
      sessionId: task.sessionId,
      task,
    })
  }

  for (const run of teamRuns) {
    const attention = teamRunAttention(run)
    items.push({
      id: run.id,
      kind: 'team_run',
      title: run.goal || run.teamName,
      status: run.status,
      lane: attention ? 'pending' : boardLaneOfTeamStatus(run.status),
      ...(attention ? { attention } : {}),
      triggerType: 'team',
      assigneeId: run.teamId,
      assigneeName: run.teamName,
      createdAt: run.createdAt,
      startedAt: run.startedAt,
      finishedAt: run.finishedAt,
      error: run.error,
      teamRun: run,
    })
  }

  return items.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
}

/** The board's filter bar state, shared by the view and its tests. */
export interface BoardFilterState {
  readonly q: string
  readonly status: string
  readonly source: string
  readonly assigneeId: string
  readonly range: '7d' | '30d' | '90d' | 'all'
  /** Keep only the three cards that need a person. */
  readonly attentionOnly: boolean
}

/** Apply the filter bar to board cards. */
export function filterBoardItems(
  items: readonly BoardTaskItem[],
  filter: BoardFilterState,
  nowMs: number = Date.now(),
): BoardTaskItem[] {
  const needle = filter.q.trim().toLowerCase()
  const rangeDays =
    filter.range === '7d' ? 7 : filter.range === '30d' ? 30 : filter.range === '90d' ? 90 : undefined
  const cutoffMs = rangeDays !== undefined ? nowMs - rangeDays * 86_400_000 : undefined

  return items.filter((item) => {
    if (filter.attentionOnly && !item.attention) return false
    if (filter.status !== 'all' && item.lane !== filter.status && item.status !== filter.status) {
      return false
    }
    if (filter.source !== 'all') {
      if (filter.source === 'schedule') {
        if (item.triggerType !== 'cron' && item.triggerType !== 'interval') return false
      } else if (item.triggerType !== filter.source) {
        return false
      }
    }
    if (filter.assigneeId !== 'all' && item.assigneeId !== filter.assigneeId) return false
    if (cutoffMs !== undefined && new Date(item.createdAt).getTime() < cutoffMs) return false
    if (needle && !`${item.title} ${item.assigneeName} ${item.summary ?? ''}`.toLowerCase().includes(needle)) {
      return false
    }
    return true
  })
}

/** How many cards are blocked on a person. */
export function countBoardAttention(items: readonly BoardTaskItem[]): number {
  return items.reduce((total, item) => (item.attention ? total + 1 : total), 0)
}

export function buildWebhookUrl(origin: string, triggerId: string): string {
  const cleanOrigin = origin.trim().replace(/\/+$/, '')
  const cleanTriggerId = encodeURIComponent(triggerId.trim())
  return `${cleanOrigin}${YUNWORK_WEBHOOK_PREFIX}/${cleanTriggerId}`
}

const CLIENT_CRON_BOUNDS: readonly { readonly min: number; readonly max: number }[] = [
  { min: 0, max: 59 },
  { min: 0, max: 23 },
  { min: 1, max: 31 },
  { min: 1, max: 12 },
  { min: 0, max: 7 },
]

export function validateClientCronExpr(expr: string): boolean {
  const fields = expr.trim().split(/\s+/)
  if (fields.length !== 5) return false

  for (let i = 0; i < 5; i += 1) {
    const field = fields[i]
    const bounds = CLIENT_CRON_BOUNDS[i]
    if (!field || !bounds) return false

    const parts = field.split(',')
    for (const part of parts) {
      const trimmed = part.trim()
      if (!trimmed) return false
      const slashIdx = trimmed.indexOf('/')
      const rangePart = slashIdx === -1 ? trimmed : trimmed.slice(0, slashIdx)
      if (slashIdx !== -1) {
        if (trimmed.indexOf('/', slashIdx + 1) !== -1) return false
        const stepStr = trimmed.slice(slashIdx + 1)
        if (!/^\d+$/.test(stepStr)) return false
        const step = Number(stepStr)
        if (!Number.isInteger(step) || step <= 0) return false
      }

      if (rangePart === '*') continue
      if (rangePart.includes('-')) {
        const pair = rangePart.split('-')
        if (pair.length !== 2) return false
        const [sStr = '', eStr = ''] = pair
        if (!/^\d+$/.test(sStr) || !/^\d+$/.test(eStr)) return false
        const start = Number(sStr)
        const end = Number(eStr)
        if (start > end || start < bounds.min || end > bounds.max) return false
      } else {
        if (!/^\d+$/.test(rangePart)) return false
        const val = Number(rangePart)
        if (val < bounds.min || val > bounds.max) return false
      }
    }
  }
  return true
}

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n)
}

export function formatDisplayTime(iso?: string, now: Date = new Date()): string {
  if (!iso) return '—'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso

  const diffMs = now.getTime() - date.getTime()
  const hhmm = `${pad2(date.getHours())}:${pad2(date.getMinutes())}`
  const mmdd = `${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`
  const sameYear = date.getFullYear() === now.getFullYear()
  const sameDay =
    sameYear &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate()

  if (diffMs < 0) {
    const absMs = -diffMs
    if (absMs < 60_000) return '即将'
    if (absMs < 3_600_000) return `${Math.ceil(absMs / 60_000)} 分钟后`
    if (sameDay) return `今天 ${hhmm}`
    return sameYear ? `${mmdd} ${hhmm}` : `${date.getFullYear()}-${mmdd} ${hhmm}`
  }

  if (diffMs < 60_000) return '刚刚'
  if (diffMs < 3_600_000) return `${Math.floor(diffMs / 60_000)} 分钟前`
  if (sameDay) return `今天 ${hhmm}`

  const yesterday = new Date(now)
  yesterday.setDate(now.getDate() - 1)
  if (
    date.getFullYear() === yesterday.getFullYear() &&
    date.getMonth() === yesterday.getMonth() &&
    date.getDate() === yesterday.getDate()
  ) {
    return `昨天 ${hhmm}`
  }

  return sameYear ? `${mmdd} ${hhmm}` : `${date.getFullYear()}-${mmdd} ${hhmm}`
}

/**
 * Strip the Markdown a model likes to open a task title with, so a board card reads as prose
 * instead of `## **标题**`. Only leading markers and inline emphasis are removed — the rest of
 * the sentence is left exactly as the employee wrote it.
 * @param raw - the stored prompt or summary.
 * @returns a single line with leading headings, quotes, bullets and emphasis marks removed.
 */
export function cleanTaskTitle(raw: string | undefined): string {
  const text = (raw ?? '').replace(/\s+/g, ' ').trim()
  if (!text) return ''
  return text
    .replace(/^#{1,6}\s*/, '')
    .replace(/^>+\s*/, '')
    .replace(/^[*+-]\s+/, '')
    .replace(/^`{3}[a-zA-Z]*\s*/, '')
    // Prompts often paste a whole markdown report as the task title; heading hashes can sit
    // mid-sentence ("根据上一步结果 ## 回归检查表"), so strip them anywhere, not just at the start.
    .replace(/#{1,6}\s/g, '')
    .replace(/\*\*|__/g, '')
    .replace(/`/g, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .trim()
}

/** A short, single-line摘要 of a goal, for a collapsed run record. */
export function summariseGoal(goal: string | undefined, maxLength = 80): string {
  const text = (goal ?? '').replace(/\s+/g, ' ').trim()
  if (text.length <= maxLength) return text
  return `${text.slice(0, maxLength)}…`
}

export type AutoTaskFrequency = 'daily' | 'weekdays' | 'monday' | 'hourly' | 'interval' | 'cron'

export function buildScheduleToTrigger(input: {
  readonly frequency: AutoTaskFrequency
  readonly timeHHmm?: string
  readonly intervalMinutes?: number
  readonly cronExpr?: string
}):
  | { readonly type: 'cron'; readonly cronExpr: string }
  | { readonly type: 'interval'; readonly intervalMinutes: number } {
  if (input.frequency === 'interval') {
    const mins = Math.max(1, Math.min(1440, Math.round(input.intervalMinutes ?? 30)))
    return { type: 'interval', intervalMinutes: mins }
  }
  if (input.frequency === 'cron') {
    return { type: 'cron', cronExpr: (input.cronExpr ?? '0 9 * * *').trim() }
  }
  if (input.frequency === 'hourly') {
    return { type: 'cron', cronExpr: '0 * * * *' }
  }

  const [hhStr = '09', mmStr = '00'] = (input.timeHHmm ?? '09:00').split(':')
  const hh = Math.max(0, Math.min(23, Number.parseInt(hhStr, 10) || 0))
  const mm = Math.max(0, Math.min(59, Number.parseInt(mmStr, 10) || 0))

  if (input.frequency === 'weekdays') {
    return { type: 'cron', cronExpr: `${mm} ${hh} * * 1-5` }
  }
  if (input.frequency === 'monday') {
    return { type: 'cron', cronExpr: `${mm} ${hh} * * 1` }
  }
  return { type: 'cron', cronExpr: `${mm} ${hh} * * *` }
}

export function formatTriggerHumanSummary(trigger: {
  readonly type: DigitalEmployeeTriggerType
  readonly cronExpr?: string
  readonly intervalMinutes?: number
}): string {
  if (trigger.type === 'webhook') return 'Webhook 触发'
  if (trigger.type === 'im') return 'IM 消息触发'
  if (trigger.type === 'manual') return '手动触发'
  if (trigger.type === 'interval') {
    return `每 ${trigger.intervalMinutes ?? 30} 分钟`
  }
  const expr = (trigger.cronExpr ?? '').trim()
  if (!expr) return '定时触发'
  if (expr === '0 * * * *') return '每小时'
  const parts = expr.split(/\s+/)
  if (parts.length === 5) {
    const [mmRaw, hhRaw, dom, mon, dow] = parts
    if (/^\d+$/.test(mmRaw ?? '') && /^\d+$/.test(hhRaw ?? '') && dom === '*' && mon === '*') {
      const hhmm = `${pad2(Number(hhRaw))}:${pad2(Number(mmRaw))}`
      if (dow === '*') return `每天 ${hhmm}`
      if (dow === '1-5') return `工作日 ${hhmm}`
      if (dow === '1') return `每周一 ${hhmm}`
    }
  }
  return expr
}

export function matchRecommendedResources<
  T extends { readonly id: string; readonly name: string; readonly description?: string },
>(
  suggestedIds: readonly string[],
  availableItems: readonly T[],
): readonly T[] {
  if (!suggestedIds.length || !availableItems.length) return []
  const matched: T[] = []
  const seen = new Set<string>()
  for (const raw of suggestedIds) {
    const token = raw.trim().toLowerCase()
    if (!token) continue
    const found =
      availableItems.find((item) => item.id.toLowerCase() === token) ??
      availableItems.find(
        (item) =>
          item.id.toLowerCase().includes(token) ||
          item.name.toLowerCase().includes(token) ||
          (item.description ?? '').toLowerCase().includes(token),
      )
    if (found && !seen.has(found.id)) {
      seen.add(found.id)
      matched.push(found)
    }
  }
  return matched
}

/**
 * Chinese label per guard-rule severity.
 *
 * The Host types ship two levels (`CRITICAL` / `HIGH`) and the settings catalogue
 * labels them 严重风险 / 高风险; `MEDIUM` and `LOW` are here so a future level
 * renders a word instead of a code. An unknown value renders nothing, which is
 * what the approval card needs: a chip that says `UNKNOWN` helps nobody.
 */
export const SECURITY_SEVERITY_LABELS: Record<string, string> = {
  CRITICAL: '严重',
  HIGH: '高',
  MEDIUM: '中',
  LOW: '低',
}

/**
 * Chinese word for one severity, for the approval card's chip.
 * @param severity - the wire value, if the record carried one.
 * @returns the label, or null when the value is missing or unrecognised.
 */
export function formatSecuritySeverity(severity?: string): string | null {
  if (severity === undefined) return null
  return SECURITY_SEVERITY_LABELS[severity.trim().toUpperCase()] ?? null
}

/**
 * How long a finished task took, from its two timestamps.
 *
 * Absent or out-of-order timestamps yield null rather than a guess, so the
 * message footer can simply omit the line — a task that never started has no
 * duration, and printing `0 秒` would claim it did.
 * @param startedAt - ISO start stamp, when the runner recorded one.
 * @param finishedAt - ISO finish stamp, when the runner recorded one.
 * @returns a compact Chinese duration, or null.
 */
export function formatDuration(startedAt?: string, finishedAt?: string): string | null {
  if (startedAt === undefined || finishedAt === undefined) return null
  const start = new Date(startedAt).getTime()
  const end = new Date(finishedAt).getTime()
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return null
  const elapsedMs = end - start
  if (elapsedMs < 1000) return '不到 1 秒'
  const totalSeconds = Math.round(elapsedMs / 1000)
  if (totalSeconds < 60) return `${totalSeconds} 秒`
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60
  if (minutes < 60) return seconds === 0 ? `${minutes} 分` : `${minutes} 分 ${seconds} 秒`
  const hours = Math.floor(minutes / 60)
  const restMinutes = minutes % 60
  return restMinutes === 0 ? `${hours} 小时` : `${hours} 小时 ${restMinutes} 分`
}

/**
 * Shorten a long path by dropping its middle, keeping both ends readable.
 *
 * The tail is what identifies a working directory, and the head is what says
 * which drive or root it lives under, so the middle is the only part worth
 * spending. The full value stays in the element's `title`.
 * @param path - the absolute path to shorten.
 * @param maxLength - the longest string the caller may receive.
 * @returns the path unchanged when it already fits, otherwise `head…tail`.
 */
export function truncateMiddlePath(path: string, maxLength = 28): string {
  const value = path.trim()
  if (value.length <= maxLength) return value
  const budget = Math.max(9, maxLength) - 1
  const head = Math.max(4, Math.ceil(budget / 2))
  const tail = Math.max(4, budget - head)
  if (head + tail + 1 >= value.length) return value
  return `${value.slice(0, head)}…${value.slice(value.length - tail)}`
}
