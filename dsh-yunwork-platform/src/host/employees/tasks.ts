import { randomUUID } from 'node:crypto'
import path from 'node:path'
import { z } from 'zod'
import type {
  DigitalEmployeeTaskApproval,
  DigitalEmployeeTaskRun,
  DigitalEmployeeTaskStatus,
  DigitalEmployeeTriggerType,
} from '../../shared.js'
import { AtomicJsonStore, makeEmployeesFilePath } from './store.js'

const TaskStatusSchema = z.enum([
  'queued',
  'running',
  'waiting_approval',
  'succeeded',
  'failed',
  'cancelled',
])

const TriggerTypeSchema = z.enum(['manual', 'interval', 'cron', 'webhook', 'im'])

export const DigitalEmployeeTaskApprovalSchema: z.ZodType<DigitalEmployeeTaskApproval> = z.object({
  requestId: z.string().min(1),
  toolName: z.string().optional(),
  summary: z.string(),
  requestedAt: z.string().min(1),
  decision: z.enum(['approved', 'rejected']).optional(),
  feedback: z.string().optional(),
  decidedAt: z.string().optional(),
  ruleId: z.string().optional(),
  severity: z.enum(['CRITICAL', 'HIGH']).optional(),
  timedOut: z.boolean().optional(),
  decidedBy: z.enum(['tool-guard', 'file-guard', 'tool-policy', 'approval-policy', 'human']).optional(),
})

const TaskDeliverySchema = z.object({
  kind: z.enum(['task', 'im']),
  channelIds: z.array(z.string()),
  status: z.enum(['skipped', 'sent', 'failed', 'blocked']),
  error: z.string().optional(),
  deliveredAt: z.string().optional(),
})

const TaskStepRecordSchema = z.object({
  id: z.string().min(1),
  title: z.string(),
  status: z.enum(['pending', 'running', 'completed', 'failed']),
  startedAt: z.string().optional(),
  finishedAt: z.string().optional(),
  detail: z.string().optional(),
})

const TaskEventRecordSchema = z.object({
  id: z.string().min(1),
  time: z.string().min(1),
  type: z.string().min(1),
  message: z.string(),
})

const TaskChatMessageSchema = z.object({
  id: z.string().min(1),
  role: z.enum(['user', 'assistant']),
  text: z.string(),
  createdAt: z.string().min(1),
  status: TaskStatusSchema.optional(),
  error: z.string().optional(),
})

export const DigitalEmployeeTaskRunSchema: z.ZodType<DigitalEmployeeTaskRun> = z.object({
  id: z.string().min(1),
  employeeId: z.string().min(1),
  employeeName: z.string().min(1),
  triggerId: z.string().optional(),
  triggerType: TriggerTypeSchema,
  prompt: z.string(),
  sessionId: z.string().optional(),
  reusedSession: z.boolean().optional(),
  status: TaskStatusSchema,
  retryOfTaskId: z.string().optional(),
  attempt: z.number().int().positive(),
  summary: z.string().optional(),
  output: z.string().optional(),
  teamRunId: z.string().optional(),
  teamStepId: z.string().optional(),
  error: z.string().optional(),
  failureReason: z.string().optional(),
  executionId: z.string().optional(),
  cancelReason: z.string().optional(),
  steps: z.array(TaskStepRecordSchema).optional(),
  events: z.array(TaskEventRecordSchema).optional(),
  messages: z.array(TaskChatMessageSchema).optional(),
  pendingApproval: DigitalEmployeeTaskApprovalSchema.optional(),
  approvalHistory: z.array(DigitalEmployeeTaskApprovalSchema),
  delivery: TaskDeliverySchema.optional(),
  createdAt: z.string().min(1),
  startedAt: z.string().optional(),
  finishedAt: z.string().optional(),
})

const TasksListSchema = z.array(DigitalEmployeeTaskRunSchema)

export interface TaskListFilter {
  readonly employeeId?: string
  readonly status?: DigitalEmployeeTaskStatus
  readonly triggerType?: DigitalEmployeeTriggerType
  readonly triggerId?: string
  readonly limit?: number
}

