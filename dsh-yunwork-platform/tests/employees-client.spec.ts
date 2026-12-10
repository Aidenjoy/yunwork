import { describe, expect, it } from 'vitest'
import {
  APPROVAL_POLICY_LABELS,
  IM_PLATFORM_LABELS,
  MEMORY_CATEGORY_LABELS,
  MEMORY_PROPOSAL_ACTION_LABELS,
  TASK_STATUS_META,
  TEAM_MODE_LABELS,
  TEAM_RUN_STATUS_LABELS,
  TRIGGER_TYPE_LABELS,
  buildImInboundUrl,
  buildScheduleToTrigger,
  buildShareBundleFilename,
  buildWebhookUrl,
  countPendingProposals,
  filterTasks,
  formatDisplayTime,
  formatDraftSourceLabel,
  formatDuration,
  formatSecuritySeverity,
  formatTriggerHumanSummary,
  matchRecommendedResources,
  parseShareBundleJson,
  summarizeTasks,
  truncateMiddlePath,
  validateClientCronExpr,
} from '../src/client/employees/helpers.js'
import type { DigitalEmployeeTaskRun, EmployeeMemoryProposal } from '../src/shared.js'

function makeTask(overrides: Partial<DigitalEmployeeTaskRun> = {}): DigitalEmployeeTaskRun {
  return {
    id: 'tsk_1',
    employeeId: 'emp_1',
    employeeName: '小研',
    triggerType: 'manual',
    prompt: '检查构建状态',
    status: 'queued',
    attempt: 1,
    approvalHistory: [],
    createdAt: '2026-12-08T01:00:00.000Z',
    ...overrides,
  }
}

