import {
  YUNWORK_ROUTES,
  type BoardSummary,
  type BoardTaskItem,
  type DigitalEmployeeApprovalPolicy,
  type DigitalEmployeeImChannel,
  type DigitalEmployeeProfile,
  type DigitalEmployeeSecurityConfig,
  type DigitalEmployeeSecurityResponse,
  type DigitalEmployeeTaskRun,
  type DigitalEmployeeTaskStatus,
  type DigitalEmployeeTeam,
  type DigitalEmployeeTeamMode,
  type DigitalEmployeeTeamRun,
  type DigitalEmployeeTemplate,
  type DigitalEmployeeTriggerType,
  type EmployeeDraftResult,
  type EmployeeMemoryCategory,
  type EmployeeMemoryEntry,
  type EmployeeMemoryProposal,
  type FsBrowseErrorCode,
  type FsBrowseListing,
  type HumanActionItem,
  type ImChannelPlatform,
  type ImInboundEventRecord,
  type ImKeywordRoute,
  type MemoryDiffResult,
  type MemoryProposalStatus,
  type TaskDetailResponse,
  type TeamSopDraftResult,
  type YunworkConnectorsStatusResponse,
  type YunworkConnectorState,
  type YunworkEmployeeShareBundle,
  type YunworkPluginsResponse,
  type YunworkResourceInstallResult,
  type YunworkResourceItem,
  type YunworkResourceKind,
  type YunworkResourcesResponse,
  type YunworkTeamShareBundle,
} from '../../shared.js'
import { fetchHubJson } from '../hub/hub-http.js'

export interface EmployeesStateResponse {
  readonly employees: readonly DigitalEmployeeProfile[]
  readonly templates: readonly DigitalEmployeeTemplate[]
  readonly webhookPrefix: string
}

export interface SaveEmployeeTriggerPayload {
  readonly id?: string
  readonly type: DigitalEmployeeTriggerType
  readonly enabled?: boolean
  readonly label: string
  readonly promptTemplate: string
  readonly intervalMinutes?: number
  readonly cronExpr?: string
  readonly rotateWebhookToken?: boolean
  readonly delivery?: {
    readonly kind: 'task' | 'im'
    readonly channelIds: readonly string[]
  }
}

export interface SaveEmployeePayload {
  readonly id?: string
  readonly fromExpertId?: string
  readonly name: string
  readonly roleTitle: string
  readonly enabled?: boolean
  readonly responsibilities?: string
  readonly workflow?: string
  readonly redlines?: string
  readonly skillIds?: readonly string[]
  readonly connectorIds?: readonly string[]
  readonly approvalPolicy?: DigitalEmployeeApprovalPolicy
  readonly cwd?: string
  readonly triggers?: readonly SaveEmployeeTriggerPayload[]
  readonly security?: DigitalEmployeeSecurityConfig | null
}

export interface SaveEmployeeResponse {
  readonly employee: DigitalEmployeeProfile
  readonly createdWebhookTokens: Readonly<Record<string, string>>
}

export async function fetchEmployeesState(): Promise<EmployeesStateResponse> {
  return fetchHubJson<EmployeesStateResponse>(YUNWORK_ROUTES.employees)
}

