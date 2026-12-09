/**
 * Contracts shared by both faces of `@yundashi/dsh-yunwork-platform`: the Host routes the page calls, and the shapes
 * they answer with. Shared by the Host and the renderer, so this module imports nothing at runtime — the renderer
 * bundle only carries the constants and the types disappear.
 */

/** Host routes; GET reads, POST acts with a JSON body. */
export const YUNWORK_ROUTES = {
  /** GET: the account, the sign-in attempt and the model routes as they now stand. */
  state: '/api/yunwork/state',
  /** POST: start a sign-in, or bring the window of the one already waiting back. */
  signIn: '/api/yunwork/sign-in',
  /** POST `{ id }`: drop the sign-in attempt that is waiting for the browser. */
  cancel: '/api/yunwork/sign-in/cancel',
  /** POST: end the grant at utoken and forget everything stored here. */
  signOut: '/api/yunwork/sign-out',
  /** POST: read the model list again and align the routes with it. */
  refresh: '/api/yunwork/refresh',
  /** GET: wallet balance and subscription points. */
  balance: '/api/yunwork/balance',
  /** GET: paginated model usage logs. */
  usageLogs: '/api/yunwork/usage-logs',
  /** GET: paginated cloud conversations. */
  conversations: '/api/yunwork/conversations',
  /** GET: paginated messages for one cloud conversation. */
  conversationMessages: '/api/yunwork/conversation-messages',
  /** GET: list capability hub resources (expert/team/skill/connector). */
  resources: '/api/yunwork/resources',
  /** POST: install or configure one capability hub resource into the active profile. */
  resourceInstall: '/api/yunwork/resources/install',
  /** POST: uninstall one capability hub resource from the active profile. */
  resourceUninstall: '/api/yunwork/resources/uninstall',
  /** POST: attach an installed expert/team to a session. */
  hubAttach: '/api/yunwork/hub/attach',
  /** POST: detach an expert/team from a session. */
  hubDetach: '/api/yunwork/hub/detach',
  /** GET: read active attachments for a session. */
  hubAttachments: '/api/yunwork/hub/attachments',
  /** GET: list unified connector statuses. */
  connectorsStatus: '/api/yunwork/connectors/status',
  /** POST: connect one connector (supports `{ id, ... }` or `/connectors/<id>/connect`). */
  connectorConnect: '/api/yunwork/connectors/connect',
  /** POST: disconnect one connector. */
  connectorDisconnect: '/api/yunwork/connectors/disconnect',
  /** POST: verify one connector. */
  connectorVerify: '/api/yunwork/connectors/verify',
  /** GET: a read-only report of where the contract, the profile, the credential and the route really are. Every route
   * lives under `/api`, which is the only prefix the Host's web transport owns (dsh-client-connection `API_PATH`), so a
   * diagnosis outside it would answer nothing.
   */
  diagnostics: '/api/yunwork/diagnostics',
  /** GET: list digital employees and built-in templates. */
  employees: '/api/yunwork/employees',
  /** POST: create or update a digital employee profile. */
  employeeSave: '/api/yunwork/employees/save',
  /** POST: delete a digital employee profile. */
  employeeDelete: '/api/yunwork/employees/delete',
  /** GET: list memory entries for a digital employee. */
  employeeMemories: '/api/yunwork/employees/memories',
  /** POST: create or update a digital employee memory entry. */
  employeeMemorySave: '/api/yunwork/employees/memories/save',
  /** POST: rollback a digital employee memory entry to a historical revision. */
  employeeMemoryRollback: '/api/yunwork/employees/memories/rollback',
  /** GET: list digital employee task runs. */
  tasks: '/api/yunwork/tasks',
  /** POST: manually trigger a digital employee task run. */
  taskTrigger: '/api/yunwork/tasks/trigger',
  /** POST: cancel a queued, running, or waiting task run. */
  taskCancel: '/api/yunwork/tasks/cancel',
  /** POST: retry a failed or cancelled task run. */
  taskRetry: '/api/yunwork/tasks/retry',
  /** POST: approve or reject a task run waiting for approval. */
  taskApprove: '/api/yunwork/tasks/approve',
  /** GET: list digital employee teams. */
  employeeTeams: '/api/yunwork/employee-teams',
  /** POST: create or update a digital employee team. */
  employeeTeamSave: '/api/yunwork/employee-teams/save',
  /** POST: delete a digital employee team. */
  employeeTeamDelete: '/api/yunwork/employee-teams/delete',
  /** GET: list digital employee team runs. */
  employeeTeamRuns: '/api/yunwork/employee-teams/runs',
  /** POST: trigger a digital employee team run. */
  employeeTeamTrigger: '/api/yunwork/employee-teams/trigger',
  /** POST: confirm or reject a team step waiting for human confirmation. */
  employeeTeamConfirm: '/api/yunwork/employee-teams/confirm',
  /** POST: cancel a running or waiting team run. */
  employeeTeamCancel: '/api/yunwork/employee-teams/cancel',
  /** GET: list employee memory proposals. */
  employeeMemoryProposals: '/api/yunwork/employees/memory-proposals',
  /** POST: accept or dismiss an employee memory proposal. */
  employeeMemoryProposalResolve: '/api/yunwork/employees/memory-proposals/resolve',
  /** GET: list IM inbound channels. */
  imChannels: '/api/yunwork/im/channels',
  /** POST: create or update an IM inbound channel. */
  imChannelSave: '/api/yunwork/im/channels/save',
  /** POST: delete an IM inbound channel. */
  imChannelDelete: '/api/yunwork/im/channels/delete',
  /** GET: list IM inbound event records. */
  imEvents: '/api/yunwork/im/events',
  /** POST: simulate an inbound IM message locally. */
  imSimulate: '/api/yunwork/im/simulate',
  /** POST: AI-assisted draft for a digital employee profile. */
  employeeDraft: '/api/yunwork/employees/draft',
  /** GET: export a sanitized digital employee share bundle. */
  employeeExport: '/api/yunwork/employees/export',
  /** POST: import a sanitized digital employee share bundle. */
  employeeImport: '/api/yunwork/employees/import',
  /** POST: AI-assisted draft for a team SOP. */
  employeeTeamDraft: '/api/yunwork/employee-teams/draft',
  /** POST: rollback a team SOP to a historical revision. */
  employeeTeamRollback: '/api/yunwork/employee-teams/rollback',
  /** GET: export a sanitized team share bundle. */
  employeeTeamExport: '/api/yunwork/employee-teams/export',
  /** POST: import a sanitized team share bundle. */
  employeeTeamImport: '/api/yunwork/employee-teams/import',
  /** GET: read one digital employee's security configuration. */
  employeeSecurity: '/api/yunwork/employees/security',
  /** POST: save one digital employee's security configuration. */
  employeeSecuritySave: '/api/yunwork/employees/security/save',
  /** GET: the tool catalogue and the built-in guard rules the security page draws. */
  securityCatalog: '/api/yunwork/security/catalog',
  /** GET: installed plugin bundles and their live rows, for the capability hub. */
  plugins: '/api/yunwork/plugins',
  /** POST: enable or disable one plugin bundle or one plugin row. */
  pluginToggle: '/api/yunwork/plugins/toggle',
} as const

