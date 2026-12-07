/**
 * The parts of the Host face that carry a contract with the outside world: which origin a request goes to, which URL
 * the browser gets, and what a stored route looks like.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import {
  RUNTIME_FILENAME, RUNTIME_VARIABLE, YunworkConfigError, loadRuntimeConfig, parseRuntimeFile, readRuntimeContract,
  resolveRuntimePath,
} from '../src/host/env-config.ts'
import {
  DESKTOP_CALLBACK_PATH, DESKTOP_CLIENT_ID, desktopAuthorizeUrl, desktopRedirectUri, desktopToken,
  fetchDesktopBalance,
} from '../src/host/api-client.ts'
import { collectDiagnostics, profileFacts } from '../src/host/diagnostics.ts'
import { ROUTE_ID, YunworkModels, isYunworkRoute, stableJson, yunworkRoute } from '../src/host/models.ts'
import { YUNWORK_API_KEY_REF, YUNWORK_ROUTES, latestOnly, sharedOnce } from '../src/shared.ts'

const ORIGINS = { YUNWORK_API_BASE_URL: 'https://token.yundashi.com', YUNWORK_AUTH_BASE_URL: 'https://token.yundashi.com' }

describe('loadRuntimeConfig', () => {
  it('reads the origins the process environment gives and normalises a trailing slash', () => {
    const config = loadRuntimeConfig({ environment: { ...ORIGINS, YUNWORK_API_BASE_URL: 'https://token.yundashi.com/' } })
    expect(config.apiBaseUrl).toBe('https://token.yundashi.com')
    expect(config.authBaseUrl).toBe('https://token.yundashi.com')
    expect(config.productName).toBe('云大师 Agent')
    expect(config.env).toBe('prod')
  })

  it('refuses to fall back to a production origin when none is configured', () => {
    expect(() => loadRuntimeConfig({ environment: {} })).toThrow(YunworkConfigError)
    expect(() => loadRuntimeConfig({ environment: {} })).toThrow(/No apiBaseUrl or authBaseUrl configured/u)
  })

  it('rejects plain http unless the deployment says it is insecure', () => {
    const local = { YUNWORK_API_BASE_URL: 'http://127.0.0.1:3000', YUNWORK_AUTH_BASE_URL: 'http://127.0.0.1:3000' }
    expect(() => loadRuntimeConfig({ environment: local })).toThrow(/plain http but insecure is not set/u)
    expect(loadRuntimeConfig({ environment: { ...local, YUNWORK_INSECURE: 'true' } }).insecure).toBe(true)
  })

  it('lets the plugin Config win over the environment', () => {
    const config = loadRuntimeConfig({ environment: ORIGINS, overrides: { apiBaseUrl: 'https://gateway.example.test' } })
    expect(config.apiBaseUrl).toBe('https://gateway.example.test')
    expect(config.authBaseUrl).toBe('https://token.yundashi.com')
  })

  it('rejects a runtime file from another generation and says how to regenerate it', () => {
    expect(() => parseRuntimeFile({ version: 3 }, '/tmp/runtime.json')).toThrow(/runtime version 3/u)
    expect(() => parseRuntimeFile({ apiBaseUrl: 'http://127.0.0.1:3000' }, '/tmp/runtime.json')).toThrow(/not a valid runtime file/u)
  })

  it('accepts full v2 contract keys and ignores additional fields from other modules', () => {
    const contract = {
      version: 2, productName: 'p', shortName: 's', tagline: 't', appId: 'com.yundashi.agent', dataDirName: '.yundashi',
      defaultLocale: 'zh-CN', brandColor: '#fff', backgroundColor: '#fff', themeColor: '#fff', artifactPrefix: 'a',
      apiBaseUrl: 'https://x.test', authBaseUrl: 'https://x.test', insecure: false, updateFeedUrl: null,
      anywhereRuntimeType: 'yunwork', anywhereServerUrl: 'https://agent.yundashi.com', anywhereWebUrl: 'https://agent.yundashi.com',
      env: 'dev',
    }
    expect(Object.keys(contract)).toHaveLength(19)
    expect(parseRuntimeFile(contract, '/tmp/runtime.json').tagline).toBe('t')
    expect(parseRuntimeFile({ ...contract, marketSourceUrl: 'https://market.example.com' }, '/tmp/runtime.json').apiBaseUrl).toBe('https://x.test')
  })
})

describe('readRuntimeContract', () => {
  it('reports no source when the process names no runtime file', () => {
    expect(readRuntimeContract({})).toEqual({ path: null, present: false, version: null, value: undefined })
  })

  it('reports the declared version of a file this build cannot read, so a diagnosis can still answer', () => {
    const directory = mkdtempSync(join(tmpdir(), 'yunwork-contract-'))
    const file = join(directory, 'yunwork-runtime.json')
    writeFileSync(file, JSON.stringify({ version: 7, env: 'test' }), 'utf8')
    const source = readRuntimeContract({ [RUNTIME_VARIABLE]: file })
    expect(source).toMatchObject({ path: file, present: true, version: 7 })
    expect(() => loadRuntimeConfig({ environment: { [RUNTIME_VARIABLE]: file } })).toThrow(/runtime version 7/u)
  })

  it('reports a file the process names but that is not there', () => {
    const source = readRuntimeContract({ [RUNTIME_VARIABLE]: join(tmpdir(), 'definitely-absent', 'runtime.json') })
    expect(source).toMatchObject({ present: false, version: null })
  })
})

describe('diagnostics', () => {
  it('reads the launcher profile facts and never assembles a path of its own', () => {
    expect(profileFacts({})).toBeUndefined()
    expect(profileFacts({ profileContext: { dir: '/data/profiles/yundashi', home: '/data', name: 'yundashi', patchPath: '/data/profiles/yundashi/cordis.patch.yml' } }))
      .toEqual({ dir: '/data/profiles/yundashi', home: '/data', name: 'yundashi', patchPath: '/data/profiles/yundashi/cordis.patch.yml' })
  })

  it('answers with the contract, the profile, the credential and the route', async () => {
    const report = await collectDiagnostics({
      ctx: { profileContext: { dir: '/data/profiles/yundashi', home: '/data', name: 'yundashi', patchPath: '/p' } },
      credentials: { describeRecord: async () => ({ configured: true, kind: 'grant', writable: true }) } as never,
      settings: { describe: () => [{ ns: 'llm-pi-ai', revision: 4, user: { providers: { [ROUTE_ID]: { apiKeyEnv: YUNWORK_API_KEY_REF } } } }] } as never,
      environment: {},
    })
    expect(report.contract).toMatchObject({ source: null, present: false, version: null, expectedVersion: 2, incompatible: false })
    expect(report.profile).toEqual({ dir: '/data/profiles/yundashi', name: 'yundashi', patchPath: '/p', home: '/data' })
    expect(report.credential).toEqual({ key: 'yunwork/grant', present: true, kind: 'grant', writable: true })
    expect(report.models).toEqual({ revision: 4, hasYunworkProvider: true, route: ROUTE_ID })
  })

  it('marks an unreadable generation incompatible instead of failing', async () => {
    const directory = mkdtempSync(join(tmpdir(), 'yunwork-incompatible-'))
    const file = join(directory, 'yunwork-runtime.json')
    writeFileSync(file, JSON.stringify({ version: 3, env: 'dev' }), 'utf8')
    const report = await collectDiagnostics({
      ctx: {},
      credentials: { describeRecord: async () => { throw new Error('store unavailable') } } as never,
      settings: { describe: () => [] } as never,
      environment: { [RUNTIME_VARIABLE]: file },
    })
    expect(report.contract).toMatchObject({ version: 3, expectedVersion: 2, incompatible: true, env: 'dev' })
    expect(report.profile).toEqual({ dir: null, name: null, patchPath: null, home: null })
    expect(report.credential.present).toBe(false)
    expect(report.models).toEqual({ revision: null, hasYunworkProvider: false, route: ROUTE_ID })
  })

  it('is reachable only under /api, the single prefix the Host transport owns', () => {
    expect(YUNWORK_ROUTES.diagnostics.startsWith('/api/')).toBe(true)
  })

  it('accepts merged yunwork-shell profiles (base + prod/dev) including productVersion and upstreamVersion', async () => {
    const { readFileSync } = await import('node:fs')
    const { parseRuntimeFile } = await import('../src/host/env-config.js')
    const base = JSON.parse(readFileSync(join(process.cwd(), '..', 'yunwork-shell', 'profiles', 'base.json'), 'utf8'))
    for (const envName of ['prod', 'dev']) {
      const overlay = JSON.parse(readFileSync(join(process.cwd(), '..', 'yunwork-shell', 'profiles', `${envName}.json`), 'utf8'))
      const merged = {
        ...base,
        ...overlay,
        version: 2,
        env: envName,
        productVersion: '2.1.1',
        upstreamVersion: '0.2.3-alpha.2',
      }
      const parsed = parseRuntimeFile(merged, `yunwork-runtime.${envName}.json`)
      expect(parsed.productVersion).toBe('2.1.1')
      expect(parsed.upstreamVersion).toBe('0.2.3-alpha.2')
    }
  })
})

describe('desktopAuthorizeUrl', () => {
  it('carries the desktop client, the loopback redirect and an S256 challenge', () => {
    const url = new URL(desktopAuthorizeUrl('https://token.yundashi.com', {
      redirectUri: 'http://127.0.0.1:49152/desktop-auth/callback', state: 'state-value', challenge: 'challenge-value',
    }))
    expect(url.pathname).toBe('/api/desktop-auth/authorize')
    expect(url.searchParams.get('client_id')).toBe(DESKTOP_CLIENT_ID)
    expect(url.searchParams.get('response_type')).toBe('code')
    expect(url.searchParams.get('code_challenge_method')).toBe('S256')
    expect(url.searchParams.get('redirect_uri')).toBe(`http://127.0.0.1:49152${DESKTOP_CALLBACK_PATH}`)
  })

  it('builds the only redirect shape the server accepts', () => {
    expect(desktopRedirectUri(49152)).toBe('http://127.0.0.1:49152/desktop-auth/callback')
  })
})

describe('desktopToken', () => {
  const valid = {
    access_token: 'a'.repeat(43), token_type: 'Bearer', expires_in: 3600, language_api_key: 'sk-abc123',
  }

  it('accepts the documented exchange response, with or without a user', () => {
    expect(desktopToken.safeParse(valid).success).toBe(true)
    expect(desktopToken.safeParse({ ...valid, user: { id: 1, username: 'u', display_name: '', role: 1, group: 'default' } }).success).toBe(true)
  })

  it('rejects a key that is not the language key, and degrades a drifted user to none', () => {
    expect(desktopToken.safeParse({ ...valid, language_api_key: 'not-a-key' }).success).toBe(false)
    expect(desktopToken.safeParse({ ...valid, token_type: 'bearer' }).success).toBe(false)
    const drifted = desktopToken.parse({ ...valid, user: { unexpected: true } })
    expect(drifted.user).toBeUndefined()
  })
})

describe('yunworkRoute', () => {
  const route = yunworkRoute([{ id: 'sample-model', name: 'Sample Model' }], 'https://token.yundashi.com/', '云大师 Agent')

  it('speaks openai-completions at /v1', () => {
    expect(route.api).toBe('openai-completions')
    expect(route.baseURL).toBe('https://token.yundashi.com/v1')
    expect(route.apiKeyEnv).toBe(YUNWORK_API_KEY_REF)
  })

  it('declares no capability the listing never gave, including input modalities', () => {
    expect(route.models[0]).toEqual({ id: 'sample-model', name: 'Sample Model' })
  })

  it('names the route after the deployment, not after a hard-coded brand', () => {
    expect(route.displayName).toBe('云大师 Agent (Utoken)')
  })

  it('recognises only its own route, never another plugin\'s', () => {
    expect(isYunworkRoute(ROUTE_ID, route)).toBe(true)
    expect(isYunworkRoute('tokens-anywhere', route)).toBe(false)
    expect(isYunworkRoute(ROUTE_ID, { ...route, apiKeyEnv: 'OTHER_KEY' })).toBe(false)
  })

  it('fingerprints irrespective of key order', () => {
    expect(stableJson({ a: 1, b: 2 })).toBe(stableJson({ b: 2, a: 1 }))
  })
})

describe('where the runtime contract is found', () => {
  /** A complete contract, so a probe that succeeds also resolves. */
  const CONTRACT = {
    version: 2, productName: '云大师 Agent', shortName: '云大师', tagline: 't', appId: 'com.yundashi.agent',
    dataDirName: '.yundashi', defaultLocale: 'zh-CN', brandColor: '#fff', backgroundColor: '#fff', themeColor: '#fff',
    artifactPrefix: 'a', apiBaseUrl: 'https://token.yundashi.com', authBaseUrl: 'https://token.yundashi.com',
    insecure: false, updateFeedUrl: null, env: 'prod',
  }

  function staging (): string {
    return mkdtempSync(join(tmpdir(), 'yunwork-probe-'))
  }

  function place (directory: string): string {
    mkdirSync(directory, { recursive: true })
    const path = join(directory, RUNTIME_FILENAME)
    writeFileSync(path, JSON.stringify(CONTRACT))
    return path
  }

  it('lets nothing be installed and still reports where it would have looked', () => {
    // The packaged case with no file: the plugin degrades instead of inventing an origin.
    expect(resolveRuntimePath({}, { resourcesPath: '', execPath: '' })).toEqual({ path: null, explicit: false })
    expect(readRuntimeContract({}, { resourcesPath: '', execPath: '' }))
      .toEqual({ path: null, present: false, version: null, value: undefined })
    expect(() => loadRuntimeConfig({ environment: {}, platform: { resourcesPath: '', execPath: '' }, overrides: {} }))
      .toThrow(/No apiBaseUrl or authBaseUrl configured/u)
  })

  it('finds the copy a packaged app carries in its resources directory', () => {
    const resourcesPath = staging()
    const path = place(resourcesPath)
    expect(resolveRuntimePath({}, { resourcesPath })).toEqual({ path, explicit: false })
    const config = loadRuntimeConfig({ environment: {}, platform: { resourcesPath }, overrides: {} })
    expect(config.productName).toBe('云大师 Agent')
    expect(config.apiBaseUrl).toBe('https://token.yundashi.com')
    expect(readRuntimeContract({}, { resourcesPath }).path).toBe(path)
  })

  it('finds the unpacked copy a plain Node Host can read beside the archive', () => {
    // The Host is a separate process: a file only inside `app.asar` is invisible to it, so the packaged build also
    // ships the contract through `asarUnpack`, and the probe has to reach that copy.
    const resourcesPath = staging()
    const path = place(join(resourcesPath, 'app.asar.unpacked'))
    expect(resolveRuntimePath({}, { resourcesPath })).toEqual({ path, explicit: false })
    expect(loadRuntimeConfig({ environment: {}, platform: { resourcesPath }, overrides: {} }).productName)
      .toBe('云大师 Agent')
  })

  it('finds the file beside the executable when the app names no resources directory', () => {
    const executable = join(staging(), 'bin', 'app.exe')
    const path = place(join(dirname(executable), 'resources'))
    expect(resolveRuntimePath({}, { execPath: executable })).toEqual({ path, explicit: false })
    expect(loadRuntimeConfig({ environment: {}, platform: { execPath: executable }, overrides: {} }).authBaseUrl)
      .toBe('https://token.yundashi.com')
  })

  it('obeys a named file even when it is absent, rather than silently reading another one', () => {
    // A launcher that pinned a path meant it; falling back would hide exactly the mismatch the pin exists to expose.
    const resourcesPath = staging()
    place(resourcesPath)
    const named = join(staging(), 'absent.json')
    expect(resolveRuntimePath({ [RUNTIME_VARIABLE]: named }, { resourcesPath })).toEqual({ path: named, explicit: true })
    expect(readRuntimeContract({ [RUNTIME_VARIABLE]: named }, { resourcesPath }))
      .toEqual({ path: named, present: false, version: null, value: undefined })
    expect(() => loadRuntimeConfig({ environment: { [RUNTIME_VARIABLE]: named }, platform: { resourcesPath }, overrides: {} }))
      .toThrow(/which does not exist/u)
  })

  it('prefers the named file over the packaged copy', () => {
    const resourcesPath = staging()
    place(resourcesPath)
    const pinned = join(staging(), 'pinned.json')
    writeFileSync(pinned, JSON.stringify({ ...CONTRACT, apiBaseUrl: 'https://pinned.example.test', authBaseUrl: 'https://pinned.example.test' }))
    expect(loadRuntimeConfig({ environment: { [RUNTIME_VARIABLE]: pinned }, platform: { resourcesPath }, overrides: {} }).apiBaseUrl)
      .toBe('https://pinned.example.test')
  })
})

