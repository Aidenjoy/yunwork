import React from 'react'
import type { DigitalEmployeeProfile, DigitalEmployeeTeam } from '../../shared.js'
import { inferRoleKey } from './RoleAvatar.js'
import { SelectMenu, type SelectMenuOption } from './SelectMenu.js'
import type { BoardFilterState } from './helpers.js'

export type BoardFiltersState = BoardFilterState

interface BoardFiltersProps {
  readonly value: BoardFiltersState
  readonly employees: readonly DigitalEmployeeProfile[]
  readonly teams: readonly DigitalEmployeeTeam[]
  /** Cards currently waiting on a person; the chip only shows when there are any. */
  readonly attentionCount: number
  readonly onChange: (next: BoardFiltersState) => void
}

const STATUS_OPTIONS: readonly SelectMenuOption[] = [
  { value: 'all', label: '全部状态' },
  { value: 'running', label: '执行中' },
  { value: 'pending', label: '等待处理 / 待确认' },
  { value: 'waiting', label: '排队中' },
  { value: 'done', label: '已完成' },
  { value: 'failed_cancelled', label: '失败与取消' },
]

const SOURCE_OPTIONS: readonly SelectMenuOption[] = [
  { value: 'all', label: '全部来源' },
  { value: 'manual', label: '手动派单' },
  { value: 'schedule', label: '定时触发' },
  { value: 'webhook', label: 'Webhook' },
  { value: 'im', label: 'IM 接入' },
  { value: 'team', label: '群组 SOP' },
]

const RANGE_OPTIONS: readonly SelectMenuOption[] = [
  { value: '7d', label: '近 7 天' },
  { value: '30d', label: '近 30 天' },
  { value: '90d', label: '近 90 天' },
  { value: 'all', label: '全部时间' },
]

export function BoardFilters({ value, employees, teams, attentionCount, onChange }: BoardFiltersProps) {
  const assigneeOptions: readonly SelectMenuOption[] = [
    { value: 'all', label: '全部执行人' },
    ...employees.map((employee) => ({
      value: employee.id,
      label: employee.name,
      hint: employee.roleTitle,
      avatarRoleKey: inferRoleKey(employee),
      avatarName: employee.name,
    })),
    ...teams.map((team) => ({ value: team.id, label: `群组：${team.name}` })),
  ]

  return (
    <div className="emp-board-filters">
      <input
        className="emp-input emp-board-search"
        placeholder="搜索任务标题、执行人或摘要…"
        value={value.q}
        onChange={(e) => onChange({ ...value, q: e.target.value })}
      />
      <button
        type="button"
        className={`emp-board-attention-chip ${value.attentionOnly ? 'active' : ''}`}
        aria-pressed={value.attentionOnly}
        title="只看等待你审批、补充信息或确认的任务"
        onClick={() => onChange({ ...value, attentionOnly: !value.attentionOnly })}
      >
        需我处理
        {attentionCount > 0 && <span className="emp-board-attention-count">{attentionCount}</span>}
      </button>
      <SelectMenu
        ariaLabel="状态筛选"
        className="emp-board-dd"
        value={value.status}
        options={STATUS_OPTIONS}
        onChange={(status) => onChange({ ...value, status })}
      />
      <SelectMenu
        ariaLabel="来源筛选"
        className="emp-board-dd"
        value={value.source}
        options={SOURCE_OPTIONS}
        onChange={(source) => onChange({ ...value, source })}
      />
      <SelectMenu
        ariaLabel="执行人筛选"
        className="emp-board-dd"
        value={value.assigneeId}
        options={assigneeOptions}
        onChange={(assigneeId) => onChange({ ...value, assigneeId })}
      />
      <SelectMenu
        ariaLabel="时间周期"
        className="emp-board-dd"
        value={value.range}
        options={RANGE_OPTIONS}
        onChange={(range) => onChange({ ...value, range: range as BoardFiltersState['range'] })}
      />
    </div>
  )
}
