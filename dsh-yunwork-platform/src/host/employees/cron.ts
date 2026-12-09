import type { DigitalEmployeeTrigger } from '../../shared.js'

interface CronFieldSpec {
  readonly min: number
  readonly max: number
  readonly allowSundaySeven?: boolean
}

const CRON_FIELDS: readonly CronFieldSpec[] = [
  { min: 0, max: 59 }, // minute
  { min: 0, max: 23 }, // hour
  { min: 1, max: 31 }, // day of month
  { min: 1, max: 12 }, // month
  { min: 0, max: 7, allowSundaySeven: true }, // day of week (0 or 7 = Sunday)
]

function parseCronField(rawField: string, spec: CronFieldSpec): Set<number> | null {
  const field = rawField.trim()
  if (!field) return null

  const values = new Set<number>()
  const parts = field.split(',')

  for (const part of parts) {
    const trimmed = part.trim()
    if (!trimmed) return null

    const slashIdx = trimmed.indexOf('/')
    let rangePart = trimmed
    let step = 1

    if (slashIdx !== -1) {
      if (trimmed.indexOf('/', slashIdx + 1) !== -1) return null
      rangePart = trimmed.slice(0, slashIdx)
      const stepStr = trimmed.slice(slashIdx + 1)
      if (!/^\d+$/.test(stepStr)) return null
      step = Number(stepStr)
      if (!Number.isInteger(step) || step <= 0) return null
    }

    let start: number
    let end: number

    if (rangePart === '*') {
      start = spec.min
      end = spec.max
    } else if (rangePart.includes('-')) {
      const bounds = rangePart.split('-')
      if (bounds.length !== 2) return null
      const [startStr = '', endStr = ''] = bounds
      if (!/^\d+$/.test(startStr) || !/^\d+$/.test(endStr)) return null
      start = Number(startStr)
      end = Number(endStr)
      if (start > end || start < spec.min || end > spec.max) return null
    } else {
      if (!/^\d+$/.test(rangePart)) return null
      const single = Number(rangePart)
      if (single < spec.min || single > spec.max) return null
      start = single
      end = slashIdx !== -1 ? spec.max : single
    }

    for (let value = start; value <= end; value += step) {
      if (spec.allowSundaySeven && value === 7) {
        values.add(0)
      } else {
        values.add(value)
      }
    }
  }

  return values.size > 0 ? values : null
}

function parseCronExpression(expr: string): readonly [Set<number>, Set<number>, Set<number>, Set<number>, Set<number>] | null {
  const parts = expr.trim().split(/\s+/)
  if (parts.length !== 5) return null

  const parsed: Set<number>[] = []
  for (let i = 0; i < 5; i += 1) {
    const part = parts[i]
    const spec = CRON_FIELDS[i]
    if (!part || !spec) return null
    const set = parseCronField(part, spec)
    if (!set) return null
    parsed.push(set)
  }

  return parsed as unknown as readonly [Set<number>, Set<number>, Set<number>, Set<number>, Set<number>]
}

type ParsedCron = readonly [Set<number>, Set<number>, Set<number>, Set<number>, Set<number>]

function matchesParsedCron(parsed: ParsedCron, date: Date): boolean {
  const [minutes, hours, daysOfMonth, months, daysOfWeek] = parsed
  return (
    minutes.has(date.getMinutes()) &&
    hours.has(date.getHours()) &&
    daysOfMonth.has(date.getDate()) &&
    months.has(date.getMonth() + 1) &&
    daysOfWeek.has(date.getDay())
  )
}

export function validateCronExpr(expr: string): boolean {
  return parseCronExpression(expr) !== null
}

export function matchesCron(expr: string, date: Date): boolean {
  const parsed = parseCronExpression(expr)
  if (!parsed) return false
  return matchesParsedCron(parsed, date)
}

export function computeNextRunAt(
  trigger: Pick<DigitalEmployeeTrigger, 'type' | 'intervalMinutes' | 'cronExpr' | 'lastTriggeredAt'>,
  fromDate: Date = new Date(),
): Date | undefined {
  if (trigger.type === 'interval') {
    const minutes = Math.max(1, Math.floor(trigger.intervalMinutes ?? 1))
    const baseMs = trigger.lastTriggeredAt ? Date.parse(trigger.lastTriggeredAt) : fromDate.getTime()
    const anchorMs = Number.isFinite(baseMs) ? Math.max(baseMs, fromDate.getTime() - minutes * 60_000) : fromDate.getTime()
    return new Date(anchorMs + minutes * 60_000)
  }

  if (trigger.type === 'cron' && trigger.cronExpr) {
    const parsed = parseCronExpression(trigger.cronExpr)
    if (!parsed) return undefined

    const [minutes, hours, daysOfMonth, months, daysOfWeek] = parsed
    let candidate = new Date(fromDate.getTime())
    candidate.setSeconds(0, 0)
    candidate.setMinutes(candidate.getMinutes() + 1)

    const endMs = fromDate.getTime() + 366 * 24 * 60 * 60 * 1000
    while (candidate.getTime() <= endMs) {
      if (!months.has(candidate.getMonth() + 1)) {
        candidate = new Date(candidate.getFullYear(), candidate.getMonth() + 1, 1, 0, 0, 0, 0)
        continue
      }
      if (!daysOfMonth.has(candidate.getDate()) || !daysOfWeek.has(candidate.getDay())) {
        candidate = new Date(
          candidate.getFullYear(),
          candidate.getMonth(),
          candidate.getDate() + 1,
          0,
          0,
          0,
          0,
        )
        continue
      }
      if (!hours.has(candidate.getHours())) {
        candidate = new Date(
          candidate.getFullYear(),
          candidate.getMonth(),
          candidate.getDate(),
          candidate.getHours() + 1,
          0,
          0,
          0,
        )
        continue
      }
      if (minutes.has(candidate.getMinutes())) {
        return candidate
      }
      candidate.setMinutes(candidate.getMinutes() + 1)
    }
  }

  return undefined
}
