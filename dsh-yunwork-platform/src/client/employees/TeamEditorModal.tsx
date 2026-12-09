import { useState } from 'react'
import { Button, IconCloseOutlineRegular, Tag } from '@deepseek-ai/dsh-client-ui-primitives'
import type {
  DigitalEmployeeProfile,
  DigitalEmployeeTeam,
  DigitalEmployeeTeamMode,
  TeamSopDraftResult,
} from '../../shared.js'
import { saveEmployeeTeam } from './api.js'
import { TEAM_MODE_LABELS, formatDraftSourceLabel } from './helpers.js'

interface TeamEditorModalProps {
  readonly initialTeam?: DigitalEmployeeTeam
  readonly initialDraft?: TeamSopDraftResult
  readonly employees: readonly DigitalEmployeeProfile[]
  readonly onClose: () => void
  readonly onSaved: () => void
}

interface EditableStep {
  readonly id?: string
  readonly employeeId: string
  readonly roleLabel: string
  readonly instructionTemplate: string
  readonly requireHumanConfirm: boolean
  readonly suggestedEmployeeName?: string
}

export function TeamEditorModal({
  initialTeam,
  initialDraft,
  employees,
  onClose,
  onSaved,
}: TeamEditorModalProps) {
  const defaultEmpId = employees[0]?.id ?? ''
  const draft = initialDraft?.draft
  const [name, setName] = useState(initialTeam?.name ?? draft?.name ?? '')
  const [description, setDescription] = useState(initialTeam?.description ?? draft?.description ?? '')
  const [enabled, setEnabled] = useState(initialTeam?.enabled ?? true)
  const [mode, setMode] = useState<DigitalEmployeeTeamMode>(
    initialTeam?.mode ?? draft?.mode ?? 'sequential',
  )
  const [steps, setSteps] = useState<EditableStep[]>(
    initialTeam?.steps.map((s) => ({
      id: s.id,
      employeeId: s.employeeId,
      roleLabel: s.roleLabel,
      instructionTemplate: s.instructionTemplate,
      requireHumanConfirm: Boolean(s.requireHumanConfirm),
    })) ??
      draft?.steps.map((s) => {
        const matched =
          s.employeeId ??
          employees.find((emp) => {
            const target = (s.suggestedEmployeeName || s.roleLabel).toLowerCase()
            return (
              emp.name.toLowerCase().includes(target) ||
              target.includes(emp.name.toLowerCase()) ||
              emp.roleTitle.toLowerCase().includes(target)
            )
          })?.id ??
          ''
        return {
          employeeId: matched,
          roleLabel: s.roleLabel,
          instructionTemplate: s.instructionTemplate,
          requireHumanConfirm: Boolean(s.requireHumanConfirm),
          suggestedEmployeeName: matched ? undefined : s.suggestedEmployeeName,
        }
      }) ??
      (defaultEmpId
        ? [
            {
              employeeId: defaultEmpId,
              roleLabel: '第一步',
              instructionTemplate: '团队目标：{{goal}}\n请完成你的职责部分。',
              requireHumanConfirm: false,
            },
          ]
        : []),
  )
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const addStep = () => {
    setSteps((prev) => [
      ...prev,
      {
        employeeId: defaultEmpId,
        roleLabel: `步骤 ${prev.length + 1}`,
        instructionTemplate:
          mode === 'sequential'
            ? '团队目标：{{goal}}\n\n上一步产出：\n{{prev_output}}'
            : '团队目标：{{goal}}',
        requireHumanConfirm: false,
      },
    ])
  }

  const moveStep = (idx: number, dir: -1 | 1) => {
    const target = idx + dir
    if (target < 0 || target >= steps.length) return
    setSteps((prev) => {
      const next = prev.slice()
      const tmp = next[idx]!
      next[idx] = next[target]!
      next[target] = tmp
      return next
    })
  }

  const updateStep = (idx: number, patch: Partial<EditableStep>) => {
    setSteps((prev) => prev.map((s, i) => (i === idx ? { ...s, ...patch } : s)))
  }

  const removeStep = (idx: number) => {
    setSteps((prev) => prev.filter((_, i) => i !== idx))
  }

  const handleSave = async () => {
    if (!name.trim()) {
      setError('请填写团队名称')
      return
    }
    if (steps.length === 0 || steps.some((s) => !s.employeeId)) {
      setError('请至少配置 1 个有效步骤并选择负责数字员工')
      return
    }
    setSaving(true)
    setError(null)
    try {
      await saveEmployeeTeam({
        ...(initialTeam ? { id: initialTeam.id } : {}),
        name: name.trim(),
        description: description.trim(),
        enabled,
        mode,
        steps: steps.map((s) => ({
          ...(s.id ? { id: s.id } : {}),
          employeeId: s.employeeId,
          roleLabel: s.roleLabel.trim() || '成员',
          instructionTemplate: s.instructionTemplate,
          requireHumanConfirm: s.requireHumanConfirm,
        })),
      })
      onSaved()
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="yunEmpOverlay" role="dialog" aria-modal="true">
      <div className="yunEmpModal">
        <div className="yunEmpModalHead">
          <h2>{initialTeam ? `编辑团队 SOP：${initialTeam.name}` : '新建数字员工团队'}</h2>
          <Button size="sm" variant="ghost" onClick={onClose}>
            <IconCloseOutlineRegular size={16} />
          </Button>
        </div>

        <div className="yunEmpModalBody">
          {initialDraft ? (
            <div className="yunEmpNotice" style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <Tag>{formatDraftSourceLabel(initialDraft.source)}</Tag>
              <span>已生成 SOP 草案，请确认各步骤负责员工后保存。</span>
              {initialDraft.warning ? <span>（{initialDraft.warning}）</span> : null}
            </div>
          ) : null}
          {error ? <div className="yunEmpNotice">{error}</div> : null}

          <div className="yunEmpTwoCol">
            <div className="yunEmpField">
              <label>团队名称 *</label>
              <input
                className="yunEmpInput"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="例如：全栈交付团队"
              />
            </div>
            <div className="yunEmpField">
              <label>协作模式</label>
              <select
                className="yunEmpSelect"
                value={mode}
                onChange={(e) => setMode(e.target.value as DigitalEmployeeTeamMode)}
              >
                {Object.entries(TEAM_MODE_LABELS).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="yunEmpField">
            <label>团队描述</label>
            <input
              className="yunEmpInput"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="简述团队职责与协作目标..."
            />
          </div>

          <label className="yunEmpCheckItem" style={{ alignSelf: 'flex-start' }}>
            <input
              type="checkbox"
              checked={enabled}
              onChange={(e) => setEnabled(e.target.checked)}
            />
            <span>启用该团队</span>
          </label>

          <div className="yunEmpField">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <label>
                SOP 步骤列表（可用变量：{'{{goal}}'}、{'{{prev_output}}'}、{'{{feedback}}'}）
              </label>
              <Button size="sm" onClick={addStep} disabled={employees.length === 0}>
                + 添加步骤
              </Button>
            </div>

            {employees.length === 0 ? (
              <div className="yunEmpNotice">请先在「数字员工」页签创建至少一名数字员工。</div>
            ) : (
              steps.map((step, idx) => (
                <div key={step.id ?? `new-${idx}`} className="yunEmpTriggerCard">
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                    <strong>步骤 {idx + 1}</strong>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <Button size="sm" variant="ghost" disabled={idx === 0} onClick={() => moveStep(idx, -1)}>
                        上移
                      </Button>
                      <Button size="sm" variant="ghost" disabled={idx === steps.length - 1} onClick={() => moveStep(idx, 1)}>
                        下移
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => removeStep(idx)}>
                        删除
                      </Button>
                    </div>
                  </div>

                  <div className="yunEmpTwoCol">
                    <div className="yunEmpField">
                      <label>
                        负责员工
                        {step.suggestedEmployeeName ? `（建议：${step.suggestedEmployeeName}）` : ''}
                      </label>
                      <select
                        className="yunEmpSelect"
                        value={step.employeeId}
                        onChange={(e) => updateStep(idx, { employeeId: e.target.value })}
                      >
                        <option value="">请选择负责员工</option>
                        {employees.map((emp) => (
                          <option key={emp.id} value={emp.id}>
                            {emp.name}（{emp.roleTitle}）
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="yunEmpField">
                      <label>步骤角色标签</label>
                      <input
                        className="yunEmpInput"
                        value={step.roleLabel}
                        onChange={(e) => updateStep(idx, { roleLabel: e.target.value })}
                        placeholder="例如：架构设计"
                      />
                    </div>
                  </div>

                  <div className="yunEmpField">
                    <label>指令模板</label>
                    <textarea
                      className="yunEmpTextarea"
                      value={step.instructionTemplate}
                      onChange={(e) => updateStep(idx, { instructionTemplate: e.target.value })}
                    />
                  </div>

                  {mode === 'sequential' ? (
                    <label className="yunEmpCheckItem" style={{ alignSelf: 'flex-start' }}>
                      <input
                        type="checkbox"
                        checked={step.requireHumanConfirm}
                        onChange={(e) => updateStep(idx, { requireHumanConfirm: e.target.checked })}
                      />
                      <span>步骤完成后需人工确认再进入下一步</span>
                    </label>
                  ) : null}
                </div>
              ))
            )}
          </div>
        </div>

        <div className="yunEmpModalFoot">
          <Button size="sm" variant="ghost" onClick={onClose}>
            取消
          </Button>
          <Button size="sm" disabled={saving} onClick={() => void handleSave()}>
            {saving ? '保存中...' : '保存团队'}
          </Button>
        </div>
      </div>
    </div>
  )
}
