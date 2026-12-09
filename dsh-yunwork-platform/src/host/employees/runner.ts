import { randomUUID } from 'node:crypto'
import type { IncomingMessage, ServerResponse } from 'node:http'
import os from 'node:os'
import {
  YUNWORK_WEBHOOK_PREFIX,
  type DigitalEmployeeProfile,
  type DigitalEmployeeTaskApproval,
  type DigitalEmployeeTaskRun,
  type DigitalEmployeeTriggerType,
} from '../../shared.js'
import type { AgentLike, AgentsLookup } from '../resources.js'
import { EmployeeMemoryStore } from './memory.js'
import { DigitalEmployeeRegistry } from './registry.js'
import { EmployeeScheduler } from './scheduler.js'
import { EmployeeTaskStore } from './tasks.js'
import {
  evaluateToolCall,
  isSensitiveToolName,
  resolveSecurityConfig,
  type ToolCallDecision,
} from './security/index.js'

export type EmployeeApprovalOutcome = 'allowed-once' | 'rejected' | 'cancelled' | 'unavailable'

/** The subset of the Host's tool execution the guard reads. */
export interface ToolExecutionLike {
  readonly name: string
  readonly arguments?: unknown
  readonly agent?: { readonly id: string }
  readonly signal?: AbortSignal
}

/** The Host's pre-dispatch verdict; `ask` is deliberately never returned by this plugin. */
export type PreToolDecisionLike =
  | { readonly kind: 'allow' }
  | { readonly kind: 'deny'; readonly reason: string }
  | { readonly kind: 'cancel' }
  | { readonly kind: 'ask'; readonly reason?: string }

export interface SessionControllerLike {
  create(req: {
    workspaceId?: string
    cwd?: string
    sessionId?: string
    agentPreset?: string
  }): Promise<{ readonly sessionId: string; readonly agentPreset?: string }>
  prompt(
    req: {
      requestId: string
      sessionId: string
      mode: 'queue' | 'steer'
      content: readonly { readonly type: 'text'; readonly text: string }[]
      clientTimeZone?: string
    },
    signal: AbortSignal,
  ): Promise<{ readonly accepted: true }>
  cancel?(req: { readonly sessionId: string }): Promise<unknown>
}

export interface EmployeeAgentsLookup extends AgentsLookup {
  get(sessionId: string): (AgentLike & { cancel?(cause?: unknown): unknown }) | undefined
}

export interface ApprovalRequestEventLike {
  readonly agent: { readonly id: string }
  readonly toolName: string
  readonly callId?: string
  readonly reason?: string
  readonly signal?: AbortSignal
}

export interface SessionEventPayloadLike {
  readonly reason?: {
    readonly kind: string
    readonly message?: string
    readonly error?: unknown
  }
  readonly text?: string
  readonly content?: unknown
  readonly message?: unknown
}

export interface SessionEventLike extends SessionEventPayloadLike {
  readonly type: string
  readonly seq?: number
  readonly time?: number
  readonly data?: SessionEventPayloadLike
}

export interface UserQuestionRequestEventLike {
  readonly agent?: { readonly id: string }
  readonly questions: readonly { readonly id: string }[]
}

export interface UserQuestionAnswerLike {
  readonly answers: { readonly id: string; readonly selected: string[]; readonly custom?: string }[]
}

export interface TriggerEmployeeTaskInput {
  readonly employeeId: string
  readonly prompt: string
  readonly triggerId?: string
  readonly triggerType?: DigitalEmployeeTriggerType
  readonly retryOfTaskId?: string
  readonly attempt?: number
  readonly teamRunId?: string
  readonly teamStepId?: string
  readonly reuseSessionId?: string
}

interface ActiveRunEntry {
  readonly taskId: string
  readonly employee: DigitalEmployeeProfile
  readonly triggerType: DigitalEmployeeTriggerType
  /** The workspace this run was created in; the file guard measures IM reach against it. */
  readonly cwd: string
  readonly memoryContext: string
  injected: boolean
  lastAssistantText?: string
  lastError?: string
}

function formatFailureMessage(err: unknown): string | undefined {
  if (err == null) return undefined
  if (typeof err === 'string') return err.trim() || undefined
  if (err instanceof Error) return err.message.trim() || err.name
  if (typeof err === 'object') {
    const rec = err as Record<string, unknown>
    const msg =
      typeof rec.message === 'string' && rec.message.trim()
        ? rec.message.trim()
        : typeof rec.detail === 'string' && rec.detail.trim()
          ? rec.detail.trim()
          : undefined
    const code = typeof rec.code === 'string' && rec.code.trim() ? rec.code.trim() : undefined
    if (code && msg) return `${code}: ${msg}`
    if (msg) return msg
    if (code) return code
    try {
      return JSON.stringify(err)
    } catch {
      return undefined
    }
  }
  return String(err)
}

interface PendingApprovalEntry {
  readonly taskId: string
  readonly requestId: string
  readonly approval: DigitalEmployeeTaskApproval
  readonly resolve: (outcome: EmployeeApprovalOutcome) => void
  readonly cleanup: () => void
  settled: boolean
}

export interface SkillDefinitionLike {
  readonly name: string
  readonly description?: string
  readonly content: string
}

