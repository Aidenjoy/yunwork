/**
 * The "needs a person" contract.
 *
 * Three kinds of work can only be moved by the owner — a tool-guard approval, a clarifying
 * question, and a team step confirmation. They used to live in a standalone 「待人工处理」 page;
 * they now ride on the board, in the task detail, and as a badge on the employee's memory tab.
 * These tests pin the mapping, the 「需我处理」 filter, the wiring that removes the old page, and
 * the CSS coverage a deleted stylesheet rule would silently break.
 */
import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { EMPLOYEES_CSS } from '../src/client/employees/employees-styles.js'
import { TaskAttentionCard } from '../src/client/employees/TaskAttentionCard.js'
import {
  BOARD_ATTENTION_META,
  buildBoardItems,
  countBoardAttention,
  filterBoardItems,
  pendingTeamConfirmForTask,
} from '../src/client/employees/helpers.js'
import type {
  DigitalEmployeeTaskRun,
  DigitalEmployeeTeamRun,
  TeamRunStatus,
} from '../src/shared.js'

const EMPLOYEES_DIR = fileURLToPath(new URL('../src/client/employees/', import.meta.url))

function read(relative: string): string {
  return readFileSync(`${EMPLOYEES_DIR}${relative}`, 'utf8')
}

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
    createdAt: '2026-12-10T01:00:00.000Z',
    ...overrides,
  }
}

function makeTeamRun(
  status: TeamRunStatus,
  overrides: Partial<DigitalEmployeeTeamRun> = {},
): DigitalEmployeeTeamRun {
  return {
    id: 'run_1',
    teamId: 'team_1',
    teamName: '发布小组',
    mode: 'sequential',
    goal: '发布 2.2.0',
    status,
    currentStepIndex: 1,
    steps: [],
    createdAt: '2026-12-10T02:00:00.000Z',
    ...overrides,
  }
}

describe('board attention mapping', () => {
  const approvalTask = makeTask({ id: 'tsk_approval', status: 'waiting_approval' })
  const questionTask = makeTask({ id: 'tsk_question', status: 'running' })
  const confirmRun = makeTeamRun('waiting_confirm')
  const plainTask = makeTask({ id: 'tsk_plain', status: 'succeeded' })

  const items = buildBoardItems(
    [approvalTask, questionTask, plainTask],
    [confirmRun],
    ['tsk_question'],
  )

  it('lands all three kinds in the waiting lane with their own badge', () => {
    const byId = new Map(items.map((item) => [item.id, item]))
    expect(byId.get('tsk_approval')?.attention).toBe('approval')
    expect(byId.get('tsk_approval')?.lane).toBe('pending')
    expect(byId.get('tsk_question')?.attention).toBe('question')
    expect(byId.get('tsk_question')?.lane).toBe('pending')
    // The task file still says `running`; only the board knows a person has to answer.
    expect(byId.get('tsk_question')?.status).toBe('running')
    expect(byId.get('run_1')?.attention).toBe('confirm')
    expect(byId.get('run_1')?.lane).toBe('pending')
    expect(byId.get('tsk_plain')?.attention).toBeUndefined()
    expect(byId.get('tsk_plain')?.lane).toBe('done')
  })

  it('labels each badge in the owner\'s words', () => {
    expect(BOARD_ATTENTION_META.approval.label).toBe('待审批')
    expect(BOARD_ATTENTION_META.question.label).toBe('待补充')
    expect(BOARD_ATTENTION_META.confirm.label).toBe('待确认')
    for (const meta of Object.values(BOARD_ATTENTION_META)) {
      expect(meta.pillClass).toMatch(/^emp-pill /)
    }
  })

  it('counts exactly the cards blocked on a person', () => {
    expect(countBoardAttention(items)).toBe(3)
    expect(countBoardAttention(items.filter((item) => item.lane === 'done'))).toBe(0)
  })

  it('filters to the three cards with the 「需我处理」 chip', () => {
    const all = buildBoardItems(
      [approvalTask, questionTask, plainTask],
      [confirmRun],
      ['tsk_question'],
    )
    const only = filterBoardItems(all, {
      q: '',
      status: 'all',
      source: 'all',
      assigneeId: 'all',
      range: 'all',
      attentionOnly: true,
    })
    expect(only.map((item) => item.id).sort()).toEqual(['run_1', 'tsk_approval', 'tsk_question'])
  })

  it('keeps the chip composable with the status and assignee filters', () => {
    const all = buildBoardItems(
      [approvalTask, questionTask, plainTask],
      [confirmRun],
      ['tsk_question'],
    )
    const onlyQuestions = filterBoardItems(all, {
      q: '',
      status: 'pending',
      source: 'all',
      assigneeId: 'emp_1',
      range: 'all',
      attentionOnly: true,
    })
    expect(onlyQuestions.map((item) => item.id).sort()).toEqual(['tsk_approval', 'tsk_question'])
  })

  it('only offers a team confirmation while the run is actually waiting', () => {
    const task = makeTask({ teamRunId: 'run_1' })
    expect(pendingTeamConfirmForTask(task, [makeTeamRun('waiting_confirm')])?.id).toBe('run_1')
    expect(pendingTeamConfirmForTask(task, [makeTeamRun('running')])).toBeUndefined()
    expect(pendingTeamConfirmForTask(task, [])).toBeUndefined()
    expect(pendingTeamConfirmForTask(makeTask(), [makeTeamRun('waiting_confirm')])).toBeUndefined()
  })
})