/** WebServer prefix for anonymous external webhook triggers (`/api/yunwork/webhooks/<triggerId>`). */
export const YUNWORK_WEBHOOK_PREFIX = '/api/yunwork/webhooks' as const

/** WebServer prefix for anonymous external IM inbound bridge (`/api/yunwork/im/inbound/<channelId>`). */
export const YUNWORK_IM_BRIDGE_PREFIX = '/api/yunwork/im/inbound' as const

/** The credential reference the model route reads its key from; `llm-pi-ai` resolves it per request. */
export const YUNWORK_API_KEY_REF = 'YUNWORK_API_KEY'

export type YunworkResourceKind = 'expert' | 'team' | 'skill' | 'connector'

export interface YunworkResourceServer {
  readonly name?: string
  readonly url?: string
  readonly transport?: string
  readonly headers?: Readonly<Record<string, string>>
}

export interface YunworkResourceItem {
  readonly id: string
  readonly kind: YunworkResourceKind
  readonly name: string
  readonly summary?: string
  readonly description?: string
  readonly category?: string
  readonly icon?: string
  readonly version?: string
  readonly vendor?: string
  readonly source?: string
  readonly recommended?: boolean
  readonly tags?: readonly string[]
  readonly address?: string
  readonly servers?: readonly YunworkResourceServer[]
  readonly expertType?: string
  readonly teamInfo?: unknown
  readonly installed?: boolean
}

