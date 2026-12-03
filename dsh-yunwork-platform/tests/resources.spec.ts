import { existsSync, mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { resolveResourcesBaseUrl } from '../src/host/env-config.js'
import { YunworkResourcesService, buildAgentPresetDefinition, sanitizeResourceId } from '../src/host/resources.js'

function createMemorySettings () {
  let servers: Record<string, unknown> = {}
  return {
    getServers: () => servers,
    describe () {
      return [{ ns: 'mcp-manager', user: { servers }, value: { servers }, revision: 1 }]
    },
    async mutate (_ns: string, ops: Array<{ op: string; path: string[]; value?: unknown }>) {
      for (const op of ops) {
        if (op.op === 'set' && op.path[0] === 'servers' && op.path[1]) {
          servers = { ...servers, [op.path[1]]: op.value }
        }
      }
    },
  }
}

describe('resolveResourcesBaseUrl & sanitizeResourceId', () => {
  it('prefers anywhereServerUrl and falls back to updateFeedUrl origin', () => {
    expect(resolveResourcesBaseUrl({ anywhereServerUrl: 'https://agent.yundashi.com/', updateFeedUrl: null })).toBe('https://agent.yundashi.com')
    expect(resolveResourcesBaseUrl({ anywhereServerUrl: undefined, updateFeedUrl: 'https://agent.yundashi.com/api/v2/releases/latest' })).toBe('https://agent.yundashi.com')
  })

  it('sanitizes Windows-illegal characters, blocks traversal, and appends hash for long IDs', () => {
    expect(sanitizeResourceId('mcp:github/server*1?')).toBe('mcp-github-server-1')
    expect(sanitizeResourceId('../evil:id')).toBe('evil-id')
    expect(() => sanitizeResourceId('...')).toThrow()
    const a = sanitizeResourceId(`${'a'.repeat(90)}-1`)
    const b = sanitizeResourceId(`${'a'.repeat(90)}-2`)
    expect(a).not.toBe(b)
    expect(a.length).toBe(89)
  })
})

describe('YunworkResourcesService', () => {
  beforeEach(() => {
    for (const k of ['HTTP_PROXY', 'HTTPS_PROXY', 'ALL_PROXY', 'http_proxy', 'https_proxy', 'all_proxy']) {
      vi.stubEnv(k, '')
    }
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
  })

  it('installs connector into mcp-manager and rejects connectors without valid URL', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'yunwork-hub-'))
    const settings = createMemorySettings()
    const service = new YunworkResourcesService(() => 'https://agent.yundashi.com', settings as never, () => dir)

    const res = await service.installResource({
      id: 'conn:demo',
      kind: 'connector',
      name: 'Demo MCP',
      servers: [{ name: 'demo', url: 'https://mcp.example.com/sse' }],
    })
    expect(res.action).toBe('installed')
    expect(settings.getServers()['conn-demo']).toEqual({
      transport: 'streamable-http',
      url: 'https://mcp.example.com/sse',
    })

    await expect(service.installResource({
      id: 'conn:bad',
      kind: 'connector',
      name: 'Bad MCP',
      servers: [{ name: 'bad', url: '' }],
    })).rejects.toThrow()
  })

  it('installs markdown skill to <profileDir>/skills/<safeId>/SKILL.md and falls back to open-external on HTML', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'yunwork-hub-skill-'))
    const settings = createMemorySettings()
    const service = new YunworkResourcesService(() => 'https://agent.yundashi.com', settings as never, () => dir)

    vi.stubGlobal('fetch', vi.fn(async () => new Response('# My Skill\nHello', {
      status: 200,
      headers: { 'content-type': 'text/markdown' },
    })))
    const mdRes = await service.installResource({
      id: 'skill:my-skill',
      kind: 'skill',
      name: 'My Skill',
      address: 'https://cdn.example.com/SKILL.md',
    })
    expect(mdRes.action).toBe('installed')
    expect(existsSync(join(dir, 'skills', 'skill-my-skill', 'SKILL.md'))).toBe(true)

    vi.stubGlobal('fetch', vi.fn(async () => new Response('<!doctype html><html></html>', {
      status: 200,
      headers: { 'content-type': 'text/html' },
    })))
    const htmlRes = await service.installResource({
      id: 'skill:web-page',
      kind: 'skill',
      name: 'Web Skill',
      address: 'https://github.com/example/skill',
    })
    expect(htmlRes).toEqual({ ok: true, action: 'open-external', url: 'https://github.com/example/skill' })
  })

  it('registers expert/team into real DSH agentPresets schema, persists, and hydrates on restart', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'yunwork-hub-expert-'))
    const settings = createMemorySettings()
    const registered: unknown[] = []
    const service = new YunworkResourcesService(() => 'https://agent.yundashi.com', settings as never, () => dir)
    service.setAgentPresets({
      register: async (def) => {
        registered.push(def)
        return () => {}
      },
    })

    const item = {
      id: 'expert:architect',
      kind: 'expert' as const,
      name: '架构师',
      summary: '系统架构设计',
    }
    await service.installResource(item)
    const def = buildAgentPresetDefinition(item)
    expect(def.plugins.length).toBeGreaterThanOrEqual(1)
    expect(def.plugins[0]).toEqual({
      id: 'expert-architect-persona',
      name: '@deepseek-ai/dsh-persona',
      config: { prefix: '系统架构设计' },
    })
    expect(registered).toEqual([def])
    expect(existsSync(join(dir, 'skills', 'expert-architect', 'SKILL.md'))).toBe(false)

    // Validate against real @deepseek-ai/dsh-agent-preset Config schema
    const { default: AgentPreset } = await import('@deepseek-ai/dsh-agent-preset')
    expect(() => AgentPreset.Config(def as never)).not.toThrow()

    // Simulate restart: new service instance hydrates persisted presets
    const restarted = new YunworkResourcesService(() => 'https://agent.yundashi.com', settings as never, () => dir)
    const reRegistered: unknown[] = []
    restarted.setAgentPresets({
      register: async (d) => {
        reRegistered.push(d)
        return () => {}
      },
    })
    await restarted.hydratePresets()
    expect(reRegistered).toEqual([def])

    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({
      items: [{ id: 'expert:architect', kind: 'expert', name: '架构师' }],
      total: 1,
    }), { status: 200, headers: { 'content-type': 'application/json' } })))
    const list = await service.listResources({ kind: 'expert' })
    expect(list.items[0]?.installed).toBe(true)
  })

  it('overwrites same expert ID twice without Duplicate agent preset error and updates prompt', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'yunwork-hub-expert-dup-'))
    const settings = createMemorySettings()
    const active = new Map<string, unknown>()
    const service = new YunworkResourcesService(() => 'https://agent.yundashi.com', settings as never, () => dir)
    service.setAgentPresets({
      register: async (def) => {
        if (active.has(def.id)) throw new Error(`Duplicate agent preset: ${def.id}`)
        active.set(def.id, def)
        return () => { active.delete(def.id) }
      },
    })

    await service.installResource({
      id: 'expert:dup',
      kind: 'expert',
      name: '专家V1',
      description: '第一版提示词',
    })
    await service.installResource({
      id: 'expert:dup',
      kind: 'expert',
      name: '专家V2',
      description: '第二版提示词',
    })

    const current = active.get('expert-dup') as { plugins: Array<{ config: { prefix: string } }> }
    expect(current.plugins[0]?.config.prefix).toBe('第二版提示词')
  })

  it('rejects ZIP archive whose local header declared uncompressed size exceeds 50MB before inflating', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'yunwork-hub-zip-bomb-'))
    const settings = createMemorySettings()
    const service = new YunworkResourcesService(() => 'https://agent.yundashi.com', settings as never, () => dir)

    const nameBuf = Buffer.from('SKILL.md', 'utf8')
    const header = Buffer.alloc(30 + nameBuf.length)
    header.writeUInt32LE(0x04034b50, 0)
    header.writeUInt16LE(8, 8) // deflate
    header.writeUInt32LE(0, 18) // compSize = 0
    header.writeUInt32LE(51 * 1024 * 1024, 22) // declared uncompressed > 50MB
    header.writeUInt16LE(nameBuf.length, 26)
    nameBuf.copy(header, 30)

    vi.stubGlobal('fetch', vi.fn(async () => new Response(header, { status: 200 })))
    await expect(service.installResource({
      id: 'skill:zip-bomb',
      kind: 'skill',
      name: 'Zip Bomb',
      address: 'https://example.com/bomb.zip',
    })).rejects.toThrow('ZIP archive exceeds uncompressed size limit')
  })
})
