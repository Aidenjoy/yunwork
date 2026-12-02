import { afterEach, describe, expect, it, vi } from 'vitest'
import { YunworkAccount } from '../src/host/account.js'
import { PI_AI_ENTRY, ROUTE_ID, YunworkModels, installYunworkModelDiscovery, yunworkRoute } from '../src/host/models.js'

function createMemoryCredentials() {
  const records = new Map<string, unknown>()
  const secrets = new Map<string, string>()
  return {
    records,
    secrets,
    async readRecord(key: string) {
      return records.get(key) as never
    },
    async modifyRecord(key: string, fn: (current: unknown) => Promise<unknown>) {
      const next = await fn(records.get(key))
      records.set(key, next)
    },
    async deleteRecord(key: string) {
      records.delete(key)
    },
    async get(ref: string) {
      return secrets.get(ref)
    },
    async resolve(_ref: string) {
      const val = secrets.get('yunwork_api_key')
      return val !== undefined ? { value: val } : undefined
    },
    async set(ref: string, val: string) {
      secrets.set(ref, val)
    },
    async unset(ref: string) {
      secrets.delete(ref)
    },
  }
}

function createMemorySettings(initialProviders: Record<string, unknown> = {}) {
  let providers = { ...initialProviders }
  let revision = 1
  return {
    getProviders: () => providers,
    describe() {
      return [{ ns: PI_AI_ENTRY, user: { providers }, value: { providers }, revision }]
    },
    async mutate(_ns: string, ops: Array<{ op: string; path: string[]; value?: unknown }>) {
      for (const op of ops) {
        if (op.op === 'set' && op.path[0] === 'providers' && op.path[1]) {
          providers = { ...providers, [op.path[1]]: op.value }
        } else if (op.op === 'unset' && op.path[0] === 'providers' && op.path[1]) {
          const next = { ...providers }
          delete next[op.path[1]]
          providers = next
        }
      }
      revision += 1
    },
  }
}

describe('YunworkModels normalization & custom reset', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('does not falsely lock custom: true when DSH normalizes or reorders route fields', async () => {
    const creds = createMemoryCredentials()
    const settings = createMemorySettings()
    const models = new YunworkModels(creds as never, settings as never, () => true, '云大师')

    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({
      data: [{ id: 'model-a', type: 'text' }, { id: 'model-b', type: 'text' }],
    }), { status: 200, headers: { 'content-type': 'application/json' } })))

    await models.load('https://api.example.com', 'sk-test', new AbortController().signal)
    expect((await models.view()).custom).toBe(false)

    // Simulate DSH normalizing/reordering fields and adding extra metadata on the stored route
    const current = settings.getProviders()[ROUTE_ID] as Record<string, unknown>
    await settings.mutate(PI_AI_ENTRY, [{
      op: 'set',
      path: ['providers', ROUTE_ID],
      value: {
        ...current,
        displayName: 'Normalized Name',
        models: [...(current.models as Array<{ id: string }>)].reverse().map(m => ({ ...m, extra: true })),
      },
    }])

    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({
      data: [{ id: 'model-a', type: 'text' }, { id: 'model-b', type: 'text' }, { id: 'model-c', type: 'text' }],
    }), { status: 200, headers: { 'content-type': 'application/json' } })))

    await models.load('https://api.example.com', 'sk-test', new AbortController().signal)
    const view = await models.view()
    expect(view.custom).toBe(false)
    expect(view.count).toBe(3)
  })

  it('resets custom: true back to false on manual refresh (resetCustom: true)', async () => {
    const creds = createMemoryCredentials()
    const settings = createMemorySettings()
    const models = new YunworkModels(creds as never, settings as never, () => true, '云大师')

    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({
      data: [{ id: 'model-a', type: 'text' }],
    }), { status: 200, headers: { 'content-type': 'application/json' } })))
    await models.load('https://api.example.com', 'sk-test', new AbortController().signal)

    // User deletes the route in Settings -> Models, triggering custom: true
    await settings.mutate(PI_AI_ENTRY, [{ op: 'unset', path: ['providers', ROUTE_ID] }])

    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({
      data: [{ id: 'model-a', type: 'text' }, { id: 'model-new', type: 'text' }],
    }), { status: 200, headers: { 'content-type': 'application/json' } })))

    // Without resetCustom, custom stays true
    await models.load('https://api.example.com', 'sk-test', new AbortController().signal)
    expect((await models.view()).custom).toBe(true)

    // With resetCustom: true (manual), custom resets to false and updates route
    await models.load('https://api.example.com', 'sk-test', new AbortController().signal, { resetCustom: true })
    const view = await models.view()
    expect(view.custom).toBe(false)
    expect(view.count).toBe(2)
  })
})