export interface YunworkResourcesResponse {
  readonly items: readonly YunworkResourceItem[]
  readonly total: number
}

export interface YunworkResourceInstallResult {
  readonly ok: boolean
  readonly action: 'installed' | 'open-external'
  readonly targetPath?: string
  readonly url?: string
  readonly message?: string
}

/** Why something the page asked for did not happen. */
export type YunworkProblemCode =
  /** utoken could not be reached at all. */
  | 'network'
  /** utoken answered with a server failure. */
  | 'server'
  /** utoken refused the request. */
  | 'rejected'
  /** The stored token is gone or expired: only signing in again helps. */
  | 'session-ended'
  /** The user declined the authorization page. */
  | 'denied'
  /** The attempt was cancelled from this side. */
  | 'cancelled'
  /** The attempt waited for the browser too long. */
  | 'expired'
  /** Another attempt is already past the browser step. */
  | 'busy'
  /** The account's list held no model the route can call. */
  | 'no-models'
  /** The list has not been read yet. */
  | 'no-catalog'
  /** No deployment origin is configured, so nothing can be called. */
  | 'not-configured'
  /** Anything unexpected. */
  | 'failed'

/** A failure as the page shows it; `detail` is utoken's own wording, when it gives one. */
export interface YunworkProblem {
  readonly code: YunworkProblemCode
  readonly detail?: string
}

/** Where a sign-in attempt stands. */
export type YunworkSignInPhase =
  | 'idle'
  | 'waiting-browser'
  | 'exchanging'
  | 'configuring'
  | 'succeeded'
  | 'failed'
  | 'cancelled'
  | 'expired'

/**
 * Whether the browser is still on its way back. These are the phases in which the page has to ask again: the code is
 * redeemed by the Host, so nothing the page does can make the answer arrive sooner.
 * @param phase - the attempt's phase as the last answer reported it.
 * @returns true while the attempt is between opening the browser and settling.
 */
export function isSignInInFlight (phase: YunworkSignInPhase): boolean {
  return phase === 'waiting-browser' || phase === 'exchanging' || phase === 'configuring'
}

/** The stored account, display fields only: never a token, never a key. */
export interface YunworkAccountView {
  readonly displayName: string
  readonly username: string
  /** The authorization server that issued the grant; tokens and keys work nowhere else. */
  readonly issuer: string
  readonly connectedAt: string
}

/** The sign-in attempt, as the page draws it. */
export interface YunworkSignInView {
  readonly phase: YunworkSignInPhase
  readonly attemptId?: string
  /** The page the browser must open; present while the attempt waits for it. */
  readonly authorizeUrl?: string
  readonly error?: YunworkProblem
}

/** The model route, as the page reports it. */
export interface YunworkModelsView {
  /** The list was read since the Host started. */
  readonly loaded: boolean
  /** How many models the route offers. */
  readonly count: number
  /** Whether the route in the Profile is the user's to edit, in which case the list never rewrites it. */
  readonly custom: boolean
  readonly error?: YunworkProblem
}

/** Everything the page shows in one answer. */
export interface YunworkState {
  /** The brand environment this Host runs in: `dev`, `test` or `prod`. */
  readonly env: string
  readonly productName: string
  readonly productVersion?: string
  /** The gateway origin the model route points at. */
  readonly apiBaseUrl: string
  /** The authorization server origin. */
  readonly authBaseUrl: string
  readonly account?: YunworkAccountView
  readonly signIn: YunworkSignInView
  readonly models: YunworkModelsView
  /** A one-off notice, such as a session that ended on its own. */
  readonly notice?: YunworkProblem
}

/** What a Host route answers: the action's own result, the state after it, or why it failed. */
export interface YunworkReply<T = unknown> {
  readonly result?: T
  readonly state?: YunworkState
  readonly error?: YunworkProblem
}

/**
 * Share one request between callers that ask at the same moment.
 *
 * The balance is read from three places — the sidebar menu, the settings page and a focus event after the user comes
 * back from the wallet site — and they can overlap. Each extra request is a read the account did not need, and a reader
 * that is asked twice may answer differently the second time; one shared request makes the answer singular.
 * @returns a runner that joins the call already in flight, if there is one.
 */
