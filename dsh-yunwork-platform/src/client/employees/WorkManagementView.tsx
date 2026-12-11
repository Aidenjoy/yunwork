import React, { useMemo, useState } from 'react'
import type {
  DigitalEmployeeProfile,
  DigitalEmployeeTaskRun,
  DigitalEmployeeTeam,
  DigitalEmployeeTeamRun,
} from '../../shared.js'
import { BoardFilters, type BoardFiltersState } from './BoardFilters.js'
import { BoardLanes } from './BoardLanes.js'
import { BoardTable } from './BoardTable.js'
import { SelectMenu, type SelectMenuOption } from './SelectMenu.js'
import { inferRoleKey } from './RoleAvatar.js'
import { buildBoardItems, countBoardAttention, filterBoardItems } from './helpers.js'

interface WorkManagementViewProps {
  readonly employees: readonly DigitalEmployeeProfile[]
  readonly tasks: readonly DigitalEmployeeTaskRun[]
  readonly teams: readonly DigitalEmployeeTeam[]
  readonly teamRuns: readonly DigitalEmployeeTeamRun[]
  /** Tasks that stopped to ask a question; they carry the "待补充" badge on the board. */
  readonly pendingQuestionTaskIds: readonly string[]
  readonly onDispatchTask: (employeeId: string, prompt: string) => Promise<void>
  readonly onTriggerTeamRun?: (teamId: string, goal: string) => Promise<void>
  readonly onOpenTaskDetail?: (taskId: string) => void
  readonly onNavigate: (tab: 'market' | 'directory' | 'work-center' | 'teams') => void
}

interface KpiDef {
  readonly id: string
  readonly label: string
  readonly status: string
  readonly dotClass: string
}

const KPI_DEFS: readonly KpiDef[] = [
  { id: 'all', label: '全部任务', status: 'all', dotClass: 'idle' },
  { id: 'pending', label: '待处理', status: 'pending', dotClass: 'warn' },
  { id: 'running', label: '执行中', status: 'running', dotClass: 'running' },
  { id: 'done', label: '已完成', status: 'done', dotClass: 'success' },
]

function SendIcon() {
  return (
    <svg
      width="13"
      height="13"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M14 2 6.6 9.4M14 2l-4.6 12-2.8-4.6L2 6.6 14 2Z" />
    </svg>
  )
}

