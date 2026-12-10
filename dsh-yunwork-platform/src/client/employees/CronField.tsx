import React, { useMemo } from 'react'
import { formatDisplayTime } from './helpers.js'

interface CronFieldProps {
  readonly value: string
  readonly onChange: (expr: string) => void
}

const PRESETS: ReadonlyArray<{ readonly label: string; readonly expr: string }> = [
  { label: '每小时整点', expr: '0 * * * *' },
  { label: '每天 09:00', expr: '0 9 * * *' },
  { label: '工作日 09:30', expr: '30 9 * * 1-5' },
  { label: '每周一 10:00', expr: '0 10 * * 1' },
]

function parseSimpleField(raw: string, min: number, max: number): Set<number> | null {
  const field = raw.trim()
  if (!field) return null
  const out = new Set<number>()
  for (const part of field.split(',')) {
    const t = part.trim()
    if (!t) return null
    const [rangePart, stepStr] = t.split('/')
    const step = stepStr ? Number(stepStr) : 1
    if (!Number.isInteger(step) || step <= 0) return null
    let start = min
    let end = max
    if (rangePart !== '*') {
      if (rangePart!.includes('-')) {
        const [a, b] = rangePart!.split('-').map(Number)
        if (a === undefined || b === undefined || !Number.isInteger(a) || !Number.isInteger(b) || a < min || b > max || a > b) return null
        start = a
        end = b
      } else {
        const n = Number(rangePart)
        if (!Number.isInteger(n) || n < min || n > max) return null
        start = n
        end = stepStr ? max : n
      }
    }
    for (let v = start; v <= end; v += step) out.add(v)
  }
  return out.size > 0 ? out : null
}

function previewNextRuns(expr: string, count = 3): string[] {
  const parts = expr.trim().split(/\s+/)
  if (parts.length !== 5) return []
  const mins = parseSimpleField(parts[0]!, 0, 59)
  const hours = parseSimpleField(parts[1]!, 0, 23)
  const doms = parseSimpleField(parts[2]!, 1, 31)
  const months = parseSimpleField(parts[3]!, 1, 12)
  const dowsRaw = parseSimpleField(parts[4]!, 0, 7)
  if (!mins || !hours || !doms || !months || !dowsRaw) return []
  const dows = new Set(Array.from(dowsRaw).map((d) => (d === 7 ? 0 : d)))

  const out: string[] = []
  const cursor = new Date(Date.now() + 60_000)
  cursor.setSeconds(0, 0)
  for (let i = 0; i < 60 * 24 * 30 && out.length < count; i++) {
    if (
      months.has(cursor.getMonth() + 1) &&
      doms.has(cursor.getDate()) &&
      dows.has(cursor.getDay()) &&
      hours.has(cursor.getHours()) &&
      mins.has(cursor.getMinutes())
    ) {
      out.push(cursor.toISOString())
    }
    cursor.setMinutes(cursor.getMinutes() + 1)
  }
  return out
}

export function CronField({ value, onChange }: CronFieldProps) {
  const nextThree = useMemo(() => previewNextRuns(value, 3), [value])
  const valid = nextThree.length > 0

  return (
    <div className="emp-cron-field">
      <div className="emp-cron-presets">
        {PRESETS.map((p) => (
          <button
            key={p.expr}
            type="button"
            className={`emp-btn emp-btn-sm ${value.trim() === p.expr ? 'emp-btn-primary' : ''}`}
            onClick={() => onChange(p.expr)}
          >
            {p.label}
          </button>
        ))}
      </div>
      <input
        className="emp-input"
        placeholder="分 时 日 月 周，例如 0 9 * * *"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
      <div className="emp-cron-preview">
        {valid ? (
          <span>
            接下来 3 次运行：
            {nextThree.map((iso, idx) => (
              <span key={iso} title={new Date(iso).toLocaleString()} style={{ marginLeft: idx === 0 ? 4 : 8 }}>
                {formatDisplayTime(iso)}
              </span>
            ))}
          </span>
        ) : (
          <span style={{ color: 'var(--dsw-alias-state-error-primary)' }}>
            Cron 表达式格式无效（需 5 段：分 时 日 月 周）
          </span>
        )}
      </div>
    </div>
  )
}