export function sharedOnce<T> (): (run: () => Promise<T>) => Promise<T> {
  let inFlight: Promise<T> | undefined
  return (run) => {
    if (inFlight !== undefined) return inFlight
    let started: Promise<T>
    try {
      started = run()
    } catch (error) {
      return Promise.reject(error)
    }
    inFlight = started.finally(() => { inFlight = undefined })
    return inFlight
  }
}

/**
 * Number overlapping answers so only the newest may be shown.
 *
 * Requests do not come back in the order they left. When they overlap, the slower one carries an older reading, and
 * writing it last would make the page step backwards — or, read as a change, look like the figure moved on its own.
 * @returns a counter, and the test for whether a ticket is still the newest.
 */
export function latestOnly (): { begin: () => number; isLatest: (ticket: number) => boolean } {
  let issued = 0
  return { begin: () => { issued += 1; return issued }, isLatest: (ticket) => ticket === issued }
}

/** Wallet balance and active subscription summary. */
export interface YunworkBalanceView {
  readonly walletBalance: string
  readonly hasSubscription: boolean
  readonly remainingPoints: string
  readonly totalPoints: string
  readonly unlimited?: boolean
  readonly planTitle?: string
}

/** One usage log row. */
export interface YunworkUsageLogItem {
  readonly id: number
  readonly createdAt: number
  readonly modelName: string
  readonly type: number
  readonly promptTokens: number
  readonly completionTokens: number
  readonly quota: number
  readonly subscriptionQuota: number
  readonly useTime: number
  readonly userInput?: string
  readonly userInputTruncated?: boolean
  readonly consumption?: {
    readonly walletAmount: number
    readonly walletUnit: string
    readonly walletSymbol: string
    readonly subscriptionPoints: number
    readonly subscriptionUnit: string
  }
}

/** One page of usage logs. */
export interface YunworkUsageLogsPage {
  readonly page: number
  readonly pageSize: number
  readonly total: number
  readonly items: readonly YunworkUsageLogItem[]
}

/** One cloud conversation summary. */
export interface YunworkConversationSummary {
  readonly id: string
  readonly title: string
  readonly revision: number
  readonly createTime: string
  readonly updateTime: string
}

/** One page of cloud conversations. */
export interface YunworkConversationsPage {
  readonly items: readonly YunworkConversationSummary[]
  readonly hasMore: boolean
}

/** One cloud conversation message. */
export interface YunworkConversationMessage {
  readonly id: string
  readonly sequence: number
  readonly payload: Record<string, unknown>
  readonly createdAt: string
}

/** One page of cloud conversation messages. */
export interface YunworkConversationMessagesPage {
  readonly revision: number
  readonly items: readonly YunworkConversationMessage[]
  readonly hasMore: boolean
}

export interface YunworkHubAttachment {
  readonly id: string
  readonly name: string
  readonly kind: 'expert' | 'team'
}

export interface YunworkHubAttachmentsResponse {
  readonly sessionId: string
  readonly expert?: YunworkHubAttachment
}

export type YunworkConnectorDriverKind = 'mcp-remote' | 'oauth-plugin' | 'skill-cli'

export type YunworkConnectorPhase =
  | 'disconnected'
  | 'installing'
  | 'needs_restart'
  | 'authorizing'
  | 'connected'
  | 'expired'
  | 'error'

export type YunworkConnectorAuthMode = 'oauth-browser' | 'qr-scan' | 'form' | 'restart-required'

export interface YunworkConnectorFormField {
  readonly key: string
  readonly label: string
  readonly placeholder?: string
  readonly secret?: boolean
  readonly required?: boolean
}

export interface YunworkConnectorAuthPayload {
  readonly mode: YunworkConnectorAuthMode
  readonly authUrl?: string
  readonly qrText?: string
  readonly expiresAt?: string
  readonly message?: string
  readonly formFields?: readonly YunworkConnectorFormField[]
}

export interface YunworkConnectorState {
  readonly id: string
  readonly name: string
  readonly description: string
  readonly driver: YunworkConnectorDriverKind
  readonly status: YunworkConnectorPhase
  readonly accountName?: string
  readonly error?: string
  readonly auth?: YunworkConnectorAuthPayload
  readonly samplePrompt?: string
  readonly updatedAt?: string
}

