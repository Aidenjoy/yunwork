import React, { useState } from 'react'
import type { BoardTaskItem } from '../../shared.js'
import { TASK_STATUS_META, formatDisplayTime } from './helpers.js'

interface BoardTableProps {
  readonly items: readonly BoardTaskItem[]
  readonly onOpenTaskDetail: (taskId: string) => void
  readonly onOpenTeamRun?: (teamId: string) => void
}

const PAGE_SIZES = [10, 20, 50] as const

export function BoardTable({ items, onOpenTaskDetail, onOpenTeamRun }: BoardTableProps) {
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState<number>(10)

  const totalPages = Math.max(1, Math.ceil(items.length / pageSize))
  const safePage = Math.min(page, totalPages)
  const slice = items.slice((safePage - 1) * pageSize, safePage * pageSize)

  if (items.length === 0) {
    return <div className="emp-empty">当前筛选条件下暂无任务记录。</div>
  }

  return (
    <div>
      <div className="emp-board-table-wrap">
        <table className="emp-board-table">
          <thead>
            <tr>
              <th>任务内容</th>
              <th>执行人</th>
              <th>来源</th>
              <th>状态</th>
              <th>创建时间</th>
            </tr>
          </thead>
          <tbody>
            {slice.map((item) => {
              const statusLabel =
                item.kind === 'task'
                  ? TASK_STATUS_META[item.status as keyof typeof TASK_STATUS_META]?.label ?? item.status
                  : item.status
              return (
                <tr
                  key={item.id}
                  className="emp-board-table-row"
                  onClick={() => {
                    if (item.kind === 'task') {
                      onOpenTaskDetail(item.id)
                    } else if (onOpenTeamRun) {
                      onOpenTeamRun(item.assigneeId)
                    }
                  }}
                >
                  <td className="emp-board-table-title">{item.title}</td>
                  <td>{item.assigneeName}</td>
                  <td>{item.triggerType === 'team' ? '群组 SOP' : item.triggerType}</td>
                  <td>
                    <span className="emp-pill">{statusLabel}</span>
                  </td>
                  <td title={new Date(item.createdAt).toLocaleString()}>
                    {formatDisplayTime(item.createdAt)}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      <div className="emp-board-pagination">
        <div className="emp-board-page-info">
          共 {items.length} 条 · 第 {safePage} / {totalPages} 页
        </div>
        <div className="emp-row-actions">
          <select
            className="emp-select emp-board-select"
            value={pageSize}
            onChange={(e) => {
              setPageSize(Number(e.target.value))
              setPage(1)
            }}
            aria-label="每页条数"
          >
            {PAGE_SIZES.map((sz) => (
              <option key={sz} value={sz}>
                {sz} 条/页
              </option>
            ))}
          </select>
          <button
            type="button"
            className="emp-btn emp-btn-sm"
            disabled={safePage <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
          >
            上一页
          </button>
          <button
            type="button"
            className="emp-btn emp-btn-sm"
            disabled={safePage >= totalPages}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
          >
            下一页
          </button>
        </div>
      </div>
    </div>
  )
}