describe('employees client helpers', () => {
  it('summarizes task counts and active state', () => {
    const tasks = [
      makeTask({ id: 't1', status: 'queued' }),
      makeTask({ id: 't2', status: 'running' }),
      makeTask({ id: 't3', status: 'waiting_approval' }),
      makeTask({ id: 't4', status: 'succeeded' }),
      makeTask({ id: 't5', status: 'failed' }),
      makeTask({ id: 't6', status: 'cancelled' }),
    ]

    expect(summarizeTasks(tasks)).toEqual({
      total: 6,
      running: 2,
      waitingApproval: 1,
      succeeded: 1,
      failed: 2,
      hasActive: true,
    })

    expect(
      summarizeTasks([makeTask({ status: 'succeeded' }), makeTask({ status: 'failed' })]).hasActive,
    ).toBe(false)
  })

  it('filters tasks by employeeId, status, triggerType, and query', () => {
    const tasks = [
      makeTask({ id: 't1', employeeId: 'emp_1', employeeName: '小研', status: 'running', triggerType: 'cron', prompt: '每日巡检' }),
      makeTask({ id: 't2', employeeId: 'emp_2', employeeName: '小数', status: 'failed', triggerType: 'webhook', prompt: '同步报表', error: 'timeout' }),
    ]

    expect(filterTasks(tasks, { employeeId: 'emp_1' }).map((t) => t.id)).toEqual(['t1'])
    expect(filterTasks(tasks, { status: 'failed' }).map((t) => t.id)).toEqual(['t2'])
    expect(filterTasks(tasks, { triggerType: 'webhook' }).map((t) => t.id)).toEqual(['t2'])
    expect(filterTasks(tasks, { query: 'timeout' }).map((t) => t.id)).toEqual(['t2'])
    expect(filterTasks(tasks, { query: '巡检' }).map((t) => t.id)).toEqual(['t1'])
  })

  it('builds webhook URLs and exposes complete label maps', () => {
    expect(buildWebhookUrl('http://127.0.0.1:3000/', 'trg_abc')).toBe(
      'http://127.0.0.1:3000/api/yunwork/webhooks/trg_abc',
    )
    expect(buildWebhookUrl('https://example.com', 'trg with space')).toBe(
      'https://example.com/api/yunwork/webhooks/trg%20with%20space',
    )

    expect(TASK_STATUS_META.waiting_approval.label).toBe('待审批')
    expect(TRIGGER_TYPE_LABELS.webhook).toBe('Webhook')
    expect(APPROVAL_POLICY_LABELS.ask_high_risk).toBe('高危人工审批')
    expect(MEMORY_CATEGORY_LABELS.guideline).toBe('岗位口径')

    expect(validateClientCronExpr('*/15 9-18 * * 1-5')).toBe(true)
    expect(validateClientCronExpr('61 * * * *')).toBe(false)
    expect(validateClientCronExpr('0 0 32 13 *')).toBe(false)
  })

  it('supports V2 team, proposal, and IM helper functions', () => {
    expect(buildImInboundUrl('http://127.0.0.1:3000/', 'imc_123')).toBe(
      'http://127.0.0.1:3000/api/yunwork/im/inbound/imc_123',
    )
    expect(TEAM_MODE_LABELS.sequential).toBe('顺序流水线')
    expect(TEAM_RUN_STATUS_LABELS.waiting_confirm).toBe('待人工确认')
    expect(MEMORY_PROPOSAL_ACTION_LABELS.update).toBe('更新冲突')
    expect(IM_PLATFORM_LABELS.wecom).toBe('企业微信')

    const proposals: EmployeeMemoryProposal[] = [
      {
        id: 'p1',
        employeeId: 'e1',
        employeeName: '小研',
        taskId: 't1',
        action: 'add',
        title: '规范',
        category: 'guideline',
        content: '内容',
        reason: '理由',
        status: 'pending',
        createdAt: '2026-12-08T00:00:00.000Z',
      },
      {
        id: 'p2',
        employeeId: 'e1',
        employeeName: '小研',
        taskId: 't2',
        action: 'update',
        title: '规范2',
        category: 'guideline',
        content: '内容2',
        reason: '理由2',
        status: 'accepted',
        createdAt: '2026-12-08T00:00:00.000Z',
      },
    ]
    expect(countPendingProposals(proposals)).toBe(1)
  })

  it('supports V3 draft source labels and share bundle parsing/filenames', () => {
    expect(formatDraftSourceLabel('llm')).toBe('模型生成')
    expect(formatDraftSourceLabel('heuristic')).toBe('智能模板草案')

    expect(buildShareBundleFilename('yunwork-employee-bundle', '研发 / 小研')).toBe(
      'yunwork-employee-研发-小研.json',
    )
    expect(buildShareBundleFilename('yunwork-team-bundle', '交付团')).toBe(
      'yunwork-team-交付团.json',
    )

    const validEmp = JSON.stringify({ schemaVersion: 1, kind: 'yunwork-employee-bundle', employee: {} })
    expect(parseShareBundleJson(validEmp, 'yunwork-employee-bundle').ok).toBe(true)
    expect(parseShareBundleJson(validEmp, 'yunwork-team-bundle').ok).toBe(false)

    const wrongVer = JSON.stringify({ schemaVersion: 2, kind: 'yunwork-team-bundle' })
    expect(parseShareBundleJson(wrongVer, 'yunwork-team-bundle').ok).toBe(false)

    expect(parseShareBundleJson('{bad json', 'yunwork-employee-bundle').ok).toBe(false)
  })

  it('formats display time without raw ISO strings', () => {
    const now = new Date('2026-06-15T14:30:00.000Z')
    expect(formatDisplayTime(undefined, now)).toBe('—')
    expect(formatDisplayTime('not-a-date', now)).toBe('not-a-date')
    expect(formatDisplayTime('2026-06-15T14:29:40.000Z', now)).toBe('刚刚')
    expect(formatDisplayTime('2026-06-15T14:15:00.000Z', now)).toBe('15 分钟前')
    expect(formatDisplayTime('2026-06-15T14:35:00.000Z', now)).toBe('5 分钟后')
    expect(formatDisplayTime('2026-06-15T09:05:00.000Z', now)).toContain('今天 ')
    expect(formatDisplayTime('2026-06-14T09:05:00.000Z', now)).toContain('昨天 ')
    expect(formatDisplayTime('2025-05-01T08:00:00.000Z', now)).toMatch(/^2025-05-01 /)
  })

  it('converts visual schedule to trigger and formats human summary', () => {
    expect(buildScheduleToTrigger({ frequency: 'daily', timeHHmm: '09:00' })).toEqual({
      type: 'cron',
      cronExpr: '0 9 * * *',
    })
    expect(buildScheduleToTrigger({ frequency: 'weekdays', timeHHmm: '09:30' })).toEqual({
      type: 'cron',
      cronExpr: '30 9 * * 1-5',
    })
    expect(buildScheduleToTrigger({ frequency: 'interval', intervalMinutes: 15 })).toEqual({
      type: 'interval',
      intervalMinutes: 15,
    })

    expect(formatTriggerHumanSummary({ type: 'cron', cronExpr: '0 9 * * *' })).toBe('每天 09:00')
    expect(formatTriggerHumanSummary({ type: 'cron', cronExpr: '30 9 * * 1-5' })).toBe('工作日 09:30')
    expect(formatTriggerHumanSummary({ type: 'cron', cronExpr: '0 10 * * 1' })).toBe('每周一 10:00')
    expect(formatTriggerHumanSummary({ type: 'cron', cronExpr: '0 * * * *' })).toBe('每小时')
    expect(formatTriggerHumanSummary({ type: 'interval', intervalMinutes: 30 })).toBe('每 30 分钟')
    expect(formatTriggerHumanSummary({ type: 'webhook' })).toBe('Webhook 触发')
  })

  it('matches only real host resources and never fabricates fake IDs', () => {
    const hostSkills = [
      { id: 'skill-react-perf', name: 'React 性能优化', description: '前端渲染优化' },
      { id: 'skill-sql-audit', name: 'SQL 审计', description: '数据库慢查询分析' },
    ]
    const matched = matchRecommendedResources(
      ['skill-react-perf', 'nonexistent-fake-slug', 'sql'],
      hostSkills,
    )
    expect(matched.map((m) => m.id)).toEqual(['skill-react-perf', 'skill-sql-audit'])
  })

  it('formats task duration only when both timestamps exist and are ordered', () => {
    const start = '2026-06-15T09:00:00.000Z'
    const at = (seconds: number): string => new Date(Date.parse(start) + seconds * 1000).toISOString()

    expect(formatDuration(undefined, at(10))).toBeNull()
    expect(formatDuration(start, undefined)).toBeNull()
    expect(formatDuration(at(10), start)).toBeNull()
    expect(formatDuration('not-a-date', at(10))).toBeNull()

    expect(formatDuration(start, at(0.5))).toBe('不到 1 秒')
    expect(formatDuration(start, at(12))).toBe('12 秒')
    expect(formatDuration(start, at(90))).toBe('1 分 30 秒')
    expect(formatDuration(start, at(120))).toBe('2 分')
    expect(formatDuration(start, at(3 * 3600))).toBe('3 小时')
    expect(formatDuration(start, at(3 * 3600 + 30 * 60))).toBe('3 小时 30 分')
  })

  it('labels guard severities and hides ones it does not know', () => {
    expect(formatSecuritySeverity('CRITICAL')).toBe('严重')
    expect(formatSecuritySeverity('HIGH')).toBe('高')
    expect(formatSecuritySeverity(' high ')).toBe('高')
    expect(formatSecuritySeverity('MEDIUM')).toBe('中')
    expect(formatSecuritySeverity('LOW')).toBe('低')
    expect(formatSecuritySeverity(undefined)).toBeNull()
    expect(formatSecuritySeverity('UNKNOWN')).toBeNull()
  })

  it('shortens a long path in the middle and keeps short ones intact', () => {
    expect(truncateMiddlePath('', 28)).toBe('')
    expect(truncateMiddlePath('  /root  ', 28)).toBe('/root')
    expect(truncateMiddlePath('C:\\Users\\u\\Documents', 28)).toBe('C:\\Users\\u\\Documents')

    expect(truncateMiddlePath('abcdefghijklmnopqrstuvwxyz', 10)).toBe('abcde…wxyz')

    const long = 'C:\\Users\\ye.yang\\Documents\\projects\\yunwork-platform'
    const short = truncateMiddlePath(long, 20)
    expect(short).toHaveLength(20)
    expect(short.startsWith('C:\\Users')).toBe(true)
    expect(short.endsWith('-platform')).toBe(true)
  })
})
