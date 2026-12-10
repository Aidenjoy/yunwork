import type { DigitalEmployeeProfile, DigitalEmployeeTrigger, TriggerSummaryStats } from '../../shared.js'

export interface ProjectedTriggerRule {
  readonly employeeId: string
  readonly employeeName: string
  readonly trigger: DigitalEmployeeTrigger
}

export function summarizeTriggers(employees: readonly DigitalEmployeeProfile[]): TriggerSummaryStats {
  let total = 0
  let enabled = 0
  let employeeCount = 0
  let teamCount = 0
  for (const emp of employees) {
    for (const trg of emp.triggers) {
      total += 1
      if (trg.enabled) enabled += 1
      if (trg.target?.kind === 'team') {
        teamCount += 1
      } else {
        employeeCount += 1
      }
    }
  }
  return { total, enabled, employee: employeeCount, team: teamCount }
}

export function projectTriggerRules(employees: readonly DigitalEmployeeProfile[]): ProjectedTriggerRule[] {
  const out: ProjectedTriggerRule[] = []
  for (const emp of employees) {
    for (const trg of emp.triggers) {
      out.push({
        employeeId: emp.id,
        employeeName: emp.name,
        trigger: trg,
      })
    }
  }
  return out
}