const HIGH_RISK_KEYWORDS = [
  'shell',
  'exec',
  'bash',
  'powershell',
  'cmd',
  'terminal',
  'write',
  'edit',
  'delete',
  'remove',
  'rm',
  'unlink',
  'http',
  'fetch',
  'curl',
  'send',
  'publish',
  'deploy',
  'post',
  'put',
  'patch',
  'install',
  'uninstall',
]

export function isHighRiskApprovalRequest(req: {
  readonly toolName: string
  readonly reason?: string
}): boolean {
  const tokens = new Set(
    `${req.toolName} ${req.reason ?? ''}`
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter(Boolean),
  )
  return HIGH_RISK_KEYWORDS.some((kw) => tokens.has(kw))
}

export function buildEmployeePromptBlock(
  employee: DigitalEmployeeProfile,
  memoryContext: string,
): string {
  const lines: string[] = [
    `# 数字员工档案：${employee.name}（${employee.roleTitle}）`,
  ]
  if (employee.responsibilities.trim()) {
    lines.push(`## 核心职责\n${employee.responsibilities.trim()}`)
  }
  if (employee.workflow.trim()) {
    lines.push(`## 标准工作流\n${employee.workflow.trim()}`)
  }
  if (employee.redlines.trim()) {
    lines.push(`## 红线约束\n${employee.redlines.trim()}`)
  }
  if (employee.skillIds.length > 0) {
    lines.push(`## 优先技能\n${employee.skillIds.join(', ')}`)
  }
  if (employee.connectorIds.length > 0) {
    lines.push(`## 关联连接器\n${employee.connectorIds.join(', ')}`)
  }
  if (employee.sourceExpertId) {
    lines.push(`## 派生专家源\n${employee.sourceExpertId}`)
  }
  if (memoryContext.trim()) {
    lines.push(memoryContext.trim())
  }
  lines.push(
    '## 自主执行约束\n你在后台自主执行任务，请基于现有信息与最合理假设直接完成交付并在结论中说明假设，避免调用 ask_user_question 阻塞等待。',
  )
  return lines.join('\n\n')
}

export class DigitalEmployeeRuntime {
  readonly registry: DigitalEmployeeRegistry
  readonly memoryStore: EmployeeMemoryStore
  readonly taskStore: EmployeeTaskStore
  readonly scheduler: EmployeeScheduler

  private sessionController?: SessionControllerLike
  private agents?: EmployeeAgentsLookup
  private readonly profileDir?: string | (() => string | undefined)
  private readonly now: () => string
  private readonly approvalTimeoutMs: number
  private readonly taskTimeoutMs: number
  private readonly resolveSkillById?: (skillId: string) => SkillDefinitionLike | undefined
  private readonly activeRunsBySession = new Map<string, ActiveRunEntry>()
  private readonly abortControllersByTask = new Map<string, AbortController>()
  private readonly taskTimersByTask = new Map<string, ReturnType<typeof setTimeout>>()
  private readonly pendingApprovalsByTask = new Map<string, PendingApprovalEntry[]>()
  private readonly taskSettledListeners = new Set<(task: DigitalEmployeeTaskRun) => void | Promise<void>>()

  constructor(
    options: {
      readonly profileDir?: string | (() => string | undefined)
      readonly now?: () => string
      readonly tickIntervalMs?: number
      readonly approvalTimeoutMs?: number
      readonly taskTimeoutMs?: number
      readonly resolveSkillById?: (skillId: string) => SkillDefinitionLike | undefined
    } = {},
  ) {
    this.profileDir = options.profileDir
    this.now = options.now ?? (() => new Date().toISOString())
    this.approvalTimeoutMs = Math.max(10, options.approvalTimeoutMs ?? 30 * 60 * 1000)
    this.taskTimeoutMs = Math.max(10, options.taskTimeoutMs ?? 15 * 60 * 1000)
    this.resolveSkillById = options.resolveSkillById
    this.registry = new DigitalEmployeeRegistry({
      profileDir: options.profileDir,
      now: this.now,
    })
    this.memoryStore = new EmployeeMemoryStore({
      profileDir: options.profileDir,
      now: this.now,
    })
    this.taskStore = new EmployeeTaskStore({
      profileDir: options.profileDir,
      now: this.now,
    })
    this.scheduler = new EmployeeScheduler({
      registry: this.registry,
      tickIntervalMs: options.tickIntervalMs,
      onTrigger: async ({ employee, trigger, scheduledAt }) => {
        const prompt = trigger.promptTemplate.trim() || `执行定时任务：${trigger.label}`
        await this.triggerTask({
          employeeId: employee.id,
          triggerId: trigger.id,
          triggerType: trigger.type,
          prompt,
        })
        await this.registry.save({
          id: employee.id,
          name: employee.name,
          roleTitle: employee.roleTitle,
          triggers: employee.triggers.map((t) =>
            t.id === trigger.id ? { ...t, lastTriggeredAt: scheduledAt } : t,
          ),
        })
      },
    })
  }

  setSessionController(controller: SessionControllerLike | undefined): void {
    this.sessionController = controller
  }

  setAgents(agents: EmployeeAgentsLookup | undefined): void {
    this.agents = agents
  }

  subscribeTaskSettled(listener: (task: DigitalEmployeeTaskRun) => void | Promise<void>): () => void {
    this.taskSettledListeners.add(listener)
    return () => {
      this.taskSettledListeners.delete(listener)
    }
  }

