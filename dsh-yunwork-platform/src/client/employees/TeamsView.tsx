import { useEffect, useRef, useState } from 'react'
import { Button, Tag } from '@deepseek-ai/dsh-client-ui-primitives'
import type {
  DigitalEmployeeProfile,
  DigitalEmployeeTeam,
  DigitalEmployeeTeamRun,
  TeamSopDraftResult,
  YunworkResourceItem,
} from '../../shared.js'
import {
  cancelTeamRun,
  confirmTeamRun,
  deleteEmployeeTeam,
  draftTeamSop,
  exportTeamBundle,
  rollbackTeamSop,
  saveEmployeeTeam,
  triggerTeamRun,
} from './api.js'
import { ConfirmModal } from './ConfirmModal.tsx'
import { MarkdownView } from './MarkdownView.js'
import { MoreMenu } from './MoreMenu.js'
import { TEAM_MODE_LABELS, TEAM_RUN_STATUS_LABELS, formatDisplayTime, summariseGoal } from './helpers.js'
import { ShareBundleModal } from './ShareBundleModal.tsx'
import { TeamEditorModal } from './TeamEditorModal.tsx'

interface TeamsViewProps {
  readonly employees: readonly DigitalEmployeeProfile[]
  readonly teams: readonly DigitalEmployeeTeam[]
  readonly teamRuns: readonly DigitalEmployeeTeamRun[]
  readonly installedTeams: readonly YunworkResourceItem[]
  readonly selectedTeamId?: string | null
  readonly onRefreshAll: () => Promise<void>
  readonly onRefreshRuns: () => Promise<void>
  readonly onNotice: (msg: string) => void
}

/** Runs rendered before the list asks whether to show the rest. */
const RUN_PAGE_SIZE = 10

function SparkIcon() {
  return (
    <svg
      width="13"
      height="13"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M8 1.6 9.5 6.5 14.4 8 9.5 9.5 8 14.4 6.5 9.5 1.6 8 6.5 6.5 8 1.6Z" />
    </svg>
  )
}

function ChevronIcon({ open }: { readonly open: boolean }) {
  return (
    <svg
      className={`emp-run-toggle ${open ? 'open' : ''}`}
      width="14"
      height="14"
      viewBox="0 0 14 14"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M3.5 5.5 7 9l3.5-3.5" />
    </svg>
  )
}