export interface YunworkConnectorsStatusResponse {
  readonly items: readonly YunworkConnectorState[]
}

// ---------------------------------------------------------------------------
// Digital Employees (V1)
// ---------------------------------------------------------------------------

export type DigitalEmployeeApprovalPolicy = 'auto_approve' | 'ask_high_risk' | 'ask_all'

export type DigitalEmployeeTriggerType = 'manual' | 'interval' | 'cron' | 'webhook' | 'im'

/** Where a trigger's result lands once the run settles. */
export type DigitalEmployeeDeliveryKind = 'task' | 'im'

export interface DigitalEmployeeTriggerDelivery {
  readonly kind: DigitalEmployeeDeliveryKind
  /** IM channel ids the summary is posted to; empty for `task`. */
  readonly channelIds: readonly string[]
}

export interface DigitalEmployeeTrigger {
  readonly id: string
  readonly type: DigitalEmployeeTriggerType
  readonly enabled: boolean
  readonly label: string
  readonly promptTemplate: string
  readonly intervalMinutes?: number
  readonly cronExpr?: string
  readonly webhookTokenHash?: string
  readonly webhookTokenPreview?: string
  readonly lastTriggeredAt?: string
  readonly nextRunAt?: string
  /** Result delivery; absent means "only in the task list". */
  readonly delivery?: DigitalEmployeeTriggerDelivery
}

/** The three states one tool may be in for a digital employee. */
export type DigitalEmployeeToolPolicy = 'allow' | 'ask' | 'deny'

/** The rules engine's switchboard: what is checked, what is protected, what each tool may do. */
export interface DigitalEmployeeSecurityConfig {
  /** Command and URL guard over the built-in rule table. */
  readonly toolGuard: {
    readonly enabled: boolean
    /** Rule ids the owner switched off; everything else stays armed. */
    readonly disabledRuleIds: readonly string[]
  }
  /** Paths the employee must ask about before reading, writing or deleting. */
  readonly fileGuard: {
    readonly enabled: boolean
    /** Absolute paths; a trailing `/` or `\\` marks a directory. */
    readonly protectedPaths: readonly string[]
    /** Restrict IM-triggered runs to the task workspace and the temp directory. */
    readonly imWorkspaceOnly: boolean
  }
  /** Per-tool verdict; a tool absent from the map follows the approval policy. */
  readonly toolPolicies: Readonly<Record<string, DigitalEmployeeToolPolicy>>
  /** Force the sandbox to `workspace-write` and refuse to post results outside the machine. */
  readonly localSecurityMode: boolean
}

export type DigitalEmployeeSecurityCategory =
  | 'command_injection'
  | 'resource_abuse'
  | 'code_execution'
  | 'network_abuse'
  | 'sensitive_file_access'
  | 'privilege_escalation'
  | 'shell_evasion'

export type DigitalEmployeeSecuritySeverity = 'CRITICAL' | 'HIGH'

/** One built-in guard rule as the settings page draws it. */
export interface DigitalEmployeeSecurityRuleView {
  readonly id: string
  readonly tools: readonly string[]
  readonly params: readonly string[]
  readonly category: DigitalEmployeeSecurityCategory
  readonly severity: DigitalEmployeeSecuritySeverity
  readonly title: string
  readonly description: string
  readonly remediation: string
}

/** One tool the running Host exposes, with the group the settings page files it under. */
export interface DigitalEmployeeToolView {
  readonly name: string
  readonly description: string
  readonly category: string
}

export interface DigitalEmployeeSecurityCatalog {
  readonly tools: readonly DigitalEmployeeToolView[]
  readonly rules: readonly DigitalEmployeeSecurityRuleView[]
  readonly categories: readonly {
    readonly id: DigitalEmployeeSecurityCategory
    readonly label: string
  }[]
  readonly severities: readonly {
    readonly id: DigitalEmployeeSecuritySeverity
    readonly label: string
  }[]
}

export interface DigitalEmployeeSecurityResponse {
  readonly employeeId: string
  readonly security: DigitalEmployeeSecurityConfig
  readonly catalog: DigitalEmployeeSecurityCatalog
}