describe('the standalone human inbox is gone', () => {
  it('no longer renders a 「需要你处理」 section in the work management view', () => {
    const source = read('WorkManagementView.tsx')
    expect(source).not.toContain('需要你处理')
    expect(source).not.toContain('memoryProposals')
    expect(source).not.toContain('onResolveProposal')
    expect(source).not.toContain('onApproveTask')
    expect(source).not.toContain('onConfirmTeamRun')
  })

  it('drops the navigation tab, its badge and the view module', () => {
    const source = read('EmployeesPanel.tsx')
    expect(source).not.toContain('human-actions')
    expect(source).not.toContain('待人工处理')
    expect(source).not.toContain('HumanActionsView')
    expect(source).not.toContain('fetchHumanActions')
    expect(readdirSync(EMPLOYEES_DIR)).not.toContain('HumanActionsView.tsx')
  })

  it('feeds the board the question ids from /tasks', () => {
    expect(read('EmployeesPanel.tsx')).toContain('pendingQuestionTaskIds={pendingQuestionTaskIds}')
    expect(read('WorkManagementView.tsx')).toContain(
      'buildBoardItems(tasks, teamRuns, pendingQuestionTaskIds)',
    )
  })

  it('offers the lightweight 「需我处理」 chip with its count', () => {
    const filters = read('BoardFilters.tsx')
    expect(filters).toContain('需我处理')
    expect(filters).toContain('emp-board-attention-chip')
    expect(filters).toContain('emp-board-attention-count')
    expect(filters).toContain('attentionCount')
  })
})

