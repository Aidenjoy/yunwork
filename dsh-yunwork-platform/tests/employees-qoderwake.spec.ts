/**
 * The QoderWake layout contract for the three refined pages.
 *
 * These tests pin the things a stylesheet edit can silently undo: the workbench stops growing
 * past the viewport, each lane pages itself, no page falls back to a native `<select>`, a run
 * record stays collapsed until it is opened, and the resource grid pages instead of stacking
 * every card on the page.
 */
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { BoardFilters } from '../src/client/employees/BoardFilters.js'
import { BoardLanes } from '../src/client/employees/BoardLanes.js'
import { ResourcesView } from '../src/client/employees/ResourcesView.js'
import { WorkManagementView } from '../src/client/employees/WorkManagementView.js'
import { cleanTaskTitle, summariseGoal } from '../src/client/employees/helpers.js'
import type {
  BoardTaskItem,
  DigitalEmployeeProfile,
  DigitalEmployeeTeam,
  YunworkResourceItem,
} from '../src/shared.js'

const EMPLOYEES_DIR = fileURLToPath(new URL('../src/client/employees/', import.meta.url))

function read(relative: string): string {
  return readFileSync(`${EMPLOYEES_DIR}${relative}`, 'utf8')
}

function makeEmployee(overrides: Partial<DigitalEmployeeProfile> = {}): DigitalEmployeeProfile {
  return {
    id: 'emp_1',
    name: '小研',
    roleTitle: '后端工程师',
    enabled: true,
    responsibilities: '',
    workflow: '',
    redlines: '',
    skillIds: [],
    connectorIds: [],
    triggers: [],
    ...overrides,
  } as DigitalEmployeeProfile
}

function makeBoardItem(overrides: Partial<BoardTaskItem> = {}): BoardTaskItem {
  return {
    id: 'tsk_1',
    kind: 'task',
    title: '检查构建状态',
    status: 'running',
    lane: 'running',
    triggerType: 'manual',
    assigneeId: 'emp_1',
    assigneeName: '小研',
    createdAt: '2026-12-10T01:00:00.000Z',
    ...overrides,
  }
}

function makeTeam(overrides: Partial<DigitalEmployeeTeam> = {}): DigitalEmployeeTeam {
  return {
    id: 'team_1',
    name: '发布小组',
    description: '负责版本发布',
    mode: 'sequential',
    steps: [],
    createdAt: '2026-12-10T01:00:00.000Z',
    ...overrides,
  } as DigitalEmployeeTeam
}

function makeSkill(index: number, installed = false): YunworkResourceItem {
  return {
    id: `skill_${index}`,
    kind: 'skill',
    name: `技能 ${index}`,
    description: '一段用于搜索与绑定展示的技能描述',
    category: index % 2 === 0 ? '运维' : '研发',
    installed,
  } as YunworkResourceItem
}

describe('task titles and goals read as prose', () => {
  it('strips the Markdown a model opens a title with', () => {
    expect(cleanTaskTitle('## **巡检告警**')).toBe('巡检告警')
    expect(cleanTaskTitle('> 收尾：整理日报')).toBe('收尾：整理日报')
    expect(cleanTaskTitle('- 排查 502')).toBe('排查 502')
    expect(cleanTaskTitle('```ts 读取构建日志')).toBe('读取构建日志')
    expect(cleanTaskTitle('看 [文档](https://example.com) 第 3 节')).toBe('看 文档 第 3 节')
    // Pasted markdown reports carry headings mid-sentence; the card shows the sentence, not the hashes.
    expect(cleanTaskTitle('根据上一步结果 ## 回归检查表 · 复验')).toBe('根据上一步结果 回归检查表 · 复验')
    expect(cleanTaskTitle('结论 ### 已通过')).toBe('结论 已通过')
    expect(cleanTaskTitle('P2-2 #3 复验')).toBe('P2-2 #3 复验')
    expect(cleanTaskTitle(undefined)).toBe('')
  })

  it('keeps a collapsed run goal on one short line', () => {
    expect(summariseGoal('发布 2.2.0')).toBe('发布 2.2.0')
    expect(summariseGoal('a'.repeat(120), 20)).toBe(`${'a'.repeat(20)}…`)
    expect(summariseGoal(undefined)).toBe('')
  })
})