  private notifyTaskSettled(task: DigitalEmployeeTaskRun): void {
    for (const listener of this.taskSettledListeners) {
      try {
        const res = listener(task)
        if (res && typeof (res as Promise<void>).catch === 'function') {
          ;(res as Promise<void>).catch((err) => {
            console.error('[yunwork-employees] taskSettled listener error:', err)
          })
        }
      } catch (err) {
        console.error('[yunwork-employees] taskSettled listener error:', err)
      }
    }
  }

  async start(): Promise<void> {
    await this.taskStore.recoverStaleTasks()
    this.scheduler.start()
  }

  private settleAllTaskApprovals(taskId: string, outcome: EmployeeApprovalOutcome): void {
    const queue = this.pendingApprovalsByTask.get(taskId)
    if (!queue) return
    this.pendingApprovalsByTask.delete(taskId)
    for (const entry of queue) {
      if (!entry.settled) {
        entry.settled = true
        entry.cleanup()
        entry.resolve(outcome)
      }
    }
  }

  private clearTaskWatchdog(taskId: string): void {
    const timer = this.taskTimersByTask.get(taskId)
    if (timer !== undefined) {
      clearTimeout(timer)
      this.taskTimersByTask.delete(taskId)
    }
  }

  private startTaskWatchdog(taskId: string, sessionId: string): void {
    this.clearTaskWatchdog(taskId)
    const timer = setTimeout(() => {
      this.taskTimersByTask.delete(taskId)
      if (!this.activeRunsBySession.has(sessionId)) return
      this.activeRunsBySession.delete(sessionId)
      this.abortControllersByTask.get(taskId)?.abort()
      this.abortControllersByTask.delete(taskId)
      this.settleAllTaskApprovals(taskId, 'cancelled')
      try {
        if (this.sessionController?.cancel) {
          void this.sessionController.cancel({ sessionId }).catch(() => {})
        } else {
          this.agents?.get(sessionId)?.cancel?.('task execution timeout')
        }
      } catch {
        // Best-effort cancellation.
      }
      void this.taskStore
        .update(taskId, (cur) => ({
          ...cur,
          status: 'failed',
          error: '任务执行超时（已自动终止），请点击重试',
          pendingApproval: undefined,
          finishedAt: this.now(),
        }))
        .then((updated) => {
          if (updated) this.notifyTaskSettled(updated)
        })
    }, this.taskTimeoutMs)
    if (typeof timer.unref === 'function') {
      timer.unref()
    }
    this.taskTimersByTask.set(taskId, timer)
  }

  dispose(): void {
    this.scheduler.dispose()
    for (const timer of this.taskTimersByTask.values()) {
      clearTimeout(timer)
    }
    this.taskTimersByTask.clear()
    for (const controller of this.abortControllersByTask.values()) {
      controller.abort()
    }
    this.abortControllersByTask.clear()
    for (const taskId of Array.from(this.pendingApprovalsByTask.keys())) {
      this.settleAllTaskApprovals(taskId, 'cancelled')
    }
    this.activeRunsBySession.clear()
  }

  async triggerTask(input: TriggerEmployeeTaskInput): Promise<DigitalEmployeeTaskRun> {
    const employee = await this.registry.get(input.employeeId)
    if (!employee) {
      throw new Error(`数字员工不存在：${input.employeeId}`)
    }
    const triggerType = input.triggerType ?? 'manual'
    if (
      (triggerType === 'interval' || triggerType === 'cron' || triggerType === 'webhook') &&
      !employee.enabled
    ) {
      throw new Error(`数字员工已停用，无法执行 ${triggerType} 触发：${employee.name}`)
    }

    const task = await this.taskStore.create({
      employeeId: employee.id,
      employeeName: employee.name,
      triggerId: input.triggerId,
      triggerType,
      prompt: input.prompt,
      retryOfTaskId: input.retryOfTaskId,
      attempt: input.attempt,
      teamRunId: input.teamRunId,
      teamStepId: input.teamStepId,
    })

    if (!this.sessionController) {
      const failed = await this.taskStore.update(task.id, (cur) => ({
        ...cur,
        status: 'failed',
        error: 'sessionController 尚未就绪',
        finishedAt: this.now(),
      }))
      if (failed) this.notifyTaskSettled(failed)
      return failed ?? task
    }

    let sessionId: string | undefined
    let reusedSession = false
    const clientTimeZone = Intl.DateTimeFormat().resolvedOptions().timeZone
    const abortController = new AbortController()
    this.abortControllersByTask.set(task.id, abortController)
    try {
      const memoryContext = await this.memoryStore.buildPromptContext(employee.id)
      const requestedReuse = input.reuseSessionId?.trim()
      const effectiveCwd = employee.cwd?.trim() || os.homedir()

      if (requestedReuse && !this.activeRunsBySession.has(requestedReuse)) {
        const entry: ActiveRunEntry = {
          taskId: task.id,
          employee,
          triggerType,
          cwd: effectiveCwd,
          memoryContext,
          injected: false,
        }
        this.activeRunsBySession.set(requestedReuse, entry)
        const existingAgent = this.agents?.get(requestedReuse)
        if (existingAgent) {
          this.injectIntoAgent(existingAgent, entry)
        }
        try {
          await this.sessionController.prompt(
            {
              requestId: randomUUID(),
              sessionId: requestedReuse,
              mode: 'queue',
              content: [{ type: 'text', text: input.prompt }],
              ...(clientTimeZone ? { clientTimeZone } : {}),
            },
            abortController.signal,
          )
          sessionId = requestedReuse
          reusedSession = true
          this.startTaskWatchdog(task.id, sessionId)
          const running = await this.taskStore.update(task.id, (cur) => ({
            ...cur,
            status: 'running',
            sessionId,
            reusedSession: true,
            startedAt: this.now(),
          }))
          return running ?? task
        } catch {
          // Graceful fallback: old session expired or unavailable -> create a new session
          this.activeRunsBySession.delete(requestedReuse)
        }
      }

      const created = await this.sessionController.create({
        cwd: effectiveCwd,
      })
      sessionId = created.sessionId

      const entry: ActiveRunEntry = {
        taskId: task.id,
        employee,
        triggerType,
        cwd: effectiveCwd,
        memoryContext,
        injected: false,
      }
      this.activeRunsBySession.set(sessionId, entry)

      const existingAgent = this.agents?.get(sessionId)
      if (existingAgent) {
        this.injectIntoAgent(existingAgent, entry)
      }

      const running = await this.taskStore.update(task.id, (cur) => ({
        ...cur,
        status: 'running',
        sessionId,
        reusedSession,
        startedAt: this.now(),
      }))

      this.startTaskWatchdog(task.id, sessionId)
      await this.sessionController.prompt(
        {
          requestId: randomUUID(),
          sessionId,
          mode: 'queue',
          content: [{ type: 'text', text: input.prompt }],
          ...(clientTimeZone ? { clientTimeZone } : {}),
        },
        abortController.signal,
      )

      return running ?? task
    } catch (error) {
      this.clearTaskWatchdog(task.id)
      this.abortControllersByTask.delete(task.id)
      if (sessionId) {
        this.activeRunsBySession.delete(sessionId)
      }
      const message = error instanceof Error ? error.message : String(error)
      const failed = await this.taskStore.update(task.id, (cur) => ({
        ...cur,
        status: 'failed',
        ...(sessionId ? { sessionId } : {}),
        error: message,
        finishedAt: this.now(),
      }))
      if (failed) this.notifyTaskSettled(failed)
      return failed ?? task
    }
  }

