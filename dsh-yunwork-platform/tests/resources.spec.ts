import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { resolveResourcesBaseUrl } from '../src/host/env-config.js'
import { YunworkResourcesService, sanitizeResourceId } from '../src/host/resources.js'
import { fetchDesktopConversationMessages, fetchDesktopConversations } from '../src/host/api-client.js'
import { registerSkillInputTrigger, type SkillTriggerSource } from '../src/client/hub/skill-trigger.js'
import { fetchHubJson } from '../src/client/hub/hub-http.js'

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
        } else if (op.op === 'delete' && op.path[0] === 'servers' && op.path[1]) {
          const next = { ...servers }
          delete next[op.path[1]]
          servers = next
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
      address: 'https://docs.example.com/skill-guide',
    })
    expect(htmlRes).toEqual({ ok: true, action: 'open-external', url: 'https://docs.example.com/skill-guide' })
  })

  it('attaches expert into agent systemPrompt, dual-disposes on switch, flushes pending on agent/created, and restores on restart', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'yunwork-hub-expert-'))
    const settings = createMemorySettings()
    const service = new YunworkResourcesService(() => 'https://agent.yundashi.com', settings as never, () => dir)

    await service.installResource({
      id: 'expert:architect',
      kind: 'expert',
      name: '架构师',
      summary: '系统架构设计',
      description: '你是资深系统架构师，负责高可用架构设计。',
    })
    await service.installResource({
      id: 'expert:reviewer',
      kind: 'expert',
      name: '代码审查员',
      description: '你是严格的代码审查专家。',
    })

    const activeSections = new Map<string, string>()
    let fiberDisposed = 0
    const makeAgent = (id: string) => ({
      id,
      ctx: {
        inject: (deps: readonly string[], fn: (scope: Record<string, unknown>) => void) => {
          if (deps.includes('systemPrompt')) {
            let sectionName = ''
            fn({
              systemPrompt: {
                getSectionOrder: () => 100,
                section: (def: { name: string; text: () => string }) => {
                  sectionName = def.name
                  activeSections.set(sectionName, def.text())
                  return () => { activeSections.delete(sectionName) }
                },
              },
            })
          }
          return { dispose: () => { fiberDisposed += 1 } }
        },
      },
    })

    const agent1 = makeAgent('sess-1')
    service.sessions.setAgents({ get: sid => (sid === 'sess-1' ? agent1 : undefined) })

    await service.sessions.attachExpert('sess-1', 'expert:architect')
    expect(activeSections.get('yunwork-hub:expert-architect')).toContain('你是资深系统架构师')

    // Switch expert -> dual dispose old section & fiber, inject new
    await service.sessions.attachExpert('sess-1', 'expert:reviewer')
    expect(activeSections.has('yunwork-hub:expert-architect')).toBe(false)
    expect(fiberDisposed).toBeGreaterThanOrEqual(1)
    expect(activeSections.get('yunwork-hub:expert-reviewer')).toContain('你是严格的代码审查专家')

    // Pending attach on blank session -> flushes on agent/created
    await service.sessions.attachExpert('sess-blank', 'expert:architect')
    const blankAgent = makeAgent('sess-blank')
    service.sessions.flushPendingAttaches(blankAgent)
    expect(activeSections.get('yunwork-hub:expert-architect')).toContain('你是资深系统架构师')

    // Restart -> new service restores persisted session on agent/created
    const restarted = new YunworkResourcesService(() => 'https://agent.yundashi.com', settings as never, () => dir)
    expect(restarted.sessions.getAttachments('sess-1').expert?.id).toBe('expert:reviewer')
  })

  it('uninstalls skill, connector, and expert cleanly', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'yunwork-hub-uninstall-'))
    const settings = createMemorySettings()
    const service = new YunworkResourcesService(() => 'https://agent.yundashi.com', settings as never, () => dir)

    await service.installResource({
      id: 'conn:demo',
      kind: 'connector',
      name: 'Demo MCP',
      servers: [{ url: 'https://mcp.example.com/sse' }],
    })
    await service.uninstallResource({ id: 'conn:demo', kind: 'connector' })
    const mcpEntry = settings.describe().find(e => e.ns === 'mcp-manager')
    expect((mcpEntry?.user as { servers?: Record<string, unknown> })?.servers?.['conn-demo']).toBeUndefined()

    await service.installResource({
      id: 'expert:temp',
      kind: 'expert',
      name: '临时专家',
      description: '测试卸载',
    })
    await service.sessions.attachExpert('sess-u', 'expert:temp')
    await service.uninstallResource({ id: 'expert:temp', kind: 'expert' })
    expect(service.sessions.getAttachments('sess-u').expert).toBeUndefined()
  })

  it('calls /api/conversations and /api/conversations/:id/messages in api-client', async () => {
    const seenUrls: string[] = []
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
      seenUrls.push(url)
      if (url.includes('/messages')) {
        return new Response(JSON.stringify({ success: true, data: { revision: 1, items: [], has_more: false } }), { status: 200 })
      }
      return new Response(JSON.stringify({ success: true, data: { items: [], has_more: false } }), { status: 200 })
    }))

    await fetchDesktopConversations({ authBaseUrl: 'https://auth.example.com', token: 'tok', signal: new AbortController().signal })
    await fetchDesktopConversationMessages({ authBaseUrl: 'https://auth.example.com', token: 'tok', id: 'conv-1', limit: 150, signal: new AbortController().signal })

    expect(seenUrls[0]).toBe('https://auth.example.com/api/conversations?offset=0&limit=30')
    expect(seenUrls[1]).toBe('https://auth.example.com/api/conversations/conv-1/messages?limit=100')
  })

  it('parses conversation messages without created_at', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({
      success: true,
      data: {
        revision: 2,
        items: [{ id: 'm1', sequence: 1, payload: { role: 'user', content: 'hi' } }],
        has_more: false,
      },
    }), { status: 200 })))

    const page = await fetchDesktopConversationMessages({
      authBaseUrl: 'https://auth.example.com',
      token: 'tok',
      id: 'conv-1',
      signal: new AbortController().signal,
    })
    expect(page.items).toHaveLength(1)
    expect(page.items[0]?.id).toBe('m1')
  })

  it('registers / skill trigger via inject([inputTriggers]) with InputTriggerSource contract', async () => {
    let registered: SkillTriggerSource | undefined
    const fakeCtx = {
      inject: (deps: readonly string[], fn: (scope: unknown) => void) => {
        expect(deps).toEqual(['inputTriggers'])
        fn({
          effect: (cb: () => void) => cb(),
          inputTriggers: {
            registerSource: (src: SkillTriggerSource) => {
              registered = src
              return () => {}
            },
          },
        })
      },
    }
    registerSkillInputTrigger(fakeCtx as never)

    expect(registered).toBeDefined()
    expect(registered?.name).toBe('yunwork-hub-skills')
    expect(registered?.trigger).toBe('/')

    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({
      result: {
        total: 2,
        items: [
          { id: 's1', kind: 'skill', name: 'brief-compose', summary: '写简报', installed: true },
          { id: 's2', kind: 'skill', name: 'uninstalled-skill', installed: false },
        ],
      },
    }), { status: 200 })))

    const list = await registered!.candidates({ sessionId: 's' }, { query: 'brief', signal: new AbortController().signal })
    expect(list).toEqual([
      { name: 'brief-compose', label: 'brief-compose', description: '写简报', value: 's1' },
    ])
    expect(registered!.onPick({ candidate: list[0]! })).toEqual({ text: '/s1 ' })
  })

  it('downloads and installs GitCode /tree skill directory without open-external', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'yunwork-hub-gitcode-skill-'))
    const settings = createMemorySettings()
    const service = new YunworkResourcesService(() => 'https://agent.yundashi.com', settings as never, () => dir)

    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
      if (url.includes('/contents/skills/js-08?ref=master')) {
        return new Response(JSON.stringify([
          { name: 'SKILL.md', type: 'file', path: 'skills/js-08/SKILL.md', download_url: 'https://raw.gitcode.com/blobs/1/SKILL.md' },
          { name: 'scripts', type: 'dir', path: 'skills/js-08/scripts' },
        ]), { status: 200, headers: { 'content-type': 'application/json' } })
      }
      if (url.includes('/contents/skills/js-08/scripts?ref=master')) {
        return new Response(JSON.stringify([
          { name: 'run.py', type: 'file', path: 'skills/js-08/scripts/run.py', download_url: 'https://raw.gitcode.com/blobs/2/run.py' },
        ]), { status: 200, headers: { 'content-type': 'application/json' } })
      }
      if (url === 'https://raw.gitcode.com/blobs/1/SKILL.md') {
        return new Response('# AI 智能体办公套件\n真实技能正文', { status: 200 })
      }
      if (url === 'https://raw.gitcode.com/blobs/2/run.py') {
        return new Response('print("ok")', { status: 200 })
      }
      return new Response('not found', { status: 404 })
    }))

    const res = await service.installResource({
      id: 'gitcode:skill:js-08',
      kind: 'skill',
      name: 'AI 智能体办公套件',
      address: 'https://gitcode.com/zzx_2446/dsh-buddy-expert-hub-resource/tree/master/skills/js-08',
    })
    expect(res.action).toBe('installed')
    expect(readFileSync(join(dir, 'skills', 'gitcode-skill-js-08', 'SKILL.md'), 'utf8')).toContain('真实技能正文')
    expect(readFileSync(join(dir, 'skills', 'gitcode-skill-js-08', 'scripts', 'run.py'), 'utf8')).toBe('print("ok")')
  })

  it('extracts real prompt from GitCode /tree team and /blob expert', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'yunwork-hub-gitcode-team-'))
    const settings = createMemorySettings()
    const service = new YunworkResourcesService(() => 'https://agent.yundashi.com', settings as never, () => dir)

    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
      if (url.includes('/contents/experts/prompt-foundry-team?ref=master')) {
        return new Response(JSON.stringify([
          { name: 'README.md', type: 'file', path: 'experts/prompt-foundry-team/README.md', download_url: 'https://raw.gitcode.com/blobs/team/README.md' },
        ]), { status: 200 })
      }
      if (url === 'https://raw.gitcode.com/blobs/team/README.md') {
        return new Response('# Prompt Foundry 专家团\n完整团队提示词', { status: 200 })
      }
      if (url.includes('/contents/experts/solo/prompt.md?ref=master')) {
        return new Response(JSON.stringify({
          name: 'prompt.md',
          type: 'file',
          path: 'experts/solo/prompt.md',
          download_url: 'https://raw.gitcode.com/blobs/solo/prompt.md',
        }), { status: 200 })
      }
      if (url === 'https://raw.gitcode.com/blobs/solo/prompt.md') {
        return new Response('单专家完整提示词', { status: 200 })
      }
      return new Response('not found', { status: 404 })
    }))

    await service.installResource({
      id: 'gitcode:prompt-foundry-team',
      kind: 'team',
      name: 'AI 助手定制专家团',
      summary: '一句话摘要',
      address: 'https://gitcode.com/zzx_2446/dsh-buddy-expert-hub-resource/tree/master/experts/prompt-foundry-team',
    })
    await service.installResource({
      id: 'gitcode:solo',
      kind: 'expert',
      name: '单专家',
      address: 'https://gitcode.com/zzx_2446/dsh-buddy-expert-hub-resource/blob/master/experts/solo/prompt.md',
    })

    const saved = JSON.parse(readFileSync(join(dir, '.yunwork-hub-experts.json'), 'utf8')) as Array<{ id: string; promptBody: string }>
    expect(saved.find(x => x.id === 'gitcode:prompt-foundry-team')?.promptBody).toContain('完整团队提示词')
    expect(saved.find(x => x.id === 'gitcode:solo')?.promptBody).toBe('单专家完整提示词')
  })

  it('fetchHubJson surfaces clean HTTP error on plain-text 404/500 instead of Unexpected token', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('not found', { status: 404, statusText: 'Not Found' })))
    await expect(fetchHubJson('/api/yunwork/resources/uninstall', { method: 'POST' }))
      .rejects.toThrow('HTTP 404: not found')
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
    })).rejects.toThrow(/unexpected end of file/)
  })

  it('formats ComposerDock button presentation dynamically for expert, team, and skills', async () => {
    const {
      getComposerButtonPresentation,
      getActiveComposerSessionId,
      getComposerDockSnapshot,
      notifyComposerDockChanged,
      reportComposerSession,
      toggleComposerPicker,
    } = await import('../src/client/hub/hub-http.js')

    reportComposerSession('sess-demo-1')
    expect(getActiveComposerSessionId()).toBe('sess-demo-1')
    toggleComposerPicker(true)
    expect(getComposerDockSnapshot().open).toBe(true)
    const revBefore = getComposerDockSnapshot().revision
    notifyComposerDockChanged()
    expect(getComposerDockSnapshot().revision).toBe(revBefore + 1)

    expect(getComposerButtonPresentation(undefined, 0).label).toBe('专家')
    expect(getComposerButtonPresentation(undefined, 2).label).toBe('专家 · 2 技能')

    const expertPres = getComposerButtonPresentation({ id: 'e1', name: '营销文案专家', kind: 'expert' }, 0)
    expect(expertPres.label).toBe('营销文案专家')
    expect(expertPres.title).toContain('当前专家：营销文案专家')

    const teamPres = getComposerButtonPresentation({ id: 't1', name: '增长专家团', kind: 'team' }, 3)
    expect(teamPres.label).toBe('增长专家团 · 3 技能')
    expect(teamPres.title).toContain('当前专家团：增长专家团')
  })

  it('lists locally installed teams, experts, and skills without cloud dependency', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'yunwork-local-installed-'))
    const settings = createMemorySettings()
    const service = new YunworkResourcesService(() => undefined, settings as never, () => dir, { includeGlobalSkillRoots: false })

    writeFileSync(join(dir, '.yunwork-hub-presets.json'), JSON.stringify([
      { id: 't-local', name: 'AICoding 架构专家团', description: '架构团队', order: 100, plugins: [] },
    ]), 'utf8')
    mkdirSync(join(dir, 'skills', 'wecom-cli'), { recursive: true })
    writeFileSync(join(dir, 'skills', 'wecom-cli', 'SKILL.md'), '# wecom-cli', 'utf8')

    const all = await service.listResources({ installed: true })
    expect(all.items.map(i => `${i.kind}:${i.id}`)).toEqual(['team:t-local', 'skill:wecom-cli'])
    expect(all.total).toBe(2)
  })

  it('preselects a team without sessionId and binds it automatically on new session creation', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'yunwork-pending-session-'))
    const settings = createMemorySettings()
    const service = new YunworkResourcesService(() => undefined, settings as never, () => dir, { includeGlobalSkillRoots: false })

    writeFileSync(join(dir, '.yunwork-hub-presets.json'), JSON.stringify([
      { id: 'team-arch', name: 'AICoding 架构专家团', description: '架构团队', order: 1, plugins: [{ config: { prefix: '架构专家团提示词' } }] },
    ]), 'utf8')

    const attachedPending = await service.sessions.attachExpert('', 'team-arch')
    expect(attachedPending).toEqual({ id: 'team-arch', name: 'AICoding 架构专家团', kind: 'team' })
    expect(service.sessions.getAttachments('')).toEqual({
      sessionId: '',
      expert: { id: 'team-arch', name: 'AICoding 架构专家团', kind: 'team' },
    })

    const injectedSections: string[] = []
    const injectedSkills: string[] = []
    const fakeAgent = {
      id: 'new-sess-1',
      ctx: {
        inject: (deps: readonly string[], fn: (scope: Record<string, unknown>) => void) => {
          if (deps.includes('systemPrompt')) {
            fn({
              systemPrompt: {
                getSectionOrder: () => 10,
                section: (def: { name: string; text: () => string }) => {
                  injectedSections.push(`${def.name}:${def.text()}`)
                  return () => {}
                },
              },
            })
          }
          if (deps.includes('skills')) {
            fn({
              skills: {
                register: (def: { name: string }) => {
                  injectedSkills.push(def.name)
                  return () => {}
                },
              },
            })
          }
          return () => {}
        },
      },
    }

    service.sessions.flushPendingAttaches(fakeAgent)
    expect(service.sessions.getAttachments('new-sess-1').expert?.id).toBe('team-arch')
    expect(service.sessions.getAttachments('').expert).toBeUndefined()
    expect(injectedSections.some(s => s.includes('架构专家团提示词'))).toBe(true)
    expect(injectedSkills).toContain('expert-team-arch')
  })

  it('reads SKILL.md frontmatter and runtime skills into listLocalInstalled without duplicates', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'yunwork-skill-frontmatter-'))
    const settings = createMemorySettings()
    const service = new YunworkResourcesService(() => undefined, settings as never, () => dir, { includeGlobalSkillRoots: false })

    mkdirSync(join(dir, 'skills', 'wecom-cli'), { recursive: true })
    writeFileSync(
      join(dir, 'skills', 'wecom-cli', 'SKILL.md'),
      '---\nname: 企业微信 CLI\ndescription: 发送企业微信消息与管理通讯录\n---\n\n正文内容',
      'utf8',
    )
    service.setRuntimeSkillsProvider(() => [
      { name: 'wecom-cli', description: 'duplicate runtime' },
      { name: '3chat-growth', description: '私域客户运营技能' },
    ])

    const res = await service.listResources({ installed: true, kind: 'skill' })
    expect(res.items.find(i => i.id === 'wecom-cli')).toMatchObject({
      id: 'wecom-cli',
      name: '企业微信 CLI',
      summary: '发送企业微信消息与管理通讯录',
      installed: true,
    })
    expect(res.items.find(i => i.id === '3chat-growth')).toMatchObject({
      id: '3chat-growth',
      name: '3chat-growth',
      summary: '私域客户运营技能',
      installed: true,
    })
  })
})

