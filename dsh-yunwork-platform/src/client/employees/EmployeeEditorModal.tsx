import { useState } from 'react'
import { Button, IconCloseOutlineRegular, Tag } from '@deepseek-ai/dsh-client-ui-primitives'
import type {
  DigitalEmployeeApprovalPolicy,
  DigitalEmployeeProfile,
  DigitalEmployeeTriggerType,
  EmployeeDraftResult,
  YunworkConnectorState,
  YunworkResourceItem,
} from '../../shared.js'
import {
  saveEmployee,
  triggerTask,
  type SaveEmployeeTriggerPayload,
} from './api.js'
import { DirectoryBrowser } from './DirectoryBrowser.js'
import {
  APPROVAL_POLICY_LABELS,
  buildWebhookUrl,
  formatDraftSourceLabel,
  validateClientCronExpr,
} from './helpers.js'

interface EmployeeEditorModalProps {
  readonly initialEmployee?: DigitalEmployeeProfile
  readonly initialDraft?: EmployeeDraftResult
  readonly skills: readonly YunworkResourceItem[]
  readonly connectors: readonly YunworkConnectorState[]
  readonly onClose: () => void
  readonly onSaved: () => void
  readonly onTriggered: (message: string) => void
}

interface EditableTrigger {
  readonly id?: string
  readonly type: DigitalEmployeeTriggerType
  readonly enabled: boolean
  readonly label: string
  readonly promptTemplate: string
  readonly intervalMinutes?: number
  readonly cronExpr?: string
  readonly webhookTokenPreview?: string
}

