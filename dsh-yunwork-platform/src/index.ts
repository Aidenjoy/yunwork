/**
 * `@yundashi/dsh-yunwork-platform`: the 云大师 account as a DSH plugin.
 *
 * The Host face signs in to utoken, keeps the language key and writes the gateway as one `llm-pi-ai` route; the client
 * face adds the account page to Settings. Nothing here depends on the desktop edition: where DSH Next serves its
 * sign-in window the account uses it, and anywhere else the authorize page opens in the system browser.
 */
import type { Context, Volatile } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-client-connection'
import type {} from '@deepseek-ai/dsh-settings'
import z from '@deepseek-ai/schemastery'
import { YUNWORK_ROUTES, type YunworkProblem, type YunworkReply } from './shared.ts'
import { YunworkAccount } from './host/account.ts'
import { collectDiagnostics } from './host/diagnostics.ts'
import { YunworkConfigError, loadRuntimeConfig, resolveResourcesBaseUrl, type YunworkConfig } from './host/env-config.ts'
import { YunworkResourcesService } from './host/resources.ts'
import { YunworkConnectorManager, type PluginManagerLike, type ThreeChatServiceLike } from './host/connectors/index.ts'
import { PI_AI_ENTRY, installYunworkModelDiscovery, type LlmDiscoveryService } from './host/models.ts'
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

export function apply (ctx: Context, config: Config): void {
  // The plugin draws its own page; Settings builds none from this Config.
  ctx.inject(['settings'], (child) => {
    child.effect(() => child.settings.configure({ auto: false }, ctx.fiber), 'yunwork: own settings page')
  })
  const settings = new YunworkSettings(ctx, config)
  installYunworkAccount(ctx, config, settings)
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
    ;(inner as unknown as { inject: (deps: string[], fn: (ctx: { profileContext?: { dir?: string } }) => void) => void }).inject(['profileContext'], (pCtx) => {
      activeProfileDir = pCtx.profileContext?.dir ?? activeProfileDir
      void connectors.syncRuntimeCapabilities()
    })
    ;(inner as unknown as {
      inject: (deps: string[], fn: (ctx: { pluginManager?: PluginManagerLike }) => void) => void
    }).inject(['pluginManager'], (pmCtx) => {
      if (pmCtx.pluginManager) connectors.setPluginManager(pmCtx.pluginManager)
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
    })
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
      if (aCtx.agents) resources.sessions.setAgents(aCtx.agents)
    })
    ;(inner as unknown as {
      on?: (ev: string, cb: (payload: { agent?: import('./host/resources.js').AgentLike }) => void) => void
    }).on?.('agent/created', ({ agent }) => {
      if (agent) resources.sessions.flushPendingAttaches(agent)
    })
    ;(inner as unknown as {
      on?: (ev: string, cb: (payload: { agent?: import('./host/resources.js').AgentLike }) => void) => void
    }).on?.('agent/disposed', ({ agent }) => {
      if (agent) resources.sessions.onAgentDisposed(agent.id)
    })
    const routes: [string, 'GET' | 'POST', (body: Record<string, unknown>, request: Request) => Promise<unknown>][] = [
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
    ]
    for (const [path, method, run] of routes) {
      inner.connection.fetch.register({ path, methods: [method], requestBody: 'buffered', fetch: (request: Request) => act(request, body => run(body, request)) })
    }
    (inner as unknown as { inject: (deps: string[], fn: (ctx: { llm: LlmDiscoveryService; on: (ev: string, cb: () => void) => void }) => void) => void }).inject(['llm'], (llmCtx) => {
      const restoreDiscovery = installYunworkModelDiscovery(
        llmCtx.llm,
        () => current.syncModels({ force: true, reason: 'manual' }),
        async () => (await current.models.view()).models,
        config.apiBaseUrl.get(),
      )
      llmCtx.on('dispose', restoreDiscovery)
    })
  })
}