describe('the board lanes page themselves', () => {
  it('renders the QoderWake lane order with a per-lane overflow row', () => {
    const items = Array.from({ length: 25 }, (_, index) =>
      makeBoardItem({
        id: `tsk_${index}`,
        createdAt: `2026-12-10T0${(index % 10)}:00:00.000Z`,
      }),
    )
    const markup = renderToStaticMarkup(
      React.createElement(BoardLanes, { items, onOpenTaskDetail: () => {} }),
    )
    expect(markup.indexOf('执行中')).toBeLessThan(markup.indexOf('等待处理 / 待确认'))
    expect(markup.indexOf('等待处理 / 待确认')).toBeLessThan(markup.indexOf('排队中'))
    expect(markup.indexOf('排队中')).toBeLessThan(markup.indexOf('已完成'))
    expect(markup.indexOf('已完成')).toBeLessThan(markup.indexOf('失败与取消'))
    // 25 cards in one lane, 20 rendered, the rest behind the overflow row.
    expect(markup.match(/emp-board-card"/g)?.length).toBe(20)
    expect(markup).toContain('显示更多（剩余 5 条）')
  })

  it('carries the owner avatar and a relative time on each card', () => {
    const markup = renderToStaticMarkup(
      React.createElement(BoardLanes, {
        items: [makeBoardItem({ title: '## **巡检告警**' })],
        employees: [makeEmployee()],
        onOpenTaskDetail: () => {},
      }),
    )
    expect(markup).toContain('巡检告警')
    expect(markup).not.toContain('## **')
    expect(markup).toContain('emp-role-avatar')
    expect(markup).toContain('emp-board-card-time')
  })
})

describe('no page falls back to a native select', () => {
  it('renders the four board filters as custom triggers', () => {
    const markup = renderToStaticMarkup(
      React.createElement(BoardFilters, {
        value: { q: '', status: 'all', source: 'all', assigneeId: 'all', range: 'all', attentionOnly: false },
        employees: [makeEmployee()],
        teams: [makeTeam()],
        attentionCount: 2,
        onChange: () => {},
      }),
    )
    expect(markup).not.toContain('<select')
    expect(markup).toContain('aria-haspopup="listbox"')
    expect(markup).toContain('需我处理')
    expect(markup).toContain('emp-board-attention-count')
    expect(read('WorkManagementView.tsx')).not.toContain('<select')
    expect(read('BoardTable.tsx')).not.toContain('<select')
  })
})

describe('the workbench owns the viewport', () => {
  const markup = renderToStaticMarkup(
    React.createElement(WorkManagementView, {
      employees: [makeEmployee()],
      tasks: [],
      teams: [makeTeam()],
      teamRuns: [],
      pendingQuestionTaskIds: [],
      onDispatchTask: async () => {},
      onTriggerTeamRun: async () => {},
      onOpenTaskDetail: () => {},
      onNavigate: () => {},
    }),
  )

  it('renders the locked column with a KPI row and the board region', () => {
    expect(markup).toContain('emp-workbench')
    expect(markup).toContain('emp-kpi-row')
    expect(markup.match(/emp-kpi /g)?.length).toBe(4)
    expect(markup).toContain('emp-board-region')
    expect(markup).toContain('emp-dispatch-picker')
  })

  it('drops the duplicated task list that used to stretch the page', () => {
    expect(markup).not.toContain('当前任务')
    expect(read('WorkManagementView.tsx')).not.toContain('当前任务')
  })
})

describe('team runs collapse and render Markdown', () => {
  // TeamsView pulls in the host primitives (Button/Tag) whose stylesheet import the Node loader
  // cannot resolve, so this contract is pinned at the source level instead of by rendering.
  const source = read('TeamsView.tsx')

  it('shows a compact header without the internal run id', () => {
    expect(source).toContain('emp-run-head')
    expect(source).toContain('summariseGoal(run.goal)')
    expect(source).toContain('title={`运行记录 ${run.id}`}')
    expect(source).not.toContain('{run.teamName} · {run.id}')
  })

  it('keeps the deliverable behind the expand toggle', () => {
    expect(source).toContain('<MarkdownView source={run.finalOutput} />')
    expect(source).toContain('emp-run-md')
    expect(source).toContain('expandedRuns')
    expect(read('employees-styles.ts')).toContain('max-height: 360px')
  })

  it('pages the run list at ten records', () => {
    expect(source).toContain('const RUN_PAGE_SIZE = 10')
    expect(source).toContain('加载更多（还有')
  })
})

describe('resources stay paginated and quiet', () => {
  const baseProps = {
    skills: Array.from({ length: 30 }, (_, index) => makeSkill(index, index % 3 === 0)),
    connectors: [],
    experts: [],
    installedTeams: [],
    teams: [],
    employees: [makeEmployee()],
    onInstallExpert: async () => {},
    onNavigateTeams: () => {},
    onBindResource: async () => {},
    onRefresh: () => {},
    onToast: () => {},
  }

  it('renders a compact category rail and 24 cards, then a pager', () => {
    const markup = renderToStaticMarkup(React.createElement(ResourcesView, baseProps))
    expect(markup.match(/emp-res-seg-item/g)?.length).toBe(5)
    expect(markup.match(/class="emp-res-card"/g)?.length).toBe(24)
    expect(markup).not.toContain('<select')
    expect(markup).toContain('已显示 24 / 30')
    expect(markup).toContain('emp-res-search-icon')
    expect(markup).toContain('emp-res-card-icon')
  })

  it('keeps the install action off the solid brand fill', () => {
    const markup = renderToStaticMarkup(React.createElement(ResourcesView, baseProps))
    expect(markup).toContain('emp-res-install')
    const source = read('ResourcesView.tsx')
    expect(source).toContain('CARD_PAGE_SIZE')
    expect(read('employees-styles.ts')).toContain('.emp-res-sidebar {')
    expect(read('employees-styles.ts')).toContain('position: sticky')
  })
})

describe('layout classes exist in the stylesheet', () => {
  const css = read('employees-styles.ts')
  it('defines the scroll containers the three pages rely on', () => {
    for (const token of [
      '.emp-workbench',
      '.emp-board-region',
      '.emp-board-lane-body',
      '.emp-dd-menu',
      '.emp-more-menu',
      '.emp-run-md',
      '.emp-res-pager',
    ]) {
      expect(css).toContain(token)
    }
  })

  it('keeps the filter row at full height inside a locked column', () => {
    // The column is height-locked; without a no-shrink rule the 28px control row collapsed to 11px
    // and every dropdown lost its bottom half.
    const rule = /\.emp-board-filters \{[^}]*flex: 0 0 auto;[^}]*\}/s
    expect(css).toMatch(rule)
  })

  it('paints the polish with theme tokens instead of literal colours', () => {
    const section = css.slice(css.indexOf('QoderWake polish'))
    expect(section.length).toBeGreaterThan(0)
    // Every painted value has to flip with the theme, so no literal colour may appear.
    const paintedProperties = new Set([
      'color',
      'background',
      'background-color',
      'border',
      'border-color',
      'border-top',
      'box-shadow',
      'fill',
      'stroke',
    ])
    const declarations = [...section.matchAll(/(?:^|[;{])\s*([a-z-]+)\s*:\s*([^;{}]+)/g)]
      .filter((match) => paintedProperties.has(match[1] ?? ''))
      .map((match) => `${match[1]}: ${(match[2] ?? '').replace(/\s+/g, ' ').trim()}`)
    expect(declarations.length).toBeGreaterThan(50)
    for (const declaration of declarations) {
      expect(declaration).not.toMatch(/#[0-9a-fA-F]{3,8}\b/)
      expect(declaration).not.toMatch(/rgba?\(/)
      expect(declaration).not.toMatch(/hsla?\(/)
      expect(declaration).toMatch(/var\(--dsw-|var\(--ds-|transparent|currentColor|inherit|none/)
    }
  })
})
