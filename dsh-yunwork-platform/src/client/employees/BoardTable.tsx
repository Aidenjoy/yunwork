import React, { useState } from 'react'
import type { BoardTaskItem } from '../../shared.js'
import { BOARD_ATTENTION_META, TASK_STATUS_META, cleanTaskTitle, formatDisplayTime } from './helpers.js'
import { SelectMenu, type SelectMenuOption } from './SelectMenu.js'

interface BoardTableProps {
  readonly items: readonly BoardTaskItem[]
  readonly onOpenTaskDetail: (taskId: string) => void
  readonly onOpenTeamRun?: (teamId: string) => void
}

const PAGE_SIZES = [10, 20, 50] as const

const PAGE_SIZE_OPTIONS: readonly SelectMenuOption[] = PAGE_SIZES.map((size) => ({
  value: String(size),
  label: `${size} 条/页`,
}))

const SOURCE_LABELS: Readonly<Record<string, string>> = {
  manual: '手动派单',
  interval: '定时触发',
  cron: '定时触发',
  webhook: 'Webhook',
  im: 'IM 接入',
  team: '群组 SOP',
}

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
    <div className="emp-board-table-pane">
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
                  <td className="emp-board-table-title">{cleanTaskTitle(item.title)}</td>
                  <td>{item.assigneeName}</td>
                  <td>{SOURCE_LABELS[item.triggerType] ?? item.triggerType}</td>
                  <td>
                    {item.attention ? (
                      <span className={BOARD_ATTENTION_META[item.attention].pillClass}>
                        {BOARD_ATTENTION_META[item.attention].label}
                      </span>
                    ) : (
                      <span className="emp-pill">{statusLabel}</span>
                    )}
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
          <SelectMenu
            ariaLabel="每页条数"
            value={String(pageSize)}
            options={PAGE_SIZE_OPTIONS}
            onChange={(next) => {
              setPageSize(Number(next))
              setPage(1)
            }}
          />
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
