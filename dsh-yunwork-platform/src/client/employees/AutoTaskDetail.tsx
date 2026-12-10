import React, { useEffect, useState } from 'react'
import {
  YUNWORK_WEBHOOK_PREFIX,
  type DigitalEmployeeProfile,
  type DigitalEmployeeTaskRun,
  type DigitalEmployeeTrigger,
} from '../../shared.js'
import { fetchTriggerRuns, saveEmployee } from './api.js'
import { TASK_STATUS_META, formatDisplayTime } from './helpers.js'
import { useCopyFeedback } from './useCopyFeedback.js'

interface AutoTaskDetailProps {
  readonly employee: DigitalEmployeeProfile
  readonly trigger: DigitalEmployeeTrigger
  readonly onBack: () => void
  readonly onToggleEnabled: () => Promise<void>
  readonly onRunNow: () => Promise<void>
  readonly onEdit: () => void
  readonly onDelete: () => void
  readonly onOpenTaskDetail: (taskId: string) => void
}

export function AutoTaskDetail({
  employee,
  trigger,
  onBack,
  onToggleEnabled,
  onRunNow,
  onEdit,
  onDelete,
  onOpenTaskDetail,
}: AutoTaskDetailProps) {
  const [runs, setRuns] = useState<readonly DigitalEmployeeTaskRun[]>([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [rotating, setRotating] = useState(false)
  const [rotatedToken, setRotatedToken] = useState<string | null>(null)
  const { copiedKey, copy } = useCopyFeedback()

  const loadRuns = async (append = false, offset = 0) => {
    setLoading(true)
    try {
      const res = await fetchTriggerRuns(trigger.id, 20, offset)
      setTotal(res.total)
      setRuns((prev) => (append ? [...prev, ...res.items] : res.items))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void loadRuns(false, 0)
  }, [trigger.id])

  const origin = typeof window !== 'undefined' ? window.location.origin : ''
  const httpBase = /^https?:\/\//i.test(origin) ? origin : 'http://127.0.0.1:<port>'
  const webhookUrl = `${httpBase}${YUNWORK_WEBHOOK_PREFIX}/${trigger.id}`
  const curlCmd = `curl -X POST "${webhookUrl}" -H "Authorization: Bearer ${rotatedToken || '<YOUR_TOKEN>'}" -H "Content-Type: application/json" -d '{"prompt":"立即执行"}'`

  const handleRotateToken = async () => {
    setRotating(true)
    try {
      const nextTriggers = employee.triggers.map((t) =>
        t.id === trigger.id ? { ...t, rotateWebhookToken: true } : t,
      )
      const res = await saveEmployee({ ...employee, triggers: nextTriggers })
      const issued = res.createdWebhookTokens?.[trigger.id]
      if (issued) setRotatedToken(issued)
    } finally {
      setRotating(false)
    }
  }

  return (
    <div className="emp-container">
      <div className="emp-page-header">
        <div>
          <button type="button" className="emp-btn emp-btn-ghost emp-btn-sm" onClick={onBack} style={{ marginBottom: 6 }}>
            ← 返回自主工作
          </button>
          <h1 className="emp-page-title">{trigger.label}</h1>
          <p className="emp-page-sub">
            执行对象：{employee.name} · 类型：{trigger.type} · 已运行 {trigger.runCount ?? 0} 次
          </p>
        </div>
        <div className="emp-row-actions">
          <button type="button" className="emp-btn emp-btn-sm" onClick={() => void onToggleEnabled()}>
            {trigger.enabled ? '停用' : '启用'}
          </button>
          <button
            type="button"
            className="emp-btn emp-btn-primary emp-btn-sm"
            onClick={async () => {
              await onRunNow()
              await loadRuns(false, 0)
            }}
          >
            立即运行
          </button>
          <button type="button" className="emp-btn emp-btn-sm" onClick={onEdit}>
            编辑
          </button>
          <button type="button" className="emp-btn emp-btn-danger emp-btn-sm" onClick={onDelete}>
            删除
          </button>
        </div>
      </div>

      <div className="emp-detail-section">
        <h3 className="emp-detail-section-title">触发条件与交付方式</h3>
        <div className="emp-detail-kv-grid">
          <div className="emp-card-subtle">
            <div className="emp-drawer-mode-label">触发规则</div>
            <div className="emp-drawer-mode-val">
              {trigger.type === 'cron'
                ? `Cron: ${trigger.cronExpr}`
                : trigger.type === 'interval'
                  ? `每 ${trigger.intervalMinutes} 分钟`
                  : trigger.type === 'webhook'
                    ? 'Webhook HTTP 触发'
                    : trigger.type}
            </div>
          </div>
          <div className="emp-card-subtle">
            <div className="emp-drawer-mode-label">下次运行</div>
            <div className="emp-drawer-mode-val" title={trigger.nextRunAt ? new Date(trigger.nextRunAt).toLocaleString() : undefined}>
              {trigger.nextRunAt ? formatDisplayTime(trigger.nextRunAt) : '-'}
            </div>
          </div>
          <div className="emp-card-subtle">
            <div className="emp-drawer-mode-label">结果交付</div>
            <div className="emp-drawer-mode-val">
              {trigger.delivery?.kind === 'im' ? '推送到 IM 渠道' : '仅保留在任务看板'}
            </div>
          </div>
        </div>
      </div>

      {trigger.type === 'webhook' && (
        <div className="emp-detail-section">
          <h3 className="emp-detail-section-title">Webhook / API 调用示例</h3>
          <div className="emp-card-subtle">
            <div style={{ fontSize: 12, marginBottom: 6 }}>
              端点：<code>{webhookUrl}</code>
              {trigger.webhookTokenPreview && (
                <span style={{ marginLeft: 10 }}>密钥预览：{trigger.webhookTokenPreview}</span>
              )}
            </div>
            <pre className="emp-code-block">{curlCmd}</pre>
            <div className="emp-row-actions" style={{ marginTop: 8 }}>
              <button
                type="button"
                className="emp-btn emp-btn-sm"
                onClick={() => void copy('curl', curlCmd)}
              >
                {copiedKey === 'curl' ? '已复制 curl' : '复制 curl 命令'}
              </button>
              <button
                type="button"
                className="emp-btn emp-btn-sm"
                disabled={rotating}
                onClick={() => void handleRotateToken()}
              >
                {rotating ? '生成中…' : '重新生成密钥'}
              </button>
            </div>
            {rotatedToken && (
              <div className="emp-card-subtle" style={{ marginTop: 8, fontSize: 12 }}>
                <div>新密钥（只显示一次，请立即复制）：<code>{rotatedToken}</code></div>
                <button
                  type="button"
                  className="emp-btn emp-btn-sm"
                  style={{ marginTop: 6 }}
                  onClick={() => void copy('token', rotatedToken)}
                >
                  {copiedKey === 'token' ? '已复制密钥' : '复制密钥'}
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      <div className="emp-detail-section">
        <h3 className="emp-detail-section-title">执行历史 ({total})</h3>
        {loading && runs.length === 0 ? (
          <div className="emp-empty">正在加载执行历史…</div>
        ) : runs.length === 0 ? (
          <div className="emp-empty">暂无执行历史。</div>
        ) : (
          <>
            <div className="emp-board-table-wrap">
              <table className="emp-board-table">
                <thead>
                  <tr>
                    <th>状态</th>
                    <th>指令摘要</th>
                    <th>时间</th>
                    <th>操作</th>
                  </tr>
                </thead>
                <tbody>
                  {runs.map((r) => (
                    <tr key={r.id}>
                      <td>
                        <span className="emp-pill">{TASK_STATUS_META[r.status].label}</span>
                      </td>
                      <td className="emp-board-table-title">{r.prompt}</td>
                      <td title={new Date(r.createdAt).toLocaleString()}>{formatDisplayTime(r.createdAt)}</td>
                      <td>
                        <button
                          type="button"
                          className="emp-btn emp-btn-ghost emp-btn-sm"
                          onClick={() => onOpenTaskDetail(r.id)}
                        >
                          查看任务
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {runs.length < total && (
              <div style={{ textAlign: 'center', marginTop: 12 }}>
                <button
                  type="button"
                  className="emp-btn emp-btn-sm"
                  disabled={loading}
                  onClick={() => void loadRuns(true, runs.length)}
                >
                  {loading ? '加载中…' : `加载更多（${runs.length} / ${total}）`}
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  )
}