export function TeamsView({
  employees,
  teams,
  teamRuns,
  installedTeams,
  selectedTeamId,
  onRefreshAll,
  onRefreshRuns,
  onNotice,
}: TeamsViewProps) {
  const [showEditor, setShowEditor] = useState(false)
  const [editingTeam, setEditingTeam] = useState<DigitalEmployeeTeam | undefined>(undefined)
  const [initialDraft, setInitialDraft] = useState<TeamSopDraftResult | undefined>(undefined)
  const [showAiDraftModal, setShowAiDraftModal] = useState(false)
  const [aiDraftPrompt, setAiDraftPrompt] = useState('')
  const [aiDrafting, setAiDrafting] = useState(false)
  const [historyTeam, setHistoryTeam] = useState<DigitalEmployeeTeam | null>(null)
  const [rollingBackId, setRollingBackId] = useState<string | null>(null)
  const [shareModal, setShareModal] = useState<{
    readonly mode: 'export' | 'import'
    readonly bundle?: unknown
    readonly name?: string
  } | null>(null)
  const [showInstalledPicker, setShowInstalledPicker] = useState(false)
  const [triggeringTeam, setTriggeringTeam] = useState<DigitalEmployeeTeam | null>(null)
  const [goalInput, setGoalInput] = useState('')
  const [feedbackByRun, setFeedbackByRun] = useState<Record<string, string>>({})
  const [busyRunId, setBusyRunId] = useState<string | null>(null)
  const [confirmDeleteTeam, setConfirmDeleteTeam] = useState<DigitalEmployeeTeam | null>(null)
  const [expandedRuns, setExpandedRuns] = useState<Record<string, boolean>>({})
  const [visibleRuns, setVisibleRuns] = useState(RUN_PAGE_SIZE)

  const hasActiveRun = teamRuns.some(
    (r) => r.status === 'queued' || r.status === 'running' || r.status === 'waiting_confirm',
  )
  const requestSeqRef = useRef(0)

  useEffect(() => {
    const intervalMs = hasActiveRun ? 2000 : 5000
    const timer = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return
      const seq = ++requestSeqRef.current
      void onRefreshRuns().finally(() => {
        if (requestSeqRef.current !== seq) return
      })
    }, intervalMs)
    return () => {
      clearInterval(timer)
    }
  }, [hasActiveRun, onRefreshRuns])

  const handleCreateFromInstalled = async (item: YunworkResourceItem) => {
    try {
      await saveEmployeeTeam({ fromTeamId: item.id })
      setShowInstalledPicker(false)
      onNotice(`已从专家团「${item.name}」一键组建数字员工团队`)
      await onRefreshAll()
    } catch (err) {
      onNotice(err instanceof Error ? err.message : String(err))
    }
  }

  const handleDeleteTeam = async (team: DigitalEmployeeTeam) => {
    setConfirmDeleteTeam(null)
    try {
      await deleteEmployeeTeam(team.id)
      onNotice(`已删除团队「${team.name}」`)
      await onRefreshAll()
    } catch (err) {
      onNotice(err instanceof Error ? err.message : String(err))
    }
  }

  const handleTriggerRun = async () => {
    if (!triggeringTeam || !goalInput.trim()) return
    try {
      const res = await triggerTeamRun({
        teamId: triggeringTeam.id,
        goal: goalInput.trim(),
      })
      setTriggeringTeam(null)
      setGoalInput('')
      onNotice(`已发起团队协作任务 ${res.run.id}`)
      await onRefreshRuns()
    } catch (err) {
      onNotice(err instanceof Error ? err.message : String(err))
    }
  }

  const handleConfirm = async (runId: string, decision: 'approve' | 'reject') => {
    setBusyRunId(runId)
    try {
      await confirmTeamRun({
        runId,
        decision,
        feedback: feedbackByRun[runId]?.trim() || undefined,
      })
      await onRefreshRuns()
    } catch (err) {
      onNotice(err instanceof Error ? err.message : String(err))
    } finally {
      setBusyRunId(null)
    }
  }

  const handleGenerateTeamDraft = async () => {
    if (!aiDraftPrompt.trim()) return
    setAiDrafting(true)
    try {
      const res = await draftTeamSop(aiDraftPrompt.trim())
      setShowAiDraftModal(false)
      setAiDraftPrompt('')
      setEditingTeam(undefined)
      setInitialDraft(res)
      setShowEditor(true)
    } catch (err) {
      onNotice(err instanceof Error ? err.message : String(err))
    } finally {
      setAiDrafting(false)
    }
  }

  const handleExportTeam = async (team: DigitalEmployeeTeam) => {
    try {
      const res = await exportTeamBundle(team.id)
      setShareModal({ mode: 'export', bundle: res.bundle, name: team.name })
    } catch (err) {
      onNotice(err instanceof Error ? err.message : String(err))
    }
  }

  const handleRollback = async (teamId: string, revisionId: string) => {
    setRollingBackId(revisionId)
    try {
      const res = await rollbackTeamSop(teamId, revisionId)
      setHistoryTeam(res.team)
      onNotice(`已回滚团队「${res.team.name}」SOP 至版本 ${revisionId}`)
      await onRefreshAll()
    } catch (err) {
      onNotice(err instanceof Error ? err.message : String(err))
    } finally {
      setRollingBackId(null)
    }
  }

  const handleCancel = async (runId: string) => {
    setBusyRunId(runId)
    try {
      await cancelTeamRun(runId)
      await onRefreshRuns()
    } catch (err) {
      onNotice(err instanceof Error ? err.message : String(err))
    } finally {
      setBusyRunId(null)
    }
  }

  const toggleRun = (runId: string) => {
    setExpandedRuns((prev) => ({ ...prev, [runId]: !prev[runId] }))
  }

  const shownRuns = teamRuns.slice(0, visibleRuns)
  const remainingRuns = Math.max(0, teamRuns.length - shownRuns.length)

  return (
    <div className="emp-container emp-teams-page">
      <div className="emp-teams-hero">
        <div>
          <h1 className="emp-page-title">团队协作</h1>
          <p className="emp-page-sub">把多位数字员工编成一条 SOP，按步骤交接、在关键节点等你确认。</p>
        </div>
        <div className="emp-teams-actions">
          <Button
            size="sm"
            variant="primary"
            onClick={() => {
              setEditingTeam(undefined)
              setInitialDraft(undefined)
              setShowEditor(true)
            }}
          >
            新建团队
          </Button>
          <Button size="sm" variant="outline" icon={<SparkIcon />} onClick={() => setShowAiDraftModal(true)}>
            一句话生成 SOP
          </Button>
          <Button size="sm" variant="outline" onClick={() => setShareModal({ mode: 'import' })}>
            导入
          </Button>
          <Button size="sm" variant="outline" onClick={() => setShowInstalledPicker((v) => !v)}>
            从专家团组建
          </Button>
          <Button size="sm" variant="outline" onClick={() => void onRefreshRuns()}>
            刷新
          </Button>
        </div>
      </div>

      {showInstalledPicker ? (
        <div>
          <div className="emp-detail-section-title">选择已安装的专家团</div>
          {installedTeams.length === 0 ? (
            <div className="yunEmpNotice">暂无已安装专家团，可前往「能力与资源」安装。</div>
          ) : (
            <div className="yunEmpGrid">
              {installedTeams.map((item) => (
                <div key={item.id} className="yunEmpCard">
                  <h3 className="yunEmpCardTitle">{item.name}</h3>
                  <div className="yunEmpCardSub">{item.summary || '已安装专家团'}</div>
                  <div className="yunEmpCardActions">
                    <Button size="sm" variant="outline" onClick={() => void handleCreateFromInstalled(item)}>
                      一键组建团队
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : null}

      {teams.length === 0 ? (
        <div className="yunEmpEmpty">暂无数字员工团队，点击右上角「新建团队」开始编排 SOP。</div>
      ) : (
        <div className="yunEmpGrid">
          {teams.map((team) => (
            <div
              key={team.id}
              ref={(el) => {
                if (el && selectedTeamId === team.id) {
                  el.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
                }
              }}
              className="yunEmpCard emp-team-card"
              style={
                selectedTeamId === team.id
                  ? { borderColor: 'var(--dsw-alias-brand-primary)' }
                  : undefined
              }
            >
              <div className="yunEmpCardHead">
                <div>
                  <h3 className="yunEmpCardTitle">{team.name}</h3>
                  <p className="yunEmpCardSub">{team.description || '无描述'}</p>
                </div>
                <Tag>{TEAM_MODE_LABELS[team.mode]}</Tag>
              </div>

              <div className="yunEmpFlowTrack emp-team-flow">
                {team.steps.map((s, idx) => {
                  const empName =
                    employees.find((e) => e.id === s.employeeId)?.name ?? s.employeeId
                  return (
                    <div key={s.id} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      {idx > 0 ? <span className="yunEmpFlowArrow">→</span> : null}
                      <div className="yunEmpFlowNode">
                        <span className="yunEmpFlowIndex">{idx + 1}</span>
                        <div>
                          <div style={{ fontSize: 12, fontWeight: 600 }}>{s.roleLabel}</div>
                          <div style={{ fontSize: 11, color: 'var(--dsw-alias-label-secondary)' }}>
                            {empName}
                            {s.requireHumanConfirm ? ' · 需确认' : ''}
                          </div>
                        </div>
                      </div>
                    </div>
                  )
                })}
              </div>

              <div className="yunEmpCardActions emp-team-actions">
                <Button
                  size="sm"
                  variant="primary"
                  className="emp-team-actions-primary"
                  onClick={() => {
                    setTriggeringTeam(team)
                    setGoalInput('')
                  }}
                >
                  发起团队任务
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setEditingTeam(team)
                    setInitialDraft(undefined)
                    setShowEditor(true)
                  }}
                >
                  编辑 SOP
                </Button>
                <Button size="sm" variant="outline" onClick={() => setHistoryTeam(team)}>
                  版本 ({team.revisions?.length ?? 0})
                </Button>
                <MoreMenu
                  ariaLabel={`${team.name} 的更多操作`}
                  items={[
                    { id: 'export', label: '导出团队包' },
                    { id: 'delete', label: '删除团队', danger: true },
                  ]}
                  onSelect={(id) => {
                    if (id === 'export') void handleExportTeam(team)
                    if (id === 'delete') setConfirmDeleteTeam(team)
                  }}
                />
              </div>
            </div>
          ))}
        </div>
      )}

      <div>
        <div className="emp-board-head">
          <div className="emp-board-head-title">
            <h2 className="emp-section-title">团队协作运行记录</h2>
            <span className="emp-board-head-hint">共 {teamRuns.length} 条</span>
          </div>
        </div>
        {teamRuns.length === 0 ? (
          <div className="yunEmpEmpty">暂无团队协作运行记录</div>
        ) : (
          <div className="emp-run-list">
            {shownRuns.map((run) => {
              const isBusy = busyRunId === run.id
              const canCancel =
                run.status === 'queued' || run.status === 'running' || run.status === 'waiting_confirm'
              const currentStep = run.steps[run.currentStepIndex]
              const expanded = Boolean(expandedRuns[run.id])
              const finishedSteps = run.steps.filter((step) => step.status === 'succeeded').length
              return (
                <div key={run.id} className="emp-run">
                  <button
                    type="button"
                    className="emp-run-head"
                    aria-expanded={expanded}
                    title={`运行记录 ${run.id}`}
                    onClick={() => toggleRun(run.id)}
                  >
                    <span className="emp-run-head-main">
                      <span className="emp-run-title">{run.teamName}</span>
                      <span className="emp-run-goal">{summariseGoal(run.goal) || '无目标说明'}</span>
                    </span>
                    <span className="emp-run-meta">
                      <span className="emp-pill">
                        步骤 {finishedSteps}/{run.steps.length}
                      </span>
                      <Tag>{TEAM_RUN_STATUS_LABELS[run.status]}</Tag>
                      <span title={new Date(run.createdAt).toLocaleString()}>
                        {formatDisplayTime(run.createdAt)}
                      </span>
                    </span>
                    <ChevronIcon open={expanded} />
                  </button>

                  {run.status === 'waiting_confirm' && currentStep ? (
                    <div className="emp-run-body">
                      <div className="yunEmpApprovalBox">
                        <strong>步骤「{currentStep.roleLabel}」已完成，等待人工确认后进入下一步</strong>
                        {currentStep.output ? (
                          <div className="emp-run-md">
                            <MarkdownView source={currentStep.output} />
                          </div>
                        ) : null}
                        <div className="emp-run-confirm">
                          <input
                            className="yunEmpInput"
                            style={{ flex: 1 }}
                            value={feedbackByRun[run.id] ?? ''}
                            onChange={(e) =>
                              setFeedbackByRun((prev) => ({ ...prev, [run.id]: e.target.value }))
                            }
                            placeholder="补充确认意见（可选，将注入下一步）"
                          />
                          <Button
                            size="sm"
                            variant="primary"
                            disabled={isBusy}
                            onClick={() => void handleConfirm(run.id, 'approve')}
                          >
                            确认进入下一步
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={isBusy}
                            onClick={() => void handleConfirm(run.id, 'reject')}
                          >
                            驳回终止
                          </Button>
                        </div>
                      </div>
                    </div>
                  ) : null}

                  {expanded ? (
                    <div className="emp-run-body">
                      <div className="yunEmpStepChain">
                        {run.steps.map((step) => (
                          <span key={step.stepId} className="yunEmpStepPill">
                            {step.roleLabel}（{step.employeeName}）· {TEAM_RUN_STATUS_LABELS[step.status]}
                          </span>
                        ))}
                      </div>

                      {run.finalOutput ? (
                        <div className="emp-run-md">
                          <MarkdownView source={run.finalOutput} />
                        </div>
                      ) : null}
                      {run.error ? <div className="yunEmpNotice">错误：{run.error}</div> : null}

                      {canCancel ? (
                        <div className="emp-run-confirm">
                          <Button size="sm" variant="outline" disabled={isBusy} onClick={() => void handleCancel(run.id)}>
                            取消运行
                          </Button>
                        </div>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              )
            })}
            {remainingRuns > 0 && (
              <Button
                size="sm"
                variant="outline"
                className="emp-run-more"
                onClick={() => setVisibleRuns((prev) => prev + RUN_PAGE_SIZE)}
              >
                加载更多（还有 {remainingRuns} 条）
              </Button>
            )}
          </div>
        )}
      </div>

      {showEditor ? (
        <TeamEditorModal
          initialTeam={editingTeam}
          initialDraft={initialDraft}
          employees={employees}
          onClose={() => {
            setShowEditor(false)
            setInitialDraft(undefined)
          }}
          onSaved={() => void onRefreshAll()}
        />
      ) : null}

      {showAiDraftModal ? (
        <div className="yunEmpOverlay" role="dialog" aria-modal="true">
          <div className="yunEmpModal" style={{ width: 'min(520px, 100%)' }}>
            <div className="yunEmpModalHead">
              <h2>一句话生成团队 SOP</h2>
              <Button size="sm" variant="ghost" onClick={() => setShowAiDraftModal(false)}>
                关闭
              </Button>
            </div>
            <div className="yunEmpModalBody">
              <textarea
                className="yunEmpTextarea"
                value={aiDraftPrompt}
                onChange={(e) => setAiDraftPrompt(e.target.value)}
                placeholder="例如：先由产品拆解需求并人工确认，再由研发实现，最后测试验收"
              />
            </div>
            <div className="yunEmpModalFoot">
              <Button size="sm" variant="ghost" onClick={() => setShowAiDraftModal(false)}>
                取消
              </Button>
              <Button
                size="sm"
                variant="primary"
                disabled={aiDrafting || !aiDraftPrompt.trim()}
                onClick={() => void handleGenerateTeamDraft()}
              >
                {aiDrafting ? '生成中...' : '生成 SOP 草案'}
              </Button>
            </div>
          </div>
        </div>
      ) : null}

      {historyTeam ? (
        <div className="yunEmpOverlay" role="dialog" aria-modal="true">
          <div className="yunEmpModal">
            <div className="yunEmpModalHead">
              <h2>SOP 版本历史：{historyTeam.name}</h2>
              <Button size="sm" variant="ghost" onClick={() => setHistoryTeam(null)}>
                关闭
              </Button>
            </div>
            <div className="yunEmpModalBody">
              {(historyTeam.revisions ?? []).length === 0 ? (
                <div className="yunEmpEmpty">暂无历史版本</div>
              ) : (
                (historyTeam.revisions ?? [])
                  .slice()
                  .reverse()
                  .map((rev) => (
                    <div key={rev.revisionId} className="yunEmpTriggerCard">
                      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                        <div>
                          <strong>{rev.revisionId}</strong> ·{' '}
                          <span title={new Date(rev.updatedAt).toLocaleString()}>
                            {formatDisplayTime(rev.updatedAt)}
                          </span>
                          {rev.reason ? ` · ${rev.reason}` : ''}
                        </div>
                        {rev.revisionId === historyTeam.currentRevisionId ? (
                          <Tag>当前版本</Tag>
                        ) : (
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={rollingBackId === rev.revisionId}
                            onClick={() => void handleRollback(historyTeam.id, rev.revisionId)}
                          >
                            {rollingBackId === rev.revisionId ? '回滚中...' : '回滚到此版本'}
                          </Button>
                        )}
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--dsw-alias-label-secondary)' }}>
                        {rev.name} · {TEAM_MODE_LABELS[rev.mode]} · {rev.steps.length} 个步骤
                      </div>
                    </div>
                  ))
              )}
            </div>
          </div>
        </div>
      ) : null}

      {shareModal ? (
        <ShareBundleModal
          mode={shareModal.mode}
          kind="yunwork-team-bundle"
          title={shareModal.mode === 'export' ? `导出团队包：${shareModal.name ?? ''}` : '导入团队 SOP 分享包'}
          exportBundle={shareModal.bundle}
          exportName={shareModal.name}
          onClose={() => setShareModal(null)}
          onImported={() => {
            onNotice('已成功导入团队 SOP 分享包')
            void onRefreshAll()
          }}
        />
      ) : null}

      {triggeringTeam ? (
        <div className="yunEmpOverlay" role="dialog" aria-modal="true">
          <div className="yunEmpModal" style={{ width: 'min(520px, 100%)' }}>
            <div className="yunEmpModalHead">
              <h2>发起团队任务：{triggeringTeam.name}</h2>
              <Button size="sm" variant="ghost" onClick={() => setTriggeringTeam(null)}>
                关闭
              </Button>
            </div>
            <div className="yunEmpModalBody">
              <textarea
                className="yunEmpTextarea"
                value={goalInput}
                onChange={(e) => setGoalInput(e.target.value)}
                placeholder="输入本次团队协作的目标..."
              />
            </div>
            <div className="yunEmpModalFoot">
              <Button size="sm" variant="ghost" onClick={() => setTriggeringTeam(null)}>
                取消
              </Button>
              <Button size="sm" variant="primary" disabled={!goalInput.trim()} onClick={() => void handleTriggerRun()}>
                确认发起
              </Button>
            </div>
          </div>
        </div>
      ) : null}
      {confirmDeleteTeam ? (
        <ConfirmModal
          title="删除团队"
          message={`确认删除团队「${confirmDeleteTeam.name}」？`}
          onConfirm={() => void handleDeleteTeam(confirmDeleteTeam)}
          onCancel={() => setConfirmDeleteTeam(null)}
        />
      ) : null}
    </div>
  )
}
