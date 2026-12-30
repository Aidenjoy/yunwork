/**
 * `@yundashi/dsh-yunwork-platform`: the 云大师 account as a DSH plugin.
 *
 * The Host face signs in to utoken, keeps the language key and writes the gateway as one `llm-pi-ai` route; the client
 * face adds the account page to Settings. Nothing here depends on the desktop edition: where DSH Next serves its
 * sign-in window the account uses it, and anywhere else the authorize page opens in the system browser.
 */
import type { Context, Volatile } from '@deepseek-ai/cordis'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { collectHumanActions, filterBoardTasks, summarizeBoard, toBoardTasks } from './host/employees/board.js'
import { buildTaskDetail, listTriggerRuns } from './host/employees/task-detail.js'

const ignoredHumanActionIds = new Set<string>()
import type { ConnectionFetchMethod } from '@deepseek-ai/dsh-client-connection'
import type {} from '@deepseek-ai/dsh-client-connection'
import type {} from '@deepseek-ai/dsh-settings'
import z from '@deepseek-ai/schemastery'
import {
  YUNWORK_IM_BRIDGE_PREFIX,
  YUNWORK_ROUTES,
  YUNWORK_WEBHOOK_PREFIX,
  type DigitalEmployeeTaskStatus,
  type DigitalEmployeeTriggerType,
  type EmployeeMemoryCategory,
  type FsBrowseErrorBody,
  type MemoryProposalStatus,
  type YunworkProblem,
  type YunworkReply,
} from './shared.ts'
import { YunworkAccount } from './host/account.ts'
import { collectDiagnostics } from './host/diagnostics.ts'
import { YunworkConfigError, loadRuntimeConfig, resolveResourcesBaseUrl, type YunworkConfig } from './host/env-config.ts'
import { YunworkResourcesService } from './host/resources.ts'
import {
  DigitalEmployeeRuntime,
  handleEmployeeWebhookRequest,
  type ApprovalRequestEventLike,
  type EmployeeAgentsLookup,
  type EmployeeApprovalOutcome,
  type SessionControllerLike,
  type SessionEventLike,
  type UserQuestionAnswerLike,
  type UserQuestionRequestEventLike,
} from './host/employees/runner.js'
import { DigitalEmployeeSecurityConfigSchema, type SaveDigitalEmployeeInput } from './host/employees/registry.js'
import { handleTaskTriggerRequest } from './host/employees/task-trigger.js'
import type { SaveEmployeeMemoryInput } from './host/employees/memory.js'
import {
  DigitalEmployeeTeamRegistry,
  DigitalEmployeeTeamRunner,
  type SaveEmployeeTeamInput,
} from './host/employees/teams.js'
import { EmployeeMemoryProposalStore } from './host/employees/memory-proposals.js'
import {
  DigitalEmployeeImBridge,
  handleImInboundHttpRequest,
  type SaveImChannelInput,
} from './host/employees/im-bridge.js'
import { EmployeeAiDrafter } from './host/employees/ai-drafter.js'
import { EmployeeResultDelivery } from './host/employees/delivery.js'
import { createDirectory, FsBrowseError, listDirectory, resetDriveCache } from './host/employees/fs-browse.js'
import {
  EMPLOYEE_WORKSPACE_TITLE,
  ensureEmployeeWorkspace,
  resetEmployeeWorkspaceCache,
  type EmployeeWorkspaceContext,
} from './host/employees/workspace.js'
import { resolveSecurityConfig, SecurityCatalogService } from './host/employees/security/index.js'
import { YunworkPluginService } from './host/plugins.js'
import {
  exportEmployeeBundle,
  exportTeamBundle,
  importEmployeeBundle,
  importTeamBundle,
} from './host/employees/bundles.js'
import { YunworkConnectorManager, type PluginManagerLike, type ThreeChatServiceLike } from './host/connectors/index.ts'
import { PI_AI_ENTRY, ROUTE_ID, installYunworkModelDiscovery, type LlmDiscoveryService } from './host/models.ts'
import { YunworkSettings } from './host/settings.ts'
import { YunworkShell, desktopSignInShell, openWithSystemBrowser } from './host/shell.ts'

export const name = 'yunwork-platform'

const NO_STORE = { 'cache-control': 'no-store' }

/** The page changes these, so a change never reloads the plugin. */
export interface Config {
  /** The gateway origin, which the model route points at. Pinned here, it wins over the environment. */
  apiBaseUrl: Volatile<string | undefined>
  /** The authorization server origin. Pinned here, it wins over the environment. */
  authBaseUrl: Volatile<string | undefined>
  /** Accept plain http for those origins; only an intranet or loopback host should need it. */
  insecure: Volatile<boolean | undefined>
  /** Keep the account's language key in DSH's credentials document, where the model route reads it. */
  storeKey: Volatile<boolean>
  /** Write the account's models into the active Profile's configuration; they need the stored key. */
  writeModels: Volatile<boolean>
}

export const Config = z.object({
  apiBaseUrl: z.string().volatile().description('The gateway origin the model route points at.'),
  authBaseUrl: z.string().volatile().description('The utoken authorization server origin.'),
  insecure: z.boolean().volatile().description('Accept plain http for those origins; an intranet or loopback host only.'),
  storeKey: z.boolean().default(true).volatile().description('Keep the account\'s language key in the credentials document.'),
  writeModels: z.boolean().default(true).volatile().description('Write the account\'s models into the Profile configuration.'),
})

export type OptionalLlmService = {
  readonly listProviders?: () => ReadonlyArray<{ readonly id: string; readonly name?: string }>
  readonly listModels?: (providerId: string) => Promise<ReadonlyArray<{ readonly id: string; readonly name?: string }>>
}

export function readOptionalLlmService(ctx: unknown): OptionalLlmService | undefined {
  try {
    const record = ctx as { get?: (name: string) => unknown; llm?: unknown } | undefined
    if (typeof record?.get === 'function') {
      return record.get('llm') as OptionalLlmService | undefined
    }
    return record?.llm as OptionalLlmService | undefined
  } catch {
    return undefined
  }
}

export function apply (ctx: Context, config: Config): void {
  // The plugin draws its own page; Settings builds none from this Config.
  ctx.inject(['settings'], (child) => {
    child.effect(() => child.settings.configure({ auto: false }, ctx.fiber), 'yunwork: own settings page')
  })
  const settings = new YunworkSettings(ctx, config)
  installYunworkAccount(ctx, config, settings)
}

/** One route entry: a path, the method it answers, and the handler that runs for it. */
type RouteEntry = readonly [string, ConnectionFetchMethod, (body: Record<string, unknown>, request: Request) => Promise<unknown>]

/**
 * Register a route table on the Host connection, grouping entries that share a path.
 *
 * The Host keys exact routes by path alone and throws on a second registration for the same path, which aborts the
 * plugin and takes every later route with it. So one path answering several methods is registered once, with all of
 * its methods, and dispatches on `request.method`; a method the path does not answer never reaches the Host.
 * @param inner - Context carrying the connection service.
 * @param entries - Route table, possibly holding several methods for one path.
 * @param respond - Wraps one handler into the envelope that route family answers with.
 */
function registerRouteTable (
  inner: Context,
  entries: readonly RouteEntry[],
  respond: (
    request: Request,
    run: (body: Record<string, unknown>, request: Request) => Promise<unknown>,
  ) => Promise<Response>,
): void {
  const byPath = new Map<string, Map<ConnectionFetchMethod, RouteEntry[2]>>()
  for (const [path, method, run] of entries) {
    const methods = byPath.get(path) ?? new Map<ConnectionFetchMethod, RouteEntry[2]>()
    methods.set(method, run)
    byPath.set(path, methods)
  }
  for (const [path, methods] of byPath) {
    inner.connection.fetch.register({
      path,
      methods: [...methods.keys()],
      requestBody: 'buffered',
      fetch: (request: Request) => {
        const method = request.method === 'POST' ? 'POST' : 'GET'
        const run = methods.get(method)
        // The Host only routes the methods registered above, so an unregistered method cannot arrive here.
        if (run === undefined) return Promise.resolve(Response.json({ error: { code: 'failed' } }, { status: 405 }))
        return respond(request, (body, req) => run(body, req))
      },
    })
  }
}