  onAgentCreated(agent: AgentLike): void {
    const entry = this.activeRunsBySession.get(agent.id)
    if (!entry || entry.injected) return
    this.injectIntoAgent(agent, entry)
  }

  private injectIntoAgent(agent: AgentLike, entry: ActiveRunEntry): void {
    if (entry.injected) return
    entry.injected = true
    const block = buildEmployeePromptBlock(entry.employee, entry.memoryContext)
    try {
      agent.ctx.inject(['systemPrompt'], (scope) => {
        const sp = scope.systemPrompt as
          | {
              section(def: { name: string; order: number; text: () => string }): unknown
              getSectionOrder?(key: string): number
            }
          | undefined
        if (!sp?.section) return
        const baseOrder =
          typeof sp.getSectionOrder === 'function'
            ? sp.getSectionOrder('DEPLOYMENT_PERSONA_PREFIX')
            : 0
        sp.section({
          name: `yunwork-employee:${entry.employee.id}`,
          order: baseOrder + 2,
          text: () => block,
        })
      })
    } catch {
      // Degrade gracefully if systemPrompt is unavailable in test/minimal host.
    }
    if (this.resolveSkillById && entry.employee.skillIds.length > 0) {
      for (const skillId of entry.employee.skillIds) {
        const skill = this.resolveSkillById(skillId)
        if (!skill) continue
        try {
          agent.ctx.inject(['skills'], (scope) => {
            const skills = scope.skills as { register?(def: unknown): unknown } | undefined
            skills?.register?.({
              name: skill.name,
              description: skill.description ?? skill.name,
              content: skill.content,
            })
          })
        } catch {
          // Degrade gracefully if skills service is unavailable.
        }
      }
    }
  }

  onAgentError(sessionId: string, error: unknown): void {
    const entry = this.activeRunsBySession.get(sessionId)
    if (!entry) return
    const formatted = formatFailureMessage(error)
    if (formatted) {
      entry.lastError = formatted
    }
  }

  async onAgentDisposed(sessionId: string): Promise<void> {
    const entry = this.activeRunsBySession.get(sessionId)
    if (!entry) return
    this.activeRunsBySession.delete(sessionId)
    this.clearTaskWatchdog(entry.taskId)
    this.abortControllersByTask.delete(entry.taskId)
    this.settleAllTaskApprovals(entry.taskId, 'cancelled')
    const updated = await this.taskStore.update(entry.taskId, (cur) => ({
      ...cur,
      status: 'failed',
      error: '关联会话已意外终止',
      pendingApproval: undefined,
      finishedAt: this.now(),
    }))
    if (updated) this.notifyTaskSettled(updated)
  }

  private extractAssistantText(message: unknown): string {
    if (typeof message === 'string') return message
    if (!message || typeof message !== 'object') return ''
    const rec = message as Record<string, unknown>
    if (typeof rec.text === 'string') return rec.text
    const content = rec.content
    if (typeof content === 'string') return content
    if (Array.isArray(content)) {
      const parts: string[] = []
      for (const part of content) {
        if (part && typeof part === 'object') {
          const p = part as Record<string, unknown>
          if (p.type === 'text' && typeof p.text === 'string') {
            parts.push(p.text)
          }
        }
      }
      return parts.join('')
    }
    return ''
  }

