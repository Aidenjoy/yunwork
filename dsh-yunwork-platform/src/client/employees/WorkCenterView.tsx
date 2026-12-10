import React, { useState } from 'react'
import type {
  DigitalEmployeeImChannel,
  DigitalEmployeeProfile,
  DigitalEmployeeTeam,
  DigitalEmployeeTrigger,
  ImInboundEventRecord,
} from '../../shared.js'
import { saveEmployee, type SaveEmployeeTriggerPayload } from './api.js'
import { AutoTaskModal } from './AutoTaskModal.js'
import { ConfirmModal } from './ConfirmModal.js'
import { ImChannelsView } from './ImChannelsView.js'
import { buildWebhookUrl, formatDisplayTime, formatTriggerHumanSummary } from './helpers.js'

type WorkCenterTab = 'triggers' | 'im'

interface WorkCenterViewProps {
  readonly employees: readonly DigitalEmployeeProfile[]
  readonly teams: readonly DigitalEmployeeTeam[]
  readonly imChannels: readonly DigitalEmployeeImChannel[]
  readonly imEvents: readonly ImInboundEventRecord[]
  readonly onDispatchTask: (employeeId: string, prompt: string, triggerId?: string) => Promise<void>
  readonly onRefreshIm: () => Promise<void>
  readonly onOpenAutoTaskDetail?: (employeeId: string, triggerId: string) => void
  readonly onToast: (message: string, kind?: 'info' | 'success' | 'error') => void
}

function toTriggerPayloadList(
  triggers: readonly DigitalEmployeeTrigger[],
): SaveEmployeeTriggerPayload[] {
  return triggers.map((t) => ({
    id: t.id,
    type: t.type,
    enabled: t.enabled,
    label: t.label,
    promptTemplate: t.promptTemplate,
    intervalMinutes: t.intervalMinutes,
    cronExpr: t.cronExpr,
  }))
}

