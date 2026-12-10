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

type ParsedCron = {
  readonly minutes: Set<number>
  readonly hours: Set<number>
  readonly daysOfMonth: Set<number>
  readonly months: Set<number>
  readonly daysOfWeek: Set<number>
  /** True when the field was written as something other than `*`, which is what Vixie Cron keys the OR rule on. */
  readonly dayOfMonthRestricted: boolean
  readonly dayOfWeekRestricted: boolean
}

function parseCronExpression(expr: string): ParsedCron | null {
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

  const [minutes, hours, daysOfMonth, months, daysOfWeek] = parsed as [
    Set<number>,
    Set<number>,
    Set<number>,
    Set<number>,
    Set<number>,
  ]
  return {
    minutes,
    hours,
    daysOfMonth,
    months,
    daysOfWeek,
    dayOfMonthRestricted: (parts[2] ?? '').trim() !== '*',
    dayOfWeekRestricted: (parts[4] ?? '').trim() !== '*',
  }
}

/**
 * Day-of-month / day-of-week matching.
 *
 * Vixie Cron ORs the two when both are restricted (`0 9 1 * 1` fires on the 1st and on every Monday);
 * when only one is restricted the other is `*` and the AND reduces to that single condition.
 */
function matchesDay(parsed: ParsedCron, date: Date): boolean {
  const dayOfMonthMatches = parsed.daysOfMonth.has(date.getDate())
  const dayOfWeekMatches = parsed.daysOfWeek.has(date.getDay())
  if (parsed.dayOfMonthRestricted && parsed.dayOfWeekRestricted) {
    return dayOfMonthMatches || dayOfWeekMatches
  }
  return dayOfMonthMatches && dayOfWeekMatches
}

function matchesParsedCron(parsed: ParsedCron, date: Date): boolean {
  return (
    parsed.minutes.has(date.getMinutes()) &&
    parsed.hours.has(date.getHours()) &&
    matchesDay(parsed, date) &&
    parsed.months.has(date.getMonth() + 1)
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

    const { minutes, hours, months } = parsed
    let candidate = new Date(fromDate.getTime())
    candidate.setSeconds(0, 0)
    candidate.setMinutes(candidate.getMinutes() + 1)

    const endMs = fromDate.getTime() + 366 * 24 * 60 * 60 * 1000
    while (candidate.getTime() <= endMs) {
      if (!months.has(candidate.getMonth() + 1)) {
        candidate = new Date(candidate.getFullYear(), candidate.getMonth() + 1, 1, 0, 0, 0, 0)
        continue
      }
      if (!matchesDay(parsed, candidate)) {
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

export function validateCron(expr: string): boolean {
  return validateCronExpr(expr)
}

export function nextRuns(expr: string, count: number, from = new Date()): string[] {
  if (!validateCronExpr(expr) || count <= 0) return []
  const out: string[] = []
  let cursor = new Date(from.getTime())
  const limit = Math.min(20, Math.max(1, count))
  for (let i = 0; i < limit; i++) {
    const next = computeNextRunAt(
      {
        type: 'cron',
        cronExpr: expr,
      },
      cursor,
    )
    if (!next) break
    out.push(next.toISOString())
    cursor = new Date(next.getTime() + 60_000)
  }
  return out
}