  async onSessionEvent(session: { readonly id: string }, event: SessionEventLike): Promise<void> {
    const entry = this.activeRunsBySession.get(session.id)
    if (!entry) return

    const payload: SessionEventPayloadLike =
      event.data && typeof event.data === 'object' ? event.data : event

    if (event.type === 'assistant/message') {
      const extracted = this.extractAssistantText(payload.message).trim()
      if (extracted) {
        entry.lastAssistantText = extracted
      }
      return
    }

    if (event.type !== 'turn/end') return

    const kind = payload.reason?.kind
    const status =
      kind === 'completed' ? 'succeeded' : kind === 'aborted' ? 'cancelled' : 'failed'
    const errorMessage =
      status === 'failed'
        ? formatFailureMessage(payload.reason?.error) ||
          formatFailureMessage(payload.reason?.message) ||
          entry.lastError ||
          '任务执行失败'
        : undefined
    if (status === 'failed') {
      console.error('[yunwork-employees] task failed', {
        taskId: entry.taskId,
        sessionId: session.id,
        reason: payload.reason,
        lastError: entry.lastError,
      })
    }

    const rawOutput = (entry.lastAssistantText || payload.text || '').trim()
    const cappedOutput =
      rawOutput.length > 32768 ? `${rawOutput.slice(0, 32768)}\n...[truncated]` : rawOutput
    const summaryText =
      cappedOutput.length > 240 ? `${cappedOutput.slice(0, 240)}...` : cappedOutput

    this.clearTaskWatchdog(entry.taskId)
    this.settleAllTaskApprovals(entry.taskId, 'cancelled')
    this.abortControllersByTask.delete(entry.taskId)
    this.activeRunsBySession.delete(session.id)

    const updated = await this.taskStore.update(entry.taskId, (cur) => ({
      ...cur,
      status,
      pendingApproval: undefined,
      ...(status === 'succeeded'
        ? {
            ...(cappedOutput ? { output: cappedOutput } : {}),
            summary: summaryText || cur.summary || '任务已完成',
          }
        : {}),
      ...(errorMessage ? { error: errorMessage } : {}),
      finishedAt: this.now(),
    }))
    if (updated) this.notifyTaskSettled(updated)
  }

  async handleUserQuestionRequest(
    req: UserQuestionRequestEventLike,
    next: () => Promise<UserQuestionAnswerLike>,
  ): Promise<UserQuestionAnswerLike> {
    const agentId = req.agent?.id
    if (!agentId || !this.activeRunsBySession.has(agentId)) {
      return next()
    }
    return {
      answers: req.questions.map((q) => ({
        id: q.id,
        selected: [],
        custom:
          '当前为数字员工自主执行模式，请基于最合理的默认假设直接继续完成任务，并在最终结果中注明假设',
      })),
    }
  }

  /**
   * Whether one session belongs to a digital employee run, and which run it is.
   * @param sessionId - the Host session id the event names.
   * @returns the run's task, employee, trigger and workspace, or undefined for an ordinary chat.
   */
  getActiveRun (sessionId: string): {
    readonly taskId: string
    readonly employeeId: string
    readonly triggerType: DigitalEmployeeTriggerType
    readonly cwd: string
  } | undefined {
    const entry = this.activeRunsBySession.get(sessionId)
    if (!entry) return undefined
    return {
      taskId: entry.taskId,
      employeeId: entry.employee.id,
      triggerType: entry.triggerType,
      cwd: entry.cwd,
    }
  }

  /** Append a verdict the guard reached without asking anyone. */
  private async recordAutomaticDecision (
    entry: ActiveRunEntry,
    record: {
      readonly requestId: string
      readonly toolName: string
      readonly summary: string
      readonly decision: 'approved' | 'rejected'
      readonly feedback: string
      readonly decidedBy: NonNullable<DigitalEmployeeTaskApproval['decidedBy']>
      readonly ruleId?: string
      readonly severity?: DigitalEmployeeTaskApproval['severity']
    },
  ): Promise<void> {
    const decidedAt = this.now()
    const approval: DigitalEmployeeTaskApproval = {
      requestId: record.requestId,
      toolName: record.toolName,
      summary: record.summary,
      requestedAt: decidedAt,
      decision: record.decision,
      feedback: record.feedback,
      decidedAt,
      decidedBy: record.decidedBy,
      ...(record.ruleId ? { ruleId: record.ruleId } : {}),
      ...(record.severity ? { severity: record.severity } : {}),
    }
    await this.taskStore.update(entry.taskId, (cur) => ({
      ...cur,
      approvalHistory: [...cur.approvalHistory, approval],
    }))
  }

