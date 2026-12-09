import type { DigitalEmployeeProfile, DigitalEmployeeTrigger } from '../../shared.js'
import { matchesCron } from './cron.js'
import type { DigitalEmployeeRegistry } from './registry.js'

export interface ScheduledTriggerEvent {
  readonly employee: DigitalEmployeeProfile
  readonly trigger: DigitalEmployeeTrigger
  readonly scheduledAt: string
}

export interface EmployeeSchedulerOptions {
  readonly registry: DigitalEmployeeRegistry
  readonly onTrigger: (event: ScheduledTriggerEvent) => void | Promise<void>
  readonly tickIntervalMs?: number
  readonly now?: () => Date
}

function minuteKeyOf(date: Date): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  const hour = String(date.getHours()).padStart(2, '0')
  const minute = String(date.getMinutes()).padStart(2, '0')
  return `${year}-${month}-${day}T${hour}:${minute}`
}

export class EmployeeScheduler {
  private readonly registry: DigitalEmployeeRegistry
  private readonly onTrigger: (event: ScheduledTriggerEvent) => void | Promise<void>
  private readonly tickIntervalMs: number
  private readonly now: () => Date
  private readonly lastFiredMinuteByTrigger = new Map<string, string>()
  private readonly intervalAnchorByTrigger = new Map<string, number>()
  private timer: ReturnType<typeof setInterval> | undefined
  private running = false

  constructor(options: EmployeeSchedulerOptions) {
    this.registry = options.registry
    this.onTrigger = options.onTrigger
    this.tickIntervalMs = Math.max(1_000, options.tickIntervalMs ?? 30_000)
    this.now = options.now ?? (() => new Date())
  }

  isRunning(): boolean {
    return this.running
  }

  start(): void {
    if (this.running) return
    this.running = true
    this.timer = setInterval(() => {
      this.tick().catch((err) => {
        console.error('[yunwork-employees] scheduler tick failed:', err)
      })
    }, this.tickIntervalMs)
    if (typeof this.timer.unref === 'function') {
      this.timer.unref()
    }
  }

  stop(): void {
    this.running = false
    if (this.timer !== undefined) {
      clearInterval(this.timer)
      this.timer = undefined
    }
  }

  refresh(): void {
    if (this.running) {
      void this.tick()
    }
  }

  dispose(): void {
    this.stop()
    this.lastFiredMinuteByTrigger.clear()
    this.intervalAnchorByTrigger.clear()
  }

  async tick(atDate?: Date): Promise<number> {
    try {
      const current = atDate ?? this.now()
      const minuteKey = minuteKeyOf(current)
      const employees = await this.registry.list()
      let triggeredCount = 0

      for (const employee of employees) {
        if (!employee.enabled) continue

        for (const trigger of employee.triggers) {
          if (!trigger.enabled) continue
          if (trigger.type !== 'interval' && trigger.type !== 'cron') continue

          const dedupeKey = `${employee.id}:${trigger.id}`
          if (this.lastFiredMinuteByTrigger.get(dedupeKey) === minuteKey) continue

          if (!this.shouldFire(dedupeKey, trigger, current)) continue

          this.lastFiredMinuteByTrigger.set(dedupeKey, minuteKey)
          if (trigger.type === 'interval') {
            this.intervalAnchorByTrigger.set(dedupeKey, current.getTime())
          }

          try {
            await this.onTrigger({
              employee,
              trigger,
              scheduledAt: current.toISOString(),
            })
            triggeredCount += 1
          } catch (err) {
            console.error(
              `[yunwork-employees] onTrigger failed for ${employee.id}/${trigger.id}:`,
              err,
            )
          }
        }
      }

      return triggeredCount
    } catch (err) {
      console.error('[yunwork-employees] scheduler tick error:', err)
      return 0
    }
  }

  private shouldFire(dedupeKey: string, trigger: DigitalEmployeeTrigger, current: Date): boolean {
    if (trigger.type === 'cron') {
      return Boolean(trigger.cronExpr && matchesCron(trigger.cronExpr, current))
    }

    if (trigger.type === 'interval') {
      const intervalMinutes = Math.max(1, Math.floor(trigger.intervalMinutes ?? 1))
      const intervalMs = intervalMinutes * 60_000
      if (trigger.lastTriggeredAt) {
        const lastMs = Date.parse(trigger.lastTriggeredAt)
        if (Number.isFinite(lastMs)) {
          return current.getTime() - lastMs >= intervalMs
        }
      }
      const anchor = this.intervalAnchorByTrigger.get(dedupeKey)
      if (anchor === undefined) {
        this.intervalAnchorByTrigger.set(dedupeKey, current.getTime())
        return false
      }
      return current.getTime() - anchor >= intervalMs
    }

    return false
  }
}
