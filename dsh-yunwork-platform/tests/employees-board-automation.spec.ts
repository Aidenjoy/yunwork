import { describe, expect, it } from 'vitest'
import { filterBoardTasks, laneOf, summarizeBoard, toBoardTasks } from '../src/host/employees/board.js'
import { nextRuns, validateCron } from '../src/host/employees/cron.js'
import { listTriggerRuns } from '../src/host/employees/task-detail.js'
import type { DigitalEmployeeTaskRun, DigitalEmployeeTeamRun } from '../src/shared.js'

describe('Board aggregation & 5-lane mapping', () => {
  it('maps statuses to the 5 lanes', () => {
    expect(laneOf('waiting_approval')).toBe('pending')
    expect(laneOf('waiting_confirm')).toBe('pending')
    expect(laneOf('running')).toBe('running')
    expect(laneOf('succeeded')).toBe('done')
    expect(laneOf('queued')).toBe('waiting')
    expect(laneOf('failed')).toBe('failed_cancelled')
    expect(laneOf('cancelled')).toBe('failed_cancelled')
  })

  it('aggregates, filters, and summarizes tasks and team runs', () => {
    const now = new Date('2026-12-09T10:00:00Z')
    const tasks: DigitalEmployeeTaskRun[] = [
      {
        id: 't1',
        employeeId: 'e1',
        employeeName: '前端助手',
        triggerType: 'manual',
        prompt: '修样式',
        status: 'succeeded',
        attempt: 1,
        approvalHistory: [],
        createdAt: '2026-12-09T09:00:00Z',
      },
      {
        id: 't2',
        employeeId: 'e2',
        employeeName: '后端助手',
        triggerId: 'trg_1',
        triggerType: 'cron',
        prompt: '巡检日志',
        status: 'waiting_approval',
        attempt: 1,
        approvalHistory: [],
        createdAt: '2026-11-01T09:00:00Z',
      },
    ]
    const teamRuns: DigitalEmployeeTeamRun[] = [
      {
        id: 'tr1',
        teamId: 'team_1',
        teamName: '发布团队',
        mode: 'sequential',
        goal: '发版',
        status: 'running',
        currentStepIndex: 0,
        steps: [],
        createdAt: '2026-12-09T09:30:00Z',
      },
    ]

    const all = toBoardTasks(tasks, teamRuns)
    expect(all).toHaveLength(3)
    expect(summarizeBoard(all)).toEqual({
      total: 3,
      pending: 1,
      running: 1,
      done: 1,
      waiting: 0,
      failed_cancelled: 0,
    })

    const recent = filterBoardTasks(all, { range: '7d' }, now)
    expect(recent.map((i) => i.id)).toEqual(['tr1', 't1'])

    const trgRuns = listTriggerRuns(tasks, 'trg_1')
    expect(trgRuns.total).toBe(1)
    expect(trgRuns.items[0]?.id).toBe('t2')
  })
})

describe('Cron nextRuns & validateCron', () => {
  it('validates 5-field cron and computes next N ISO runs', () => {
    expect(validateCron('0 9 * * *')).toBe(true)
    expect(validateCron('61 * * * *')).toBe(false)
    const runs = nextRuns('0 9 * * *', 3, new Date('2026-12-09T08:00:00'))
    expect(runs).toHaveLength(3)
    expect(new Date(runs[0]!).getTime()).toBeLessThan(new Date(runs[1]!).getTime())
  })
})