export function WorkManagementView({
  employees,
  tasks,
  teams,
  teamRuns,
  pendingQuestionTaskIds,
  onDispatchTask,
  onTriggerTeamRun,
  onOpenTaskDetail,
  onNavigate,
}: WorkManagementViewProps) {
  const activeEmployees = employees.filter((e) => e.enabled)
  const [selectedEmployeeId, setSelectedEmployeeId] = useState<string>(
    activeEmployees[0]?.id ?? employees[0]?.id ?? '',
  )
  const [dispatchMode, setDispatchMode] = useState<'employee' | 'team'>('employee')
  const [selectedTeamId, setSelectedTeamId] = useState<string>(teams[0]?.id ?? '')
  const [boardView, setBoardView] = useState<'lanes' | 'table'>(() => {
    if (typeof localStorage === 'undefined') return 'lanes'
    return localStorage.getItem('yunwork:board:view') === 'table' ? 'table' : 'lanes'
  })
  const [boardFilters, setBoardFilters] = useState<BoardFiltersState>({
    q: '',
    status: 'all',
    source: 'all',
    assigneeId: 'all',
    range: 'all',
    attentionOnly: false,
  })
  const [prompt, setPrompt] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const effectiveEmployeeId =
    employees.some((e) => e.id === selectedEmployeeId)
      ? selectedEmployeeId
      : (activeEmployees[0]?.id ?? employees[0]?.id ?? '')

  const effectiveTeamId = teams.some((t) => t.id === selectedTeamId)
    ? selectedTeamId
    : (teams[0]?.id ?? '')

  const employeeOptions: readonly SelectMenuOption[] = employees.map((employee) => ({
    value: employee.id,
    label: `${employee.name}${employee.enabled ? '' : '（已停用）'}`,
    hint: employee.roleTitle,
    avatarRoleKey: inferRoleKey(employee),
    avatarName: employee.name,
  }))

  const teamOptions: readonly SelectMenuOption[] = teams.length
    ? teams.map((team) => ({ value: team.id, label: team.name, hint: `${team.steps.length} 个步骤` }))
    : [{ value: '', label: '暂无群组' }]

  const handleDispatch = async () => {
    const trimmed = prompt.trim()
    if (!trimmed || !effectiveEmployeeId || submitting) return
    setSubmitting(true)
    try {
      await onDispatchTask(effectiveEmployeeId, trimmed)
      setPrompt('')
    } finally {
      setSubmitting(false)
    }
  }

  const boardStats = useMemo(() => {
    const allItems = buildBoardItems(tasks, teamRuns, pendingQuestionTaskIds)
    return {
      allItems,
      filtered: filterBoardItems(allItems, boardFilters),
      attentionCount: countBoardAttention(allItems),
      byStatus: {
        all: allItems.length,
        pending: allItems.filter((item) => item.lane === 'pending').length,
        running: allItems.filter((item) => item.lane === 'running').length,
        done: allItems.filter((item) => item.lane === 'done').length,
      } as Record<string, number>,
    }
  }, [tasks, teamRuns, pendingQuestionTaskIds, boardFilters])

  const selectKpi = (status: string) => {
    setBoardFilters((prev) => ({ ...prev, status: prev.status === status ? 'all' : status }))
  }

  return (
    <div className="emp-container emp-workbench">
      <div className="emp-hero emp-hero-compact">
        <div>
          <h1 className="emp-hero-title">工作台</h1>
          <p className="emp-hero-sub">随时向数字员工派发任务，集中处理待确认事项与实时执行动态。</p>
        </div>
      </div>

      <div className="emp-dispatch-card">
        {employees.length === 0 ? (
          <div className="emp-dispatch-empty">
            <span>还没有数字员工，先去招聘市场一键上岗一位吧。</span>
            <button type="button" className="emp-btn emp-btn-primary emp-btn-sm" onClick={() => onNavigate('market')}>
              前往招聘市场
            </button>
          </div>
        ) : (
          <>
            <textarea
              className="emp-dispatch-textarea"
              placeholder="输入任务指令，例如：帮我巡检今天的服务告警并汇总成简报…（Ctrl/Cmd + Enter 发送）"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              onKeyDown={(e) => {
                if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                  e.preventDefault()
                  void handleDispatch()
                }
              }}
            />
            <div className="emp-dispatch-footer">
              <div className="emp-dispatch-controls">
                <div className="emp-seg-switch" role="group" aria-label="派单模式">
                  <button
                    type="button"
                    className={`emp-seg-switch-btn ${dispatchMode === 'employee' ? 'active' : ''}`}
                    onClick={() => setDispatchMode('employee')}
                  >
                    员工
                  </button>
                  <button
                    type="button"
                    className={`emp-seg-switch-btn ${dispatchMode === 'team' ? 'active' : ''}`}
                    onClick={() => setDispatchMode('team')}
                  >
                    群组
                  </button>
                </div>
                {dispatchMode === 'employee' ? (
                  <SelectMenu
                    ariaLabel="选择执行员工"
                    className="emp-dispatch-picker"
                    size="md"
                    value={effectiveEmployeeId}
                    options={employeeOptions}
                    onChange={setSelectedEmployeeId}
                  />
                ) : (
                  <SelectMenu
                    ariaLabel="选择执行群组"
                    className="emp-dispatch-picker"
                    size="md"
                    value={effectiveTeamId}
                    options={teamOptions}
                    onChange={setSelectedTeamId}
                  />
                )}
              </div>
              <button
                type="button"
                className="emp-btn emp-btn-primary emp-send-btn"
                disabled={
                  !prompt.trim() ||
                  submitting ||
                  (dispatchMode === 'employee' ? !effectiveEmployeeId : !effectiveTeamId)
                }
                onClick={async () => {
                  if (dispatchMode === 'team' && onTriggerTeamRun) {
                    if (!effectiveTeamId || !prompt.trim()) return
                    setSubmitting(true)
                    try {
                      await onTriggerTeamRun(effectiveTeamId, prompt.trim())
                      setPrompt('')
                    } finally {
                      setSubmitting(false)
                    }
                  } else {
                    await handleDispatch()
                  }
                }}
              >
                <SendIcon />
                {submitting ? '派发中…' : dispatchMode === 'team' ? '发起群组任务' : '立即派发'}
              </button>
            </div>
          </>
        )}
      </div>

      <div className="emp-kpi-row">
        {KPI_DEFS.map((kpi) => {
          const active = boardFilters.status === kpi.status
          return (
            <button
              key={kpi.id}
              type="button"
              className={`emp-kpi ${active ? 'active' : ''}`}
              aria-pressed={active}
              onClick={() => selectKpi(kpi.status)}
            >
              <span className={`emp-status-dot ${kpi.dotClass}`} />
              <span className="emp-kpi-label">{kpi.label}</span>
              <span className="emp-kpi-val">{boardStats.byStatus[kpi.id] ?? 0}</span>
            </button>
          )
        })}
      </div>

      <div className="emp-board-head">
        <div className="emp-board-head-title">
          <h2 className="emp-section-title">任务看板</h2>
          <span className="emp-board-head-hint">
            {boardStats.filtered.length === boardStats.allItems.length
              ? `共 ${boardStats.allItems.length} 条`
              : `筛选后 ${boardStats.filtered.length} / ${boardStats.allItems.length} 条`}
          </span>
        </div>
        <div className="emp-seg-switch" role="group" aria-label="看板视图切换">
          <button
            type="button"
            className={`emp-seg-switch-btn ${boardView === 'lanes' ? 'active' : ''}`}
            onClick={() => {
              setBoardView('lanes')
              try {
                localStorage.setItem('yunwork:board:view', 'lanes')
              } catch {
                // ignore storage errors
              }
            }}
          >
            5 泳道看板
          </button>
          <button
            type="button"
            className={`emp-seg-switch-btn ${boardView === 'table' ? 'active' : ''}`}
            onClick={() => {
              setBoardView('table')
              try {
                localStorage.setItem('yunwork:board:view', 'table')
              } catch {
                // ignore storage errors
              }
            }}
          >
            列表表格
          </button>
        </div>
      </div>

      <BoardFilters
        value={boardFilters}
        employees={employees}
        teams={teams}
        attentionCount={boardStats.attentionCount}
        onChange={setBoardFilters}
      />

      <div className="emp-board-region">
        {boardView === 'lanes' ? (
          <BoardLanes
            items={boardStats.filtered}
            employees={employees}
            onOpenTaskDetail={(tid) => onOpenTaskDetail?.(tid)}
            onOpenTeamRun={() => onNavigate('teams')}
          />
        ) : (
          <BoardTable
            items={boardStats.filtered}
            onOpenTaskDetail={(tid) => onOpenTaskDetail?.(tid)}
            onOpenTeamRun={() => onNavigate('teams')}
          />
        )}
      </div>
    </div>
  )
}
