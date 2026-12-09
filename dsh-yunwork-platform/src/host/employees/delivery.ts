/**
 * Where a finished run's summary goes.
 *
 * The delivery choice lives on the trigger, not on the employee, because the same employee may be
 * asked to report to a group at nine and to stay quiet for a manual run. When the employee runs in
 * local security mode nothing leaves the machine, and the record says so rather than failing silently.
 */
import type {
  DigitalEmployeeTaskDelivery,
  DigitalEmployeeTaskRun,
} from '../../shared.js'
import type { DigitalEmployeeProfile } from '../../shared.js'
import { resolveSecurityConfig } from './security/index.js'

export interface DeliveryChannelView {
  readonly id: string
  readonly name: string
  readonly outboundWebhookUrl?: string
}

export interface EmployeeResultDeliveryOptions {
  readonly getEmployee: (employeeId: string) => Promise<DigitalEmployeeProfile | undefined>
  readonly resolveChannel: (channelId: string) => Promise<DeliveryChannelView | undefined>
  readonly fetchFn?: typeof fetch
  readonly now?: () => string
  readonly timeoutMs?: number
}

const MAX_SUMMARY_CHARS = 4000

export class EmployeeResultDelivery {
  private readonly getEmployee: EmployeeResultDeliveryOptions['getEmployee']
  private readonly resolveChannel: EmployeeResultDeliveryOptions['resolveChannel']
  private readonly fetchFn: typeof fetch
  private readonly now: () => string
  private readonly timeoutMs: number

  constructor (options: EmployeeResultDeliveryOptions) {
    this.getEmployee = options.getEmployee
    this.resolveChannel = options.resolveChannel
    this.fetchFn = options.fetchFn ?? ((input, init) => fetch(input, init))
    this.now = options.now ?? (() => new Date().toISOString())
    this.timeoutMs = Math.max(1000, options.timeoutMs ?? 10_000)
  }

  /**
   * Post one settled run to the channels its trigger names.
   * @param task - the task as it settled.
   * @returns the delivery record to store on the task, or undefined when the trigger asked for none.
   */
  async deliver (task: DigitalEmployeeTaskRun): Promise<DigitalEmployeeTaskDelivery | undefined> {
    if (task.status !== 'succeeded' && task.status !== 'failed') return undefined
    const employee = await this.getEmployee(task.employeeId)
    if (!employee) return undefined
    const trigger = task.triggerId
      ? employee.triggers.find((item) => item.id === task.triggerId)
      : undefined
    const delivery = trigger?.delivery
    if (!delivery) return undefined

    if (delivery.kind === 'task' || delivery.channelIds.length === 0) {
      return { kind: 'task', channelIds: [], status: 'skipped' }
    }

    const security = resolveSecurityConfig(employee.security, employee.approvalPolicy)
    if (security.localSecurityMode) {
      return {
        kind: 'im',
        channelIds: [...delivery.channelIds],
        status: 'blocked',
        error: '本地安全模式已开启，任务结果不会外发',
      }
    }

    const summary = (task.summary ?? task.output ?? '').trim()
    const body = {
      kind: 'yunwork-employee-delivery' as const,
      taskId: task.id,
      employeeId: task.employeeId,
      employeeName: task.employeeName,
      triggerLabel: trigger?.label ?? task.triggerId ?? '',
      status: task.status,
      summary: summary.length > MAX_SUMMARY_CHARS ? `${summary.slice(0, MAX_SUMMARY_CHARS)}…` : summary,
      output: task.output,
      error: task.error,
      finishedAt: task.finishedAt,
    }

    const failures: string[] = []
    let sent = 0
    for (const channelId of delivery.channelIds) {
      const channel = await this.resolveChannel(channelId)
      if (!channel?.outboundWebhookUrl) {
        failures.push(`${channel?.name ?? channelId}：未配置出站 Webhook`)
        continue
      }
      try {
        const response = await this.fetchFn(channel.outboundWebhookUrl, {
          method: 'POST',
          headers: { 'content-type': 'application/json; charset=utf-8' },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(this.timeoutMs),
        })
        if (!response.ok) throw new Error(`HTTP ${response.status}`)
        sent += 1
      } catch (error) {
        failures.push(`${channel.name}：${error instanceof Error ? error.message : String(error)}`)
      }
    }

    if (failures.length === 0) {
      return {
        kind: 'im',
        channelIds: [...delivery.channelIds],
        status: 'sent',
        deliveredAt: this.now(),
      }
    }
    return {
      kind: 'im',
      channelIds: [...delivery.channelIds],
      status: sent > 0 ? 'sent' : 'failed',
      error: failures.join('；'),
      ...(sent > 0 ? { deliveredAt: this.now() } : {}),
    }
  }
}