/**
 * Mount the account's Host routes while the connection, credentials and settings services are up, and use the
 * desktop's sign-in window whenever its shell serves one.
 */
function installYunworkAccount (ctx: Context, config: Config, settings: YunworkSettings): void {
  ctx.inject(['connection', 'credentials', 'settings'], (inner) => {
    // A diagnosis answers in exactly the states that stop everything else, so it is registered before the deployment
    // is resolved, and it never reports a path it assembled itself.
    let deployment: YunworkConfig | undefined
    const diagnose = async (): Promise<Response> => Response.json(
      await collectDiagnostics({ ctx: inner, credentials: inner.credentials, settings: inner.settings, ...(deployment === undefined ? {} : { config: deployment }) }),
      { headers: NO_STORE },
    )
    const registerDiagnosis = (): void => {
      inner.connection.fetch.register({ path: YUNWORK_ROUTES.diagnostics, methods: ['GET'], requestBody: 'buffered', fetch: diagnose })
    }
    try {
      deployment = loadRuntimeConfig({
        overrides: { apiBaseUrl: config.apiBaseUrl.get(), authBaseUrl: config.authBaseUrl.get(), insecure: config.insecure.get() },
      })
    } catch (error) {
      // A composition that names no origin still loads: the diagnosis says what is missing instead of the plugin vanishing.
      const problem: YunworkProblem = { code: 'not-configured', detail: error instanceof YunworkConfigError || error instanceof Error ? error.message : String(error) }
      console.error('[yunwork-platform] No deployment origin:', problem.detail)
      registerDiagnosis()
      for (const path of Object.values(YUNWORK_ROUTES).filter(item => item !== YUNWORK_ROUTES.diagnostics)) {
        inner.connection.fetch.register({
          path, methods: ['GET', 'POST'], requestBody: 'buffered',
          fetch: async () => Response.json({ error: problem } satisfies YunworkReply, { status: 409, headers: NO_STORE }),
        })
      }
      return
    }
    const runtime: YunworkConfig = deployment
    registerDiagnosis()

    let account: YunworkAccount | undefined
    const shell = new YunworkShell(() => { account?.windowClosed() })
    account = new YunworkAccount(inner.credentials, inner.settings, shell, runtime, () => settings.local())
    const current = account
    inner.effect(() => () => { current.dispose() }, 'yunwork account sign-in')

    // The Desktop's service comes and goes with its own generation; the account outlives it.
    inner.inject(['desktopTokensAnywhere'], (desktop) => {
      const service = desktopSignInShell(desktop)
      if (service === undefined) return
      desktop.effect(() => shell.attach(service), 'yunwork account: desktop sign-in window')
    })

    void current.start().catch((error: unknown) => { console.error('[yunwork-platform] The account did not start', error) })

    // An edit saved in Settings → Models lands in the route's namespace: settle it now, not at the next list read.
    inner.on('settings/document-updated', (ns: string) => {
      if (ns === PI_AI_ENTRY) current.routesChanged()
    })

    const act = async (request: Request, run: (body: Record<string, unknown>) => Promise<unknown>): Promise<Response> => {
      let body: Record<string, unknown> = {}
      if (request.method === 'POST') {
        try {
          const text = await request.text()
          const parsed: unknown = text === '' ? {} : JSON.parse(text)
          if (typeof parsed === 'object' && parsed !== null) body = parsed as Record<string, unknown>
        } catch {
          return Response.json({ error: { code: 'failed' } } satisfies YunworkReply, { status: 400, headers: NO_STORE })
        }
      }
      try {
        const result = await run(body)
        return Response.json({ ...(result === undefined ? {} : { result }), state: await current.getState() } satisfies YunworkReply, { headers: NO_STORE })
      } catch (error) {
        const detail = error instanceof Error ? error.message : String(error)
        const problem: YunworkProblem = error instanceof Error && 'problem' in error
          ? (error as { problem: YunworkProblem }).problem
          : { code: 'failed' as const, ...(detail ? { detail } : {}) }
        if (problem.code === 'failed') console.error('[yunwork-platform] Request failed:', detail, error)
        return Response.json({ error: problem, state: await current.getState() } satisfies YunworkReply, { status: 409, headers: NO_STORE })
      }
    }

    let activeProfileDir: string | undefined = (inner as unknown as { profileContext?: { dir?: string } }).profileContext?.dir
    const resources = new YunworkResourcesService(
      () => resolveResourcesBaseUrl(runtime),
      (inner as unknown as { settings: import('./host/resources.js').SettingsMutator }).settings,
      () => activeProfileDir ?? (inner as unknown as { profileContext?: { dir?: string } }).profileContext?.dir,
    )
    const connectors = new YunworkConnectorManager(
      () => activeProfileDir ?? (inner as unknown as { profileContext?: { dir?: string } }).profileContext?.dir,
      (inner as unknown as { settings: import('./host/resources.js').SettingsMutator }).settings,
    )
    connectors.setOpenExternal((url) => { openWithSystemBrowser(url) })
    inner.effect(() => () => { connectors.dispose() }, 'yunwork connectors runtime')

    const resolveActiveProfileDir = (): string | undefined =>
      activeProfileDir ?? (inner as unknown as { profileContext?: { dir?: string } }).profileContext?.dir
    // The directory every employee session is rooted in: inside the Profile when there is one, so it travels with the
    // user's data, and under the home directory otherwise (a headless Host may have no Profile).
    const employeeWorkspaceDir = (): string => {
      const profileDir = resolveActiveProfileDir()
      return profileDir
        ? join(profileDir, 'employees-workspace')
        : join(homedir(), '.dsh-yunwork', 'employees-workspace')
    }
    const resolveHostAvailableModels = async () => {
      const llm = readOptionalLlmService(ctx)
      const items: Array<{ id: string; label: string; provider: string }> = []
      const seen = new Set<string>()
      if (llm?.listProviders && llm?.listModels) {
        try {
          const providers = [...llm.listProviders()].sort((a, b) =>
            a.id === ROUTE_ID ? -1 : b.id === ROUTE_ID ? 1 : 0,
          )
          for (const p of providers) {
            if (!p?.id) continue
            try {
              const models = await llm.listModels(p.id)
              for (const m of models) {
                if (!m?.id) continue
                const key = `${p.id}:${m.id}`
                if (seen.has(key)) continue
                seen.add(key)
                items.push({ id: m.id, label: m.name || m.id, provider: p.id })
              }
            } catch {
              // Skip unavailable provider
            }
          }
        } catch {
          // Fall back to current.models.view() below
        }
      }
      if (items.length === 0) {
        const view = await current.models.view()
        for (const m of view.models) {
          if (!m?.id) continue
          items.push({
            id: m.id,
            label: m.id,
            provider: ROUTE_ID,
          })
        }
      }
      const defaultModelId =
        items.find((m) => !/(embedding|tts|whisper|image|rerank)/i.test(m.id))?.id ?? items[0]?.id
      return { items, ...(defaultModelId ? { defaultModelId } : {}) }
    }
    const employeeRuntime = new DigitalEmployeeRuntime({
      profileDir: resolveActiveProfileDir,
      resolveSkillById: (id) => resources.resolveLocalSkill(id),
      resolveAvailableModels: resolveHostAvailableModels,
    })
    const teamRegistry = new DigitalEmployeeTeamRegistry({
      profileDir: resolveActiveProfileDir,
    })
    const teamRunner = new DigitalEmployeeTeamRunner({
      profileDir: resolveActiveProfileDir,
      teamRegistry,
      employeeRuntime,
    })
    const memoryProposalStore = new EmployeeMemoryProposalStore({
      profileDir: resolveActiveProfileDir,
    })
    const imBridge = new DigitalEmployeeImBridge({
      profileDir: resolveActiveProfileDir,
      employeeRuntime,
      teamRegistry,
      teamRunner,
    })
    const aiDrafter = new EmployeeAiDrafter()
    const securityCatalog = new SecurityCatalogService()
    const plugins = new YunworkPluginService()
    const resultDelivery = new EmployeeResultDelivery({
      getEmployee: (id) => employeeRuntime.registry.get(id),
      resolveChannel: (id) => imBridge.getChannel(id),
    })
    employeeRuntime.subscribeTaskSettled(async (task) => {
      if (task.status !== 'succeeded' || !task.output) return
      try {
        const emp = await employeeRuntime.registry.get(task.employeeId)
        if (!emp) return
        const existingMemories = await employeeRuntime.memoryStore.list(emp.id)
        await memoryProposalStore.proposeFromTask(task, emp, existingMemories)
      } catch (err) {
        console.error('[yunwork-platform] proposeFromTask failed:', err)
      }
    })
    employeeRuntime.subscribeTaskSettled(async (task) => {
      try {
        const record = await resultDelivery.deliver(task)
        if (!record) return
        await employeeRuntime.taskStore.update(task.id, (cur) => ({ ...cur, delivery: record }))
      } catch (err) {
        console.error('[yunwork-platform] result delivery failed:', err)
      }
    })
    inner.effect(() => () => {
      imBridge.dispose()
      teamRunner.dispose()
      employeeRuntime.dispose()
    }, 'yunwork digital employees runtime')
    let servicesStarted = false
    const ensureEmployeeServicesStarted = () => {
      if (servicesStarted) return
      servicesStarted = true
      employeeRuntime.start()
      void teamRunner.recoverStaleRuns().catch((err) => {
        console.error('[yunwork-employees] failed to recover stale team runs', err)
      })
    }
    ;(inner as unknown as { inject: (deps: string[], fn: (ctx: { profileContext?: { dir?: string } }) => void) => void }).inject(['profileContext'], (pCtx) => {
      activeProfileDir = pCtx.profileContext?.dir ?? activeProfileDir
      ensureEmployeeServicesStarted()
      void connectors.syncRuntimeCapabilities()
    })
    if (activeProfileDir) {
      ensureEmployeeServicesStarted()
    }
    ;(inner as unknown as {
      inject: (deps: string[], fn: (ctx: { pluginManager?: PluginManagerLike }) => void) => void
    }).inject(['pluginManager'], (pmCtx) => {
      if (pmCtx.pluginManager) {
        connectors.setPluginManager(pmCtx.pluginManager)
        plugins.setPluginManager(pmCtx.pluginManager)
      }
    })
    ;(inner as unknown as {
      inject: (deps: string[], fn: (ctx: { threeChat?: ThreeChatServiceLike }) => void) => void
    }).inject(['threeChat'], (tcCtx) => {
      if (tcCtx.threeChat) connectors.setThreeChat(tcCtx.threeChat)
    })
    ;(inner as unknown as {
      inject: (deps: string[], fn: (ctx: { tools?: import('./host/connectors/index.js').ToolsServiceLike }) => void) => void
    }).inject(['tools'], (tCtx) => {
      connectors.setToolsService(tCtx.tools)
      securityCatalog.setToolsService(
        tCtx.tools as unknown as import('./host/employees/security/index.js').ToolsCatalogLike | undefined,
      )
    })
    // The guard sits in front of every tool call; sessions that are not digital employee runs are
    // delegated untouched, so an ordinary conversation never sees this plugin.
    ;(inner as unknown as {
      on?: (
        ev: string,
        cb: (
          exec: import('./host/employees/runner.js').ToolExecutionLike,
          next: () => Promise<import('./host/employees/runner.js').PreToolDecisionLike>,
        ) => Promise<import('./host/employees/runner.js').PreToolDecisionLike>,
      ) => void
    }).on?.('tools/pre-execute', (exec, next) => employeeRuntime.handlePreToolExecute(exec, next))
    ;(inner as unknown as {
      inject: (deps: string[], fn: (ctx: { skills?: import('./host/connectors/index.js').SkillsServiceLike & { list?: () => ReadonlyArray<{ name: string; description?: string }>; all?: () => ReadonlyArray<{ name: string; description?: string }> } }) => void) => void
    }).inject(['skills'], (sCtx) => {
      connectors.setSkillsService(sCtx.skills)
      if (sCtx.skills) {
        resources.setRuntimeSkillsProvider(() => {
          const svc = sCtx.skills
          if (typeof svc?.list === 'function') return svc.list()
          if (typeof svc?.all === 'function') return svc.all()
          return []
        })
      }
    })
    ;(inner as unknown as {
      inject: (deps: string[], fn: (ctx: { systemPrompt?: import('./host/connectors/index.js').SystemPromptServiceLike }) => void) => void
    }).inject(['systemPrompt'], (spCtx) => {
      connectors.setSystemPromptService(spCtx.systemPrompt)
    })
    void connectors.syncRuntimeCapabilities()
    ;(inner as unknown as {
      inject: (deps: string[], fn: (ctx: { agents?: import('./host/resources.js').AgentsLookup }) => void) => void
      on?: (ev: string, cb: (payload: { agent?: import('./host/resources.js').AgentLike }) => void) => void
    }).inject(['agents'], (aCtx) => {
      if (aCtx.agents) {
        resources.sessions.setAgents(aCtx.agents)
        employeeRuntime.setAgents(aCtx.agents as EmployeeAgentsLookup)
      }
    })
    ;(inner as unknown as {
      inject: (deps: string[], fn: (ctx: { sessionController?: SessionControllerLike }) => void) => void
    }).inject(['sessionController'], (scCtx) => {
      if (scCtx.sessionController) employeeRuntime.setSessionController(scCtx.sessionController)
    })
    // Session isolation: one Workspace owns every employee session, so they never show up in the main sidebar's
    // ungrouped list. Registration is best-effort — when it is unavailable the runtime keeps filing sessions by `cwd`.
    ;(inner as unknown as {
      inject: (deps: string[], fn: (wCtx: EmployeeWorkspaceContext) => void) => void
    }).inject(['workspaceRegistry'], (wCtx) => {
      void ensureEmployeeWorkspace(wCtx, employeeWorkspaceDir(), EMPLOYEE_WORKSPACE_TITLE)
        .then((workspaceId) => { employeeRuntime.setEmployeeWorkspaceId(workspaceId) })
        .catch((error: unknown) => {
          console.warn('[yunwork-platform] Employee workspace isolation is unavailable', error)
        })
    })
    inner.effect(() => () => {
      resetEmployeeWorkspaceCache()
      resetDriveCache()
    }, 'yunwork employee workspace and folder browser caches')
    ;(inner as unknown as {
      inject: (deps: string[], fn: (ctx: {
        effect?: (cb: () => void) => void
        webServer?: {
          register(route: {
            kind: 'prefix' | 'exact'
            path: string
            auth?: 'anonymous' | 'required'
            handler: (req: import('node:http').IncomingMessage, res: import('node:http').ServerResponse) => void | Promise<void>
          }): () => void
        }
      }) => void) => void
    }).inject(['webServer'], (wsCtx) => {
      const disposeWebhook = wsCtx.webServer?.register({
        kind: 'prefix',
        path: YUNWORK_WEBHOOK_PREFIX,
        auth: 'anonymous',
        handler: (req, res) => handleEmployeeWebhookRequest(employeeRuntime, req, res),
      })
      const disposeImInbound = wsCtx.webServer?.register({
        kind: 'prefix',
        path: YUNWORK_IM_BRIDGE_PREFIX,
        auth: 'anonymous',
        handler: (req, res) => handleImInboundHttpRequest(imBridge, req, res),
      })
      if (disposeWebhook) {
        wsCtx.effect?.(() => disposeWebhook)
      }
      if (disposeImInbound) {
        wsCtx.effect?.(() => disposeImInbound)
      }
    })
    ;(inner as unknown as {
      on?: (ev: string, cb: (payload: { agent?: import('./host/resources.js').AgentLike }) => void) => void
    }).on?.('agent/created', ({ agent }) => {
      if (agent) {
        resources.sessions.flushPendingAttaches(agent)
        employeeRuntime.onAgentCreated(agent)
      }
    })
    ;(inner as unknown as {
      on?: (ev: string, cb: (session: { id: string }, event: SessionEventLike) => void) => void
    }).on?.('session/event', (session, event) => {
      if (session && event) {
        void employeeRuntime.onSessionEvent(session, event)
      }
    })
    ;(inner as unknown as {
      on?: (
        ev: string,
        cb: (req: ApprovalRequestEventLike, next: () => Promise<EmployeeApprovalOutcome>) => Promise<EmployeeApprovalOutcome>,
      ) => void
    }).on?.('approval/request', (req, next) => employeeRuntime.handleApprovalRequest(req, next))
    ;(inner as unknown as {
      on?: (
        ev: string,
        cb: (req: UserQuestionRequestEventLike, next: () => Promise<UserQuestionAnswerLike>) => Promise<UserQuestionAnswerLike>,
        options?: { readonly prepend?: boolean },
      ) => void
    }).on?.(
      'user-questions/request',
      (req, next) => employeeRuntime.handleUserQuestionRequest(req, next),
      { prepend: true },
    )
    ;(inner as unknown as {
      on?: (ev: string, cb: (payload: { agent?: import('./host/resources.js').AgentLike; error?: unknown }) => void) => void
    }).on?.('agent/error', ({ agent, error }) => {
      if (agent && error !== undefined) {
        employeeRuntime.onAgentError(agent.id, error)
      }
    })
    ;(inner as unknown as {
      on?: (ev: string, cb: (payload: { agent?: import('./host/resources.js').AgentLike }) => void) => void
    }).on?.('agent/disposed', ({ agent }) => {
      if (agent) {
        resources.sessions.onAgentDisposed(agent.id)
        void employeeRuntime.onAgentDisposed(agent.id)
      }
    })
    const routes: RouteEntry[] = [
      [YUNWORK_ROUTES.state, 'GET', async () => undefined],
      [YUNWORK_ROUTES.signIn, 'POST', () => current.signIn()],
      [YUNWORK_ROUTES.cancel, 'POST', async (body) => { current.cancel(String(body.id ?? '')) }],
      [YUNWORK_ROUTES.signOut, 'POST', () => current.signOut()],
      [YUNWORK_ROUTES.refresh, 'POST', body => current.refresh({
        ...(typeof body.force === 'boolean' ? { force: body.force } : {}),
        ...(typeof body.reason === 'string' ? { reason: body.reason as 'startup' | 'sign-in' | 'manual' | 'focus' | 'settings' | 'interval' } : {}),
      })],
      [YUNWORK_ROUTES.balance, 'GET', () => current.getBalance()],
      [YUNWORK_ROUTES.usageLogs, 'GET', (_body, request) => {
        const url = new URL(request.url)
        const page = Number(url.searchParams.get('page') ?? '1')
        const pageSize = Number(url.searchParams.get('pageSize') ?? '5')
        return current.getUsageLogs({
          ...(Number.isInteger(page) && page > 0 ? { page } : {}),
          ...(Number.isInteger(pageSize) && pageSize > 0 ? { pageSize } : {}),
        })
      }],
      [YUNWORK_ROUTES.conversations, 'GET', (_body, request) => {
        const url = new URL(request.url)
        const offset = Number(url.searchParams.get('offset') ?? '0')
        const limit = Number(url.searchParams.get('limit') ?? '30')
        return current.getConversations({
          ...(Number.isInteger(offset) && offset >= 0 ? { offset } : {}),
          ...(Number.isInteger(limit) && limit > 0 ? { limit } : {}),
        })
      }],
      [YUNWORK_ROUTES.conversationMessages, 'GET', (_body, request) => {
        const url = new URL(request.url)
        const id = url.searchParams.get('id')?.trim() ?? ''
        if (id === '') throw Object.assign(new Error('missing id'), { problem: { code: 'failed', detail: 'missing id' } })
        const limit = Number(url.searchParams.get('limit') ?? '50')
        return current.getConversationMessages(id, {
          ...(Number.isInteger(limit) && limit > 0 ? { limit } : {}),
        })
      }],
      [YUNWORK_ROUTES.resources, 'GET', (_body, request) => {
        const url = new URL(request.url)
        return resources.listResources({
          ...(url.searchParams.get('kind') ? { kind: url.searchParams.get('kind')! } : {}),
          ...(url.searchParams.get('q') ? { q: url.searchParams.get('q')! } : {}),
          ...(url.searchParams.get('category') ? { category: url.searchParams.get('category')! } : {}),
          ...(url.searchParams.get('recommended') === 'true' ? { recommended: true } : {}),
          ...(url.searchParams.get('installed') === 'true' ? { installed: true } : {}),
          ...(url.searchParams.get('limit') ? { limit: Number(url.searchParams.get('limit')) } : {}),
          ...(url.searchParams.get('offset') ? { offset: Number(url.searchParams.get('offset')) } : {}),
          ...(url.searchParams.get('refresh') === '1' ? { refresh: true } : {}),
        })
      }],
      [YUNWORK_ROUTES.resourceInstall, 'POST', body => resources.installResource(body as unknown as Parameters<YunworkResourcesService['installResource']>[0])],
      [YUNWORK_ROUTES.resourceUninstall, 'POST', body => resources.uninstallResource(body as unknown as Parameters<YunworkResourcesService['uninstallResource']>[0])],
      [YUNWORK_ROUTES.hubAttach, 'POST', body => resources.sessions.attachExpert(String(body.sessionId ?? ''), String(body.expertId ?? ''))],
      [YUNWORK_ROUTES.hubDetach, 'POST', async (body) => {
        resources.sessions.detachExpert(String(body.sessionId ?? ''))
        return { ok: true }
      }],
      [YUNWORK_ROUTES.hubAttachments, 'GET', async (_body, request) => {
        const url = new URL(request.url)
        return resources.sessions.getAttachments(url.searchParams.get('sessionId') ?? '')
      }],
      [YUNWORK_ROUTES.connectorsStatus, 'GET', () => connectors.getAllStatus()],
      [YUNWORK_ROUTES.connectorConnect, 'POST', body => connectors.connect(String(body.id ?? ''), body)],
      [YUNWORK_ROUTES.connectorDisconnect, 'POST', body => connectors.disconnect(String(body.id ?? ''))],
      [YUNWORK_ROUTES.connectorVerify, 'POST', body => connectors.verify(String(body.id ?? ''))],
      ...connectors.registeredIds().flatMap((cid): [string, 'GET' | 'POST', (body: Record<string, unknown>, request: Request) => Promise<unknown>][] => [
        [`/api/yunwork/connectors/${cid}/connect`, 'POST', body => connectors.connect(cid, body)],
        [`/api/yunwork/connectors/${cid}/disconnect`, 'POST', () => connectors.disconnect(cid)],
        [`/api/yunwork/connectors/${cid}/verify`, 'POST', () => connectors.verify(cid)],
      ]),
      [YUNWORK_ROUTES.employees, 'GET', async () => ({
        employees: await employeeRuntime.registry.list(),
        templates: employeeRuntime.registry.listTemplates(),
        webhookPrefix: YUNWORK_WEBHOOK_PREFIX,
      })],
      [YUNWORK_ROUTES.employeeSave, 'POST', async (body) => {
        const fromExpertId = typeof body.fromExpertId === 'string' ? body.fromExpertId.trim() : ''
        if (fromExpertId) {
          const expert = (resources.sessions as unknown as {
            readExpert(id: string): import('./host/resources.js').InstalledExpertRecord | undefined
          }).readExpert(fromExpertId)
          if (!expert) throw new Error(`专家未安装：${fromExpertId}`)
          const result = await employeeRuntime.registry.createFromExpert(
            expert,
            body as Partial<Omit<SaveDigitalEmployeeInput, 'sourceExpertId'>>,
          )
          employeeRuntime.scheduler.refresh()
          return {
            employee: result.employee,
            createdWebhookTokens: result.generatedWebhookTokens,
          }
        }
        const result = await employeeRuntime.registry.save(body as unknown as SaveDigitalEmployeeInput)
        employeeRuntime.scheduler.refresh()
        return {
          employee: result.employee,
          createdWebhookTokens: result.generatedWebhookTokens,
        }
      }],
      [YUNWORK_ROUTES.employeeDelete, 'POST', async (body) => {
        const id = String(body.id ?? '').trim()
        if (!id) throw new Error('missing employee id')
        const deleted = await employeeRuntime.registry.delete(id)
        const activeTasks = await employeeRuntime.taskStore.list({ employeeId: id })
        for (const task of activeTasks) {
          if (task.status === 'queued' || task.status === 'running' || task.status === 'waiting_approval') {
            try {
              await employeeRuntime.cancelTask(task.id)
            } catch {
              // ignore individual task cancellation failure during deletion
            }
          }
        }
        const existingMemories = await employeeRuntime.memoryStore.list(id)
        for (const mem of existingMemories) {
          await employeeRuntime.memoryStore.delete(id, mem.id)
        }
        await memoryProposalStore.deleteByEmployee(id)
        employeeRuntime.scheduler.refresh()
        return { ok: deleted }
      }],
      [YUNWORK_ROUTES.employeeSecurity, 'GET', async (_body, request) => {
        const url = new URL(request.url)
        const employeeId = url.searchParams.get('employeeId')?.trim() ?? ''
        if (!employeeId) throw new Error('missing employeeId')
        const employee = await employeeRuntime.registry.get(employeeId)
        if (!employee) throw new Error(`数字员工不存在：${employeeId}`)
        return {
          employeeId,
          security: resolveSecurityConfig(employee.security, employee.approvalPolicy),
          catalog: securityCatalog.catalog(),
        }
      }],
      [YUNWORK_ROUTES.employeeSecuritySave, 'POST', async (body) => {
        const employeeId = String(body.employeeId ?? '').trim()
        if (!employeeId) throw new Error('missing employeeId')
        const parsed = DigitalEmployeeSecurityConfigSchema.safeParse(body.security)
        if (!parsed.success) {
          throw new Error(`安全配置格式无效：${parsed.error.issues[0]?.message ?? 'unknown'}`)
        }
        const employee = await employeeRuntime.registry.saveSecurity(employeeId, parsed.data)
        return {
          employee,
          security: resolveSecurityConfig(employee.security, employee.approvalPolicy),
        }
      }],
      [YUNWORK_ROUTES.securityCatalog, 'GET', async () => securityCatalog.catalog()],
      [YUNWORK_ROUTES.plugins, 'GET', () => plugins.list()],
      [YUNWORK_ROUTES.pluginToggle, 'POST', async (body) => {
        const id = String(body.id ?? '').trim()
        if (!id) throw new Error('missing plugin id')
        if (typeof body.enabled !== 'boolean') throw new Error('enabled must be a boolean')
        const kind = body.kind === 'plugin' ? 'plugin' : 'bundle'
        await plugins.toggle({ kind, id, enabled: body.enabled })
        return plugins.list()
      }],
      [YUNWORK_ROUTES.employeeSessionMessages, 'GET', async (_body, request) => {
        const url = new URL(request.url)
        const employeeId = url.searchParams.get('employeeId')?.trim() ?? ''
        if (!employeeId) throw new Error('missing employeeId')
        const sessionId = url.searchParams.get('sessionId')?.trim() || undefined
        const taskId = url.searchParams.get('taskId')?.trim() || undefined
        const allTasks = await employeeRuntime.taskStore.list({ employeeId })
        const matched = allTasks
          .filter((t) => {
            if (sessionId) return t.sessionId === sessionId
            if (taskId) return t.id === taskId
            return false
          })
          .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
        const items: Array<{
          id: string
          taskId: string
          sessionId?: string
          role: 'user' | 'assistant'
          content: string
          createdAt: string
          status?: (typeof matched)[number]['status']
          error?: string
        }> = []
        for (const t of matched) {
          if (t.messages && t.messages.length > 0) {
            for (const m of t.messages) {
              items.push({
                id: m.id,
                taskId: t.id,
                ...(t.sessionId ? { sessionId: t.sessionId } : {}),
                role: m.role,
                content: m.text,
                createdAt: m.createdAt,
                ...(m.status ? { status: m.status } : {}),
                ...(m.error ? { error: m.error } : {}),
              })
            }
            const lastMsg = t.messages[t.messages.length - 1]
            if (
              lastMsg?.role === 'user' &&
              (t.status === 'running' || t.status === 'queued' || t.status === 'waiting_approval')
            ) {
              const liveOutput = employeeRuntime.getLiveOutput(t.id)?.trim()
              items.push({
                id: `${t.id}-assistant-live-${t.attempt}`,
                taskId: t.id,
                ...(t.sessionId ? { sessionId: t.sessionId } : {}),
                role: 'assistant',
                content:
                  liveOutput ||
                  (t.status === 'waiting_approval' ? '正在等待你的安全审批…' : '正在思考与执行中…'),
                createdAt: t.startedAt ?? t.createdAt,
                status: t.status,
              })
            }
            continue
          }

          items.push({
            id: `${t.id}-user`,
            taskId: t.id,
            ...(t.sessionId ? { sessionId: t.sessionId } : {}),
            role: 'user',
            content: t.prompt,
            createdAt: t.createdAt,
          })
          const liveOutput = employeeRuntime.getLiveOutput(t.id)
          const reply = t.output?.trim() || liveOutput?.trim() || t.summary?.trim() || ''
          if (reply || t.error || t.status === 'running' || t.status === 'queued' || t.status === 'waiting_approval') {
            items.push({
              id: `${t.id}-assistant`,
              taskId: t.id,
              ...(t.sessionId ? { sessionId: t.sessionId } : {}),
              role: 'assistant',
              content:
                reply ||
                (t.status === 'waiting_approval'
                  ? '正在等待你的安全审批…'
                  : t.status === 'running' || t.status === 'queued'
                    ? '正在思考与执行中…'
                    : ''),
              createdAt: t.finishedAt ?? t.startedAt ?? t.createdAt,
              status: t.status,
              ...(t.error ? { error: t.error } : {}),
            })
          }
        }
        const activeTarget = matched[matched.length - 1]
        // A question only exists while its task is still live; a finished task must never show a stale prompt.
        const pendingQuestion =
          activeTarget &&
          (activeTarget.status === 'running' ||
            activeTarget.status === 'queued' ||
            activeTarget.status === 'waiting_approval')
            ? employeeRuntime.getPendingQuestion(activeTarget.id)
            : undefined
        return { items, ...(pendingQuestion ? { pendingQuestion } : {}) }
      }],
      [YUNWORK_ROUTES.employeeModels, 'GET', async () => resolveHostAvailableModels()],
      [YUNWORK_ROUTES.employeeAnswerQuestion, 'POST', async (body) => {
        const taskId = String(body.taskId ?? '').trim()
        if (!taskId) throw new Error('missing taskId')
        const skipped = body.skipped === true
        const answers = Array.isArray(body.answers)
          ? (body.answers as Array<{ id: string; selected: string[]; custom?: string }>)
          : undefined
        const ok = employeeRuntime.answerUserQuestion({ taskId, answers, skipped })
        return { ok }
      }],
      [YUNWORK_ROUTES.employeeMemories, 'GET', async (_body, request) => {
        const url = new URL(request.url)
        const employeeId = url.searchParams.get('employeeId')?.trim() ?? ''
        if (!employeeId) throw new Error('missing employeeId')
        return { items: await employeeRuntime.memoryStore.list(employeeId) }
      }],
      [YUNWORK_ROUTES.employeeMemorySave, 'POST', async (body) => {
        const employeeId = String(body.employeeId ?? '').trim()
        if (!employeeId) throw new Error('missing employeeId')
        if (body.action === 'delete') {
          const memoryId = String(body.id ?? '').trim()
          if (!memoryId) throw new Error('missing memory id')
          return { ok: await employeeRuntime.memoryStore.delete(employeeId, memoryId) }
        }
        const item = await employeeRuntime.memoryStore.save(
          employeeId,
          body as unknown as SaveEmployeeMemoryInput,
        )
        return { item }
      }],
      [YUNWORK_ROUTES.employeeMemoryRollback, 'POST', async (body) => {
        const employeeId = String(body.employeeId ?? '').trim()
        const memoryId = String(body.memoryId ?? '').trim()
        const targetRevisionId = String(body.targetRevisionId ?? '').trim()
        const reason = typeof body.reason === 'string' ? body.reason : undefined
        if (!employeeId || !memoryId || !targetRevisionId) {
          throw new Error('missing employeeId, memoryId, or targetRevisionId')
        }
        const item = await employeeRuntime.memoryStore.rollback(
          employeeId,
          memoryId,
          targetRevisionId,
          reason,
        )
        return { item }
      }],
      [YUNWORK_ROUTES.employeeMemoryVersions, 'GET', async (_body, req) => {
        const sp = new URL(req.url, 'http://localhost').searchParams
        const employeeId = String(sp.get('employeeId') ?? '').trim()
        const memoryId = String(sp.get('memoryId') ?? '').trim()
        if (!employeeId || !memoryId) throw new Error('missing employeeId or memoryId')
        const entries = await employeeRuntime.memoryStore.list(employeeId)
        const entry = entries.find((e) => e.id === memoryId)
        if (!entry) throw new Error(`记忆条目不存在：${memoryId}`)
        return { items: entry.revisions, currentRevisionId: entry.currentRevisionId }
      }],
      [YUNWORK_ROUTES.employeeMemoryDiff, 'GET', async (_body, req) => {
        const sp = new URL(req.url, 'http://localhost').searchParams
        const employeeId = String(sp.get('employeeId') ?? '').trim()
        const memoryId = String(sp.get('memoryId') ?? '').trim()
        const fromRev = String(sp.get('fromRev') ?? '').trim()
        const toRev = String(sp.get('toRev') ?? '').trim()
        if (!employeeId || !memoryId || !fromRev || !toRev) {
          throw new Error('missing employeeId, memoryId, fromRev, or toRev')
        }
        return employeeRuntime.memoryStore.diffRevisions(employeeId, memoryId, fromRev, toRev)
      }],
      [YUNWORK_ROUTES.employeeMemoryDocument, 'GET', async (_body, req) => {
        const sp = new URL(req.url, 'http://localhost').searchParams
        const employeeId = String(sp.get('employeeId') ?? '').trim()
        if (!employeeId) throw new Error('missing employeeId')
        return { text: await employeeRuntime.memoryStore.readDocument(employeeId) }
      }],
      [YUNWORK_ROUTES.employeeMemoryDocument, 'POST', async (body) => {
        const employeeId = String(body.employeeId ?? '').trim()
        const text = typeof body.text === 'string' ? body.text : ''
        const reason = typeof body.reason === 'string' ? body.reason : undefined
        if (!employeeId) throw new Error('missing employeeId')
        return { item: await employeeRuntime.memoryStore.writeDocument(employeeId, text, reason) }
      }],
      [YUNWORK_ROUTES.tasks, 'GET', async (_body, request) => {
        const url = new URL(request.url)
        const employeeId = url.searchParams.get('employeeId')?.trim() || undefined
        const rawStatus = url.searchParams.get('status')?.trim() || undefined
        const rawTriggerType = url.searchParams.get('triggerType')?.trim() || undefined
        const validStatuses = new Set(['queued', 'running', 'waiting_approval', 'succeeded', 'failed', 'cancelled'])
        const validTriggerTypes = new Set(['manual', 'interval', 'cron', 'webhook', 'im'])
        if (rawStatus && !validStatuses.has(rawStatus)) {
          throw new Error(`invalid status: ${rawStatus}`)
        }
        if (rawTriggerType && !validTriggerTypes.has(rawTriggerType)) {
          throw new Error(`invalid triggerType: ${rawTriggerType}`)
        }
        const status = rawStatus as DigitalEmployeeTaskStatus | undefined
        const triggerType = rawTriggerType as DigitalEmployeeTriggerType | undefined
        const limitRaw = url.searchParams.get('limit')
        const parsedLimit = limitRaw ? Number(limitRaw) : undefined
        // An unbounded list re-reads and re-parses the whole task file for every poll; cap it by default.
        const limit =
          parsedLimit !== undefined && Number.isInteger(parsedLimit) && parsedLimit > 0
            ? parsedLimit
            : 200
        const items = await employeeRuntime.taskStore.list({
          employeeId,
          status,
          triggerType,
          limit,
        })
        return {
          items,
          // Questions live in the runtime, not in the task file: the board needs the ids to
          // paint the "待补充" badge without opening every task's session messages.
          pendingQuestionTaskIds: employeeRuntime.getPendingQuestionTaskIds(),
        }
      }],
      [YUNWORK_ROUTES.taskTrigger, 'POST', async (body) => handleTaskTriggerRequest(body, employeeRuntime)],
      [YUNWORK_ROUTES.taskCancel, 'POST', async (body) => {
        const taskId = String(body.taskId ?? '').trim()
        if (!taskId) throw new Error('missing taskId')
        const reason = typeof body.reason === 'string' ? body.reason : undefined
        return { task: await employeeRuntime.cancelTask(taskId, reason) }
      }],
      [YUNWORK_ROUTES.taskDetail, 'GET', async (_body, req) => {
        const sp = new URL(req.url, 'http://localhost').searchParams
        const taskId = String(sp.get('taskId') ?? '').trim()
        if (!taskId) throw new Error('missing taskId')
        const task = await employeeRuntime.taskStore.get(taskId)
        if (!task) throw new Error(`任务不存在：${taskId}`)
        const employee = await employeeRuntime.registry.get(task.employeeId)
        return buildTaskDetail(task, employee)
      }],
      [YUNWORK_ROUTES.taskTriggerRuns, 'GET', async (_body, req) => {
        const sp = new URL(req.url, 'http://localhost').searchParams
        const triggerId = String(sp.get('triggerId') ?? '').trim()
        if (!triggerId) throw new Error('missing triggerId')
        const limit = sp.get('limit') ? Number(sp.get('limit')) : 20
        const offset = sp.get('offset') ? Number(sp.get('offset')) : 0
        const tasks = await employeeRuntime.taskStore.list({ triggerId })
        return listTriggerRuns(tasks, triggerId, limit, offset)
      }],
      [YUNWORK_ROUTES.boardTasks, 'GET', async (_body, req) => {
        const sp = new URL(req.url, 'http://localhost').searchParams
        const [tasks, teamRuns] = await Promise.all([
          employeeRuntime.taskStore.list(),
          teamRunner.listRuns(),
        ])
        const all = toBoardTasks(tasks, teamRuns)
        const items = filterBoardTasks(all, {
          q: sp.get('q') ?? undefined,
          status: sp.get('status') ?? undefined,
          source: sp.get('source') ?? undefined,
          assigneeId: sp.get('assigneeId') ?? undefined,
          range: (sp.get('range') as '7d' | '30d' | '90d' | 'all' | null) ?? 'all',
        })
        return { items, summary: summarizeBoard(items) }
      }],
      [YUNWORK_ROUTES.boardSummary, 'GET', async () => {
        const [tasks, teamRuns] = await Promise.all([
          employeeRuntime.taskStore.list(),
          teamRunner.listRuns(),
        ])
        return summarizeBoard(toBoardTasks(tasks, teamRuns))
      }],
      [YUNWORK_ROUTES.humanActions, 'GET', async () => {
        const [tasks, teamRuns, proposals] = await Promise.all([
          employeeRuntime.taskStore.list(),
          teamRunner.listRuns(),
          memoryProposalStore.list(),
        ])
        return { items: collectHumanActions(tasks, teamRuns, proposals, ignoredHumanActionIds) }
      }],
      [YUNWORK_ROUTES.humanActionIgnore, 'POST', async (body) => {
        const id = String(body.id ?? '').trim()
        if (!id) throw new Error('missing id')
        ignoredHumanActionIds.add(id)
        return { ok: true }
      }],
      [YUNWORK_ROUTES.taskRetry, 'POST', async (body) => {
        const taskId = String(body.taskId ?? '').trim()
        if (!taskId) throw new Error('missing taskId')
        return { task: await employeeRuntime.retryTask(taskId) }
      }],
      [YUNWORK_ROUTES.taskApprove, 'POST', async (body) => {
        const taskId = String(body.taskId ?? '').trim()
        if (!taskId) throw new Error('missing taskId')
        if (body.decision !== 'approved' && body.decision !== 'rejected') {
          throw new Error('decision must be "approved" or "rejected"')
        }
        const feedback = typeof body.feedback === 'string' ? body.feedback : undefined
        const requestId = typeof body.requestId === 'string' ? body.requestId : undefined
        return { task: await employeeRuntime.approveTask(taskId, body.decision, feedback, requestId) }
      }],
      [YUNWORK_ROUTES.employeeTeams, 'GET', async () => ({
        items: await teamRegistry.list(),
      })],
      [YUNWORK_ROUTES.employeeTeamSave, 'POST', async (body) => {
        const fromTeamId = typeof body.fromTeamId === 'string' ? body.fromTeamId.trim() : ''
        if (fromTeamId) {
          const teamRecord = (resources.sessions as unknown as {
            readExpert(id: string): import('./host/resources.js').InstalledExpertRecord | undefined
          }).readExpert(fromTeamId)
          if (!teamRecord) throw new Error(`专家团未安装：${fromTeamId}`)
          return { team: await teamRegistry.createFromInstalledTeam(teamRecord, employeeRuntime.registry) }
        }
        return { team: await teamRegistry.save(body as unknown as SaveEmployeeTeamInput) }
      }],
      [YUNWORK_ROUTES.employeeTeamDelete, 'POST', async (body) => {
        const id = String(body.id ?? '').trim()
        if (!id) throw new Error('missing team id')
        return { ok: await teamRegistry.delete(id) }
      }],
      [YUNWORK_ROUTES.employeeTeamRuns, 'GET', async (_body, request) => {
        const url = new URL(request.url)
        const teamId = url.searchParams.get('teamId')?.trim() || undefined
        const limitRaw = url.searchParams.get('limit')
        const limit = limitRaw ? Number(limitRaw) : undefined
        return {
          items: await teamRunner.listRuns({
            teamId,
            ...(limit && Number.isInteger(limit) && limit > 0 ? { limit } : {}),
          }),
        }
      }],
      [YUNWORK_ROUTES.employeeTeamTrigger, 'POST', async (body) => {
        const teamId = String(body.teamId ?? '').trim()
        const goal = String(body.goal ?? '').trim()
        if (!teamId || !goal) throw new Error('missing teamId or goal')
        return { run: await teamRunner.triggerTeamRun({ teamId, goal }) }
      }],
      [YUNWORK_ROUTES.employeeTeamConfirm, 'POST', async (body) => {
        const runId = String(body.runId ?? '').trim()
        if (!runId) throw new Error('missing runId')
        if (body.decision !== 'approve' && body.decision !== 'reject') {
          throw new Error('decision must be "approve" or "reject"')
        }
        const feedback = typeof body.feedback === 'string' ? body.feedback : undefined
        return { run: await teamRunner.confirmStep(runId, body.decision, feedback) }
      }],
      [YUNWORK_ROUTES.employeeTeamCancel, 'POST', async (body) => {
        const runId = String(body.runId ?? '').trim()
        if (!runId) throw new Error('missing runId')
        return { run: await teamRunner.cancelTeamRun(runId) }
      }],
      [YUNWORK_ROUTES.employeeMemoryProposals, 'GET', async (_body, request) => {
        const url = new URL(request.url)
        const employeeId = url.searchParams.get('employeeId')?.trim() || undefined
        const rawStatus = url.searchParams.get('status')?.trim() || undefined
        if (rawStatus && rawStatus !== 'pending' && rawStatus !== 'accepted' && rawStatus !== 'dismissed') {
          throw new Error(`invalid proposal status: ${rawStatus}`)
        }
        return {
          items: await memoryProposalStore.list({
            employeeId,
            status: rawStatus as MemoryProposalStatus | undefined,
          }),
        }
      }],
      [YUNWORK_ROUTES.employeeMemoryProposalResolve, 'POST', async (body) => {
        const proposalId = String(body.proposalId ?? '').trim()
        if (!proposalId) throw new Error('missing proposalId')
        if (body.decision !== 'accept' && body.decision !== 'dismiss') {
          throw new Error('decision must be "accept" or "dismiss"')
        }
        const override =
          body.override && typeof body.override === 'object'
            ? (body.override as { title?: string; content?: string; category?: EmployeeMemoryCategory })
            : undefined
        return {
          proposal: await memoryProposalStore.resolve(
            proposalId,
            body.decision,
            employeeRuntime.memoryStore,
            override,
          ),
        }
      }],
      [YUNWORK_ROUTES.imChannels, 'GET', async () => ({
        items: await imBridge.listChannels(),
        bridgePrefix: YUNWORK_IM_BRIDGE_PREFIX,
      })],
      [YUNWORK_ROUTES.imChannelSave, 'POST', async (body) =>
        imBridge.saveChannel(body as unknown as SaveImChannelInput),
      ],
      [YUNWORK_ROUTES.imChannelDelete, 'POST', async (body) => {
        const id = String(body.id ?? '').trim()
        if (!id) throw new Error('missing channel id')
        return { ok: await imBridge.deleteChannel(id) }
      }],
      [YUNWORK_ROUTES.imEvents, 'GET', async (_body, request) => {
        const url = new URL(request.url)
        const channelId = url.searchParams.get('channelId')?.trim() || undefined
        const limitRaw = url.searchParams.get('limit')
        const limit = limitRaw ? Number(limitRaw) : undefined
        return {
          items: await imBridge.listEvents({
            channelId,
            ...(limit && Number.isInteger(limit) && limit > 0 ? { limit } : {}),
          }),
        }
      }],
      [YUNWORK_ROUTES.imSimulate, 'POST', async (body) => {
        const channelId = String(body.channelId ?? '').trim()
        const threadId = String(body.threadId ?? 'sim-thread').trim()
        const text = String(body.text ?? '').trim()
        const senderName = typeof body.senderName === 'string' ? body.senderName : undefined
        if (!channelId || !text) throw new Error('missing channelId or text')
        return {
          event: await imBridge.handleInboundMessage({
            channelId,
            threadId,
            senderName,
            text,
          }),
        }
      }],
      [YUNWORK_ROUTES.employeeDraft, 'POST', async (body) => {
        const prompt = String(body.prompt ?? '')
        const availableSkills = (await resources.listResources({ kind: 'skill', installed: true })).items
          .map((s) => ({ id: s.id, name: s.name }))
        const availableConnectors = (await connectors.getAllStatus()).items
          .map((c) => ({ id: c.id, name: c.name }))
        return aiDrafter.draftEmployee(prompt, { availableSkills, availableConnectors })
      }],
      [YUNWORK_ROUTES.employeeExport, 'GET', async (_body, request) => {
        const url = new URL(request.url)
        const id = url.searchParams.get('id')?.trim() ?? ''
        if (!id) throw new Error('missing employee id')
        const employee = await employeeRuntime.registry.get(id)
        if (!employee) throw new Error(`数字员工不存在：${id}`)
        const includeMemories = url.searchParams.get('includeMemories') !== '0'
        const memories = includeMemories ? await employeeRuntime.memoryStore.list(id) : undefined
        return { bundle: exportEmployeeBundle(employee, memories) }
      }],
      [YUNWORK_ROUTES.employeeImport, 'POST', async (body) => {
        const result = await importEmployeeBundle(
          body.bundle ?? body,
          employeeRuntime.registry,
          employeeRuntime.memoryStore,
        )
        employeeRuntime.scheduler.refresh()
        return result
      }],
      [YUNWORK_ROUTES.employeeTeamDraft, 'POST', async (body) => {
        const prompt = String(body.prompt ?? '')
        const existingEmployees = await employeeRuntime.registry.list()
        return aiDrafter.draftTeamSop(prompt, { existingEmployees })
      }],
      [YUNWORK_ROUTES.employeeTeamRollback, 'POST', async (body) => {
        const teamId = String(body.teamId ?? '').trim()
        const targetRevisionId = String(body.targetRevisionId ?? '').trim()
        if (!teamId || !targetRevisionId) {
          throw new Error('missing teamId or targetRevisionId')
        }
        return { team: await teamRegistry.rollback(teamId, targetRevisionId) }
      }],
      [YUNWORK_ROUTES.employeeTeamExport, 'GET', async (_body, request) => {
        const url = new URL(request.url)
        const id = url.searchParams.get('id')?.trim() ?? ''
        if (!id) throw new Error('missing team id')
        const team = await teamRegistry.get(id)
        if (!team) throw new Error(`团队不存在：${id}`)
        return { bundle: await exportTeamBundle(team, employeeRuntime.registry) }
      }],
      [YUNWORK_ROUTES.employeeTeamImport, 'POST', async (body) =>
        importTeamBundle(body.bundle ?? body, teamRegistry, employeeRuntime.registry),
      ],
    ]
    // The Host keys exact routes by path alone and throws on a second registration, so one path that answers several
    // methods is registered once and dispatches on `request.method`. Registering per method instead would abort the
    // whole plugin at the second `register`, taking every later route with it.
    registerRouteTable(inner, routes, (request, run) => act(request, (body) => run(body, request)))
    // The folder browser answers with its own envelope: a refusal is `{ error: { code, message } }` and carries the
    // status the code implies (`400`, or `409` for `exists`), because none of it depends on the account state `act`
    // attaches to every other route.
    const actFsBrowse = async (
      request: Request,
      run: (body: Record<string, unknown>, request: Request) => Promise<unknown>,
    ): Promise<Response> => {
      let body: Record<string, unknown> = {}
      if (request.method === 'POST') {
        try {
          const text = await request.text()
          const parsed: unknown = text.trim() === '' ? {} : JSON.parse(text)
          if (typeof parsed === 'object' && parsed !== null) body = parsed as Record<string, unknown>
        } catch {
          return Response.json(
            { error: { code: 'invalid-path', message: '请求体不是合法 JSON' } } satisfies FsBrowseErrorBody,
            { status: 400, headers: NO_STORE },
          )
        }
      }
      try {
        return Response.json({ result: await run(body, request) } satisfies YunworkReply, { headers: NO_STORE })
      } catch (error) {
        if (error instanceof FsBrowseError) {
          return Response.json(
            { error: { code: error.code, message: error.message } } satisfies FsBrowseErrorBody,
            { status: error.status, headers: NO_STORE },
          )
        }
        const message = error instanceof Error ? error.message : String(error)
        console.error('[yunwork-platform] Folder browser failed:', message, error)
        return Response.json(
          { error: { code: 'directory-unreadable', message } } satisfies FsBrowseErrorBody,
          { status: 400, headers: NO_STORE },
        )
      }
    }
    const fsBrowseRoutes: RouteEntry[] = [
      [YUNWORK_ROUTES.employeeFsBrowse, 'GET', (_body, request) => {
        const url = new URL(request.url)
        const path = url.searchParams.get('path')?.trim() ?? ''
        const rawLimit = url.searchParams.get('limit')?.trim() ?? ''
        const limit = rawLimit === '' ? Number.NaN : Number(rawLimit)
        const includeHidden = url.searchParams.get('includeHidden')
        return listDirectory({
          ...(path !== '' ? { path } : {}),
          includeHidden: includeHidden === '1' || includeHidden === 'true',
          ...(Number.isInteger(limit) && limit > 0 ? { limit } : {}),
        })
      }],
      [YUNWORK_ROUTES.employeeFsMkdir, 'POST', async (body) => ({
        path: await createDirectory({
          path: typeof body.path === 'string' ? body.path : '',
          name: typeof body.name === 'string' ? body.name : '',
        }),
      })],
    ]
    registerRouteTable(inner, fsBrowseRoutes, (request, run) => actFsBrowse(request, run))
    // The cast is bound to a name first: a call expression ending the previous statement would otherwise continue
    // into the leading parenthesis below.
    const llmHost = inner as unknown as {
      inject: (
        deps: string[],
        fn: (ctx: {
          llm: LlmDiscoveryService & {
            stream?: (options: {
              provider: string
              model: string
              system?: string
              messages: { role: string; content: { type: string; text: string }[] }[]
              signal?: AbortSignal
            }) => AsyncIterable<{ type: string; text?: string }>
          }
          on: (ev: string, cb: () => void) => void
        }) => void,
      ) => void
    }
    llmHost.inject(['llm'], (llmCtx) => {
      const restoreDiscovery = installYunworkModelDiscovery(
        llmCtx.llm,
        () => current.syncModels({ force: true, reason: 'manual' }),
        async () => (await current.models.view()).models,
        config.apiBaseUrl.get(),
      )

      if (typeof llmCtx.llm?.stream === 'function') {
        const streamFn = llmCtx.llm.stream.bind(llmCtx.llm)
        aiDrafter.setLlmComplete(async (systemPrompt, userPrompt, signal) => {
          const modelView = await current.models.view()
          const chatModel =
            modelView.models.find(
              (m) => !/(embedding|tts|whisper|image|rerank)/i.test(m.id),
            ) ?? modelView.models[0]
          if (!chatModel?.id) {
            throw new Error('尚未配置可用模型')
          }
          const stream = streamFn({
            provider: ROUTE_ID,
            model: chatModel.id,
            system: systemPrompt,
            messages: [{ role: 'user', content: [{ type: 'text', text: userPrompt }] }],
            signal,
          })
          const chunks: string[] = []
          for await (const chunk of stream) {
            if (chunk.type === 'error') {
              const errObj = (chunk as { error?: unknown }).error
              const msg =
                typeof errObj === 'string'
                  ? errObj
                  : errObj && typeof errObj === 'object' && 'message' in errObj
                    ? String((errObj as { message?: unknown }).message)
                    : '模型调用返回错误'
              throw new Error(msg)
            }
            if (chunk.type === 'text-delta' && typeof chunk.text === 'string') {
              chunks.push(chunk.text)
            }
          }
          const result = chunks.join('').trim()
          if (!result) throw new Error('模型返回空内容')
          return result
        })
      }

      llmCtx.on('dispose', () => {
        restoreDiscovery()
        aiDrafter.setLlmComplete(undefined)
      })
    })
  })
}
