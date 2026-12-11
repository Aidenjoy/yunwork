import React, { useMemo, useState } from 'react'
import type { BoardLaneId, BoardTaskItem, DigitalEmployeeProfile } from '../../shared.js'
import { BOARD_ATTENTION_META, cleanTaskTitle, formatDisplayTime } from './helpers.js'
import { RoleAvatar, inferRoleKey } from './RoleAvatar.js'

/**
 * The stored order is a convenience, not a contract: bumping the key retires an arrangement saved
 * under an older lane set (or an older label mapping) so the QoderWake default lands once.
 */
const LANE_ORDER_KEY = 'yunwork:board:lane-order:v2'

/**
 * QoderWake order: live work first, then the cards a person has to move, then the quiet lanes.
 * The order is still drag-adjustable; this is the default and the fallback for a stored order
 * that no longer matches the lane set.
 */
const DEFAULT_LANES: readonly BoardLaneId[] = [
  'running',
  'pending',
  'waiting',
  'done',
  'failed_cancelled',
]

/** Cards rendered before a lane asks whether to show the rest. */
const LANE_PAGE_SIZE = 20

const LANE_META: Readonly<Record<BoardLaneId, { readonly label: string; readonly dotClass: string }>> = {
  pending: { label: '等待处理 / 待确认', dotClass: 'warn' },
  running: { label: '执行中', dotClass: 'running' },
  done: { label: '已完成', dotClass: 'success' },
  waiting: { label: '排队中', dotClass: 'idle' },
  failed_cancelled: { label: '失败与取消', dotClass: 'error' },
}

function loadLaneOrder(): readonly BoardLaneId[] {
  if (typeof localStorage === 'undefined') return DEFAULT_LANES
  try {
    const raw = localStorage.getItem(LANE_ORDER_KEY)
    if (!raw) return DEFAULT_LANES
    const parsed = JSON.parse(raw) as unknown
    if (Array.isArray(parsed) && parsed.length === DEFAULT_LANES.length) {
      const valid = parsed.every((id) => DEFAULT_LANES.includes(id as BoardLaneId))
      if (valid) return parsed as BoardLaneId[]
    }
  } catch {
    // ignore storage errors
  }
  return DEFAULT_LANES
}

/** Newest first inside a lane: the card the owner just started should not sink below old ones. */
function newestFirst(items: readonly BoardTaskItem[]): BoardTaskItem[] {
  return [...items].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
}

interface BoardLanesProps {
  readonly items: readonly BoardTaskItem[]
  readonly employees?: readonly DigitalEmployeeProfile[]
  readonly onOpenTaskDetail: (taskId: string) => void
  readonly onOpenTeamRun?: (teamId: string) => void
}

export function BoardLanes({ items, employees, onOpenTaskDetail, onOpenTeamRun }: BoardLanesProps) {
  const [laneOrder, setLaneOrder] = useState<readonly BoardLaneId[]>(loadLaneOrder)
  const [draggingLane, setDraggingLane] = useState<BoardLaneId | null>(null)
  const [visibleByLane, setVisibleByLane] = useState<Record<string, number>>({})

  const roleKeyOf = useMemo(() => {
    const byId = new Map((employees ?? []).map((employee) => [employee.id, employee]))
    return (assigneeId: string) => {
      const employee = byId.get(assigneeId)
      return employee ? inferRoleKey(employee) : 'ai'
    }
  }, [employees])

  const handleLaneDrop = (targetLane: BoardLaneId) => {
    if (!draggingLane || draggingLane === targetLane) {
      setDraggingLane(null)
      return
    }
    const next = laneOrder.filter((id) => id !== draggingLane)
    const targetIdx = next.indexOf(targetLane)
    next.splice(targetIdx, 0, draggingLane)
    setLaneOrder(next)
    setDraggingLane(null)
    try {
      localStorage.setItem(LANE_ORDER_KEY, JSON.stringify(next))
    } catch {
      // ignore
    }
  }

  return (
    <div className="emp-board-lanes">
      {laneOrder.map((laneId) => {
        const meta = LANE_META[laneId]
        const laneItems = newestFirst(items.filter((item) => item.lane === laneId))
        const visibleCount = visibleByLane[laneId] ?? LANE_PAGE_SIZE
        const shown = laneItems.slice(0, visibleCount)
        const remaining = laneItems.length - shown.length
        return (
          <div
            key={laneId}
            className={`emp-board-lane ${draggingLane === laneId ? 'dragging' : ''}`}
            onPointerUp={() => handleLaneDrop(laneId)}
          >
            <div
              className="emp-board-lane-head"
              onPointerDown={() => setDraggingLane(laneId)}
              title="按住拖拽调整泳道顺序"
            >
              <div className="emp-board-lane-title">
                <span className={`emp-status-dot ${meta.dotClass}`} />
                <span>{meta.label}</span>
              </div>
              <span className="emp-board-lane-count">{laneItems.length}</span>
            </div>
            <div className="emp-board-lane-body">
              {laneItems.length === 0 ? (
                <div className="emp-board-lane-empty">暂无任务</div>
              ) : (
                shown.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className="emp-board-card"
                    onClick={() => {
                      if (item.kind === 'task') {
                        onOpenTaskDetail(item.id)
                      } else if (onOpenTeamRun) {
                        onOpenTeamRun(item.assigneeId)
                      }
                    }}
                  >
                    <div className="emp-board-card-title">{cleanTaskTitle(item.title)}</div>
                    {item.attention && (
                      <div className="emp-board-card-badges">
                        <span className={BOARD_ATTENTION_META[item.attention].pillClass}>
                          {BOARD_ATTENTION_META[item.attention].label}
                        </span>
                      </div>
                    )}
                    <div className="emp-board-card-meta">
                      <span className="emp-board-card-role">
                        <RoleAvatar roleKey={roleKeyOf(item.assigneeId)} name={item.assigneeName} size="sm" />
                        <span className="emp-board-card-assignee">{item.assigneeName}</span>
                      </span>
                      <span
                        className="emp-board-card-time"
                        title={new Date(item.createdAt).toLocaleString()}
                      >
                        {formatDisplayTime(item.createdAt)}
                      </span>
                    </div>
                  </button>
                ))
              )}
              {remaining > 0 && (
                <button
                  type="button"
                  className="emp-lane-more"
                  onClick={() =>
                    setVisibleByLane((prev) => ({
                      ...prev,
                      [laneId]: (prev[laneId] ?? LANE_PAGE_SIZE) + LANE_PAGE_SIZE,
                    }))
                  }
                >
                  显示更多（剩余 {remaining} 条）
                </button>
              )}
            </div>
          </div>
        )
      })}
    </div>
  )
}