describe('task detail action card', () => {
  const source = read('TaskDetailView.tsx')
  const card = read('TaskAttentionCard.tsx')

  it('can approve or reject the pending tool-guard request', () => {
    expect(card).toContain('onApprove?.(true)')
    expect(card).toContain('onApprove?.(false)')
    expect(card).toContain('批准执行')
    expect(card).toContain('拒绝并终止')
    expect(source).toContain('onApproveTask?.(task.id, approved)')
  })

  it('can confirm or abort the waiting team step', () => {
    expect(source).toContain('pendingTeamConfirmForTask(task, teamRuns)')
    expect(source).toContain('onConfirmTeamRun?.(teamRun.id, approved)')
    expect(card).toContain('onConfirm?.(true)')
    expect(card).toContain('onConfirm?.(false)')
    expect(card).toContain('确认继续')
    expect(card).toContain('取消群组运行')
  })

  it('routes a clarifying question to the employee conversation', () => {
    expect(source).toContain('fetchEmployeeSessionMessages')
    expect(card).toContain('去员工会话回答')
  })

  it('renders the approval card only when the task is actually waiting', () => {
    const waiting = renderToStaticMarkup(
      React.createElement(TaskAttentionCard, {
        task: makeTask({
          status: 'waiting_approval',
          pendingApproval: {
            requestId: 'req_1',
            summary: '执行 rm -rf build',
            requestedAt: '2026-12-10T01:00:00.000Z',
          },
        }),
        onOpenEmployeeChat: () => {},
        canApprove: true,
      }),
    )
    expect(waiting).toContain('待审批')
    expect(waiting).toContain('执行 rm -rf build')
    expect(waiting).toContain('批准执行')
    expect(waiting).toContain('拒绝并终止')

    expect(
      renderToStaticMarkup(
        React.createElement(TaskAttentionCard, {
          task: makeTask({ status: 'running' }),
          onOpenEmployeeChat: () => {},
        }),
      ),
    ).toBe('')
  })

  it('renders the team confirmation with the run goal', () => {
    const markup = renderToStaticMarkup(
      React.createElement(TaskAttentionCard, {
        task: makeTask({ teamRunId: 'run_1' }),
        teamRun: makeTeamRun('waiting_confirm'),
        onOpenEmployeeChat: () => {},
        canConfirm: true,
      }),
    )
    expect(markup).toContain('发布 2.2.0')
    expect(markup).toContain('群组「发布小组」')
    expect(markup).toContain('确认继续')
  })

  it('renders the question prompts and the jump to the conversation', () => {
    const markup = renderToStaticMarkup(
      React.createElement(TaskAttentionCard, {
        task: makeTask({ id: 'tsk_q' }),
        blockedOnQuestion: true,
        question: {
          taskId: 'tsk_q',
          questions: [{ id: 'q1', prompt: '要发布到哪个环境？' }],
        },
        onOpenEmployeeChat: () => {},
      }),
    )
    expect(markup).toContain('待补充')
    expect(markup).toContain('要发布到哪个环境？')
    expect(markup).toContain('去员工会话回答')
  })

  it('is wired to the real APIs by the panel', () => {
    const panel = read('EmployeesPanel.tsx')
    expect(panel).toContain('approveTask({ taskId: tid')
    expect(panel).toContain('confirmTeamRun({ runId')
    expect(panel).toContain('teamRuns={teamRuns}')
    expect(panel).toContain('onApproveTask={async (tid, approved)')
  })
})

describe('memory proposals no longer surface in work management', () => {
  it('badges the pending proposals on the employee card and the memory tab', () => {
    const source = read('EmployeeDirectoryView.tsx')
    expect(source).toContain('emp-memory-badge')
    expect(source).toContain('待审记忆')
    expect(source).toContain('setManageTab(\'memory\')')
    expect(source).toContain('emp-tab-badge')
    expect(source).toContain('记忆与提案')
  })
})

describe('employees client static audit', () => {
  const tsxFiles = readdirSync(EMPLOYEES_DIR).filter((name) => /\.(ts|tsx)$/.test(name))
  const sources = tsxFiles
    .filter((name) => name !== 'employees-styles.ts')
    .map((name) => ({ name, text: readFileSync(`${EMPLOYEES_DIR}${name}`, 'utf8') }))

  it('defines every emp- class the client renders', () => {
    const defined = new Set(
      [...EMPLOYEES_CSS.matchAll(/\.(emp-[a-zA-Z0-9-]+)/g)].map((match) => match[1] ?? ''),
    )
    const definedList = [...defined]
    const missing: string[] = []
    for (const { name, text } of sources) {
      for (const match of text.matchAll(/emp-[a-zA-Z0-9-]+/g)) {
        const token = match[0]
        if (defined.has(token)) continue
        // `emp-role-avatar-${size}` and friends are class prefixes built at runtime.
        if (definedList.some((cls) => cls.startsWith(token))) continue
        missing.push(`${name}: ${token}`)
      }
    }
    expect([...new Set(missing)]).toEqual([])
  })

  it('styles the lane status dot the board renders', () => {
    for (const variant of ['warn', 'running', 'success', 'idle', 'error']) {
      expect(EMPLOYEES_CSS).toContain(`.emp-status-dot.${variant}`)
    }
  })

  it('keeps the client free of node imports, raw colors and blocking dialogs', () => {
    for (const { name, text } of sources) {
      expect(text, name).not.toMatch(/from ['"]node:/)
      expect(text, name).not.toMatch(/#[0-9a-fA-F]{3,8}\b/)
      expect(text, name).not.toContain('rgba(')
      expect(text, name).not.toContain('window.confirm')
      // Timestamps must go through formatDisplayTime, never render an ISO string directly.
      expect(text, name).not.toMatch(
        /\{[a-zA-Z]+\.(createdAt|startedAt|finishedAt|updatedAt|requestedAt|decidedAt)\}/,
      )
    }
  })
})