describe('the route the plugin manages', () => {
  /** One record and one settings namespace, in memory: enough for the ownership rules to run against. */
  function harness (): {
    credentials: never
    settings: never
    route: () => unknown
    record: () => { custom?: boolean; written?: string } | undefined
    deleteRoute: () => void
  } {
    let route: unknown
    let record: { custom?: boolean; written?: string } | undefined
    let revision = 1
    const credentials = {
      readRecord: async () => record === undefined ? undefined : { kind: 'grant', payload: record },
      modifyRecord: async (_name: unknown, update: () => Promise<{ payload: unknown }>) => { record = (await update()).payload as typeof record },
      deleteRecord: async () => { record = undefined },
      describeRecord: async () => ({ configured: record !== undefined, writable: true }),
    }
    const settings = {
      describe: () => [{
        ns: 'llm-pi-ai',
        value: undefined,
        user: route === undefined ? { providers: {} } : { providers: { [ROUTE_ID]: route } },
        revision,
      }],
      mutate: async (_ns: string, ops: readonly { op: string; value?: unknown }[]) => {
        for (const op of ops) route = op.op === 'unset' ? undefined : op.value
        revision += 1
      },
    }
    return {
      credentials: credentials as never,
      settings: settings as never,
      route: () => route,
      record: () => record,
      // What Settings → Models does: the route is gone, and the revision moved with it.
      deleteRoute: () => { route = undefined; revision += 1 },
    }
  }

  /** The listing the gateway would return, so `load` can run without a network. */
  function serveListing (): void {
    vi.stubGlobal('fetch', async () => new Response(
      JSON.stringify({ data: [{ id: 'sample-model', name: 'Sample Model' }] }),
      { status: 200, headers: { 'content-type': 'application/json' } },
    ))
  }

  afterEach(() => { vi.unstubAllGlobals() })

  it('takes its route out and forgets the fingerprint when writing is turned off', async () => {
    // Before this, `withdraw` fingerprinted `undefined`, which `createHash.update` rejects: the route was removed and
    // the promise still rejected, so the page showed a failure on a write that had in fact succeeded.
    serveListing()
    const state = harness()
    let writes = true
    const models = new YunworkModels(state.credentials, state.settings, () => writes, '云大师 Agent')
    const signal = new AbortController().signal
    await models.load('https://token.yundashi.com', 'sk-test', signal)
    expect(state.route()).toBeDefined()

    writes = false
    await expect(models.apply()).resolves.toBeUndefined()
    expect(state.route()).toBeUndefined()
    // The fingerprint described the route it belonged to, so it went with it; keeping one would read as a user edit.
    expect(state.record()).toEqual({ custom: false })
  })

  it('does not write its route back after the user deletes it', async () => {
    // Deleting is a clearer statement of intent than editing, so the route belongs to the user afterwards.
    serveListing()
    const state = harness()
    const models = new YunworkModels(state.credentials, state.settings, () => true, '云大师 Agent')
    await models.load('https://token.yundashi.com', 'sk-test', new AbortController().signal)
    expect(state.route()).toBeDefined()

    state.deleteRoute()
    await models.apply()
    expect(state.route()).toBeUndefined()
    expect(state.record()?.custom).toBe(true)
  })
})