export async function saveEmployee(payload: SaveEmployeePayload): Promise<SaveEmployeeResponse> {
  return fetchHubJson<SaveEmployeeResponse>(YUNWORK_ROUTES.employeeSave, {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export async function deleteEmployee(id: string): Promise<{ readonly ok: boolean }> {
  return fetchHubJson<{ readonly ok: boolean }>(YUNWORK_ROUTES.employeeDelete, {
    method: 'POST',
    body: JSON.stringify({ id }),
  })
}

export async function fetchEmployeeMemories(
  employeeId: string,
): Promise<readonly EmployeeMemoryEntry[]> {
  const qs = new URLSearchParams({ employeeId })
  const res = await fetchHubJson<{ readonly items: readonly EmployeeMemoryEntry[] }>(
    `${YUNWORK_ROUTES.employeeMemories}?${qs.toString()}`,
  )
  return res.items
}

export async function saveEmployeeMemory(payload: {
  readonly employeeId: string
  readonly action?: 'delete'
  readonly id?: string
  readonly title?: string
  readonly category?: EmployeeMemoryCategory
  readonly content?: string
  readonly enabled?: boolean
  readonly reason?: string
}): Promise<{ readonly item?: EmployeeMemoryEntry; readonly ok?: boolean }> {
  return fetchHubJson<{ readonly item?: EmployeeMemoryEntry; readonly ok?: boolean }>(
    YUNWORK_ROUTES.employeeMemorySave,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
  )
}

export async function rollbackEmployeeMemory(payload: {
  readonly employeeId: string
  readonly memoryId: string
  readonly targetRevisionId: string
  readonly reason?: string
}): Promise<{ readonly item: EmployeeMemoryEntry }> {
  return fetchHubJson<{ readonly item: EmployeeMemoryEntry }>(
    YUNWORK_ROUTES.employeeMemoryRollback,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
  )
}

export interface TaskListResult {
  readonly items: readonly DigitalEmployeeTaskRun[]
  /** Ids of tasks that stopped to ask the owner a question. */
  readonly pendingQuestionTaskIds: readonly string[]
}

export async function fetchTasks(filter?: {
  readonly employeeId?: string
  readonly status?: DigitalEmployeeTaskStatus
  readonly triggerType?: DigitalEmployeeTriggerType
  readonly limit?: number
}): Promise<TaskListResult> {
  const qs = new URLSearchParams()
  if (filter?.employeeId) qs.set('employeeId', filter.employeeId)
  if (filter?.status) qs.set('status', filter.status)
  if (filter?.triggerType) qs.set('triggerType', filter.triggerType)
  if (filter?.limit) qs.set('limit', String(filter.limit))
  const suffix = qs.toString() ? `?${qs.toString()}` : ''
  const res = await fetchHubJson<{
    readonly items?: readonly DigitalEmployeeTaskRun[]
    readonly pendingQuestionTaskIds?: readonly string[]
  }>(`${YUNWORK_ROUTES.tasks}${suffix}`)
  return {
    items: res.items ?? [],
    pendingQuestionTaskIds: res.pendingQuestionTaskIds ?? [],
  }
}

export async function triggerTask(payload: {
  readonly employeeId: string
  readonly triggerId?: string
  readonly prompt?: string
  readonly cwd?: string
  readonly reuseSessionId?: string
  readonly reuseTaskId?: string
  readonly retry?: boolean
  readonly model?: string
  readonly provider?: string
}): Promise<{ readonly task: DigitalEmployeeTaskRun }> {
  return fetchHubJson<{ readonly task: DigitalEmployeeTaskRun }>(YUNWORK_ROUTES.taskTrigger, {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export async function cancelTask(taskId: string, reason?: string): Promise<{ readonly task: DigitalEmployeeTaskRun }> {
  return fetchHubJson<{ readonly task: DigitalEmployeeTaskRun }>(YUNWORK_ROUTES.taskCancel, {
    method: 'POST',
    body: JSON.stringify({ taskId, ...(reason?.trim() ? { reason: reason.trim() } : {}) }),
  })
}

export async function retryTask(taskId: string): Promise<{ readonly task: DigitalEmployeeTaskRun }> {
  return fetchHubJson<{ readonly task: DigitalEmployeeTaskRun }>(YUNWORK_ROUTES.taskRetry, {
    method: 'POST',
    body: JSON.stringify({ taskId }),
  })
}

export async function approveTask(payload: {
  readonly taskId: string
  readonly decision: 'approved' | 'rejected'
  readonly feedback?: string
}): Promise<{ readonly task: DigitalEmployeeTaskRun }> {
  return fetchHubJson<{ readonly task: DigitalEmployeeTaskRun }>(YUNWORK_ROUTES.taskApprove, {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export async function fetchInstalledExperts(): Promise<readonly YunworkResourceItem[]> {
  const res = await fetchHubJson<YunworkResourcesResponse>(
    `${YUNWORK_ROUTES.resources}?kind=expert&installed=true&limit=100`,
  )
  return res.items
}

export async function fetchInstalledSkills(): Promise<readonly YunworkResourceItem[]> {
  const res = await fetchHubJson<YunworkResourcesResponse>(
    `${YUNWORK_ROUTES.resources}?kind=skill&installed=true&limit=100`,
  )
  return res.items
}

export async function fetchConnectorsStatus(): Promise<readonly YunworkConnectorState[]> {
  const res = await fetchHubJson<YunworkConnectorsStatusResponse>(YUNWORK_ROUTES.connectorsStatus)
  return res.items
}

export async function fetchInstalledTeams(): Promise<readonly YunworkResourceItem[]> {
  const res = await fetchHubJson<YunworkResourcesResponse>(
    `${YUNWORK_ROUTES.resources}?kind=team&installed=true&limit=100`,
  )
  return res.items
}

/** Read the guard configuration the settings page edits, together with its catalogue. */
export async function fetchEmployeeSecurity(employeeId: string): Promise<DigitalEmployeeSecurityResponse> {
  const qs = new URLSearchParams({ employeeId })
  return fetchHubJson<DigitalEmployeeSecurityResponse>(
    `${YUNWORK_ROUTES.employeeSecurity}?${qs.toString()}`,
  )
}

/** Persist one employee's guard configuration. */
export async function saveEmployeeSecurity(
  employeeId: string,
  security: DigitalEmployeeSecurityConfig,
): Promise<{ readonly employee: DigitalEmployeeProfile; readonly security: DigitalEmployeeSecurityConfig }> {
  return fetchHubJson<{ readonly employee: DigitalEmployeeProfile; readonly security: DigitalEmployeeSecurityConfig }>(
    YUNWORK_ROUTES.employeeSecuritySave,
    { method: 'POST', body: JSON.stringify({ employeeId, security }) },
  )
}

/** Payload shape shared by the three resource queries the capability hub needs. */
export async function fetchResources(query: {
  readonly kind: YunworkResourceKind
  readonly installed?: boolean
  readonly q?: string
  readonly limit?: number
  readonly offset?: number
}): Promise<YunworkResourcesResponse> {
  const qs = new URLSearchParams({ kind: query.kind })
  if (query.installed !== undefined) qs.set('installed', query.installed ? 'true' : 'false')
  if (query.q?.trim()) qs.set('q', query.q.trim())
  if (query.limit) qs.set('limit', String(query.limit))
  if (query.offset) qs.set('offset', String(query.offset))
  return fetchHubJson<YunworkResourcesResponse>(`${YUNWORK_ROUTES.resources}?${qs.toString()}`)
}

/** Install one capability hub resource into the active profile. */
export async function installResource(item: YunworkResourceItem): Promise<YunworkResourceInstallResult> {
  return fetchHubJson<YunworkResourceInstallResult>(YUNWORK_ROUTES.resourceInstall, {
    method: 'POST',
    body: JSON.stringify(item),
  })
}

/** Remove one installed resource from the active profile. */
export async function uninstallResource(item: Pick<YunworkResourceItem, 'id' | 'kind'>): Promise<{ readonly ok: boolean }> {
  return fetchHubJson<{ readonly ok: boolean }>(YUNWORK_ROUTES.resourceUninstall, {
    method: 'POST',
    body: JSON.stringify({ id: item.id, kind: item.kind }),
  })
}

/** Ask the Host to connect one connector (authorization may open a browser window). */
export async function connectConnector(id: string): Promise<YunworkConnectorState> {
  return fetchHubJson<YunworkConnectorState>(YUNWORK_ROUTES.connectorConnect, {
    method: 'POST',
    body: JSON.stringify({ id }),
  })
}

/** Drop one connector's authorization. */
export async function disconnectConnector(id: string): Promise<YunworkConnectorState> {
  return fetchHubJson<YunworkConnectorState>(YUNWORK_ROUTES.connectorDisconnect, {
    method: 'POST',
    body: JSON.stringify({ id }),
  })
}

/** Re-check one connector's reachability and credentials. */
export async function verifyConnector(id: string): Promise<YunworkConnectorState> {
  return fetchHubJson<YunworkConnectorState>(YUNWORK_ROUTES.connectorVerify, {
    method: 'POST',
    body: JSON.stringify({ id }),
  })
}

/** The installed plugin bundles the capability hub may switch on or off. */
export async function fetchPlugins(): Promise<YunworkPluginsResponse> {
  return fetchHubJson<YunworkPluginsResponse>(YUNWORK_ROUTES.plugins)
}

/** Switch one bundle or one plugin row, and read the list back. */
export async function togglePlugin(input: {
  readonly kind: 'bundle' | 'plugin'
  readonly id: string
  readonly enabled: boolean
}): Promise<YunworkPluginsResponse> {
  return fetchHubJson<YunworkPluginsResponse>(YUNWORK_ROUTES.pluginToggle, {
    method: 'POST',
    body: JSON.stringify(input),
  })
}

export async function fetchEmployeeTeams(): Promise<readonly DigitalEmployeeTeam[]> {
  const res = await fetchHubJson<{ readonly items: readonly DigitalEmployeeTeam[] }>(
    YUNWORK_ROUTES.employeeTeams,
  )
  return res.items
}

export async function saveEmployeeTeam(payload: {
  readonly id?: string
  readonly fromTeamId?: string
  readonly name?: string
  readonly description?: string
  readonly enabled?: boolean
  readonly mode?: DigitalEmployeeTeamMode
  readonly steps?: readonly {
    readonly id?: string
    readonly employeeId: string
    readonly roleLabel: string
    readonly instructionTemplate: string
    readonly requireHumanConfirm?: boolean
  }[]
}): Promise<{ readonly team: DigitalEmployeeTeam }> {
  return fetchHubJson<{ readonly team: DigitalEmployeeTeam }>(YUNWORK_ROUTES.employeeTeamSave, {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export async function deleteEmployeeTeam(id: string): Promise<{ readonly ok: boolean }> {
  return fetchHubJson<{ readonly ok: boolean }>(YUNWORK_ROUTES.employeeTeamDelete, {
    method: 'POST',
    body: JSON.stringify({ id }),
  })
}

export async function fetchTeamRuns(filter?: {
  readonly teamId?: string
  readonly limit?: number
}): Promise<readonly DigitalEmployeeTeamRun[]> {
  const qs = new URLSearchParams()
  if (filter?.teamId) qs.set('teamId', filter.teamId)
  if (filter?.limit) qs.set('limit', String(filter.limit))
  const suffix = qs.toString() ? `?${qs.toString()}` : ''
  const res = await fetchHubJson<{ readonly items: readonly DigitalEmployeeTeamRun[] }>(
    `${YUNWORK_ROUTES.employeeTeamRuns}${suffix}`,
  )
  return res.items
}

export async function triggerTeamRun(payload: {
  readonly teamId: string
  readonly goal: string
}): Promise<{ readonly run: DigitalEmployeeTeamRun }> {
  return fetchHubJson<{ readonly run: DigitalEmployeeTeamRun }>(
    YUNWORK_ROUTES.employeeTeamTrigger,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
  )
}

export async function confirmTeamRun(payload: {
  readonly runId: string
  readonly decision: 'approve' | 'reject'
  readonly feedback?: string
}): Promise<{ readonly run: DigitalEmployeeTeamRun }> {
  return fetchHubJson<{ readonly run: DigitalEmployeeTeamRun }>(
    YUNWORK_ROUTES.employeeTeamConfirm,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
  )
}

export async function cancelTeamRun(runId: string): Promise<{ readonly run: DigitalEmployeeTeamRun }> {
  return fetchHubJson<{ readonly run: DigitalEmployeeTeamRun }>(
    YUNWORK_ROUTES.employeeTeamCancel,
    {
      method: 'POST',
      body: JSON.stringify({ runId }),
    },
  )
}

export async function fetchMemoryProposals(filter?: {
  readonly employeeId?: string
  readonly status?: MemoryProposalStatus
}): Promise<readonly EmployeeMemoryProposal[]> {
  const qs = new URLSearchParams()
  if (filter?.employeeId) qs.set('employeeId', filter.employeeId)
  if (filter?.status) qs.set('status', filter.status)
  const suffix = qs.toString() ? `?${qs.toString()}` : ''
  const res = await fetchHubJson<{ readonly items: readonly EmployeeMemoryProposal[] }>(
    `${YUNWORK_ROUTES.employeeMemoryProposals}${suffix}`,
  )
  return res.items
}

export async function resolveMemoryProposal(payload: {
  readonly proposalId: string
  readonly decision: 'accept' | 'dismiss'
  readonly override?: {
    readonly title?: string
    readonly content?: string
    readonly category?: EmployeeMemoryCategory
  }
}): Promise<{ readonly proposal: EmployeeMemoryProposal }> {
  return fetchHubJson<{ readonly proposal: EmployeeMemoryProposal }>(
    YUNWORK_ROUTES.employeeMemoryProposalResolve,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
  )
}

export async function fetchImChannels(): Promise<{
  readonly items: readonly DigitalEmployeeImChannel[]
  readonly bridgePrefix: string
}> {
  return fetchHubJson<{
    readonly items: readonly DigitalEmployeeImChannel[]
    readonly bridgePrefix: string
  }>(YUNWORK_ROUTES.imChannels)
}

export async function saveImChannel(payload: {
  readonly id?: string
  readonly name: string
  readonly platform?: ImChannelPlatform
  readonly enabled?: boolean
  readonly defaultEmployeeId?: string
  readonly defaultTeamId?: string
  readonly keywordRoutes?: readonly ImKeywordRoute[]
  readonly outboundWebhookUrl?: string
  readonly rotateToken?: boolean
}): Promise<{ readonly channel: DigitalEmployeeImChannel; readonly createdToken?: string }> {
  return fetchHubJson<{ readonly channel: DigitalEmployeeImChannel; readonly createdToken?: string }>(
    YUNWORK_ROUTES.imChannelSave,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
  )
}

export async function deleteImChannel(id: string): Promise<{ readonly ok: boolean }> {
  return fetchHubJson<{ readonly ok: boolean }>(YUNWORK_ROUTES.imChannelDelete, {
    method: 'POST',
    body: JSON.stringify({ id }),
  })
}

export async function fetchImEvents(filter?: {
  readonly channelId?: string
  readonly limit?: number
}): Promise<readonly ImInboundEventRecord[]> {
  const qs = new URLSearchParams()
  if (filter?.channelId) qs.set('channelId', filter.channelId)
  if (filter?.limit) qs.set('limit', String(filter.limit))
  const suffix = qs.toString() ? `?${qs.toString()}` : ''
  const res = await fetchHubJson<{ readonly items: readonly ImInboundEventRecord[] }>(
    `${YUNWORK_ROUTES.imEvents}${suffix}`,
  )
  return res.items
}

export async function simulateImMessage(payload: {
  readonly channelId: string
  readonly threadId: string
  readonly senderName?: string
  readonly text: string
}): Promise<{ readonly event: ImInboundEventRecord }> {
  return fetchHubJson<{ readonly event: ImInboundEventRecord }>(YUNWORK_ROUTES.imSimulate, {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export async function draftEmployee(prompt: string): Promise<EmployeeDraftResult> {
  return fetchHubJson<EmployeeDraftResult>(YUNWORK_ROUTES.employeeDraft, {
    method: 'POST',
    body: JSON.stringify({ prompt }),
  })
}

export async function exportEmployeeBundle(
  id: string,
  includeMemories = true,
): Promise<{ readonly bundle: YunworkEmployeeShareBundle }> {
  const qs = new URLSearchParams({ id, includeMemories: includeMemories ? '1' : '0' })
  return fetchHubJson<{ readonly bundle: YunworkEmployeeShareBundle }>(
    `${YUNWORK_ROUTES.employeeExport}?${qs.toString()}`,
  )
}

export async function importEmployeeBundle(bundle: unknown): Promise<{
  readonly employee: DigitalEmployeeProfile
  readonly createdWebhookTokens: Readonly<Record<string, string>>
  readonly importedMemoriesCount: number
}> {
  return fetchHubJson(YUNWORK_ROUTES.employeeImport, {
    method: 'POST',
    body: JSON.stringify({ bundle }),
  })
}

export async function draftTeamSop(prompt: string): Promise<TeamSopDraftResult> {
  return fetchHubJson<TeamSopDraftResult>(YUNWORK_ROUTES.employeeTeamDraft, {
    method: 'POST',
    body: JSON.stringify({ prompt }),
  })
}

export async function rollbackTeamSop(
  teamId: string,
  targetRevisionId: string,
): Promise<{ readonly team: DigitalEmployeeTeam }> {
  return fetchHubJson<{ readonly team: DigitalEmployeeTeam }>(
    YUNWORK_ROUTES.employeeTeamRollback,
    {
      method: 'POST',
      body: JSON.stringify({ teamId, targetRevisionId }),
    },
  )
}

export async function exportTeamBundle(
  id: string,
): Promise<{ readonly bundle: YunworkTeamShareBundle }> {
  const qs = new URLSearchParams({ id })
  return fetchHubJson<{ readonly bundle: YunworkTeamShareBundle }>(
    `${YUNWORK_ROUTES.employeeTeamExport}?${qs.toString()}`,
  )
}

export async function importTeamBundle(bundle: unknown): Promise<{
  readonly team: DigitalEmployeeTeam
  readonly createdEmployeesCount: number
}> {
  return fetchHubJson(YUNWORK_ROUTES.employeeTeamImport, {
    method: 'POST',
    body: JSON.stringify({ bundle }),
  })
}

export async function fetchEmployeeSessionMessages(params: {
  readonly employeeId: string
  readonly sessionId?: string
  readonly taskId?: string
}): Promise<{
  readonly items: readonly import('../../shared.js').EmployeeSessionMessage[]
  readonly pendingQuestion?: import('../../shared.js').EmployeePendingQuestion
}> {
  const qs = new URLSearchParams({ employeeId: params.employeeId })
  if (params.sessionId) qs.set('sessionId', params.sessionId)
  if (params.taskId) qs.set('taskId', params.taskId)
  const data = await fetchHubJson<{
    readonly items: readonly import('../../shared.js').EmployeeSessionMessage[]
    readonly pendingQuestion?: import('../../shared.js').EmployeePendingQuestion
  }>(`${YUNWORK_ROUTES.employeeSessionMessages}?${qs.toString()}`)
  return {
    items: data.items ?? [],
    ...(data.pendingQuestion ? { pendingQuestion: data.pendingQuestion } : {}),
  }
}

export async function answerEmployeeQuestion(payload: {
  readonly taskId: string
  readonly answers?: ReadonlyArray<{
    readonly id: string
    readonly selected: readonly string[]
    readonly custom?: string
  }>
  readonly skipped?: boolean
}): Promise<{ readonly ok: boolean }> {
  return fetchHubJson(YUNWORK_ROUTES.employeeAnswerQuestion, {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export async function fetchEmployeeModels(): Promise<import('../../shared.js').EmployeeModelsResponse> {
  return fetchHubJson<import('../../shared.js').EmployeeModelsResponse>(YUNWORK_ROUTES.employeeModels)
}

/** Why a folder-browser request failed, including the machine code the route sent. */
export type FsBrowseFailureCode = FsBrowseErrorCode | 'network-error' | 'unknown-error'

/** The codes the folder-browser routes may answer with, for narrowing the wire value. */
const FS_BROWSE_CODES: readonly FsBrowseErrorCode[] = [
  'invalid-path',
  'not-a-directory',
  'directory-unreadable',
  'invalid-name',
  'exists',
  'create-failed',
]

/**
 * A folder-browser refusal.
 *
 * `fetchHubJson` collapses every failure into one `Error`, which loses the code
 * the dialog needs to decide between "mark the path field" and "show the level
 * as unreadable". These two routes are therefore read here, where the status and
 * the `error.code` are still visible.
 */
export class FsBrowseRequestError extends Error {
  readonly code: FsBrowseFailureCode

  /**
   * @param code - machine-readable reason, or the transport failure it was.
   * @param message - sentence to show as-is.
   */
  constructor(code: FsBrowseFailureCode, message: string) {
    super(message)
    this.name = 'FsBrowseRequestError'
    this.code = code
  }
}

/**
 * Narrow a wire value to the codes this client knows.
 * @param raw - the `error.code` the route sent, if any.
 * @returns the known code, or `unknown-error`.
 */
function asFsBrowseCode(raw: string | undefined): FsBrowseFailureCode {
  if (raw === undefined) return 'unknown-error'
  return FS_BROWSE_CODES.find((code) => code === raw) ?? 'unknown-error'
}

/**
 * One folder-browser call, unwrapping the `{ result }` envelope and keeping the
 * refusal code that {@link fetchHubJson} would have dropped.
 * @param url - route, with the query string already attached.
 * @param init - request options for POST bodies.
 * @returns the route's `result`.
 */
async function requestFsBrowse<T>(url: string, init?: RequestInit): Promise<T> {
  let res: Response
  try {
    res = await fetch(url, init)
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error)
    throw new FsBrowseRequestError('network-error', `无法连接本地服务：${detail}`)
  }
  const rawText = await res.text()
  let parsed: { result?: T; error?: { code?: string; message?: string } } | undefined
  if (rawText.trim() !== '') {
    try {
      parsed = JSON.parse(rawText) as { result?: T; error?: { code?: string; message?: string } }
    } catch {
      throw new FsBrowseRequestError('unknown-error', `返回内容不是合法 JSON（HTTP ${res.status}）`)
    }
  }
  if (!res.ok || parsed?.error !== undefined) {
    const message = parsed?.error?.message?.trim()
    throw new FsBrowseRequestError(
      asFsBrowseCode(parsed?.error?.code),
      message !== undefined && message !== '' ? message : `请求失败（HTTP ${res.status}）`,
    )
  }
  if (parsed?.result === undefined) {
    throw new FsBrowseRequestError('unknown-error', '本地服务没有返回文件夹内容')
  }
  return parsed.result
}

/**
 * Read one level of directories.
 * @param input - target directory (absent: the account's home), hidden policy and row bound.
 * @returns the level, its breadcrumbs and the filesystem roots.
 */
export async function browseEmployeeDirectories(input: {
  readonly path?: string
  readonly includeHidden?: boolean
  readonly limit?: number
}): Promise<FsBrowseListing> {
  const qs = new URLSearchParams()
  if (input.path !== undefined && input.path.trim() !== '') qs.set('path', input.path.trim())
  if (input.includeHidden === true) qs.set('includeHidden', 'true')
  if (input.limit !== undefined) qs.set('limit', String(input.limit))
  const suffix = qs.toString() === '' ? '' : `?${qs.toString()}`
  return requestFsBrowse<FsBrowseListing>(`${YUNWORK_ROUTES.employeeFsBrowse}${suffix}`)
}

/**
 * Create one child folder.
 * @param input - the parent directory and the single name to create.
 * @returns the absolute path of the created folder, as the Host reports it.
 */
export async function createEmployeeDirectory(input: {
  readonly path: string
  readonly name: string
}): Promise<string> {
  const res = await requestFsBrowse<{ readonly path?: string }>(YUNWORK_ROUTES.employeeFsMkdir, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(input),
  })
  return res.path ?? ''
}

export async function fetchBoardTasks(filter?: {
  readonly q?: string
  readonly status?: string
  readonly source?: string
  readonly assigneeId?: string
  readonly range?: '7d' | '30d' | '90d' | 'all'
}): Promise<{ readonly items: readonly BoardTaskItem[]; readonly summary: BoardSummary }> {
  const qs = new URLSearchParams()
  if (filter?.q) qs.set('q', filter.q)
  if (filter?.status) qs.set('status', filter.status)
  if (filter?.source) qs.set('source', filter.source)
  if (filter?.assigneeId) qs.set('assigneeId', filter.assigneeId)
  if (filter?.range) qs.set('range', filter.range)
  const suffix = qs.toString() ? `?${qs.toString()}` : ''
  return fetchHubJson<{ readonly items: readonly BoardTaskItem[]; readonly summary: BoardSummary }>(
    `${YUNWORK_ROUTES.boardTasks}${suffix}`,
  )
}

export async function fetchBoardSummary(): Promise<BoardSummary> {
  return fetchHubJson<BoardSummary>(YUNWORK_ROUTES.boardSummary)
}

export async function fetchHumanActions(): Promise<{ readonly items: readonly HumanActionItem[] }> {
  return fetchHubJson<{ readonly items: readonly HumanActionItem[] }>(YUNWORK_ROUTES.humanActions)
}

export async function ignoreHumanAction(id: string): Promise<{ readonly ok: boolean }> {
  return fetchHubJson<{ readonly ok: boolean }>(YUNWORK_ROUTES.humanActionIgnore, {
    method: 'POST',
    body: JSON.stringify({ id }),
  })
}

export async function fetchTaskDetail(taskId: string): Promise<TaskDetailResponse> {
  return fetchHubJson<TaskDetailResponse>(
    `${YUNWORK_ROUTES.taskDetail}?taskId=${encodeURIComponent(taskId)}`,
  )
}

export async function fetchTriggerRuns(
  triggerId: string,
  limit = 20,
  offset = 0,
): Promise<{ readonly items: readonly DigitalEmployeeTaskRun[]; readonly total: number }> {
  const qs = new URLSearchParams({
    triggerId,
    limit: String(limit),
    offset: String(offset),
  })
  return fetchHubJson<{ readonly items: readonly DigitalEmployeeTaskRun[]; readonly total: number }>(
    `${YUNWORK_ROUTES.taskTriggerRuns}?${qs.toString()}`,
  )
}

export async function fetchMemoryVersions(
  employeeId: string,
  memoryId: string,
): Promise<{ readonly items: readonly { readonly revisionId: string; readonly content: string; readonly title: string; readonly category: string; readonly enabled: boolean; readonly updatedAt: string; readonly reason?: string }[]; readonly currentRevisionId: string }> {
  const qs = new URLSearchParams({ employeeId, memoryId })
  return fetchHubJson(`${YUNWORK_ROUTES.employeeMemoryVersions}?${qs.toString()}`)
}

export async function fetchMemoryDiff(
  employeeId: string,
  memoryId: string,
  fromRev: string,
  toRev: string,
): Promise<MemoryDiffResult> {
  const qs = new URLSearchParams({ employeeId, memoryId, fromRev, toRev })
  return fetchHubJson<MemoryDiffResult>(`${YUNWORK_ROUTES.employeeMemoryDiff}?${qs.toString()}`)
}

export async function fetchMemoryDocument(employeeId: string): Promise<{ readonly text: string }> {
  return fetchHubJson<{ readonly text: string }>(
    `${YUNWORK_ROUTES.employeeMemoryDocument}?employeeId=${encodeURIComponent(employeeId)}`,
  )
}

export async function saveMemoryDocument(
  employeeId: string,
  text: string,
  reason?: string,
): Promise<{ readonly item: EmployeeMemoryEntry }> {
  return fetchHubJson<{ readonly item: EmployeeMemoryEntry }>(YUNWORK_ROUTES.employeeMemoryDocument, {
    method: 'POST',
    body: JSON.stringify({ employeeId, text, reason }),
  })
}