  /**
   * Queue one decision for a person and hold the call until they answer.
   *
   * A request nobody answers inside `approvalTimeoutMs` counts as a refusal: the record says so,
   * the task keeps running, and the model sees the tool result it was denied rather than a task
   * that vanishes.
   */
  private enqueueApproval (
    entry: ActiveRunEntry,
    input: {
      readonly requestId: string
      readonly toolName?: string
      readonly summary: string
      readonly signal?: AbortSignal
      readonly ruleId?: string
      readonly severity?: DigitalEmployeeTaskApproval['severity']
      readonly decidedBy?: NonNullable<DigitalEmployeeTaskApproval['decidedBy']>
    },
  ): Promise<EmployeeApprovalOutcome> {
    if (input.signal?.aborted) return Promise.resolve('cancelled')

    const pending: DigitalEmployeeTaskApproval = {
      requestId: input.requestId,
      ...(input.toolName ? { toolName: input.toolName } : {}),
      summary: input.summary,
      requestedAt: this.now(),
      ...(input.ruleId ? { ruleId: input.ruleId } : {}),
      ...(input.severity ? { severity: input.severity } : {}),
      ...(input.decidedBy ? { decidedBy: input.decidedBy } : {}),
    }

    return new Promise<EmployeeApprovalOutcome>((resolve) => {
      let timer: ReturnType<typeof setTimeout> | undefined
      let onAbort: (() => void) | undefined

      const cleanup = () => {
        if (timer !== undefined) {
          clearTimeout(timer)
          timer = undefined
        }
        if (onAbort && input.signal) {
          input.signal.removeEventListener('abort', onAbort)
        }
      }

      const approvalEntry: PendingApprovalEntry = {
        taskId: entry.taskId,
        requestId: input.requestId,
        approval: pending,
        resolve,
        cleanup,
        settled: false,
      }

      const queue = this.pendingApprovalsByTask.get(entry.taskId) ?? []
      queue.push(approvalEntry)
      this.pendingApprovalsByTask.set(entry.taskId, queue)

      const headApproval = queue[0]?.approval ?? pending
      void this.taskStore.update(entry.taskId, (cur) => ({
        ...cur,
        status: 'waiting_approval',
        pendingApproval: headApproval,
      }))

      const dropFromQueue = (): DigitalEmployeeTaskApproval[] => {
        const currentQueue = this.pendingApprovalsByTask.get(entry.taskId) ?? []
        const remaining = currentQueue.filter((item) => item.requestId !== input.requestId)
        if (remaining.length > 0) {
          this.pendingApprovalsByTask.set(entry.taskId, remaining)
        } else {
          this.pendingApprovalsByTask.delete(entry.taskId)
        }
        return remaining.map((item) => item.approval)
      }

      if (input.signal) {
        onAbort = () => {
          if (approvalEntry.settled) return
          approvalEntry.settled = true
          cleanup()
          dropFromQueue()
          resolve('cancelled')
        }
        if (input.signal.aborted) {
          onAbort()
          return
        }
        input.signal.addEventListener('abort', onAbort, { once: true })
      }

      timer = setTimeout(() => {
        if (approvalEntry.settled) return
        approvalEntry.settled = true
        cleanup()
        const remaining = dropFromQueue()
        const decidedAt = this.now()
        const timeoutRecord: DigitalEmployeeTaskApproval = {
          ...pending,
          decision: 'rejected',
          feedback: '审批超时，按默认策略拒绝本次调用',
          decidedAt,
          timedOut: true,
        }
        void this.taskStore.update(entry.taskId, (cur) => ({
          ...cur,
          status: remaining.length > 0 ? 'waiting_approval' : 'running',
          pendingApproval: remaining[0],
          approvalHistory: [...cur.approvalHistory, timeoutRecord],
        }))
        resolve('rejected')
      }, this.approvalTimeoutMs)
      if (typeof timer.unref === 'function') {
        timer.unref()
      }
    })
  }

  /**
   * The guard in front of every tool call.
   *
   * Sessions that do not belong to a digital employee run are handed straight back to the Host, so
   * an ordinary conversation is never affected. For a run, the employee's stored guard configuration
   * decides: `deny` blocks the call, `ask` waits for the owner in the task inbox, and everything else
   * delegates.
   */
  async handlePreToolExecute (
    exec: ToolExecutionLike,
    next: () => Promise<PreToolDecisionLike>,
  ): Promise<PreToolDecisionLike> {
    const sessionId = exec.agent?.id
    if (!sessionId) return next()
    const entry = this.activeRunsBySession.get(sessionId)
    if (!entry) return next()

    let employee = entry.employee
    try {
      employee = (await this.registry.get(entry.employee.id)) ?? entry.employee
    } catch {
      // A store that cannot be read falls back to the profile captured when the run started.
    }
    const security = resolveSecurityConfig(employee.security, employee.approvalPolicy)

    let decision: ToolCallDecision
    try {
      decision = evaluateToolCall({
        toolName: exec.name,
        args: exec.arguments,
        security,
        triggerType: entry.triggerType,
        cwd: entry.cwd,
        tempDir: os.tmpdir(),
        homeDir: os.homedir(),
        platform: process.platform,
      })
    } catch (error) {
      // A malformed argument shape must never block a run: log it and let the Host decide.
      console.error('[yunwork-employees] security evaluation failed:', error)
      return next()
    }

    if (decision.kind === 'allow') return next()

    if (decision.kind === 'deny') {
      await this.recordAutomaticDecision(entry, {
        requestId: `guard_${randomUUID().slice(0, 8)}`,
        toolName: exec.name,
        summary: decision.reason,
        decision: 'rejected',
        feedback: '工具权限设为不可使用',
        decidedBy: 'tool-policy',
        ruleId: decision.ruleId,
      })
      return { kind: 'deny', reason: decision.reason }
    }

    const outcome = await this.enqueueApproval(entry, {
      requestId: `guard_${randomUUID().slice(0, 8)}`,
      toolName: exec.name,
      summary: decision.displayReason,
      decidedBy: decision.decidedBy,
      ...(decision.ruleId ? { ruleId: decision.ruleId } : {}),
      ...(decision.severity ? { severity: decision.severity } : {}),
      ...(exec.signal ? { signal: exec.signal } : {}),
    })
    if (outcome === 'allowed-once') return next()
    return {
      kind: 'deny',
      reason: outcome === 'cancelled'
        ? '审批已取消，工具调用未执行'
        : `已拒绝本次调用：${decision.displayReason}`,
    }
  }

