import React, { useEffect, useState } from 'react'
import type {
  DigitalEmployeeImChannel,
  DigitalEmployeeProfile,
  DigitalEmployeeTrigger,
} from '../../shared.js'
import { fetchImChannels, saveEmployee, type SaveEmployeeTriggerPayload } from './api.js'
import {
  type AutoTaskFrequency,
  buildScheduleToTrigger,
  buildWebhookUrl,
  formatTriggerHumanSummary,
  validateClientCronExpr,
} from './helpers.js'

interface AutoTaskModalProps {
  readonly employees: readonly DigitalEmployeeProfile[]
  readonly editing?: {
    readonly employee: DigitalEmployeeProfile
    readonly trigger: DigitalEmployeeTrigger
  }
  readonly onClose: () => void
  readonly onSaved: (message: string) => void
}

function inferInitialSchedule(trigger?: DigitalEmployeeTrigger): {
  mode: 'schedule' | 'webhook'
  frequency: AutoTaskFrequency
  timeHHmm: string
  intervalMinutes: number
  cronExpr: string
} {
  if (!trigger) {
    return { mode: 'schedule', frequency: 'daily', timeHHmm: '09:00', intervalMinutes: 30, cronExpr: '0 9 * * *' }
  }
  if (trigger.type === 'webhook') {
    return { mode: 'webhook', frequency: 'daily', timeHHmm: '09:00', intervalMinutes: 30, cronExpr: '0 9 * * *' }
  }
  if (trigger.type === 'interval') {
    return {
      mode: 'schedule',
      frequency: 'interval',
      timeHHmm: '09:00',
      intervalMinutes: trigger.intervalMinutes ?? 30,
      cronExpr: '0 9 * * *',
    }
  }
  const expr = (trigger.cronExpr ?? '0 9 * * *').trim()
  if (expr === '0 * * * *') {
    return { mode: 'schedule', frequency: 'hourly', timeHHmm: '09:00', intervalMinutes: 30, cronExpr: expr }
  }
  const parts = expr.split(/\s+/)
  if (parts.length === 5 && /^\d+$/.test(parts[0] ?? '') && /^\d+$/.test(parts[1] ?? '')) {
    const hh = String(Number(parts[1])).padStart(2, '0')
    const mm = String(Number(parts[0])).padStart(2, '0')
    const hhmm = `${hh}:${mm}`
    if (parts[2] === '*' && parts[3] === '*') {
      if (parts[4] === '*') return { mode: 'schedule', frequency: 'daily', timeHHmm: hhmm, intervalMinutes: 30, cronExpr: expr }
      if (parts[4] === '1-5') return { mode: 'schedule', frequency: 'weekdays', timeHHmm: hhmm, intervalMinutes: 30, cronExpr: expr }
      if (parts[4] === '1') return { mode: 'schedule', frequency: 'monday', timeHHmm: hhmm, intervalMinutes: 30, cronExpr: expr }
    }
  }
  return { mode: 'schedule', frequency: 'cron', timeHHmm: '09:00', intervalMinutes: 30, cronExpr: expr }
}

