import React, { useCallback, useEffect, useRef, useState } from 'react'
import type {
  DigitalEmployeeImChannel,
  DigitalEmployeeProfile,
  DigitalEmployeeTaskRun,
  DigitalEmployeeTeam,
  DigitalEmployeeTeamRun,
  DigitalEmployeeTemplate,
  EmployeeDraftResult,
  EmployeeMemoryProposal,
  ImInboundEventRecord,
  YunworkConnectorState,
  YunworkResourceItem,
} from '../../shared.js'
import {
  approveTask,
  cancelTask,
  deleteEmployee,
  draftEmployee,
  exportEmployeeBundle,
  fetchConnectorsStatus,
  fetchEmployeeTeams,
  fetchEmployeesState,
  fetchImChannels,
  fetchImEvents,
  fetchInstalledExperts,
  fetchInstalledSkills,
  fetchInstalledTeams,
  fetchMemoryProposals,
  fetchTasks,
  fetchTeamRuns,
  importEmployeeBundle,
  resolveMemoryProposal,
  retryTask,
  saveEmployee,
  triggerTask,
  confirmTeamRun,
} from './api.js'
import { EmployeeDirectoryView } from './EmployeeDirectoryView.js'
import { EmployeeEditorModal } from './EmployeeEditorModal.js'
import { EMPLOYEES_CSS } from './employees-styles.js'
import { RecruitmentMarketView } from './RecruitmentMarketView.js'
import { ResourcesView } from './ResourcesView.js'
import { ShareBundleModal } from './ShareBundleModal.js'
import { TeamsView } from './TeamsView.js'
import { WorkCenterView } from './WorkCenterView.js'
import { WorkManagementView } from './WorkManagementView.js'

type NavTab = 'work' | 'work-center' | 'directory' | 'market' | 'teams' | 'resources'

function NavIcon({ kind }: { kind: NavTab }) {
  const props = {
    width: 15,
    height: 15,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.75,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    style: { flexShrink: 0 },
  }
  switch (kind) {
    case 'work':
      return (
        <svg {...props}>
          <rect x="3" y="3" width="7" height="7" rx="1.5" />
          <rect x="14" y="3" width="7" height="7" rx="1.5" />
          <rect x="3" y="14" width="7" height="7" rx="1.5" />
          <rect x="14" y="14" width="7" height="7" rx="1.5" />
        </svg>
      )
    case 'work-center':
      return (
        <svg {...props}>
          <circle cx="12" cy="12" r="9" />
          <polyline points="12 7 12 12 15 14" />
        </svg>
      )
    case 'directory':
      return (
        <svg {...props}>
          <circle cx="12" cy="8" r="4" />
          <path d="M4 20a8 8 0 0 1 16 0" />
        </svg>
      )
    case 'market':
      return (
        <svg {...props}>
          <path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z" />
          <path d="M3 6h18" />
          <path d="M16 10a4 4 0 0 1-8 0" />
        </svg>
      )
    case 'teams':
      return (
        <svg {...props}>
          <circle cx="9" cy="7" r="3" />
          <path d="M3 19a6 6 0 0 1 12 0" />
          <path d="M16 4a3 3 0 0 1 0 6" />
          <path d="M21 19a5 5 0 0 0-4-4.9" />
        </svg>
      )
    case 'resources':
      return (
        <svg {...props}>
          <polygon points="12 2 2 7 12 12 22 7 12 2" />
          <polyline points="2 17 12 22 22 17" />
          <polyline points="2 12 12 17 22 12" />
        </svg>
      )
  }
}

export function EmployeesPanelIcon({ size = 18 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <circle cx="9" cy="7" r="4" />
      <path d="M3 21v-2a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v2" />
      <path d="M16 3.13a4 4 0 0 1 0 7.75" />
      <path d="M21 21v-2a4 4 0 0 0-3-3.85" />
    </svg>
  )
}