describe('YunworkAccount.syncModels', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('deduplicates concurrent calls (single-flight), enforces TTL cooldown, and preserves route on failure', async () => {
    const creds = createMemoryCredentials()
    await creds.set('yunwork_api_key', 'sk-test')
    const settings = createMemorySettings()
    const account = new YunworkAccount(
      creds as never,
      settings as never,
      { dispose() {} } as never,
      { apiBaseUrl: 'https://api.example.com', authBaseUrl: 'https://auth.example.com', productName: '云大师' } as never,
      () => ({ storeKey: () => true, writeModels: () => true }) as never,
    )

    let fetchCount = 0
    vi.stubGlobal('fetch', vi.fn(async () => {
      fetchCount += 1
      await new Promise(r => setTimeout(r, 15))
      return new Response(JSON.stringify({
        data: [{ id: 'model-1', type: 'text' }],
      }), { status: 200, headers: { 'content-type': 'application/json' } })
    }))

    // 1. Concurrent force calls -> single-flight (1 fetch)
    await Promise.all([
      account.syncModels({ force: true, reason: 'manual' }),
      account.syncModels({ force: true, reason: 'manual' }),
    ])
    expect(fetchCount).toBe(1)

    // 2. Non-force within cooldown -> skipped
    await account.syncModels({ force: false, reason: 'settings' })
    await account.syncModels({ force: false, reason: 'focus' })
    expect(fetchCount).toBe(1)

    // 3. Network failure on force: false preserves existing route
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('network down') }))
    await account.syncModels({ force: true, reason: 'manual' }).catch(() => {})
    const routeAfterFail = settings.getProviders()[ROUTE_ID] as { models: unknown[] }
    expect(routeAfterFail.models).toHaveLength(1)

    account.dispose()
  })

  it('intercepts llm.discoverModels for yunwork provider to call /v1/modelsinfo?type=text and delegates others', async () => {
    const creds = createMemoryCredentials()
    await creds.set('yunwork_api_key', 'sk-test')
    const settings = createMemorySettings()
    const account = new YunworkAccount(
      creds as never,
      settings as never,
      { dispose() {} } as never,
      { apiBaseUrl: 'https://api.example.com', authBaseUrl: 'https://auth.example.com', productName: '云大师' } as never,
      () => ({ storeKey: () => true, writeModels: () => true }) as never,
    )

    const requestedUrls: string[] = []
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      requestedUrls.push(url)
      return new Response(JSON.stringify({
        data: [{ id: 'model-info-1', type: 'text' }],
      }), { status: 200, headers: { 'content-type': 'application/json' } })
    }))

    const originalDiscover = vi.fn(async (..._args: unknown[]) => [{ id: 'upstream-openai-model' }])
    const mockLlm = { discoverModels: originalDiscover }
    const restore = installYunworkModelDiscovery(
      mockLlm,
      () => account.syncModels({ force: true, reason: 'manual' }),
      async () => (await account.models.view()).models,
      'https://api.example.com',
    )

    const yunworkResult = await mockLlm.discoverModels(PI_AI_ENTRY, { provider: ROUTE_ID })
    expect(requestedUrls).toEqual(['https://api.example.com/v1/modelsinfo?type=text'])
    expect(yunworkResult.map(m => m.id)).toEqual(['model-info-1'])
    expect((await account.models.view()).custom).toBe(false)
    expect(originalDiscover).not.toHaveBeenCalled()

    // Exact frontend parameter shape with /v1 suffix and no provider field
    const byUrlResult = await mockLlm.discoverModels(PI_AI_ENTRY, {
      baseURL: 'https://api.example.com/v1',
      api: 'anthropic-messages',
      apiKey: 'sk-test',
    } as never)
    expect(byUrlResult.map(m => m.id)).toEqual(['model-info-1'])
    expect(originalDiscover).not.toHaveBeenCalled()

    const otherResult = await mockLlm.discoverModels(PI_AI_ENTRY, { provider: 'openai' })
    expect(otherResult).toEqual([{ id: 'upstream-openai-model' }])
    expect(originalDiscover).toHaveBeenCalledTimes(1)

    restore()
    account.dispose()
  })
})
