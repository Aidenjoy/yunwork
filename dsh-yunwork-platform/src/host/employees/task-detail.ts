import type {
  DigitalEmployeeProfile,
  DigitalEmployeeTaskRun,
  TaskDetailResponse,
} from '../../shared.js'

export function buildTaskDetail(
  task: DigitalEmployeeTaskRun,
  employee?: DigitalEmployeeProfile,
): TaskDetailResponse {
  return { task, employee }
}

export function listTriggerRuns(
  tasks: readonly DigitalEmployeeTaskRun[],
  triggerId: string,
  limit = 20,
  offset = 0,
): { readonly items: readonly DigitalEmployeeTaskRun[]; readonly total: number } {
  const matched = tasks.filter((t) => t.triggerId === triggerId)
  const safeOffset = Math.max(0, offset)
  const safeLimit = Math.max(1, Math.min(100, limit))
  return {
    total: matched.length,
    items: matched.slice(safeOffset, safeOffset + safeLimit),
  }
}