export function WorkCenterView({
  employees,
  teams,
  imChannels,
  imEvents,
  onDispatchTask,
  onRefreshIm,
  onOpenAutoTaskDetail,
  onToast,
}: WorkCenterViewProps) {
  const [tab, setTab] = useState<WorkCenterTab>('triggers')
  const [searchQuery, setSearchQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState<'all' | 'enabled' | 'disabled'>('all')
  const [typeFilter, setTypeFilter] = useState<'all' | 'cron' | 'interval' | 'webhook'>('all')
  const [showCreateModal, setShowCreateModal] = useState(false)
  const [editingTask, setEditingTask] = useState<{
    employee: DigitalEmployeeProfile
    trigger: DigitalEmployeeTrigger
  } | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<{
    employee: DigitalEmployeeProfile
    trigger: DigitalEmployeeTrigger
  } | null>(null)

  const allTriggers = employees.flatMap((emp) =>
    emp.triggers.map((trg) => ({
      employee: emp,
      trigger: trg,
    })),
  )

  const handleToggleTrigger = async (
    employee: DigitalEmployeeProfile,
    trigger: DigitalEmployeeTrigger,
  ) => {
    const nextTriggers = toTriggerPayloadList(employee.triggers).map((t) =>
      t.id === trigger.id ? { ...t, enabled: !t.enabled } : t,
    )
    await saveEmployee({
      id: employee.id,
      name: employee.name,
      roleTitle: employee.roleTitle,
      enabled: employee.enabled,
      responsibilities: employee.responsibilities,
      workflow: employee.workflow,
      redlines: employee.redlines,
      approvalPolicy: employee.approvalPolicy,
      skillIds: [...employee.skillIds],
      connectorIds: [...employee.connectorIds],
      triggers: nextTriggers,
    })
    onToast(trigger.enabled ? '已停用自动任务' : '已启用自动任务', 'success')
    await onRefreshIm()
  }

  const handleDeleteTrigger = async () => {
    if (!deleteTarget) return
    const { employee, trigger } = deleteTarget
    const nextTriggers = toTriggerPayloadList(employee.triggers).filter(
      (t) => t.id !== trigger.id,
    )
    await saveEmployee({
      id: employee.id,
      name: employee.name,
      roleTitle: employee.roleTitle,
      enabled: employee.enabled,
      responsibilities: employee.responsibilities,
      workflow: employee.workflow,
      redlines: employee.redlines,
      approvalPolicy: employee.approvalPolicy,
      skillIds: [...employee.skillIds],
      connectorIds: [...employee.connectorIds],
      triggers: nextTriggers,
    })
    setDeleteTarget(null)
    onToast('自动任务已删除', 'info')
    await onRefreshIm()
  }

  return (
    <div className="emp-container">
      <div className="emp-page-header">
        <div>
          <h1 className="emp-page-title">自主工作</h1>
          <p className="emp-page-sub">
            让数字员工按定时、事件或 IM 自动开工
          </p>
        </div>
        <button
          type="button"
          className="emp-btn emp-btn-primary"
          disabled={employees.length === 0}
          onClick={() => setShowCreateModal(true)}
        >
          + 新建自动任务
        </button>
      </div>

      <div className="emp-tabs">
        <button
          type="button"
          className={`emp-tab ${tab === 'triggers' ? 'active' : ''}`}
          onClick={() => setTab('triggers')}
        >
          自动任务 ({allTriggers.length})
        </button>
        <button
          type="button"
          className={`emp-tab ${tab === 'im' ? 'active' : ''}`}
          onClick={() => setTab('im')}
        >
          IM 渠道接入 ({imChannels.length})
        </button>
      </div>

      {tab === 'triggers' ? (
        allTriggers.length === 0 ? (
          <div className="emp-empty">
            <div>还没有自动任务，点击右上角「+ 新建自动任务」为数字员工配置定时或 Webhook 触发。</div>
          </div>
        ) : (
          <div className="emp-list">
            {allTriggers.map(({ employee, trigger }) => (
              <div key={`${employee.id}-${trigger.id}`} className="emp-row-card">
                <div className="emp-row-top">
                  <div
                    style={{ minWidth: 0, cursor: onOpenAutoTaskDetail ? 'pointer' : undefined }}
                    onClick={() => onOpenAutoTaskDetail?.(employee.id, trigger.id)}
                  >
                    <div style={{ fontWeight: 500 }}>
                      {trigger.label || formatTriggerHumanSummary(trigger)}
                    </div>
                    <div className="emp-row-meta">
                      <span className={trigger.enabled ? 'emp-pill emp-pill-success' : 'emp-pill'}>
                        {trigger.enabled ? '已启用' : '已停用'}
                      </span>
                      <span>{formatTriggerHumanSummary(trigger)}</span>
                      <span>执行员工：{employee.name}</span>
                      {trigger.nextRunAt && (
                        <span>下次运行：{formatDisplayTime(trigger.nextRunAt)}</span>
                      )}
                      {trigger.type === 'webhook' && (
                        <span>Webhook：{buildWebhookUrl(employee.id, trigger.id)}</span>
                      )}
                    </div>
                  </div>
                  <div className="emp-row-actions">
                    <button
                      type="button"
                      className="emp-btn emp-btn-sm"
                      onClick={() => void handleToggleTrigger(employee, trigger)}
                    >
                      {trigger.enabled ? '停用' : '启用'}
                    </button>
                    <button
                      type="button"
                      className="emp-btn emp-btn-sm"
                      onClick={() =>
                        void onDispatchTask(
                          employee.id,
                          trigger.promptTemplate || `手动试跑：${trigger.label || trigger.id}`,
                          trigger.id,
                        )
                      }
                    >
                      立即试跑
                    </button>
                    <button
                      type="button"
                      className="emp-btn emp-btn-sm"
                      onClick={() => setEditingTask({ employee, trigger })}
                    >
                      编辑
                    </button>
                    <button
                      type="button"
                      className="emp-btn emp-btn-danger emp-btn-sm"
                      onClick={() => setDeleteTarget({ employee, trigger })}
                    >
                      删除
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )
      ) : (
        <ImChannelsView
          employees={employees}
          teams={teams}
          channels={imChannels}
          events={imEvents}
          onRefresh={onRefreshIm}
          onNotice={(msg) => onToast(msg, 'info')}
        />
      )}

      {(showCreateModal || editingTask) && (
        <AutoTaskModal
          employees={employees}
          editing={editingTask ?? undefined}
          onClose={() => {
            setShowCreateModal(false)
            setEditingTask(null)
          }}
          onSaved={(msg) => {
            setShowCreateModal(false)
            setEditingTask(null)
            onToast(msg, 'success')
            void onRefreshIm()
          }}
        />
      )}

      {deleteTarget && (
        <ConfirmModal
          title="删除自动任务"
          message={`确定要删除「${deleteTarget.trigger.label || deleteTarget.trigger.id}」吗？`}
          confirmLabel="确认删除"
          onCancel={() => setDeleteTarget(null)}
          onConfirm={() => void handleDeleteTrigger()}
        />
      )}
    </div>
  )
}
