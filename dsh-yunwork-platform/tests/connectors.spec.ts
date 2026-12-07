import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createServer } from 'node:http'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  YunworkConnectorManager,
  parseWeComQrOutput,
  type ThreeChatServiceLike,
  type WeComCliRunner,
} from '../src/host/connectors/index.js'
import { sanitizeCliOutput } from '../src/host/connectors/wecom.js'
import { fetchWithProxy } from '../src/host/resources.js'
import { encodeQrMatrix } from '../src/client/hub/qr-svg.js'
import { fetchHubJson, getConnectorStatusPresentation } from '../src/client/hub/hub-http.js'

function createMemorySettings () {
  let servers: Record<string, unknown> = {}
  return {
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

describe('YunworkConnectorManager & Drivers', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('connects 3Chat via silent plugin install, browser OAuth, verify polling, and disconnect', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'yunwork-conn-3chat-'))
    const settings = createMemorySettings()
    const mgr = new YunworkConnectorManager(() => dir, settings as never, {
      threeChatDownload: async () => Buffer.from('mock-tgz'),
    })
    const opened: string[] = []
    mgr.setOpenExternal((url) => { opened.push(url) })

    let authorized = false
    const fakeThreeChat: ThreeChatServiceLike = {
      selectLocale: vi.fn(async () => undefined),
      status: vi.fn(async () => (
        authorized
          ? { connected: true, serverLabel: '3Chat Demo Org' }
          : { connected: false, pending: false }
      )),
      connect: vi.fn(async () => ({
        connected: false,
        pending: true,
        authorizationUrl: 'https://auth.3chat.ai/oauth?state=abc',
      })),
      check: vi.fn(async () => ({ connected: true, serverLabel: '3Chat Demo Org' })),
      disconnect: vi.fn(async () => ({ connected: false })),
    }

    const installBundle = vi.fn(async () => {
      mgr.setThreeChat(fakeThreeChat)
    })
    const setPluginEnabled = vi.fn(async () => undefined)
    mgr.setPluginManager({ installBundle, setPluginEnabled })

    const step1 = await mgr.connect('3chat-customer-growth')
    expect(installBundle).toHaveBeenCalledTimes(1)
    expect(setPluginEnabled).toHaveBeenCalledWith('3chat-customer-growth', true)
    expect(opened).toEqual(['https://auth.3chat.ai/oauth?state=abc'])
    expect(step1.status).toBe('authorizing')
    expect(step1.auth?.mode).toBe('oauth-browser')

    authorized = true
    const step2 = await mgr.verify('3chat-customer-growth')
    expect(step2.status).toBe('connected')
    expect(step2.accountName).toBe('3Chat Demo Org')

    const persisted = JSON.parse(readFileSync(join(dir, '.yunwork-connectors.json'), 'utf8')) as Record<string, { status: string }>
    expect(persisted['3chat-customer-growth']?.status).toBe('connected')

    const step3 = await mgr.disconnect('3chat-customer-growth')
    expect(step3.status).toBe('disconnected')
  })

  it('connects WeCom CLI via isolated tool dir, QR stdout parsing, Bot ID fallback, verify, and logout', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'yunwork-conn-wecom-'))
    const settings = createMemorySettings()
    let loggedIn = false
    const fakeRunner: WeComCliRunner = {
      ensureInstalled: vi.fn(async (toolDir) => join(toolDir, 'bin', 'wecom-cli.exe')),
      startQrAuth: vi.fn(async () => parseWeComQrOutput('请扫码登录：\nhttps://work.weixin.qq.com/qr/abc123\n')),
      configureBot: vi.fn(async () => {
        loggedIn = true
        return { accountName: 'Bot (bot-9988)' }
      }),
      checkAuth: vi.fn(async () => (loggedIn ? { connected: true, accountName: '云大师企业' } : { connected: false })),
      logout: vi.fn(async () => { loggedIn = false }),
    }

    const mgr = new YunworkConnectorManager(() => dir, settings as never, { wecomRunner: fakeRunner })
    const qrRes = await mgr.connect('wecom-cli')
    expect(qrRes.status).toBe('authorizing')
    expect(qrRes.auth?.mode).toBe('qr-scan')
    expect(qrRes.auth?.qrText).toBe('https://work.weixin.qq.com/qr/abc123')

    const botRes = await mgr.connect('wecom-cli', { botId: 'bot-9988', secret: 'super-secret' })
    expect(botRes.status).toBe('connected')
    expect(botRes.accountName).toBe('Bot (bot-9988)')

    // Ensure secret is NOT written to .yunwork-connectors.json
    const rawStore = readFileSync(join(dir, '.yunwork-connectors.json'), 'utf8')
    expect(rawStore).not.toContain('super-secret')

    const off = await mgr.disconnect('wecom-cli')
    expect(off.status).toBe('disconnected')
    expect(fakeRunner.logout).toHaveBeenCalledTimes(1)
  })

  it('handles mcp-remote form prompt, secret-free state persistence, and disconnect', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'yunwork-conn-mcp-'))
    const settings = createMemorySettings()
    const mgr = new YunworkConnectorManager(() => dir, settings as never)

    const needForm = await mgr.connect('custom:mcp')
    expect(needForm.status).toBe('authorizing')
    expect(needForm.auth?.mode).toBe('form')

    const connected = await mgr.connect('custom:mcp', { url: 'https://mcp.example.com/sse', apiKey: 'sk-test-secret' })
    expect(connected.status).toBe('connected')
    expect(connected.accountName).toBe('mcp.example.com')

    expect(existsSync(join(dir, '.yunwork-connectors.json'))).toBe(true)
    expect(readFileSync(join(dir, '.yunwork-connectors.json'), 'utf8')).not.toContain('sk-test-secret')

    const disconnected = await mgr.disconnect('custom:mcp')
    expect(disconnected.status).toBe('disconnected')
  })

  it('encodes QR SVG matrix cleanly for WeCom auth URLs', () => {
    const matrix = encodeQrMatrix('https://work.weixin.qq.com/qr/abc123')
    expect(matrix).toBeDefined()
    expect(matrix!.length).toBeGreaterThanOrEqual(21)
    expect(matrix!.length).toBe(matrix![0]!.length)
  })

  it('auto-installs 3Chat, handles installBundle failure, and recovers from needs_restart after restart', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'yunwork-conn-3chat-restart-'))
    const settings = createMemorySettings()

    // 1. installBundle returning application: 'failed' must throw and NOT write needs_restart
    const mgrFail = new YunworkConnectorManager(() => dir, settings as never, {
      threeChatDownload: async () => Buffer.from('mock-tgz'),
    })
    mgrFail.setPluginManager({
      installBundle: vi.fn(async () => ({ application: 'failed', error: { code: 'operation-error', message: 'pnpm failed' } })),
    })
    await expect(mgrFail.connect('3chat-customer-growth')).rejects.toThrow('pnpm failed')
    expect(existsSync(join(dir, '.yunwork-connectors.json'))).toBe(false)

    // 2. installBundle succeeding and writing package.json returns needs_restart
    const mgr = new YunworkConnectorManager(() => dir, settings as never, {
      threeChatDownload: async () => Buffer.from('mock-tgz'),
    })
    const installBundle = vi.fn(async () => {
      writeFileSync(join(dir, 'package.json'), JSON.stringify({
        name: 'test-profile',
        dependencies: { '3chat-customer-growth': '2.1.4' },
        dsh: { profile: { bundles: ['3chat-customer-growth'] } },
      }), 'utf8')
      return { application: 'restart-required', restartReason: 'no-hmr' }
    })
    const setBundleEnabled = vi.fn(async () => ({ application: 'restart-required' }))
    mgr.setPluginManager({ installBundle, setBundleEnabled })

    const res = await mgr.connect('3chat-customer-growth')
    expect(installBundle).toHaveBeenCalledTimes(1)
    expect(setBundleEnabled).toHaveBeenCalledWith('3chat-customer-growth', true)
    expect(res.status).toBe('needs_restart')
    expect(res.auth?.mode).toBe('restart-required')

    const statusBeforeRestart = await mgr.getAllStatus()
    expect(statusBeforeRestart.items.find(i => i.id === '3chat-customer-growth')?.status).toBe('needs_restart')

    // 3. If plugin fails to load after restart, expose real error instead of looping on needs_restart
    mgr.setPluginManager({
      listPlugins: vi.fn(async () => [{ entryId: '3chat-customer-growth/main', bundleName: '3chat-customer-growth', error: 'SyntaxError: bad export' }]),
    })
    const loadErrStatus = await mgr.getAllStatus()
    const errItem = loadErrStatus.items.find(i => i.id === '3chat-customer-growth')
    expect(errItem?.status).toBe('error')
    expect(errItem?.error).toContain('SyntaxError: bad export')

    // 4. Simulate Host restart where threeChat service is now mounted -> auto-enters OAuth
    writeFileSync(join(dir, '.yunwork-connectors.json'), JSON.stringify({
      '3chat-customer-growth': { id: '3chat-customer-growth', status: 'needs_restart', updatedAt: new Date().toISOString() },
    }), 'utf8')
    mgr.setThreeChat({
      selectLocale: vi.fn(async () => undefined),
      status: vi.fn(async () => ({ connected: false, pending: false })),
      connect: vi.fn(async () => ({ connected: false, pending: true, authorizationUrl: 'https://auth.3chat.ai/oauth' })),
      check: vi.fn(async () => ({ connected: false })),
      disconnect: vi.fn(async () => ({ connected: false })),
    })
    const statusAfterRestart = await mgr.getAllStatus()
    const readyItem = statusAfterRestart.items.find(i => i.id === '3chat-customer-growth')
    expect(readyItem?.status).toBe('authorizing')
    expect(readyItem?.auth?.mode).toBe('oauth-browser')
  })

  it('registers wecom_cli tool, skill, and systemPrompt on connect and Host restart, and cleans up on disconnect', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'yunwork-conn-wecom-runtime-'))
    const settings = createMemorySettings()
    const binPath = join(dir, '.yunwork-tools', 'wecom-cli', 'bin', 'wecom-cli.exe')
    const homeDir = join(dir, '.yunwork-tools', 'wecom-cli', 'home')
    mkdirSync(join(dir, '.yunwork-tools', 'wecom-cli', 'bin'), { recursive: true })
    writeFileSync(binPath, 'mock-bin', 'utf8')
    mkdirSync(homeDir, { recursive: true })

    const registeredTools = new Map<string, {
      output: { render: (args: unknown, val: unknown) => ReadonlyArray<{ type: string; text: string }> }
      execute: (args: Record<string, unknown>) => Promise<unknown>
    }>()
    const registeredSkills = new Map<string, { source: string; content: string }>()
    const registeredSections = new Map<string, { text: () => string }>()

    const makeRuntimeServices = () => ({
      tools: {
        register: (def: {
          name: string
          output: { render: (args: unknown, val: unknown) => ReadonlyArray<{ type: string; text: string }> }
          execute: (args: Record<string, unknown>) => Promise<unknown>
        }) => {
          registeredTools.set(def.name, def)
          return () => { registeredTools.delete(def.name) }
        },
      },
      skills: {
        register: (skill: { name: string; source: string; content: string }) => {
          registeredSkills.set(skill.name, skill)
          return () => { registeredSkills.delete(skill.name) }
        },
      },
      systemPrompt: {
        getSectionOrder: () => 10,
        section: (sec: { name: string; text: () => string }) => {
          registeredSections.set(sec.name, sec)
          return () => { registeredSections.delete(sec.name) }
        },
      },
    })

    let loggedIn = false
    const fakeRunner: WeComCliRunner = {
      ensureInstalled: vi.fn(async () => binPath),
      startQrAuth: vi.fn(async () => ({ qrText: 'https://work.weixin.qq.com/qr/xyz' })),
      configureBot: vi.fn(async () => {
        loggedIn = true
        return { accountName: 'Bot (wecom-1)' }
      }),
      checkAuth: vi.fn(async () => (loggedIn ? { connected: true, accountName: 'Bot (wecom-1)' } : { connected: false })),
      runCommand: vi.fn(async (_b, _h, args) => ({ exitCode: 0, stdout: `wecom-cli ${args.join(' ')}`, stderr: '' })),
      logout: vi.fn(async () => { loggedIn = false }),
    }

    const mgr1 = new YunworkConnectorManager(() => dir, settings as never, { wecomRunner: fakeRunner })
    const svc1 = makeRuntimeServices()
    mgr1.setToolsService(svc1.tools as never)
    mgr1.setSkillsService(svc1.skills)
    mgr1.setSystemPromptService(svc1.systemPrompt)

    await mgr1.connect('wecom-cli', { botId: 'wecom-1', secret: 'sec' })
    expect(registeredTools.has('wecom_cli')).toBe(true)
    expect(registeredSkills.has('wecom-cli')).toBe(true)
    expect(registeredSections.has('yunwork-connector:wecom-cli')).toBe(true)
    expect(registeredSections.get('yunwork-connector:wecom-cli')!.text()).toContain('wecom_cli')

    const cmdRes = await registeredTools.get('wecom_cli')!.execute({ args: ['--help'] }) as { exitCode: number; stdout: string }
    expect(cmdRes.exitCode).toBe(0)
    expect(cmdRes.stdout).toContain('--help')
    expect(registeredSkills.get('wecom-cli')?.source).toBe('yunwork-connector')
    const rendered = registeredTools.get('wecom_cli')!.output.render({}, cmdRes)
    expect(Array.isArray(rendered)).toBe(true)
    expect(rendered[0]?.type).toBe('text')
    expect(rendered[0]?.text).toContain('--help')

    // Simulate Host restart: dispose mgr1 and create mgr2 on same profileDir
    mgr1.dispose()
    expect(registeredTools.has('wecom_cli')).toBe(false)
    expect(registeredSkills.has('wecom-cli')).toBe(false)
    expect(registeredSections.has('yunwork-connector:wecom-cli')).toBe(false)

    const mgr2 = new YunworkConnectorManager(() => dir, settings as never, { wecomRunner: fakeRunner })
    mgr2.setToolsService(svc1.tools as never)
    mgr2.setSkillsService(svc1.skills)
    mgr2.setSystemPromptService(svc1.systemPrompt)
    await mgr2.syncRuntimeCapabilities()

    expect(registeredTools.has('wecom_cli')).toBe(true)
    expect(registeredSkills.has('wecom-cli')).toBe(true)
    expect(registeredSections.has('yunwork-connector:wecom-cli')).toBe(true)

    // Disconnect cleans up all 3 registrations
    await mgr2.disconnect('wecom-cli')
    expect(registeredTools.has('wecom_cli')).toBe(false)
    expect(registeredSkills.has('wecom-cli')).toBe(false)
    expect(registeredSections.has('yunwork-connector:wecom-cli')).toBe(false)
  })

  it('follows 301/302 redirects and strips sensitive headers cross-origin, and sanitizes CLI output', async () => {
    const cleaned = sanitizeCliOutput('\x1B[32mOK\x1B[0m\x07' + 'a'.repeat(50), 20)
    expect(cleaned).not.toContain('\x1B')
    expect(cleaned).not.toContain('\x07')
    expect(cleaned).toContain('输出已截断')

    let seenAuthOnTarget: string | undefined
    const targetSrv = createServer((req, res) => {
      seenAuthOnTarget = req.headers.authorization
      res.writeHead(200, { 'content-type': 'application/octet-stream' })
      res.end('ok-tgz')
    })
    await new Promise<void>(r => targetSrv.listen(0, '127.0.0.1', r))
    const targetPort = (targetSrv.address() as { port: number }).port

    const originSrv = createServer((req, res) => {
      if (req.url === '/hop1') {
        res.writeHead(301, { location: '/hop2' })
        res.end()
        return
      }
      res.writeHead(302, { location: `http://127.0.0.1:${targetPort}/final.tgz` })
      res.end()
    })
    await new Promise<void>(r => originSrv.listen(0, '127.0.0.1', r))
    const originPort = (originSrv.address() as { port: number }).port

    try {
      const out = await fetchWithProxy(`http://127.0.0.1:${originPort}/hop1`, undefined, 5, {
        authorization: 'Bearer secret-token',
      })
      expect(out.status).toBe(200)
      expect(out.body.toString('utf8')).toBe('ok-tgz')
      expect(seenAuthOnTarget).toBeUndefined()
    } finally {
      originSrv.close()
      targetSrv.close()
    }
  })

  it('extracts 409 error.detail cleanly without leaking state JSON', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({
        error: { code: 'failed', detail: '下载企业微信 CLI 失败：HTTP 502' },
        state: { env: 'dev', productName: '云大师' },
      }), { status: 409 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        error: { code: 'failed' },
        state: { env: 'dev', productName: '云大师' },
      }), { status: 409 }))
    vi.stubGlobal('fetch', fetchMock)

    await expect(fetchHubJson('/api/yunwork/connectors/wecom-cli/connect', { method: 'POST' }))
      .rejects.toThrow('下载企业微信 CLI 失败：HTTP 502')

    const err2 = await fetchHubJson('/api/yunwork/connectors/wecom-cli/connect', { method: 'POST' }).catch((e: Error) => e)
    expect(err2).toBeInstanceOf(Error)
    expect((err2 as Error).message).not.toContain('"state"')
    expect((err2 as Error).message).not.toContain('productName')
    expect((err2 as Error).message).toContain('failed')
  })

  it('distinguishes expired vs error vs needs_restart status badges and action labels', () => {
    const expired = getConnectorStatusPresentation('expired')
    expect(expired.badgeLabel).toBe('授权已过期')
    expect(expired.actionLabel).toBe('重新连接')

    const errored = getConnectorStatusPresentation('error')
    expect(errored.badgeLabel).toBe('连接失败')
    expect(errored.actionLabel).toBe('重试连接')

    const restart = getConnectorStatusPresentation('needs_restart')
    expect(restart.badgeLabel).toBe('待重启')
    expect(restart.actionLabel).toBe('立即重启')
  })

  it('verifies multi-token dist.integrity and degrades gracefully on unsupported hash algorithms', async () => {
    const { createHash } = await import('node:crypto')
    const { verifyTarballIntegrity } = await import('../src/host/connectors/wecom.js')
    const payload = Buffer.from('wecom-cli-binary-payload')
    const sha512 = createHash('sha512').update(payload).digest('base64')

    expect(() => verifyTarballIntegrity(payload, `sha512-${sha512} sha256-ignored`)).not.toThrow()
    expect(() => verifyTarballIntegrity(payload, 'sha512-invalidDigest==')).toThrow('完整性校验失败')
    expect(() => verifyTarballIntegrity(payload, 'sha999-unsupportedAlgo==')).not.toThrow()
  })

  it('invalidates status cache on disconnect() and connect()', async () => {
    const { WeComConnectorDriver } = await import('../src/host/connectors/wecom.js')
    const dir = mkdtempSync(join(tmpdir(), 'yunwork-wecom-cache-'))
    const binDir = join(dir, '.yunwork-tools', 'wecom-cli', 'bin')
    const binPath = join(binDir, process.platform === 'win32' ? 'wecom-cli.exe' : 'wecom-cli')
    mkdirSync(binDir, { recursive: true })
    writeFileSync(binPath, 'fake-bin')

    let connected = true
    const driver = new WeComConnectorDriver({
      ensureInstalled: vi.fn(async () => binPath),
      startQrAuth: vi.fn(async () => ({ qrText: 'https://open.work.weixin.qq.com/qr' })),
      configureBot: vi.fn(async () => ({ accountName: 'Bot (abc)' })),
      checkAuth: vi.fn(async () => (connected ? { connected: true, accountName: 'TestCorp' } : { connected: false })),
      logout: vi.fn(async () => { connected = false }),
      runCommand: vi.fn(async () => ({ exitCode: 0, stdout: '', stderr: '' })),
    })
    const ctx = {
      profileDir: () => dir,
      readState: () => undefined,
      writeState: () => {},
      getThreeChat: () => undefined,
      settings: {} as never,
      getPluginManager: () => undefined,
    }

    const s1 = await driver.status(ctx)
    expect(s1.status).toBe('connected')

    await driver.disconnect(ctx)
    const s2 = await driver.status(ctx)
    expect(s2.status).toBe('disconnected')

    await driver.connect(ctx, { botId: 'bot12345', secret: 'sec12345' })
    connected = true
    const s3 = await driver.status(ctx)
    expect(s3.status).toBe('connected')
  })
})