/** One plugin bundle the capability hub may switch on or off. */
export interface YunworkPluginItem {
  readonly id: string
  readonly name: string
  readonly version?: string
  readonly description?: string
  readonly source?: string
  readonly enabled: boolean
  readonly installed: boolean
  readonly removable: boolean
  readonly official: boolean
  readonly rowCount: number
  readonly readOnlyReason?: string
}

export interface YunworkPluginsResponse {
  readonly items: readonly YunworkPluginItem[]
  readonly available: boolean
  readonly note?: string
}

export interface DigitalEmployeeProfile {
  readonly id: string
  readonly name: string
  readonly roleTitle: string
  readonly avatar?: string
  readonly templateId?: string
  readonly sourceExpertId?: string
  readonly teamId?: string
  readonly enabled: boolean
  readonly responsibilities: string
  readonly workflow: string
  readonly redlines: string
  readonly skillIds: readonly string[]
  readonly connectorIds: readonly string[]
  readonly approvalPolicy: DigitalEmployeeApprovalPolicy
  readonly cwd?: string
  readonly triggers: readonly DigitalEmployeeTrigger[]
  /** Guard configuration; absent means the defaults decided by the approval policy. */
  readonly security?: DigitalEmployeeSecurityConfig
  readonly createdAt: string
  readonly updatedAt: string
}

export type DigitalEmployeeCategory =
  | 'engineering'
  | 'product_design'
  | 'data_ops'
  | 'support_collab'

export interface DigitalEmployeeTemplate {
  readonly id: string
  readonly category?: DigitalEmployeeCategory
  readonly name: string
  readonly roleTitle: string
  readonly avatar?: string
  readonly summary: string
  readonly responsibilities: string
  readonly workflow: string
  readonly redlines: string
  readonly defaultApprovalPolicy: DigitalEmployeeApprovalPolicy
  /** How the role prefers to work, shown on the recruitment detail drawer. */
  readonly workMode?: string
  readonly suggestedSkillIds: readonly string[]
  readonly suggestedConnectorIds: readonly string[]
}

export type EmployeeMemoryCategory = 'guideline' | 'preference' | 'fact' | 'lesson'

export interface EmployeeMemoryRevision {
  readonly revisionId: string
  readonly content: string
  readonly title: string
  readonly category: EmployeeMemoryCategory
  readonly enabled: boolean
  readonly updatedAt: string
  readonly reason?: string
}

export interface EmployeeMemoryEntry {
  readonly id: string
  readonly employeeId: string
  readonly title: string
  readonly category: EmployeeMemoryCategory
  readonly content: string
  readonly enabled: boolean
  readonly currentRevisionId: string
  readonly revisions: readonly EmployeeMemoryRevision[]
  readonly createdAt: string
  readonly updatedAt: string
}

export type DigitalEmployeeTaskStatus =
  | 'queued'
  | 'running'
  | 'waiting_approval'
  | 'succeeded'
  | 'failed'
  | 'cancelled'

export interface DigitalEmployeeTaskApproval {
  readonly requestId: string
  readonly toolName?: string
  readonly summary: string
  readonly requestedAt: string
  readonly decision?: 'approved' | 'rejected'
  readonly feedback?: string
  readonly decidedAt?: string
  /** The guard rule that raised the request, when a rule did. */
  readonly ruleId?: string
  readonly severity?: DigitalEmployeeSecuritySeverity
  /** The owner never answered, so the request counted as a refusal. */
  readonly timedOut?: boolean
  /** Which gate decided without a person: a guard rule, a tool policy, or the approval policy. */
  readonly decidedBy?: 'tool-guard' | 'file-guard' | 'tool-policy' | 'approval-policy' | 'human'
}

export type DigitalEmployeeDeliveryStatus = 'skipped' | 'sent' | 'failed' | 'blocked'

export interface DigitalEmployeeTaskDelivery {
  readonly kind: DigitalEmployeeDeliveryKind
  readonly channelIds: readonly string[]
  readonly status: DigitalEmployeeDeliveryStatus
  readonly error?: string
  readonly deliveredAt?: string
}