export function EmployeeEditorModal({
  initialEmployee,
  initialDraft,
  skills,
  connectors,
  onClose,
  onSaved,
  onTriggered,
}: EmployeeEditorModalProps) {
  const draft = initialDraft?.draft
  const [name, setName] = useState(initialEmployee?.name ?? draft?.name ?? '')
  const [roleTitle, setRoleTitle] = useState(initialEmployee?.roleTitle ?? draft?.roleTitle ?? '')
  const [enabled, setEnabled] = useState(initialEmployee?.enabled ?? true)
  const [cwd, setCwd] = useState(initialEmployee?.cwd ?? '')
  const [showDirBrowser, setShowDirBrowser] = useState(false)
  const [approvalPolicy, setApprovalPolicy] = useState<DigitalEmployeeApprovalPolicy>(
    initialEmployee?.approvalPolicy ?? draft?.approvalPolicy ?? 'ask_high_risk',
  )
  const [responsibilities, setResponsibilities] = useState(
    initialEmployee?.responsibilities ?? draft?.responsibilities ?? '',
  )
  const [workflow, setWorkflow] = useState(initialEmployee?.workflow ?? draft?.workflow ?? '')
  const [redlines, setRedlines] = useState(initialEmployee?.redlines ?? draft?.redlines ?? '')
  const [skillIds, setSkillIds] = useState<string[]>([
    ...(initialEmployee?.skillIds ?? draft?.skillIds ?? []),
  ])
  const [connectorIds, setConnectorIds] = useState<string[]>([
    ...(initialEmployee?.connectorIds ?? draft?.connectorIds ?? []),
  ])
  const [triggers, setTriggers] = useState<EditableTrigger[]>(
    initialEmployee
      ? initialEmployee.triggers.map((t) => ({
          id: t.id,
          type: t.type,
          enabled: t.enabled,
          label: t.label,
          promptTemplate: t.promptTemplate,
          intervalMinutes: t.intervalMinutes,
          cronExpr: t.cronExpr,
          webhookTokenPreview: t.webhookTokenPreview,
        }))
      : draft?.suggestedTrigger
        ? [
            {
              type: draft.suggestedTrigger.type,
              enabled: true,
              label: draft.suggestedTrigger.label,
              promptTemplate: draft.suggestedTrigger.promptTemplate,
              intervalMinutes: draft.suggestedTrigger.intervalMinutes,
              cronExpr: draft.suggestedTrigger.cronExpr,
            },
          ]
        : [],
  )

  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [createdTokens, setCreatedTokens] = useState<Record<string, string>>({})
  const [copiedTokenId, setCopiedTokenId] = useState<string | null>(null)
  const [savedEmployeeId, setSavedEmployeeId] = useState<string | undefined>(initialEmployee?.id)

  const origin = typeof window !== 'undefined' ? window.location.origin : 'http://127.0.0.1:3000'

  const invalidCronTrigger = triggers.find(
    (t) => t.type === 'cron' && !validateClientCronExpr(t.cronExpr ?? ''),
  )

  const toggleSelection = (list: string[], setList: (next: string[]) => void, id: string) => {
    setList(list.includes(id) ? list.filter((item) => item !== id) : [...list, id])
  }

  const addTrigger = (type: DigitalEmployeeTriggerType) => {
    setTriggers((prev) => [
      ...prev,
      {
        type,
        enabled: true,
        label:
          type === 'interval'
            ? '定时轮询'
            : type === 'cron'
              ? 'Cron 定时'
              : '外部 Webhook',
        promptTemplate: '',
        ...(type === 'interval' ? { intervalMinutes: 30 } : {}),
        ...(type === 'cron' ? { cronExpr: '0 9 * * 1-5' } : {}),
      },
    ])
  }

  const updateTrigger = (index: number, patch: Partial<EditableTrigger>) => {
    setTriggers((prev) => prev.map((t, i) => (i === index ? { ...t, ...patch } : t)))
  }

  const removeTrigger = (index: number) => {
    setTriggers((prev) => prev.filter((_, i) => i !== index))
  }

  const handleSave = async () => {
    if (!name.trim() || !roleTitle.trim()) {
      setError('请填写员工姓名与岗位名称')
      return
    }
    setSaving(true)
    setError(null)
    try {
      const payloadTriggers: SaveEmployeeTriggerPayload[] = triggers.map((t) => ({
        ...(t.id ? { id: t.id } : {}),
        type: t.type,
        enabled: t.enabled,
        label: t.label.trim() || '未命名触发器',
        promptTemplate: t.promptTemplate,
        ...(t.type === 'interval' ? { intervalMinutes: Math.max(1, t.intervalMinutes ?? 30) } : {}),
        ...(t.type === 'cron' ? { cronExpr: t.cronExpr?.trim() || '0 9 * * 1-5' } : {}),
      }))
      const res = await saveEmployee({
        ...(savedEmployeeId ? { id: savedEmployeeId } : {}),
        name: name.trim(),
        roleTitle: roleTitle.trim(),
        enabled,
        cwd: cwd.trim() || undefined,
        approvalPolicy,
        responsibilities,
        workflow,
        redlines,
        skillIds,
        connectorIds,
        triggers: payloadTriggers,
      })
      setSavedEmployeeId(res.employee.id)
      setTriggers(
        res.employee.triggers.map((t) => ({
          id: t.id,
          type: t.type,
          enabled: t.enabled,
          label: t.label,
          promptTemplate: t.promptTemplate,
          intervalMinutes: t.intervalMinutes,
          cronExpr: t.cronExpr,
          webhookTokenPreview: t.webhookTokenPreview,
        })),
      )
      setCreatedTokens({ ...res.createdWebhookTokens })
      onSaved()
      if (Object.keys(res.createdWebhookTokens).length === 0) {
        onClose()
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setSaving(false)
    }
  }

  const handleCopy = (text: string, tokenId?: string) => {
    if (typeof navigator !== 'undefined') {
      void navigator.clipboard?.writeText(text).then(() => {
        if (tokenId) {
          setCopiedTokenId(tokenId)
          setTimeout(() => setCopiedTokenId((cur) => (cur === tokenId ? null : cur)), 2000)
        }
      }).catch(() => {})
    }
  }

  const handleSimulateTrigger = async (triggerId: string) => {
    if (!savedEmployeeId) return
    try {
      const res = await triggerTask({ employeeId: savedEmployeeId, triggerId })
      onTriggered(`已触发试跑任务 ${res.task.id}`)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  return (
    <div className="yunEmpOverlay" role="dialog" aria-modal="true">
      <div className="yunEmpModal">
        <div className="yunEmpModalHead">
          <h2>{initialEmployee ? `编辑数字员工：${initialEmployee.name}` : '新建数字员工'}</h2>
          <Button size="sm" variant="ghost" onClick={onClose}>
            <IconCloseOutlineRegular size={16} />
          </Button>
        </div>

        <div className="yunEmpModalBody">
          {initialDraft ? (
            <div className="yunEmpNotice" style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <Tag>{formatDraftSourceLabel(initialDraft.source)}</Tag>
              <span>已根据描述预填档案草案，可按需微调后保存入职。</span>
              {initialDraft.warning ? <span>（{initialDraft.warning}）</span> : null}
            </div>
          ) : null}
          {error ? <div className="yunEmpNotice">{error}</div> : null}

          {Object.keys(createdTokens).length > 0 ? (
            <div className="yunEmpApprovalBox">
              <strong>新生成的 Webhook 明文 Token（仅展示一次，关闭后不可再查看）</strong>
              {Object.entries(createdTokens).map(([trgId, token]) => (
                <div key={trgId} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                    <code className="yunEmpCode" style={{ flex: 1 }}>
                      {token}
                    </code>
                    <Button size="sm" onClick={() => handleCopy(token, trgId)}>
                      {copiedTokenId === trgId ? '已复制' : '复制 Token'}
                    </Button>
                  </div>
                  <code className="yunEmpCode">
                    {`curl -X POST "${buildWebhookUrl(origin, trgId)}" -H "Authorization: Bearer ${token}" -H "Content-Type: application/json" -d '{"event":"ping"}'`}
                  </code>
                </div>
              ))}
              <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                <Button size="sm" onClick={onClose}>
                  我已保存，关闭窗口
                </Button>
              </div>
            </div>
          ) : null}

          <div className="yunEmpTwoCol">
            <div className="yunEmpField">
              <label>员工姓名 *</label>
              <input
                className="yunEmpInput"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="例如：小研"
              />
            </div>
            <div className="yunEmpField">
              <label>岗位名称 *</label>
              <input
                className="yunEmpInput"
                value={roleTitle}
                onChange={(e) => setRoleTitle(e.target.value)}
                placeholder="例如：研发工程师"
              />
            </div>
            <div className="yunEmpField">
              <label>审批策略</label>
              <select
                className="yunEmpSelect"
                value={approvalPolicy}
                onChange={(e) => setApprovalPolicy(e.target.value as DigitalEmployeeApprovalPolicy)}
              >
                {Object.entries(APPROVAL_POLICY_LABELS).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
            <div className="yunEmpField">
              <label>工作目录（可选 cwd）</label>
              {/* The same picker as the composer: a typed absolute path was the
                  one field here nobody could get right by hand. It opens as a
                  centred dialog rather than a popover, because an upward panel
                  would be clipped by this form's own scroll container. */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <input
                  className="yunEmpInput"
                  value={cwd}
                  readOnly
                  placeholder="留空则使用默认工作区"
                  title={cwd}
                  onClick={() => setShowDirBrowser(true)}
                />
                <button
                  type="button"
                  className="emp-btn emp-btn-sm"
                  onClick={() => setShowDirBrowser(true)}
                >
                  📁 选择目录
                </button>
              </div>
              {cwd.trim() !== '' && (
                <button
                  type="button"
                  className="emp-btn emp-btn-ghost emp-btn-sm"
                  style={{ alignSelf: 'flex-start' }}
                  onClick={() => setCwd('')}
                >
                  清空（使用默认工作区）
                </button>
              )}
              <DirectoryBrowser
                open={showDirBrowser}
                {...(cwd.trim() === '' ? {} : { initialPath: cwd.trim() })}
                title="选择工作目录"
                variant="dialog"
                onPick={(path) => setCwd(path)}
                onClose={() => setShowDirBrowser(false)}
              />
            </div>
          </div>

          <label className="yunEmpCheckItem" style={{ alignSelf: 'flex-start' }}>
            <input
              type="checkbox"
              checked={enabled}
              onChange={(e) => setEnabled(e.target.checked)}
            />
            <span>启用该数字员工（停用后不响应定时与 Webhook 触发）</span>
          </label>

          <div className="yunEmpField">
            <label>核心职责</label>
            <textarea
              className="yunEmpTextarea"
              value={responsibilities}
              onChange={(e) => setResponsibilities(e.target.value)}
              placeholder="描述该员工负责的核心任务与交付标准..."
            />
          </div>

          <div className="yunEmpField">
            <label>标准工作流</label>
            <textarea
              className="yunEmpTextarea"
              value={workflow}
              onChange={(e) => setWorkflow(e.target.value)}
              placeholder="1. 检查上下文 2. 执行任务 3. 输出汇报..."
            />
          </div>

          <div className="yunEmpField">
            <label>红线约束</label>
            <textarea
              className="yunEmpTextarea"
              value={redlines}
              onChange={(e) => setRedlines(e.target.value)}
              placeholder="禁止执行的操作或必须人工审批的边界..."
            />
          </div>

          <div className="yunEmpField">
            <label>绑定已安装技能（{skillIds.length}）</label>
            {skills.length === 0 ? (
              <div style={{ fontSize: 12, color: 'var(--dsw-alias-label-secondary)' }}>
                暂无已安装技能，可前往「专家·技能·连接器」安装。
              </div>
            ) : (
              <div className="yunEmpCheckList">
                {skills.map((skill) => (
                  <label key={skill.id} className="yunEmpCheckItem">
                    <input
                      type="checkbox"
                      checked={skillIds.includes(skill.id)}
                      onChange={() => toggleSelection(skillIds, setSkillIds, skill.id)}
                    />
                    <span>{skill.name}</span>
                  </label>
                ))}
              </div>
            )}
          </div>

          <div className="yunEmpField">
            <label>关联连接器（按当前授权状态可用）（{connectorIds.length}）</label>
            {connectors.length === 0 ? (
              <div style={{ fontSize: 12, color: 'var(--dsw-alias-label-secondary)' }}>
                暂无可用连接器。
              </div>
            ) : (
              <div className="yunEmpCheckList">
                {connectors.map((conn) => (
                  <label key={conn.id} className="yunEmpCheckItem">
                    <input
                      type="checkbox"
                      checked={connectorIds.includes(conn.id)}
                      onChange={() => toggleSelection(connectorIds, setConnectorIds, conn.id)}
                    />
                    <span>{conn.name}</span>
                    <Tag>{conn.status === 'connected' ? '已授权' : '未连接'}</Tag>
                  </label>
                ))}
              </div>
            )}
          </div>

          <div className="yunEmpField">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <label>触发器配置（{triggers.length}）</label>
              <div style={{ display: 'flex', gap: 6 }}>
                <Button size="sm" onClick={() => addTrigger('interval')}>
                  + 间隔
                </Button>
                <Button size="sm" onClick={() => addTrigger('cron')}>
                  + Cron
                </Button>
                <Button size="sm" onClick={() => addTrigger('webhook')}>
                  + Webhook
                </Button>
              </div>
            </div>

            <div className="yunEmpNotice">
              桌面端默认关闭「浏览器访问」，外部工具 POST 调用 Webhook 前需在设置中开启该选项；未开启时可使用下方「立即试跑」进行本地模拟调试。
            </div>

            {triggers.map((trg, idx) => (
              <div key={trg.id ?? `new-${idx}`} className="yunEmpTriggerCard">
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'center' }}>
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                    <Tag>{trg.type}</Tag>
                    <input
                      className="yunEmpInput"
                      value={trg.label}
                      onChange={(e) => updateTrigger(idx, { label: e.target.value })}
                      placeholder="触发器名称"
                    />
                  </div>
                  <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                    <label style={{ fontSize: 12, display: 'inline-flex', gap: 4, alignItems: 'center' }}>
                      <input
                        type="checkbox"
                        checked={trg.enabled}
                        onChange={(e) => updateTrigger(idx, { enabled: e.target.checked })}
                      />
                      启用
                    </label>
                    {savedEmployeeId && trg.id ? (
                      <Button size="sm" onClick={() => void handleSimulateTrigger(trg.id!)}>
                        立即试跑
                      </Button>
                    ) : null}
                    <Button size="sm" variant="ghost" onClick={() => removeTrigger(idx)}>
                      删除
                    </Button>
                  </div>
                </div>

                {trg.type === 'interval' ? (
                  <div className="yunEmpField">
                    <label>间隔分钟数（最小 1 分钟）</label>
                    <input
                      className="yunEmpInput"
                      type="number"
                      min={1}
                      value={trg.intervalMinutes ?? 30}
                      onChange={(e) =>
                        updateTrigger(idx, { intervalMinutes: Math.max(1, Number(e.target.value) || 1) })
                      }
                    />
                  </div>
                ) : null}

                {trg.type === 'cron' ? (
                  <div className="yunEmpField">
                    <label>5 段 Cron 表达式（分 时 日 月 周，例如：0 9 * * 1-5）</label>
                    <input
                      className="yunEmpInput"
                      value={trg.cronExpr ?? ''}
                      onChange={(e) => updateTrigger(idx, { cronExpr: e.target.value })}
                      placeholder="0 9 * * 1-5"
                    />
                    {!validateClientCronExpr(trg.cronExpr ?? '') ? (
                      <div style={{ fontSize: 12, color: 'var(--dsw-alias-state-error-primary)' }}>
                        Cron 表达式格式或数值范围无效，需为 5 段（分 0-59、时 0-23、日 1-31、月 1-12、周 0-7）
                      </div>
                    ) : null}
                  </div>
                ) : null}

                {trg.type === 'webhook' && trg.id ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    <div style={{ fontSize: 12, color: 'var(--dsw-alias-label-secondary)' }}>
                      Webhook URL（Token 预览：{trg.webhookTokenPreview ?? '保存后生成'}）
                    </div>
                    <code className="yunEmpCode">{buildWebhookUrl(origin, trg.id)}</code>
                  </div>
                ) : null}

                <div className="yunEmpField">
                  <label>触发指令模板（Webhook 支持 {'{{payload}}'} 占位符）</label>
                  <textarea
                    className="yunEmpTextarea"
                    value={trg.promptTemplate}
                    onChange={(e) => updateTrigger(idx, { promptTemplate: e.target.value })}
                    placeholder="收到触发后执行的任务指令..."
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="yunEmpModalFoot">
          <Button size="sm" variant="ghost" onClick={onClose}>
            取消
          </Button>
          <Button size="sm" disabled={saving || Boolean(invalidCronTrigger)} onClick={() => void handleSave()}>
            {saving ? '保存中...' : '保存档案'}
          </Button>
        </div>
      </div>
    </div>
  )
}
