import React, { useState } from 'react'
import type { BoardLaneId, BoardTaskItem } from '../../shared.js'
import { formatDisplayTime } from './helpers.js'

const LANE_ORDER_KEY = 'yunwork:board:lane-order'

const DEFAULT_LANES: readonly BoardLaneId[] = [
  'pending',
  'running',
  'done',
  'waiting',
  'failed_cancelled',
]

const LANE_META: Readonly<Record<BoardLaneId, { readonly label: string; readonly dotClass: string }>> = {
  pending: { label: '待处理', dotClass: 'warn' },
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

interface BoardLanesProps {
  readonly items: readonly BoardTaskItem[]
  readonly onOpenTaskDetail: (taskId: string) => void
  readonly onOpenTeamRun?: (teamId: string) => void
}

export function BoardLanes({ items, onOpenTaskDetail, onOpenTeamRun }: BoardLanesProps) {
  const [laneOrder, setLaneOrder] = useState<readonly BoardLaneId[]>(loadLaneOrder)
  const [draggingLane, setDraggingLane] = useState<BoardLaneId | null>(null)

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
        const laneItems = items.filter((item) => item.lane === laneId)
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
                laneItems.map((item) => (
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
                    <div className="emp-board-card-title">{item.title}</div>
                    <div className="emp-board-card-meta">
                      <span>{item.assigneeName}</span>
                      <span title={new Date(item.createdAt).toLocaleString()}>
                        {formatDisplayTime(item.createdAt)}
                      </span>
                    </div>
                  </button>
                ))
              )}
            </div>
          </div>
        )
      })}
    </div>
  )
}