export interface DigitalEmployeeTaskRun {
  readonly id: string
  readonly employeeId: string
  readonly employeeName: string
  readonly triggerId?: string
  readonly triggerType: DigitalEmployeeTriggerType
  readonly prompt: string
  readonly sessionId?: string
  readonly reusedSession?: boolean
  readonly status: DigitalEmployeeTaskStatus
  readonly retryOfTaskId?: string
  readonly attempt: number
  readonly summary?: string
  readonly output?: string
  readonly teamRunId?: string
  readonly teamStepId?: string
  readonly error?: string
  readonly pendingApproval?: DigitalEmployeeTaskApproval
  readonly approvalHistory: readonly DigitalEmployeeTaskApproval[]
  /** Where the settled summary was posted, when the trigger asked for delivery. */
  readonly delivery?: DigitalEmployeeTaskDelivery
  readonly createdAt: string
  readonly startedAt?: string
  readonly finishedAt?: string
}

// ---------------------------------------------------------------------------
// Digital Employees V2-A (Teams & SOP Orchestration) & V2-B (Memory Proposals)
// ---------------------------------------------------------------------------

export type DigitalEmployeeTeamMode = 'sequential' | 'parallel'

export interface DigitalEmployeeTeamStep {
  readonly id: string
  readonly employeeId: string
  readonly roleLabel: string
  readonly instructionTemplate: string
  readonly requireHumanConfirm?: boolean
}

export interface TeamSopRevision {
  readonly revisionId: string
  readonly name: string
  readonly description: string
  readonly mode: DigitalEmployeeTeamMode
  readonly steps: readonly DigitalEmployeeTeamStep[]
  readonly updatedAt: string
  readonly reason?: string
}

export interface DigitalEmployeeTeam {
  readonly id: string
  readonly name: string
  readonly description: string
  readonly sourceTeamId?: string
  readonly enabled: boolean
  readonly mode: DigitalEmployeeTeamMode
  readonly steps: readonly DigitalEmployeeTeamStep[]
  readonly currentRevisionId?: string
  readonly revisions?: readonly TeamSopRevision[]
  readonly createdAt: string
  readonly updatedAt: string
}

export type TeamRunStatus =
  | 'queued'
  | 'running'
  | 'waiting_confirm'
  | 'succeeded'
  | 'failed'
  | 'cancelled'

export interface TeamStepRunRecord {
  readonly stepId: string
  readonly employeeId: string
  readonly employeeName: string
  readonly roleLabel: string
  readonly taskId?: string
  readonly status: TeamRunStatus
  readonly output?: string
  readonly error?: string
  readonly startedAt?: string
  readonly finishedAt?: string
}

export interface DigitalEmployeeTeamRun {
  readonly id: string
  readonly teamId: string
  readonly teamName: string
  readonly mode: DigitalEmployeeTeamMode
  readonly goal: string
  readonly status: TeamRunStatus
  readonly currentStepIndex: number
  readonly steps: readonly TeamStepRunRecord[]
  readonly finalOutput?: string
  readonly error?: string
  readonly createdAt: string
  readonly startedAt?: string
  readonly finishedAt?: string
}

export type MemoryProposalAction = 'add' | 'update' | 'deprecate'

export type MemoryProposalStatus = 'pending' | 'accepted' | 'dismissed'

export interface EmployeeMemoryProposal {
  readonly id: string
  readonly employeeId: string
  readonly employeeName: string
  readonly taskId: string
  readonly action: MemoryProposalAction
  readonly targetMemoryId?: string
  readonly title: string
  readonly category: EmployeeMemoryCategory
  readonly content: string
  readonly reason: string
  readonly status: MemoryProposalStatus
  readonly createdAt: string
  readonly resolvedAt?: string
}

// ---------------------------------------------------------------------------
// Digital Employees V2-C (Unified IM Inbound Adapter & Thread Continuation)
// ---------------------------------------------------------------------------

export type ImChannelPlatform = 'wecom' | 'feishu' | 'dingtalk' | 'threechat' | 'generic'

export interface ImKeywordRoute {
  readonly keyword: string
  readonly employeeId?: string
  readonly teamId?: string
}