export function EmployeesPanel({
  onOpenSession,
}: {
  readonly onOpenSession?: (sessionId: string) => void
}) {
  const [activeTab, setActiveTab] = useState<NavTab>('work')
  const [selectedEmployeeId, setSelectedEmployeeId] = useState<string | null>(null)
  const [selectedTeamId, setSelectedTeamId] = useState<string | null>(null)

  const [employees, setEmployees] = useState<readonly DigitalEmployeeProfile[]>([])
  const [tasks, setTasks] = useState<readonly DigitalEmployeeTaskRun[]>([])
  const [templates, setTemplates] = useState<readonly DigitalEmployeeTemplate[]>([])
  const [installedExperts, setInstalledExperts] = useState<readonly YunworkResourceItem[]>([])
  const [installedSkills, setInstalledSkills] = useState<readonly YunworkResourceItem[]>([])
  const [connectors, setConnectors] = useState<readonly YunworkConnectorState[]>([])
  const [installedTeams, setInstalledTeams] = useState<readonly YunworkResourceItem[]>([])
  const [teams, setTeams] = useState<readonly DigitalEmployeeTeam[]>([])
  const [teamRuns, setTeamRuns] = useState<readonly DigitalEmployeeTeamRun[]>([])
  const [memoryProposals, setMemoryProposals] = useState<readonly EmployeeMemoryProposal[]>([])
  const [imChannels, setImChannels] = useState<readonly DigitalEmployeeImChannel[]>([])
  const [imEvents, setImEvents] = useState<readonly ImInboundEventRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [editorState, setEditorState] = useState<{
    initialEmployee?: DigitalEmployeeProfile
    initialDraft?: EmployeeDraftResult
  } | null>(null)
  const [exportModal, setExportModal] = useState<{
    bundle: unknown
    name: string
  } | null>(null)

  const [toast, setToast] = useState<{
    id: number
    message: string
    kind: 'info' | 'success' | 'error'
  } | null>(null)
  const toastTimerRef = useRef<number | null>(null)

  const showToast = useCallback(
    (message: string, kind: 'info' | 'success' | 'error' = 'info') => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current)
      setToast({ id: Date.now(), message, kind })
      toastTimerRef.current = window.setTimeout(() => {
        setToast(null)
      }, 3000)
    },
    [],
  )

  const refreshAll = useCallback(async (silent = false) => {
    if (!silent) setLoading(true)
    try {
      const [
        state,
        taskList,
        teamList,
        runList,
        experts,
        skills,
        connectorList,
        teamPresets,
        proposals,
        channelsRes,
        events,
      ] = await Promise.all([
        fetchEmployeesState(),
        fetchTasks().catch(() => []),
        fetchEmployeeTeams().catch(() => []),
        fetchTeamRuns().catch(() => []),
        fetchInstalledExperts().catch(() => []),
        fetchInstalledSkills().catch(() => []),
        fetchConnectorsStatus().catch(() => []),
        fetchInstalledTeams().catch(() => []),
        fetchMemoryProposals().catch(() => []),
        fetchImChannels().catch(() => ({ items: [], bridgePrefix: '' })),
        fetchImEvents({ limit: 30 }).catch(() => []),
      ])
      setEmployees(state.employees ?? [])
      setTasks(taskList)
      setTemplates(state.templates ?? [])
      setTeams(teamList)
      setTeamRuns(runList)
      setInstalledExperts(experts)
      setInstalledSkills(skills)
      setConnectors(connectorList)
      setInstalledTeams(teamPresets)
      setMemoryProposals(proposals)
      setImChannels(channelsRes.items ?? [])
      setImEvents(events)
    } catch (err) {
      if (!silent) {
        showToast(err instanceof Error ? err.message : '加载数字员工数据失败', 'error')
      }
    } finally {
      if (!silent) setLoading(false)
    }
  }, [showToast])

  useEffect(() => {
    void refreshAll(false)
  }, [refreshAll])

  // Adaptive 2s/5s visibility-gated polling
  const hasActiveWork =
    tasks.some((t) => t.status === 'queued' || t.status === 'running') ||
    teamRuns.some((r) => r.status === 'running')

  useEffect(() => {
    const intervalMs = hasActiveWork ? 2000 : 5000
    const timer = window.setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
      void refreshAll(true)
    }, intervalMs)
    return () => window.clearInterval(timer)
  }, [hasActiveWork, refreshAll])

  const switchTab = (tab: NavTab, employeeId: string | null = null, teamId: string | null = null) => {
    setActiveTab(tab)
    setSelectedEmployeeId(employeeId)
    setSelectedTeamId(teamId)
    void refreshAll(true)
  }

  const handleCopySessionId = (sessionId: string) => {
    try {
      void navigator.clipboard?.writeText(sessionId)
    } catch {
      // ignore clipboard errors
    }
    showToast(`已复制会话 ID: ${sessionId}`, 'success')
  }

  const handleExportEmployee = async (id: string) => {
    try {
      const bundle = await exportEmployeeBundle(id)
      const emp = employees.find((e) => e.id === id)
      setExportModal({ bundle, name: emp?.name || id })
    } catch (err) {
      showToast(err instanceof Error ? err.message : '导出失败', 'error')
    }
  }

  const handleOpenEditor = (
    initialEmployee?: DigitalEmployeeProfile,
    initialDraft?: EmployeeDraftResult,
  ) => {
    setEditorState({ initialEmployee, initialDraft })
  }

  const inboxCount =
    tasks.filter((t) => t.status === 'waiting_approval').length +
    teamRuns.filter((r) => r.status === 'waiting_confirm').length +
    memoryProposals.filter((p) => p.status === 'pending').length

  return (
    <div className="emp-root">
      <style>{EMPLOYEES_CSS}</style>

      {/* Left Navigation */}
      <aside className="emp-nav">
        <div className="emp-nav-brand">
          <span className="emp-nav-brand-title">数字员工</span>
          <span className="emp-nav-brand-badge">Workspace</span>
        </div>

        <div className="emp-nav-group">
          <div className="emp-nav-group-label">工作管理</div>
          <button
            type="button"
            className={`emp-nav-item ${activeTab === 'work' ? 'active' : ''}`}
            onClick={() => switchTab('work')}
          >
            <span className="emp-nav-item-left">
              <NavIcon kind="work" />
              <span className="emp-nav-item-text">工作台</span>
            </span>
            {inboxCount > 0 && <span className="emp-nav-badge">{inboxCount}</span>}
          </button>
          <button
            type="button"
            className={`emp-nav-item ${activeTab === 'work-center' ? 'active' : ''}`}
            onClick={() => switchTab('work-center')}
          >
            <span className="emp-nav-item-left">
              <NavIcon kind="work-center" />
              <span className="emp-nav-item-text">自主工作</span>
            </span>
          </button>
        </div>

        <div className="emp-nav-group">
          <div className="emp-nav-group-label">员工资源</div>
          <button
            type="button"
            className={`emp-nav-item ${
              activeTab === 'directory' && !selectedEmployeeId ? 'active' : ''
            }`}
            onClick={() => switchTab('directory', null)}
          >
            <span className="emp-nav-item-left">
              <NavIcon kind="directory" />
              <span className="emp-nav-item-text">数字员工</span>
            </span>
            <span className="emp-nav-count">{employees.length}</span>
          </button>
          <button
            type="button"
            className={`emp-nav-item ${activeTab === 'market' ? 'active' : ''}`}
            onClick={() => switchTab('market')}
          >
            <span className="emp-nav-item-left">
              <NavIcon kind="market" />
              <span className="emp-nav-item-text">招聘市场</span>
            </span>
          </button>
          <button
            type="button"
            className={`emp-nav-item ${activeTab === 'teams' ? 'active' : ''}`}
            onClick={() => switchTab('teams')}
          >
            <span className="emp-nav-item-left">
              <NavIcon kind="teams" />
              <span className="emp-nav-item-text">群组与流程</span>
            </span>
            <span className="emp-nav-count">{teams.length}</span>
          </button>
          <button
            type="button"
            className={`emp-nav-item ${activeTab === 'resources' ? 'active' : ''}`}
            onClick={() => switchTab('resources')}
          >
            <span className="emp-nav-item-left">
              <NavIcon kind="resources" />
              <span className="emp-nav-item-text">能力与资源</span>
            </span>
          </button>
        </div>

        {employees.length > 0 && (
          <>
            <div className="emp-nav-divider" />
            <div className="emp-nav-group">
              <div className="emp-nav-group-label">员工 ({employees.length})</div>
              <div className="emp-nav-quick-list">
                {employees.slice(0, 8).map((emp) => {
                  const busy = tasks.some(
                    (t) => t.employeeId === emp.id && t.status === 'running',
                  )
                  return (
                    <button
                      key={emp.id}
                      type="button"
                      className={`emp-nav-item ${
                        activeTab === 'directory' && selectedEmployeeId === emp.id
                          ? 'active'
                          : ''
                      }`}
                      onClick={() => switchTab('directory', emp.id)}
                    >
                      <span className="emp-nav-item-left">
                        <span
                          className={`emp-nav-dot ${
                            busy ? 'busy' : emp.enabled ? 'online' : ''
                          }`}
                        />
                        <span className="emp-nav-item-text">{emp.name}</span>
                      </span>
                    </button>
                  )
                })}
              </div>
            </div>
          </>
        )}

        {teams.length > 0 && (
          <div className="emp-nav-group">
            <div className="emp-nav-group-label">群组 ({teams.length})</div>
            <div className="emp-nav-quick-list">
              {teams.slice(0, 5).map((team) => (
                <button
                  key={team.id}
                  type="button"
                  className="emp-nav-item"
                  onClick={() => switchTab('teams')}
                >
                  <span className="emp-nav-item-left">
                    <span className="emp-nav-item-text">{team.name}</span>
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}
      </aside>

      {/* Main Content */}
      <main className="emp-main">
        <div className="emp-scroll">
          {loading && employees.length === 0 ? (
            <div className="emp-container">
              <div className="emp-empty">正在加载数字员工工作台...</div>
            </div>
          ) : activeTab === 'work' ? (
            <WorkManagementView
              employees={employees}
              tasks={tasks}
              teams={teams}
              teamRuns={teamRuns}
              memoryProposals={memoryProposals}
              onDispatchTask={async (employeeId, prompt) => {
                await triggerTask({ employeeId, prompt })
                showToast('任务已派发', 'success')
                await refreshAll(true)
              }}
              onApproveTask={async (taskId, approved) => {
                await approveTask({ taskId, decision: approved ? 'approved' : 'rejected' })
                showToast(approved ? '已批准执行' : '已拒绝任务', 'success')
                await refreshAll(true)
              }}
              onCancelTask={async (taskId) => {
                await cancelTask(taskId)
                showToast('任务已取消', 'info')
                await refreshAll(true)
              }}
              onRetryTask={async (taskId) => {
                await retryTask(taskId)
                showToast('已重新派发任务', 'success')
                await refreshAll(true)
              }}
              onConfirmTeamRun={async (runId, approved) => {
                await confirmTeamRun({ runId, decision: approved ? 'approve' : 'reject' })
                showToast(approved ? '已确认继续执行' : '已取消群组运行', 'success')
                await refreshAll(true)
              }}
              onResolveProposal={async (proposalId, decision) => {
                await resolveMemoryProposal({
                  proposalId,
                  decision: decision === 'approved' ? 'accept' : 'dismiss',
                })
                showToast(decision === 'approved' ? '已采纳记忆提案' : '已忽略记忆提案', 'success')
                await refreshAll(true)
              }}
              onOpenSession={onOpenSession}
              onNavigate={(tab) => switchTab(tab)}
              onCopySessionId={handleCopySessionId}
            />
          ) : activeTab === 'work-center' ? (
            <WorkCenterView
              employees={employees}
              teams={teams}
              imChannels={imChannels}
              imEvents={imEvents}
              onDispatchTask={async (employeeId, prompt) => {
                await triggerTask({ employeeId, prompt })
                showToast('已触发试跑任务', 'success')
                await refreshAll(true)
              }}
              onRefreshIm={() => refreshAll(true)}
              onToast={showToast}
            />
          ) : activeTab === 'directory' ? (
            <EmployeeDirectoryView
              employees={employees}
              tasks={tasks}
              memoryProposals={memoryProposals}
              skills={installedSkills}
              connectors={connectors}
              selectedEmployeeId={selectedEmployeeId}
              onSelectEmployee={(id) => setSelectedEmployeeId(id)}
              onSaveEmployee={async (input) => {
                await saveEmployee(input)
                showToast('员工信息已保存', 'success')
                await refreshAll(true)
              }}
              onDeleteEmployee={async (id) => {
                await deleteEmployee(id)
                showToast('员工已移除', 'info')
                await refreshAll(true)
              }}
              onExportEmployee={handleExportEmployee}
              onDispatchTask={async (employeeId, prompt) => {
                await triggerTask({ employeeId, prompt })
                showToast('任务已派发', 'success')
                await refreshAll(true)
              }}
              onCancelTask={async (taskId) => {
                await cancelTask(taskId)
                showToast('任务已取消', 'info')
                await refreshAll(true)
              }}
              onRetryTask={async (taskId) => {
                await retryTask(taskId)
                showToast('已重新派发任务', 'success')
                await refreshAll(true)
              }}
              onResolveProposal={async (proposalId, decision) => {
                await resolveMemoryProposal({
                  proposalId,
                  decision: decision === 'approved' ? 'accept' : 'dismiss',
                })
                showToast(decision === 'approved' ? '已采纳记忆提案' : '已忽略记忆提案', 'success')
                await refreshAll(true)
              }}
              onOpenSession={onOpenSession}
              onCopySessionId={handleCopySessionId}
              onNavigateMarket={() => switchTab('market')}
              onOpenEditor={handleOpenEditor}
              onToast={showToast}
            />
          ) : activeTab === 'market' ? (
            <RecruitmentMarketView
              templates={templates}
              installedExperts={installedExperts}
              onInstallTemplate={async (tpl) => {
                const res = await saveEmployee({
                  name: tpl.name,
                  roleTitle: tpl.roleTitle,
                  responsibilities: tpl.responsibilities,
                  workflow: tpl.workflow,
                  redlines: tpl.redlines,
                  approvalPolicy: tpl.defaultApprovalPolicy,
                  skillIds: [...tpl.suggestedSkillIds],
                  connectorIds: [...tpl.suggestedConnectorIds],
                  enabled: true,
                })
                showToast(`${tpl.name} 已上岗`, 'success')
                await refreshAll(true)
                if (res?.employee?.id) {
                  switchTab('directory', res.employee.id)
                }
              }}
              onSaveEmployee={async (input) => {
                const res = await saveEmployee(input)
                showToast(`${input.name} 已上岗`, 'success')
                await refreshAll(true)
                if (res?.employee?.id) {
                  switchTab('directory', res.employee.id)
                }
              }}
              onDraftEmployee={(goal) => draftEmployee(goal)}
              onOpenEditor={handleOpenEditor}
              onImportBundle={async (bundle) => {
                await importEmployeeBundle(bundle)
                showToast('员工包导入成功', 'success')
                await refreshAll(true)
              }}
              onToast={showToast}
            />
          ) : activeTab === 'resources' ? (
            <ResourcesView
              skills={installedSkills}
              connectors={connectors}
              experts={installedExperts}
              installedTeams={installedTeams}
              teams={teams}
              employees={employees}
              onInstallExpert={async (exp) => {
                const res = await saveEmployee({
                  name: exp.name,
                  roleTitle: '专家数字员工',
                  responsibilities: exp.description || `基于专家 ${exp.name} 执行任务`,
                  enabled: true,
                })
                showToast(`${exp.name} 已上岗`, 'success')
                await refreshAll(true)
                if (res?.employee?.id) {
                  switchTab('directory', res.employee.id)
                }
              }}
              onNavigateTeams={(teamId) => switchTab('teams', null, teamId ?? null)}
              onBindResource={async (kind, resourceId, employeeIds) => {
                const results = await Promise.allSettled(
                  employeeIds.map((id) => {
                    const target = employees.find((item) => item.id === id)
                    if (!target) return Promise.resolve(null)
                    const nextSkills = new Set(target.skillIds)
                    const nextConnectors = new Set(target.connectorIds)
                    if (kind === 'skill') nextSkills.add(resourceId)
                    else nextConnectors.add(resourceId)
                    return saveEmployee({
                      id: target.id,
                      name: target.name,
                      roleTitle: target.roleTitle,
                      skillIds: [...nextSkills],
                      connectorIds: [...nextConnectors],
                    })
                  }),
                )
                const failed = results.filter((item) => item.status === 'rejected').length
                await refreshAll(true)
                if (failed > 0) {
                  showToast(`有 ${failed} 位数字员工绑定失败，请重试`, 'error')
                }
              }}
              onRefresh={() => void refreshAll(true)}
              onToast={showToast}
            />
          ) : (
            <TeamsView
              employees={employees}
              teams={teams}
              teamRuns={teamRuns}
              installedTeams={installedTeams}
              selectedTeamId={selectedTeamId}
              onRefreshAll={() => refreshAll(true)}
              onRefreshRuns={() => refreshAll(true)}
              onNotice={(msg) => showToast(msg, 'info')}
            />
          )}
        </div>
      </main>

      {editorState && (
        <EmployeeEditorModal
          initialEmployee={editorState.initialEmployee}
          initialDraft={editorState.initialDraft}
          skills={installedSkills}
          connectors={connectors}
          onClose={() => setEditorState(null)}
          onSaved={() => {
            setEditorState(null)
            showToast('员工配置已保存', 'success')
            void refreshAll(true)
          }}
          onTriggered={(msg) => {
            showToast(msg, 'success')
            void refreshAll(true)
          }}
        />
      )}

      {exportModal && (
        <ShareBundleModal
          mode="export"
          kind="yunwork-employee-bundle"
          title="导出数字员工包"
          exportBundle={exportModal.bundle}
          exportName={exportModal.name}
          onClose={() => setExportModal(null)}
        />
      )}

      {toast && (
        <div key={toast.id} className={`emp-toast ${toast.kind}`}>
          <span>{toast.message}</span>
        </div>
      )}
    </div>
  )
}