describe('the balance the page shows', () => {
  /** Answer the next balance request with exactly this reading. */
  function serve (wallet: string, subscriptions: readonly object[] = []): void {
    vi.stubGlobal('fetch', async () => new Response(
      JSON.stringify({ success: true, data: { wallet_balance: wallet, quota_display_type: null, subscriptions } }),
      { status: 200, headers: { 'content-type': 'application/json' } },
    ))
  }

  afterEach(() => { vi.unstubAllGlobals() })

  async function read (wallet: string, subscriptions: readonly object[] = []): Promise<{ walletBalance: string; subscriptions: readonly { remaining_points: string }[] }> {
    serve(wallet, subscriptions)
    return await fetchDesktopBalance({
      authBaseUrl: 'https://token.yundashi.com', token: 'opaque-token', signal: new AbortController().signal,
    })
  }

  it('reports each reading as it stands instead of adding it to the one before', async () => {
    // The page writes the last answer over the previous one; nothing here may accumulate. Refreshing ten times with the
    // same reading must show that reading ten times, not ten times as much.
    const signal = new AbortController().signal
    for (let index = 0; index < 10; index += 1) {
      serve('1.82')
      const balance = await fetchDesktopBalance({ authBaseUrl: 'https://token.yundashi.com', token: 'opaque-token', signal })
      expect(balance.walletBalance).toBe('1.82')
    }
    // And a smaller reading afterwards is shown as smaller, not merged away.
    expect((await read('0')).walletBalance).toBe('0')
    expect((await read('0.07')).walletBalance).toBe('0.07')
  })

  it('reports the subscriptions of this reading only, never those of an earlier one', async () => {
    const one = await read('1.82', [{ plan_title: 'plan', total_points: '10', remaining_points: '4', unlimited: false, end_time: 0 }])
    expect(one.subscriptions.map(sub => sub.remaining_points)).toEqual(['4'])
    // The account's subscriptions ended: the answer says so, and the earlier rows are not carried forward.
    expect((await read('0')).subscriptions).toEqual([])
  })

  it('shares one request between callers that ask at the same moment', async () => {
    let calls = 0
    const load = sharedOnce<number>()
    const run = async (): Promise<number> => { calls += 1; return 182 }

    const [first, second] = await Promise.all([load(run), load(run)])
    expect([first, second]).toEqual([182, 182])
    // Two callers, one read: the account is asked once, not twice for the same figure.
    expect(calls).toBe(1)

    // A later ask is a new read, so a deliberate refresh still reaches the account.
    await load(run)
    expect(calls).toBe(2)
  })

  it('lets only the newest answer be shown', () => {
    // Requests do not return in the order they left, so a late one carries an older reading.
    const order = latestOnly()
    const older = order.begin()
    const newer = order.begin()
    expect(order.isLatest(older)).toBe(false)
    expect(order.isLatest(newer)).toBe(true)
  })

  it('fetches desktop balance with Bearer-only auth and no-cache headers', async () => {
    const { fetchDesktopBalance } = await import('../src/host/api-client.js')
    const calls: Array<{ url: string; init?: RequestInit }> = []
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      calls.push({ url, init })
      return new Response(JSON.stringify({
        success: true,
        data: { wallet_balance: 9.92, subscriptions: [] },
      }), { status: 200 })
    }))

    try {
      const bal = await fetchDesktopBalance({
        authBaseUrl: 'https://token.yundashi.com',
        token: 'tok-123',
        signal: AbortSignal.timeout(5000),
      })
      expect(bal.walletBalance).toBe('9.92')
      expect(calls).toHaveLength(1)
      expect(calls[0]?.init?.credentials).toBe('omit')
      expect(calls[0]?.init?.cache).toBe('no-store')
      const headers = calls[0]?.init?.headers as Record<string, string>
      expect(headers.authorization).toBe('Bearer tok-123')
      expect(headers['cache-control']).toBe('no-cache')
    } finally {
      vi.unstubAllGlobals()
    }
  })
})