  /**
   * The Host's own approval waterfall, kept as the backstop behind `tools/pre-execute`.
   *
   * It still answers when the Host asks for approval on a path the guard did not see, and it reads
   * the employee's three-state tool policy first so an explicit `allow` or `deny` always wins.
   */
  async handleApprovalRequest(
    req: ApprovalRequestEventLike,
    next: () => Promise<EmployeeApprovalOutcome>,
  ): Promise<EmployeeApprovalOutcome> {
    const entry = this.activeRunsBySession.get(req.agent.id)
    if (!entry) {
      return next()
    }
    if (req.signal?.aborted) {
      return 'cancelled'
    }

    const requestId = req.callId ?? `apr_${randomUUID().slice(0, 8)}`
    const summary = req.reason?.trim() || `调用工具 ${req.toolName}`
    const policy = entry.employee.approvalPolicy
    const security = resolveSecurityConfig(entry.employee.security, policy)
    const toolPolicy = security.toolPolicies[req.toolName]

    if (toolPolicy === 'deny') {
      await this.recordAutomaticDecision(entry, {
        requestId,
        toolName: req.toolName,
        summary,
        decision: 'rejected',
        feedback: '工具权限设为不可使用',
        decidedBy: 'tool-policy',
      })
      return 'rejected'
    }

    const highRisk = isSensitiveToolName(req.toolName) || isHighRiskApprovalRequest(req)
    const shouldAsk = toolPolicy === 'ask' || (toolPolicy !== 'allow' && policy !== 'auto_approve' &&
      (policy === 'ask_all' || highRisk))

    if (!shouldAsk) {
      await this.recordAutomaticDecision(entry, {
        requestId,
        toolName: req.toolName,
        summary,
        decision: 'approved',
        feedback: `策略自动放行 (${toolPolicy === 'allow' ? '工具权限' : policy})`,
        decidedBy: toolPolicy === 'allow' ? 'tool-policy' : 'approval-policy',
      })
      return 'allowed-once'
    }

    return this.enqueueApproval(entry, {
      requestId,
      toolName: req.toolName,
      summary,
      decidedBy: 'approval-policy',
      ...(req.signal ? { signal: req.signal } : {}),
    })
  }

  async approveTask(
    taskId: string,
    decision: 'approved' | 'rejected',
    feedback?: string,
    requestId?: string,
  ): Promise<DigitalEmployeeTaskRun> {
    const task = await this.taskStore.get(taskId)
    if (!task) {
      throw new Error(`任务不存在：${taskId}`)
    }
    if (task.status !== 'waiting_approval') {
      throw new Error(`任务当前状态为 ${task.status}，无法执行审批`)
    }

    const queue = this.pendingApprovalsByTask.get(taskId) ?? []
    const targetIndex = requestId
      ? queue.findIndex((item) => item.requestId === requestId)
      : 0
    const targetEntry = targetIndex >= 0 ? queue[targetIndex] : undefined
    if (!targetEntry) {
      throw new Error(`未找到待审批请求：${requestId ?? taskId}`)
    }

    const remaining = queue.filter((_, idx) => idx !== targetIndex)
    const decidedRecord: DigitalEmployeeTaskApproval = {
      requestId: targetEntry.approval.requestId,
      toolName: targetEntry.approval.toolName,
      summary: targetEntry.approval.summary,
      requestedAt: targetEntry.approval.requestedAt,
      decision,
      ...(feedback ? { feedback } : {}),
      decidedAt: this.now(),
    }

    const nextHead = remaining[0]?.approval
    const updated = await this.taskStore.update(taskId, (cur) => ({
      ...cur,
      status: remaining.length > 0 ? 'waiting_approval' : 'running',
      pendingApproval: nextHead,
      approvalHistory: [...cur.approvalHistory, decidedRecord],
    }))

    if (remaining.length > 0) {
      this.pendingApprovalsByTask.set(taskId, remaining)
    } else {
      this.pendingApprovalsByTask.delete(taskId)
    }

    if (!targetEntry.settled) {
      targetEntry.settled = true
      targetEntry.cleanup()
      targetEntry.resolve(decision === 'approved' ? 'allowed-once' : 'rejected')
    }

    return updated ?? task
  }

  async cancelTask(taskId: string): Promise<DigitalEmployeeTaskRun> {
    const task = await this.taskStore.get(taskId)
    if (!task) {
      throw new Error(`任务不存在：${taskId}`)
    }

    this.clearTaskWatchdog(taskId)
    this.abortControllersByTask.get(taskId)?.abort()
    this.abortControllersByTask.delete(taskId)
    this.settleAllTaskApprovals(taskId, 'cancelled')

    if (task.sessionId) {
      this.activeRunsBySession.delete(task.sessionId)
      try {
        if (this.sessionController?.cancel) {
          await this.sessionController.cancel({ sessionId: task.sessionId })
        } else {
          this.agents?.get(task.sessionId)?.cancel?.('cancelled by user')
        }
      } catch {
        // Best-effort cancellation.
      }
    }

    const updated = await this.taskStore.update(taskId, (cur) => ({
      ...cur,
      status: 'cancelled',
      pendingApproval: undefined,
      finishedAt: this.now(),
    }))
    if (updated) this.notifyTaskSettled(updated)

    return updated ?? task
  }