describe('resources security hardening', () => {
  it('parseGitSourceUrl strips query, handles ownerless .git, and guards invalid % encoding', async () => {
    const { parseGitSourceUrl } = await import('../src/host/resources.js')
    const ownerless = parseGitSourceUrl('https://host/repo.git?foo=1')
    expect(ownerless).toEqual({
      cloneUrl: 'https://host/repo.git',
      host: 'host',
      repo: 'repo',
    })
    expect(parseGitSourceUrl('ssh://git@github.com/org/repo.git')).toEqual({
      cloneUrl: 'ssh://git@github.com/org/repo.git',
      host: 'github.com',
      owner: 'org',
      repo: 'repo',
    })
    expect(parseGitSourceUrl('ssh://git@github.com/org/repo.git?foo=1')).toEqual({
      cloneUrl: 'ssh://git@github.com/org/repo.git',
      host: 'github.com',
      owner: 'org',
      repo: 'repo',
    })
    expect(parseGitSourceUrl('https://github.com/owner/repo/tree/main/%E0%A4%A')).toBeUndefined()
  })

  it('rejects Zip Bomb archives with excessive compression ratio (>100:1 and >10MB)', async () => {
    const { deflateRawSync } = await import('node:zlib')
    const { createServer } = await import('node:http')
    const { mkdtempSync, rmSync } = await import('node:fs')
    const { tmpdir } = await import('node:os')
    const { join } = await import('node:path')
    const { YunworkResourcesService } = await import('../src/host/resources.js')

    const payload = Buffer.alloc(11 * 1024 * 1024, 0x41)
    const compressed = deflateRawSync(payload)
    const nameBuf = Buffer.from('SKILL.md', 'utf8')
    const header = Buffer.alloc(30 + nameBuf.length)
    header.writeUInt32LE(0x04034b50, 0)
    header.writeUInt16LE(8, 8)
    header.writeUInt32LE(compressed.length, 18)
    header.writeUInt32LE(100, 22)
    header.writeUInt16LE(nameBuf.length, 26)
    nameBuf.copy(header, 30)
    const zipBuf = Buffer.concat([header, compressed])

    const server = createServer((_req, res) => {
      res.writeHead(200, { 'Content-Type': 'application/zip' })
      res.end(zipBuf)
    })
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
    const addr = server.address() as { port: number }
    const dataDir = mkdtempSync(join(tmpdir(), 'yunwork-zipbomb-'))
    try {
      const svc = new YunworkResourcesService(() => 'http://127.0.0.1', undefined as never, () => dataDir)
      await expect(
        svc.installResource({
          id: 'zip-bomb-skill',
          kind: 'skill',
          name: 'Zip Bomb',
          summary: '',
          address: `http://127.0.0.1:${addr.port}/bomb.zip`,
        }),
      ).rejects.toThrow(/safety|ratio|limit/i)
    } finally {
      server.close()
      rmSync(dataDir, { recursive: true, force: true })
    }
  })

  it('skips symlinks and preserves existing skill when SKILL.md is missing', async () => {
    const { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } = await import('node:fs')
    const { tmpdir } = await import('node:os')
    const { join } = await import('node:path')
    const { YunworkResourcesService } = await import('../src/host/resources.js')

    const baseDir = mkdtempSync(join(tmpdir(), 'yunwork-gitsec-'))
    const outsideFile = join(baseDir, 'secret.txt')
    writeFileSync(outsideFile, 'secret', 'utf8')

    const repoWithSymlink = join(baseDir, 'repo-symlink')
    mkdirSync(repoWithSymlink, { recursive: true })
    writeFileSync(join(repoWithSymlink, 'SKILL.md'), '# ok', 'utf8')
    try {
      symlinkSync(outsideFile, join(repoWithSymlink, 'leak.txt'))
    } catch {
      // Windows without developer mode may disallow symlinks; skip symlink creation if unsupported
    }

    const repoNoSkill = join(baseDir, 'repo-noskill')
    mkdirSync(repoNoSkill, { recursive: true })
    writeFileSync(join(repoNoSkill, 'README.md'), 'no skill', 'utf8')

    const dataDir = join(baseDir, 'data')
    mkdirSync(dataDir, { recursive: true })

    const svc = new YunworkResourcesService(() => 'http://127.0.0.1', undefined as never, () => dataDir, {
      includeGlobalSkillRoots: false,
      gitExecFileFn: async (_file, args) => {
        const cloneUrl = args[args.length - 2] ?? ''
        const targetDir = args[args.length - 1] ?? ''
        const src = cloneUrl.includes('no-skill') ? repoNoSkill : repoWithSymlink
        cpSync(src, targetDir, { recursive: true, verbatimSymlinks: true })
        return { stdout: '', stderr: '' }
      },
    })

    const skillDest = join(dataDir, 'skills', 'symlink-skill')
    try {
      const okRes = await svc.installResource({
        id: 'symlink-skill',
        kind: 'skill',
        name: 'Symlink Skill',
        summary: '',
        address: 'https://github.com/org/good-skill.git',
      })
      expect(okRes.ok).toBe(true)
      expect(existsSync(join(skillDest, 'SKILL.md'))).toBe(true)
      expect(existsSync(join(skillDest, 'leak.txt'))).toBe(false)

      await expect(
        svc.installResource({
          id: 'symlink-skill',
          kind: 'skill',
          name: 'Symlink Skill',
          summary: '',
          address: 'https://github.com/org/no-skill.git',
        }),
      ).rejects.toThrow(/SKILL\.md/)
      expect(readFileSync(join(skillDest, 'SKILL.md'), 'utf8')).toBe('# ok')
    } finally {
      rmSync(baseDir, { recursive: true, force: true })
    }
  })
})