export function AutoTaskModal({ employees, editing, onClose, onSaved }: AutoTaskModalProps) {
  const init = inferInitialSchedule(editing?.trigger)
  const [name, setName] = useState(editing?.trigger.label ?? '')
  const [mode, setMode] = useState<'schedule' | 'webhook'>(init.mode)
  const [frequency, setFrequency] = useState<AutoTaskFrequency>(init.frequency)
  const [timeHHmm, setTimeHHmm] = useState(init.timeHHmm)
  const [intervalMinutes, setIntervalMinutes] = useState(init.intervalMinutes)
  const [cronExpr, setCronExpr] = useState(init.cronExpr)
  const [employeeId, setEmployeeId] = useState(editing?.employee.id ?? employees[0]?.id ?? '')
  const [promptTemplate, setPromptTemplate] = useState(editing?.trigger.promptTemplate ?? '')
  const [openStep, setOpenStep] = useState<1 | 2 | 3 | null>(1)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [createdWebhook, setCreatedWebhook] = useState<{
    triggerId: string
    token: string
    employeeId: string
  } | null>(null)
  const [copied, setCopied] = useState(false)
  const [imChannels, setImChannels] = useState<readonly DigitalEmployeeImChannel[]>([])
  const [deliveryKind, setDeliveryKind] = useState<'task' | 'im'>(editing?.trigger.delivery?.kind ?? 'task')
  const [deliveryChannelIds, setDeliveryChannelIds] = useState<readonly string[]>(
    editing?.trigger.delivery?.channelIds ?? [],
  )

  const selectedEmployee = employees.find((e) => e.id === employeeId)

  useEffect(() => {
    let alive = true
    void fetchImChannels()
      .then((res) => {
        if (alive) setImChannels(res.items)
      })
      .catch(() => {
        if (alive) setImChannels([])
      })
    return () => {
      alive = false
    }
  }, [])

  /** Local security mode forbids any outbound delivery, so the IM option is locked off. */
  const localModeOn = selectedEmployee?.security?.localSecurityMode === true
  const effectiveDeliveryKind: 'task' | 'im' = localModeOn ? 'task' : deliveryKind
  const enabledChannels = imChannels.filter((channel) => channel.enabled)

  const toggleDeliveryChannel = (channelId: string) => {
    setDeliveryChannelIds((prev) =>
      prev.includes(channelId) ? prev.filter((id) => id !== channelId) : [...prev, channelId],
    )
  }

  const deliverySummary =
    effectiveDeliveryKind === 'im'
      ? deliveryChannelIds.length > 0
        ? `投递到 ${deliveryChannelIds.length} 个 IM 频道`
        : '投递到 IM 频道（未选择）'
      : '仅在任务中查看'

  const triggerSummary =
    mode === 'webhook'
      ? 'Webhook 事件触发'
      : formatTriggerHumanSummary(
          buildScheduleToTrigger({ frequency, timeHHmm, intervalMinutes, cronExpr }),
        )

  const step1Done =
    mode === 'webhook' ||
    frequency !== 'cron' ||
    validateClientCronExpr(cronExpr)
  const step2Done = Boolean(employeeId && promptTemplate.trim())

  const handleSave = async () => {
    if (!name.trim()) {
      setError('请填写自动任务名称')
      return
    }
    if (!selectedEmployee) {
      setError('请选择执行数字员工')
      setOpenStep(2)
      return
    }
    if (!promptTemplate.trim()) {
      setError('请填写到点要执行的任务内容')
      setOpenStep(2)
      return
    }
    if (mode === 'schedule' && frequency === 'cron' && !validateClientCronExpr(cronExpr)) {
      setError('高级 Cron 表达式格式无效（例如 0 9 * * 1-5）')
      setOpenStep(1)
      return
    }
    if (effectiveDeliveryKind === 'im' && deliveryChannelIds.length === 0) {
      setError('请选择至少一个 IM 频道，或改为「仅在任务中查看」')
      setOpenStep(3)
      return
    }

    setError(null)
    setSaving(true)
    try {
      const schedulePart =
        mode === 'webhook'
          ? { type: 'webhook' as const }
          : buildScheduleToTrigger({ frequency, timeHHmm, intervalMinutes, cronExpr })

      const deliveryPart =
        effectiveDeliveryKind === 'im'
          ? { delivery: { kind: 'im' as const, channelIds: [...deliveryChannelIds] } }
          : { delivery: { kind: 'task' as const, channelIds: [] as string[] } }

      const newTrigger: SaveEmployeeTriggerPayload = {
        ...(editing?.trigger.id ? { id: editing.trigger.id } : {}),
        ...schedulePart,
        enabled: editing?.trigger.enabled ?? true,
        label: name.trim(),
        promptTemplate: promptTemplate.trim(),
        ...deliveryPart,
      }

      const existingTriggers: SaveEmployeeTriggerPayload[] = selectedEmployee.triggers.map((t) => ({
        id: t.id,
        type: t.type,
        enabled: t.enabled,
        label: t.label,
        promptTemplate: t.promptTemplate,
        intervalMinutes: t.intervalMinutes,
        cronExpr: t.cronExpr,
        ...(t.delivery ? { delivery: { kind: t.delivery.kind, channelIds: [...t.delivery.channelIds] } } : {}),
      }))

      const nextTriggers = editing?.trigger.id
        ? existingTriggers.map((t) => (t.id === editing.trigger.id ? newTrigger : t))
        : [...existingTriggers, newTrigger]

      const res = await saveEmployee({
        id: selectedEmployee.id,
        name: selectedEmployee.name,
        roleTitle: selectedEmployee.roleTitle,
        enabled: selectedEmployee.enabled,
        responsibilities: selectedEmployee.responsibilities,
        workflow: selectedEmployee.workflow,
        redlines: selectedEmployee.redlines,
        approvalPolicy: selectedEmployee.approvalPolicy,
        skillIds: [...selectedEmployee.skillIds],
        connectorIds: [...selectedEmployee.connectorIds],
        triggers: nextTriggers,
      })

      const tokenEntries = Object.entries(res.createdWebhookTokens ?? {})
      if (tokenEntries.length > 0) {
        const [trgId, token] = tokenEntries[0]!
        setCreatedWebhook({ triggerId: trgId, token, employeeId: selectedEmployee.id })
        return
      }
      onSaved(editing ? '自动任务已更新' : '自动任务已创建')
    } catch (err) {
      setError(err instanceof Error ? err.message : '保存失败')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="emp-modal-backdrop" onClick={onClose}>
      <div className="emp-modal" onClick={(e) => e.stopPropagation()}>
        <div className="emp-modal-header">
          <h3 className="emp-modal-title">{editing ? '编辑自动任务' : '新建自动任务'}</h3>
          <button type="button" className="emp-btn emp-btn-ghost emp-btn-sm" onClick={onClose}>
            关闭
          </button>
        </div>

        {createdWebhook ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div className="yunEmpNotice">
              Webhook 触发器已创建！以下明文 Token 仅展示一次，请立即复制保存。
            </div>
            <div className="emp-form-field">
              <label className="emp-form-label">Webhook 地址</label>
              <code className="yunEmpCode">
                {buildWebhookUrl(createdWebhook.employeeId, createdWebhook.triggerId)}
              </code>
            </div>
            <div className="emp-form-field">
              <label className="emp-form-label">Bearer Token</label>
              <code className="yunEmpCode">{createdWebhook.token}</code>
            </div>
            <div className="emp-modal-footer">
              <button
                type="button"
                className="emp-btn"
                onClick={() => {
                  void navigator.clipboard?.writeText(createdWebhook.token)
                  setCopied(true)
                }}
              >
                {copied ? '已复制 Token' : '复制 Token'}
              </button>
              <button
                type="button"
                className="emp-btn emp-btn-primary"
                onClick={() => onSaved('Webhook 自动任务已创建')}
              >
                完成
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="emp-form-field">
              <label className="emp-form-label">名称 *</label>
              <input
                className="emp-input"
                placeholder="例如：每日早报巡检"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>

            <div className="emp-accordion">
              {/* Step 1 */}
              <div className="emp-accordion-item">
                <button
                  type="button"
                  className="emp-accordion-head"
                  onClick={() => setOpenStep(openStep === 1 ? null : 1)}
                >
                  <span className="emp-accordion-title">
                    <span className={`emp-check-badge ${step1Done ? 'done' : ''}`}>1</span>
                    触发方式 *
                  </span>
                  <span className="emp-accordion-summary">{triggerSummary}</span>
                </button>
                {openStep === 1 && (
                  <div className="emp-accordion-body">
                    <div className="emp-seg">
                      <button
                        type="button"
                        className={`emp-seg-btn ${mode === 'schedule' ? 'active' : ''}`}
                        onClick={() => setMode('schedule')}
                      >
                        定时
                      </button>
                      <button
                        type="button"
                        className={`emp-seg-btn ${mode === 'webhook' ? 'active' : ''}`}
                        onClick={() => setMode('webhook')}
                      >
                        Webhook 事件
                      </button>
                    </div>

                    {mode === 'schedule' ? (
                      <div className="yunEmpTwoCol">
                        <div className="emp-form-field">
                          <label className="emp-form-label">重复频率</label>
                          <select
                            className="emp-select"
                            value={frequency}
                            onChange={(e) => setFrequency(e.target.value as AutoTaskFrequency)}
                          >
                            <option value="daily">每天</option>
                            <option value="weekdays">工作日（周一至五）</option>
                            <option value="monday">每周一</option>
                            <option value="hourly">每小时</option>
                            <option value="interval">每 N 分钟</option>
                            <option value="cron">高级 Cron</option>
                          </select>
                        </div>

                        {(frequency === 'daily' ||
                          frequency === 'weekdays' ||
                          frequency === 'monday') && (
                          <div className="emp-form-field">
                            <label className="emp-form-label">触发时间</label>
                            <input
                              type="time"
                              className="emp-input"
                              value={timeHHmm}
                              onChange={(e) => setTimeHHmm(e.target.value)}
                            />
                          </div>
                        )}

                        {frequency === 'interval' && (
                          <div className="emp-form-field">
                            <label className="emp-form-label">间隔分钟数</label>
                            <input
                              type="number"
                              min={1}
                              max={1440}
                              className="emp-input"
                              value={intervalMinutes}
                              onChange={(e) => setIntervalMinutes(Number(e.target.value) || 30)}
                            />
                          </div>
                        )}

                        {frequency === 'cron' && (
                          <div className="emp-form-field">
                            <label className="emp-form-label">Cron 表达式</label>
                            <input
                              className="emp-input"
                              placeholder="0 9 * * 1-5"
                              value={cronExpr}
                              onChange={(e) => setCronExpr(e.target.value)}
                            />
                          </div>
                        )}
                      </div>
                    ) : (
                      <div style={{ fontSize: 12, color: 'var(--dsw-alias-label-secondary)' }}>
                        保存后将生成专属 Webhook 地址与一次性明文 Token，外部系统可通过 POST 请求触发该任务。
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Step 2 */}
              <div className="emp-accordion-item">
                <button
                  type="button"
                  className="emp-accordion-head"
                  onClick={() => setOpenStep(openStep === 2 ? null : 2)}
                >
                  <span className="emp-accordion-title">
                    <span className={`emp-check-badge ${step2Done ? 'done' : ''}`}>2</span>
                    任务执行 *
                  </span>
                  <span className="emp-accordion-summary">
                    {selectedEmployee?.name ?? '未选择员工'}
                  </span>
                </button>
                {openStep === 2 && (
                  <div className="emp-accordion-body">
                    <div className="emp-form-field">
                      <label className="emp-form-label">执行数字员工 *</label>
                      <select
                        className="emp-select"
                        value={employeeId}
                        disabled={Boolean(editing)}
                        onChange={(e) => setEmployeeId(e.target.value)}
                      >
                        {employees.map((emp) => (
                          <option key={emp.id} value={emp.id}>
                            {emp.name}（{emp.roleTitle}）
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="emp-form-field">
                      <label className="emp-form-label">到点要做什么 *</label>
                      <textarea
                        className="emp-textarea"
                        rows={4}
                        placeholder="描述自动触发时希望员工执行的具体任务指令…"
                        value={promptTemplate}
                        onChange={(e) => setPromptTemplate(e.target.value)}
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Step 3 */}
              <div className="emp-accordion-item">
                <button
                  type="button"
                  className="emp-accordion-head"
                  onClick={() => setOpenStep(openStep === 3 ? null : 3)}
                >
                  <span className="emp-accordion-title">
                    <span className={`emp-check-badge ${effectiveDeliveryKind === 'im' ? 'done' : ''}`}>3</span>
                    结果交付
                  </span>
                  <span className="emp-accordion-summary">{deliverySummary}</span>
                </button>
                {openStep === 3 && (
                  <div className="emp-accordion-body">
                    <div className="emp-seg">
                      <button
                        type="button"
                        className={`emp-seg-btn ${effectiveDeliveryKind === 'task' ? 'active' : ''}`}
                        onClick={() => setDeliveryKind('task')}
                      >
                        仅在任务中查看
                      </button>
                      <button
                        type="button"
                        className={`emp-seg-btn ${effectiveDeliveryKind === 'im' ? 'active' : ''}`}
                        disabled={localModeOn}
                        onClick={() => setDeliveryKind('im')}
                      >
                        投递到 IM 频道
                      </button>
                    </div>

                    {localModeOn && (
                      <div className="yunEmpNotice">
                        该数字员工已开启「本地安全模式」，任务结果不会外发到任何 Webhook 或 IM 频道，投递选项已锁定为「仅在任务中查看」。
                      </div>
                    )}

                    {effectiveDeliveryKind === 'task' ? (
                      <div style={{ fontSize: 12, color: 'var(--dsw-alias-label-secondary)', lineHeight: 1.7 }}>
                        自动任务执行完成后，产出内容与状态会进入「工作台」任务看板及对应员工的工作区；若触发记忆沉淀，也会自动生成记忆提案供你审核。
                      </div>
                    ) : enabledChannels.length === 0 ? (
                      <div className="emp-empty">
                        还没有可用的 IM 频道。请先到「工作中心 · IM 接入」新建频道并配置出站 Webhook。
                      </div>
                    ) : (
                      <div className="emp-list">
                        {enabledChannels.map((channel) => {
                          const checked = deliveryChannelIds.includes(channel.id)
                          return (
                            <button
                              key={channel.id}
                              type="button"
                              className={`emp-sec-bind-row ${checked ? 'checked' : ''}`}
                              onClick={() => toggleDeliveryChannel(channel.id)}
                            >
                              <span className={`emp-check-badge ${checked ? 'done' : ''}`}>{checked ? '✓' : ''}</span>
                              <span className="emp-sec-tool-main">
                                <span className="emp-sec-tool-name">{channel.name}</span>
                                <span className="emp-sec-tool-desc">
                                  {channel.outboundWebhookUrl
                                    ? `${channel.platform ?? 'im'} · ${channel.outboundWebhookUrl}`
                                    : '未配置出站 Webhook，投递会失败'}
                                </span>
                              </span>
                            </button>
                          )
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>

            {error && <div className="emp-error-box">{error}</div>}

            <div className="emp-modal-footer">
              <button type="button" className="emp-btn" onClick={onClose}>
                取消
              </button>
              <button
                type="button"
                className="emp-btn emp-btn-primary"
                disabled={saving}
                onClick={() => void handleSave()}
              >
                {saving ? '保存中...' : '保存'}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