  async retryTask(taskId: string): Promise<DigitalEmployeeTaskRun> {
    const task = await this.taskStore.get(taskId)
    if (!task) {
      throw new Error(`任务不存在：${taskId}`)
    }
    return this.triggerTask({
      employeeId: task.employeeId,
      prompt: task.prompt,
      triggerId: task.triggerId,
      triggerType: task.triggerType,
      retryOfTaskId: task.id,
      attempt: task.attempt + 1,
    })
  }
}

const MAX_WEBHOOK_BODY_BYTES = 256 * 1024
const TRIGGER_ID_PATTERN = /^[A-Za-z0-9_.-]+$/

function sendJson(res: ServerResponse, statusCode: number, body: unknown): void {
  const payload = JSON.stringify(body)
  res.statusCode = statusCode
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('Cache-Control', 'no-store')
  res.end(payload)
}

function extractWebhookToken(req: IncomingMessage): string {
  const authHeader = req.headers.authorization
  if (typeof authHeader === 'string') {
    const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim())
    if (match?.[1]) return match[1].trim()
  }
  const customHeader = req.headers['x-yunwork-token']
  if (typeof customHeader === 'string') {
    return customHeader.trim()
  }
  return ''
}

function readLimitedBody(req: IncomingMessage, maxBytes: number): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = []
    let total = 0
    let tooLarge = false

    const onData = (chunk: Buffer | string) => {
      if (tooLarge) return
      const buf = typeof chunk === 'string' ? Buffer.from(chunk, 'utf8') : chunk
      total += buf.length
      if (total > maxBytes) {
        tooLarge = true
        req.off('data', onData)
        req.off('end', onEnd)
        req.off('error', onError)
        req.resume?.()
        reject(Object.assign(new Error('Payload Too Large'), { statusCode: 413 }))
        return
      }
      chunks.push(buf)
    }
    const onEnd = () => {
      if (tooLarge) return
      resolve(Buffer.concat(chunks).toString('utf8'))
    }
    const onError = (err: Error) => {
      if (!tooLarge) reject(err)
    }

    req.on('data', onData)
    req.on('end', onEnd)
    req.on('error', onError)
  })
}

export async function handleEmployeeWebhookRequest(
  runtime: DigitalEmployeeRuntime,
  req: IncomingMessage,
  res: ServerResponse,
): Promise<void> {
  if ((req.method ?? 'GET').toUpperCase() !== 'POST') {
    sendJson(res, 405, { ok: false, error: 'Method Not Allowed' })
    return
  }

  const rawUrl = req.url ?? '/'
  const pathname = rawUrl.split('?')[0] ?? '/'
  const prefix = `${YUNWORK_WEBHOOK_PREFIX}/`
  const triggerId = pathname.startsWith(prefix) ? pathname.slice(prefix.length) : ''

  if (!triggerId || !TRIGGER_ID_PATTERN.test(triggerId)) {
    sendJson(res, 400, { ok: false, error: 'Invalid triggerId' })
    return
  }

  const token = extractWebhookToken(req)
  const verified = await runtime.registry.verifyWebhookToken(triggerId, token)
  if (!verified) {
    sendJson(res, 401, { ok: false, error: 'Unauthorized webhook token' })
    return
  }

  let rawBody = ''
  try {
    rawBody = await readLimitedBody(req, MAX_WEBHOOK_BODY_BYTES)
  } catch (error) {
    const status =
      error && typeof error === 'object' && 'statusCode' in error
        ? Number((error as { statusCode?: unknown }).statusCode)
        : 400
    sendJson(res, status === 413 ? 413 : 400, {
      ok: false,
      error: status === 413 ? 'Payload Too Large' : 'Failed to read request body',
    })
    return
  }

  let payloadText = rawBody.trim()
  if (payloadText) {
    try {
      const parsed = JSON.parse(payloadText) as unknown
      payloadText = JSON.stringify(parsed, null, 2)
    } catch {
      // Keep raw text payload as-is.
    }
    if (payloadText.length > 8192) {
      payloadText = `${payloadText.slice(0, 8192)}\n...[truncated]`
    }
  }

  const template = verified.trigger.promptTemplate.trim()
  let prompt = template
  if (template.includes('{{payload}}')) {
    prompt = template.replace(/\{\{payload\}\}/g, payloadText)
  } else if (payloadText) {
    prompt = template ? `${template}\n\nWebhook Payload:\n${payloadText}` : payloadText
  } else if (!prompt) {
    prompt = `收到 Webhook 触发：${verified.trigger.label}`
  }

  const task = await runtime.triggerTask({
    employeeId: verified.employee.id,
    triggerId: verified.trigger.id,
    triggerType: 'webhook',
    prompt,
  })

  sendJson(res, 202, {
    ok: true,
    taskId: task.id,
    employeeId: verified.employee.id,
    status: task.status,
  })
}
