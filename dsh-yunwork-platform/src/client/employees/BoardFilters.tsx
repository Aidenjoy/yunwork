import React from 'react'
import type { DigitalEmployeeProfile, DigitalEmployeeTeam } from '../../shared.js'

export interface BoardFiltersState {
  readonly q: string
  readonly status: string
  readonly source: string
  readonly assigneeId: string
  readonly range: '7d' | '30d' | '90d' | 'all'
}

interface BoardFiltersProps {
  readonly value: BoardFiltersState
  readonly employees: readonly DigitalEmployeeProfile[]
  readonly teams: readonly DigitalEmployeeTeam[]
  readonly onChange: (next: BoardFiltersState) => void
}

export function BoardFilters({ value, employees, teams, onChange }: BoardFiltersProps) {
  return (
    <div className="emp-board-filters">
      <input
        className="emp-input emp-board-search"
        placeholder="搜索任务标题、执行人或摘要…"
        value={value.q}
        onChange={(e) => onChange({ ...value, q: e.target.value })}
      />
      <select
        className="emp-select emp-board-select"
        value={value.status}
        onChange={(e) => onChange({ ...value, status: e.target.value })}
        aria-label="状态筛选"
      >
        <option value="all">全部状态</option>
        <option value="pending">待处理</option>
        <option value="running">执行中</option>
        <option value="done">已完成</option>
        <option value="waiting">排队中</option>
        <option value="failed_cancelled">失败与取消</option>
      </select>
      <select
        className="emp-select emp-board-select"
        value={value.source}
        onChange={(e) => onChange({ ...value, source: e.target.value })}
        aria-label="来源筛选"
      >
        <option value="all">全部来源</option>
        <option value="manual">手动派单</option>
        <option value="schedule">定时触发</option>
        <option value="webhook">Webhook</option>
        <option value="im">IM 接入</option>
        <option value="team">群组 SOP</option>
      </select>
      <select
        className="emp-select emp-board-select"
        value={value.assigneeId}
        onChange={(e) => onChange({ ...value, assigneeId: e.target.value })}
        aria-label="执行人筛选"
      >
        <option value="all">全部执行人</option>
        {employees.map((e) => (
          <option key={e.id} value={e.id}>
            {e.name}
          </option>
        ))}
        {teams.map((t) => (
          <option key={t.id} value={t.id}>
            群组：{t.name}
          </option>
        ))}
      </select>
      <select
        className="emp-select emp-board-select"
        value={value.range}
        onChange={(e) => onChange({ ...value, range: e.target.value as BoardFiltersState['range'] })}
        aria-label="时间周期"
      >
        <option value="7d">近 7 天</option>
        <option value="30d">近 30 天</option>
        <option value="90d">近 90 天</option>
        <option value="all">全部时间</option>
      </select>
    </div>
  )
}