export interface DigitalEmployeeImChannel {
  readonly id: string
  readonly name: string
  readonly platform: ImChannelPlatform
  readonly enabled: boolean
  readonly defaultEmployeeId?: string
  readonly defaultTeamId?: string
  readonly keywordRoutes: readonly ImKeywordRoute[]
  readonly inboundTokenHash: string
  readonly inboundTokenPreview: string
  readonly outboundWebhookUrl?: string
  readonly createdAt: string
  readonly updatedAt: string
}

export interface ImThreadSessionBinding {
  readonly key: string
  readonly channelId: string
  readonly threadId: string
  readonly employeeId: string
  readonly sessionId: string
  readonly lastMessageAt: string
  readonly messageCount: number
}

export interface ImInboundEventRecord {
  readonly id: string
  readonly channelId: string
  readonly channelName: string
  readonly platform: ImChannelPlatform
  readonly threadId: string
  readonly senderName?: string
  readonly text: string
  readonly routedToType: 'employee' | 'team' | 'ignored'
  readonly routedToId?: string
  readonly routedToName?: string
  readonly taskId?: string
  readonly teamRunId?: string
  readonly sessionId?: string
  readonly reusedSession: boolean
  readonly outboundStatus?: 'skipped' | 'sent' | 'failed'
  readonly outboundError?: string
  readonly receivedAt: string
}

// ---------------------------------------------------------------------------
// Digital Employees V3 (AI Drafter, SOP Revisions & Sanitized Share Bundles)
// ---------------------------------------------------------------------------

export interface EmployeeDraftSuggestedTrigger {
  readonly type: 'cron' | 'interval' | 'webhook'
  readonly label: string
  readonly cronExpr?: string
  readonly intervalMinutes?: number
  readonly promptTemplate: string
}

export interface EmployeeDraftResult {
  readonly draft: {
    readonly name: string
    readonly roleTitle: string
    readonly responsibilities: string
    readonly workflow: string
    readonly redlines: string
    readonly approvalPolicy: DigitalEmployeeApprovalPolicy
    readonly skillIds: readonly string[]
    readonly connectorIds: readonly string[]
    readonly suggestedTrigger?: EmployeeDraftSuggestedTrigger
  }
  readonly source: 'llm' | 'heuristic'
  readonly warning?: string
}

export interface TeamSopDraftResult {
  readonly draft: {
    readonly name: string
    readonly description: string
    readonly mode: DigitalEmployeeTeamMode
    readonly steps: readonly {
      readonly roleLabel: string
      readonly employeeId?: string
      readonly suggestedEmployeeName: string
      readonly instructionTemplate: string
      readonly requireHumanConfirm?: boolean
    }[]
  }
  readonly source: 'llm' | 'heuristic'
  readonly warning?: string
}

export interface YunworkEmployeeShareBundle {
  readonly schemaVersion: 1
  readonly kind: 'yunwork-employee-bundle'
  readonly exportedAt: string
  readonly employee: {
    readonly name: string
    readonly roleTitle: string
    readonly responsibilities: string
    readonly workflow: string
    readonly redlines: string
    readonly approvalPolicy: DigitalEmployeeApprovalPolicy
    readonly skillIds: readonly string[]
    readonly connectorIds: readonly string[]
    readonly triggers: readonly {
      readonly type: DigitalEmployeeTriggerType
      readonly enabled: boolean
      readonly label: string
      readonly promptTemplate: string
      readonly intervalMinutes?: number
      readonly cronExpr?: string
    }[]
  }
  readonly memories?: readonly {
    readonly title: string
    readonly category: EmployeeMemoryCategory
    readonly content: string
    readonly enabled: boolean
  }[]
}

export interface YunworkTeamShareBundle {
  readonly schemaVersion: 1
  readonly kind: 'yunwork-team-bundle'
  readonly exportedAt: string
  readonly team: {
    readonly name: string
    readonly description: string
    readonly mode: DigitalEmployeeTeamMode
    readonly steps: readonly {
      readonly refKey: string
      readonly roleLabel: string
      readonly instructionTemplate: string
      readonly requireHumanConfirm?: boolean
    }[]
  }
  readonly members: readonly {
    readonly refKey: string
    readonly name: string
    readonly roleTitle: string
    readonly responsibilities: string
    readonly workflow: string
    readonly redlines: string
    readonly approvalPolicy: DigitalEmployeeApprovalPolicy
    readonly skillIds: readonly string[]
    readonly connectorIds: readonly string[]
  }[]
}