export interface CreateEmployeeTaskInput {
  readonly employeeId: string
  readonly employeeName: string
  readonly triggerId?: string
  readonly triggerType: DigitalEmployeeTriggerType
  readonly prompt: string
  readonly retryOfTaskId?: string
  readonly attempt?: number
  readonly teamRunId?: string
  readonly teamStepId?: string
}

const STALE_RECOVERY_MESSAGE = '宿主重启导致任务中断，请点击重试'

export class EmployeeTaskStore {
  private readonly store: AtomicJsonStore<DigitalEmployeeTaskRun[]>
  private readonly maxTasks: number
  private readonly now: () => string

  constructor(
    options: {
      readonly profileDir?: string | (() => string | undefined)
      readonly maxTasks?: number
      readonly now?: () => string
    } = {},
  ) {
    this.store = new AtomicJsonStore<DigitalEmployeeTaskRun[]>({
      filePath: makeEmployeesFilePath(options.profileDir, 'tasks.json'),
      schema: TasksListSchema,
      createDefault: () => [],
    })
    this.maxTasks = Math.max(1, options.maxTasks ?? 500)
    this.now = options.now ?? (() => new Date().toISOString())
  }

  async list(filter: TaskListFilter = {}): Promise<readonly DigitalEmployeeTaskRun[]> {
    const items = await this.store.read()
    let filtered = items.slice().sort((a, b) => b.createdAt.localeCompare(a.createdAt))

    if (filter.employeeId) {
      filtered = filtered.filter((item) => item.employeeId === filter.employeeId)
    }
    if (filter.status) {
      filtered = filtered.filter((item) => item.status === filter.status)
    }
    if (filter.triggerType) {
      filtered = filtered.filter((item) => item.triggerType === filter.triggerType)
    }
    if (filter.triggerId) {
      filtered = filtered.filter((item) => item.triggerId === filter.triggerId)
    }
    if (filter.limit !== undefined && filter.limit > 0) {
      filtered = filtered.slice(0, filter.limit)
    }

    return filtered
  }

  async get(taskId: string): Promise<DigitalEmployeeTaskRun | undefined> {
    const items = await this.store.read()
    return items.find((item) => item.id === taskId)
  }

  async create(input: CreateEmployeeTaskInput): Promise<DigitalEmployeeTaskRun> {
    const timestamp = this.now()
    const task: DigitalEmployeeTaskRun = {
      id: `tsk_${randomUUID().slice(0, 8)}`,
      employeeId: input.employeeId,
      employeeName: input.employeeName,
      triggerId: input.triggerId,
      triggerType: input.triggerType,
      prompt: input.prompt,
      status: 'queued',
      retryOfTaskId: input.retryOfTaskId,
      attempt: Math.max(1, input.attempt ?? 1),
      ...(input.teamRunId ? { teamRunId: input.teamRunId } : {}),
      ...(input.teamStepId ? { teamStepId: input.teamStepId } : {}),
      approvalHistory: [],
      createdAt: timestamp,
    }

    await this.store.update((items) => {
      const next = [task, ...items].sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      return next.slice(0, this.maxTasks)
    })

    return task
  }

  async update(
    taskId: string,
    updater: (current: DigitalEmployeeTaskRun) => DigitalEmployeeTaskRun,
  ): Promise<DigitalEmployeeTaskRun | undefined> {
    let updated: DigitalEmployeeTaskRun | undefined
    await this.store.update((items) =>
      items.map((item) => {
        if (item.id !== taskId) return item
        updated = updater(item)
        return updated
      }),
    )
    return updated
  }

  async recoverStaleTasks(): Promise<number> {
    const timestamp = this.now()
    let recovered = 0

    await this.store.update((items) =>
      items.map((item) => {
        if (
          item.status === 'queued' ||
          item.status === 'running' ||
          item.status === 'waiting_approval'
        ) {
          recovered += 1
          return {
            ...item,
            status: 'failed',
            error: STALE_RECOVERY_MESSAGE,
            failureReason: 'host_restarted',
            pendingApproval: undefined,
            finishedAt: timestamp,
          }
        }
        return item
      }),
    )

    return recovered
  }
}
