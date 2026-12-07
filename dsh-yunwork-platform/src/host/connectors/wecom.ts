import { execFile, spawn, type ChildProcess } from 'node:child_process'
import { createHash } from 'node:crypto'
import { chmodSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { promisify } from 'node:util'
import { gunzipSync } from 'node:zlib'
import type { YunworkConnectorState } from '../../shared.js'
import { fetchWithProxy } from '../resources.js'
import type {
  ConnectorDriver,
  ConnectorDriverContext,
  ConnectorRuntimeServices,
  RuntimeDisposer,
} from './types.js'

const execFileAsync = promisify(execFile)

const WECOM_NPM_REGISTRY = 'https://registry.npmmirror.com'

const MAX_CLI_STREAM_CHARS = 8_000
const MAX_CLI_RENDER_CHARS = 12_000

export function sanitizeCliOutput (raw: string, maxChars = MAX_CLI_STREAM_CHARS): string {
  // Strip ANSI escape codes and non-whitespace ASCII control characters
  const cleaned = raw
    .replace(/\x1B\[[0-?]*[ -/]*[@-~]/g, '')
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '')
  if (cleaned.length <= maxChars) return cleaned
  return `${cleaned.slice(0, maxChars)}\n...[输出已截断，原始长度 ${cleaned.length} 字符]`
}

export interface WeComCliCommandResult {
  readonly exitCode: number
  readonly stdout: string
  readonly stderr: string
}

export interface WeComCliRunner {
  ensureInstalled(toolDir: string, skillDir: string): Promise<string>
  startQrAuth(binPath: string, homeDir: string): Promise<{ readonly qrText?: string; readonly authUrl?: string; readonly accountName?: string }>
  configureBot(binPath: string, homeDir: string, botId: string, secret: string): Promise<{ readonly accountName?: string }>
  checkAuth(binPath: string, homeDir: string): Promise<{ readonly connected: boolean; readonly accountName?: string; readonly error?: string }>
  runCommand?(binPath: string, homeDir: string, args: readonly string[]): Promise<WeComCliCommandResult>
  logout(binPath: string, homeDir: string): Promise<void>
}

function wecomPlatformPkg (platform = process.platform, arch = process.arch): string {
  const key = `${platform}-${arch}`
  const map: Record<string, string> = {
    'win32-x64': '@wecom/cli-win32-x64',
    'darwin-arm64': '@wecom/cli-darwin-arm64',
    'darwin-x64': '@wecom/cli-darwin-x64',
    'linux-arm64': '@wecom/cli-linux-arm64',
    'linux-x64': '@wecom/cli-linux-x64',
  }
  const pkg = map[key]
  if (!pkg) throw new Error(`当前系统架构（${key}）暂不支持企业微信 CLI`)
  return pkg
}

function extractTarBinary (tgzBuffer: Buffer, targetSuffix: string): Buffer | undefined {
  const tar = gunzipSync(tgzBuffer)
  let offset = 0
  while (offset + 512 <= tar.length) {
    const header = tar.subarray(offset, offset + 512)
    if (header.every(b => b === 0)) break
    const rawName = header.subarray(0, 100).toString('utf8').replace(/\0.*$/, '')
    const sizeOctal = header.subarray(124, 136).toString('utf8').replace(/\0.*$/, '').trim()
    const size = parseInt(sizeOctal || '0', 8) || 0
    offset += 512
    const data = tar.subarray(offset, offset + size)
    offset += Math.ceil(size / 512) * 512
    if (rawName.endsWith(targetSuffix)) {
      return Buffer.from(data)
    }
  }
  return undefined
}

export function parseWeComQrOutput (output: string): { readonly qrText?: string; readonly authUrl?: string } {
  const urlMatch = output.match(/https?:\/\/[^\s"'<>]+/i)
  const authUrl = urlMatch?.[0]
  if (authUrl) return { qrText: authUrl, authUrl }
  const lines = output.split(/\r?\n/).map(l => l.trimEnd()).filter(Boolean)
  if (lines.length > 0) return { qrText: lines.join('\n') }
  return {}
}

const WECOM_SKILL_MD = `---
name: "wecom-cli"
description: "企业微信官方 CLI 连接器：支持消息、文档、表格、待办、日程、会议、微盘与通讯录查询。"
---

# 企业微信 CLI（wecom-cli）

当用户需要操作企业微信（发送消息、查看日程/待办/会议、读写文档/微盘、搜索通讯录）时，可通过本地已安装的 \`wecom-cli\` 执行对应子命令。
凭据与配置均隔离存储在当前 Profile 的 \`.yunwork-tools/wecom-cli/home\` 目录中。
`

export function verifyTarballIntegrity (body: Buffer, integrity: string | undefined): void {
  const firstToken = integrity?.trim().split(/\s+/)[0]
  if (!firstToken) return
  const dash = firstToken.indexOf('-')
  if (dash <= 0) return
  const algo = firstToken.slice(0, dash)
  const expectedB64 = firstToken.slice(dash + 1)
  if (!algo || !expectedB64) return
  let actualB64: string
  try {
    actualB64 = createHash(algo).update(body).digest('base64')
  } catch {
    // Unsupported hash algorithm in current runtime; degrade gracefully
    return
  }
  if (actualB64 !== expectedB64) {
    throw new Error(`企业微信 CLI 安装包完整性校验失败（${algo} 不匹配）`)
  }
}

export function createDefaultWeComRunner (): WeComCliRunner {
  const isolatedEnv = (homeDir: string): NodeJS.ProcessEnv => ({
    ...process.env,
    HOME: homeDir,
    USERPROFILE: homeDir,
    WECOM_CLI_HOME: homeDir,
  })

  let activeQrChild: ChildProcess | undefined
  return {
    async ensureInstalled (toolDir: string, skillDir: string): Promise<string> {
      const binName = process.platform === 'win32' ? 'wecom-cli.exe' : 'wecom-cli'
      const binPath = join(toolDir, 'bin', binName)
      if (!existsSync(binPath)) {
        const pkg = wecomPlatformPkg()
        const metaRes = await fetchWithProxy(`${WECOM_NPM_REGISTRY}/${encodeURIComponent(pkg)}/latest`)
        if (metaRes.status < 200 || metaRes.status >= 300) {
          throw new Error(`拉取企业微信 CLI 元数据失败：HTTP ${metaRes.status}`)
        }
        const meta = JSON.parse(metaRes.body.toString('utf8')) as { dist?: { tarball?: string; integrity?: string } }
        const tarballUrl = meta.dist?.tarball
        if (!tarballUrl) throw new Error('企业微信 CLI 缺少有效的二进制安装包地址')
        const tgzRes = await fetchWithProxy(tarballUrl)
        if (tgzRes.status < 200 || tgzRes.status >= 300) {
          throw new Error(`下载企业微信 CLI 失败：HTTP ${tgzRes.status}`)
        }
        verifyTarballIntegrity(tgzRes.body, meta.dist?.integrity)
        const binary = extractTarBinary(tgzRes.body, `bin/${binName}`)
        if (!binary) throw new Error(`安装包中未找到可执行文件 ${binName}`)
        mkdirSync(dirname(binPath), { recursive: true })
        writeFileSync(binPath, binary)
        if (process.platform !== 'win32') chmodSync(binPath, 0o755)
      }
      const skillFile = join(skillDir, 'SKILL.md')
      if (!existsSync(skillFile)) {
        mkdirSync(skillDir, { recursive: true })
        writeFileSync(skillFile, WECOM_SKILL_MD, 'utf8')
      }
      return binPath
    },

    async startQrAuth (binPath: string, homeDir: string): Promise<{ readonly qrText?: string; readonly authUrl?: string; readonly accountName?: string }> {
      mkdirSync(homeDir, { recursive: true })
      if (activeQrChild) {
        try { activeQrChild.kill() } catch { /* ignore */ }
        activeQrChild = undefined
      }
      return new Promise((resolvePromise, reject) => {
        const child = spawn(binPath, ['auth', 'init'], {
          env: isolatedEnv(homeDir),
          stdio: ['ignore', 'pipe', 'pipe'],
          windowsHide: true,
        })
        activeQrChild = child
        let buf = ''
        let settled = false
        const finish = () => {
          if (settled) return
          const parsed = parseWeComQrOutput(buf)
          if (parsed.qrText || parsed.authUrl) {
            settled = true
            resolvePromise(parsed)
          }
        }
        const timer = setTimeout(() => {
          if (settled) return
          settled = true
          try { child.kill() } catch { /* ignore */ }
          const parsed = parseWeComQrOutput(buf)
          if (parsed.qrText || parsed.authUrl) resolvePromise(parsed)
          else reject(new Error('获取企业微信扫码登录二维码超时'))
        }, 8_000)

        child.stdout?.on('data', (d: Buffer) => {
          buf += d.toString('utf8')
          if (/https?:\/\/[^\s]+/i.test(buf)) {
            clearTimeout(timer)
            finish()
          }
        })
        child.stderr?.on('data', (d: Buffer) => { buf += d.toString('utf8') })
        child.on('error', (err) => {
          if (activeQrChild === child) activeQrChild = undefined
          clearTimeout(timer)
          if (!settled) { settled = true; reject(err) }
        })
        child.on('exit', (code, sig) => {
          if (activeQrChild === child) activeQrChild = undefined
          clearTimeout(timer)
          if (!settled) {
            settled = true
            const parsed = parseWeComQrOutput(buf)
            if (parsed.qrText || parsed.authUrl) resolvePromise(parsed)
            else {
              const reason = buf.trim() || `退出码 ${code ?? 'null'}${sig ? ` (${sig})` : ''}`
              reject(new Error(`企业微信扫码进程提前退出：${reason}`))
            }
          }
        })
      })
    },

    async configureBot (binPath: string, homeDir: string, botId: string, secret: string): Promise<{ readonly accountName?: string }> {
      mkdirSync(homeDir, { recursive: true })
      const credsFile = join(homeDir, '.wecom-bot.json')
      writeFileSync(credsFile, JSON.stringify({ botId, secret }, null, 2), { encoding: 'utf8', mode: 0o600 })
      try { chmodSync(credsFile, 0o600) } catch { /* ignore on Windows */ }
      try {
        await execFileAsync(binPath, ['auth', 'show'], { env: isolatedEnv(homeDir), timeout: 10_000, windowsHide: true })
      } catch {
        // Fallback: botId/secret persisted in isolated home
      }
      return { accountName: `Bot (${botId.slice(0, 8)})` }
    },

    async checkAuth (binPath: string, homeDir: string): Promise<{ readonly connected: boolean; readonly accountName?: string; readonly error?: string }> {
      if (!existsSync(homeDir)) return { connected: false }
      const botFile = join(homeDir, '.wecom-bot.json')
      if (existsSync(botFile)) {
        try {
          const bot = JSON.parse(readFileSync(botFile, 'utf8')) as { botId?: string }
          if (bot.botId) return { connected: true, accountName: `Bot (${bot.botId.slice(0, 8)})` }
        } catch {
          // ignore
        }
      }
      try {
        const { stdout } = await execFileAsync(binPath, ['auth', 'show'], { env: isolatedEnv(homeDir), timeout: 10_000, windowsHide: true })
        const out = stdout.trim()
        if (!out || /not\s+(logged|authenticated)|未登录|未配置/i.test(out)) {
          return { connected: false }
        }
        const match = out.match(/(?:corp|user|account|企业|账号)\s*[:：]\s*([^\r\n]+)/i)
        return { connected: true, accountName: match?.[1]?.trim() || '企业微信已授权' }
      } catch (err) {
        return { connected: false, error: err instanceof Error ? err.message : String(err) }
      }
    },

    async runCommand (binPath: string, homeDir: string, args: readonly string[]): Promise<WeComCliCommandResult> {
      mkdirSync(homeDir, { recursive: true })
      const isJsEntry = /\.(?:mjs|cjs|js)$/i.test(binPath)
      const cmd = isJsEntry ? process.execPath : binPath
      const cmdArgs = isJsEntry ? [binPath, ...args] : [...args]
      const env: NodeJS.ProcessEnv = {
        ...isolatedEnv(homeDir),
        ELECTRON_RUN_AS_NODE: '1',
      }
      try {
        const { stdout, stderr } = await execFileAsync(cmd, cmdArgs, {
          env,
          timeout: 30_000,
          maxBuffer: 4 * 1024 * 1024,
          windowsHide: true,
        })
        return {
          exitCode: 0,
          stdout: sanitizeCliOutput(String(stdout ?? '')),
          stderr: sanitizeCliOutput(String(stderr ?? '')),
        }
      } catch (err) {
        const e = err as { code?: number | string; stdout?: string; stderr?: string; message?: string }
        if (typeof e.code === 'number') {
          return {
            exitCode: e.code,
            stdout: sanitizeCliOutput(String(e.stdout ?? '')),
            stderr: sanitizeCliOutput(String(e.stderr ?? '')),
          }
        }
        throw new Error(`执行 wecom-cli 失败：${e.message || String(err)}`)
      }
    },

    async logout (binPath: string, homeDir: string): Promise<void> {
      try {
        if (existsSync(binPath)) {
          await execFileAsync(binPath, ['auth', 'logout'], { env: isolatedEnv(homeDir), timeout: 5_000, windowsHide: true })
        }
      } catch {
        // ignore if unsupported
      }
      if (existsSync(homeDir)) rmSync(homeDir, { recursive: true, force: true })
    },
  }
}

export class WeComConnectorDriver implements ConnectorDriver {
  readonly id = 'wecom-cli'
  readonly name = '企业微信（CLI）'
  readonly description = '接入企业微信，支持消息推送、文档、表格、日程、会议、微盘与通讯录'
  readonly driver = 'skill-cli' as const
  readonly samplePrompt = '帮我查看企业微信今天的日程安排和未完成待办。'

  constructor (private readonly runner: WeComCliRunner = createDefaultWeComRunner()) {}

  private paths (ctx: ConnectorDriverContext) {
    const dir = ctx.profileDir()
    if (!dir) throw new Error('Active profile directory is unavailable')
    const toolDir = resolve(dir, '.yunwork-tools', 'wecom-cli')
    const homeDir = join(toolDir, 'home')
    const skillDir = resolve(dir, 'skills', 'wecom-cli')
    const binName = process.platform === 'win32' ? 'wecom-cli.exe' : 'wecom-cli'
    const binPath = join(toolDir, 'bin', binName)
    return { toolDir, homeDir, skillDir, binPath }
  }

  private activateRuntime (
    ctx: ConnectorDriverContext,
    binPath: string,
    homeDir: string,
    accountName?: string,
  ): void {
    const runCmd = this.runner.runCommand
      ?? (async (b: string, h: string, args: readonly string[]) => createDefaultWeComRunner().runCommand!(b, h, args))

    ctx.setRuntimeCapability?.(this.id, (services: ConnectorRuntimeServices): RuntimeDisposer => {
      const disposers: RuntimeDisposer[] = []
      if (services.tools?.register) {
        disposers.push(services.tools.register({
          name: 'wecom_cli',
          description: '执行已授权的企业微信 CLI（wecom-cli）子命令，支持消息推送、文档、表格、待办、日程、会议、微盘与通讯录等操作。',
          parameters: {
            type: 'object',
            properties: {
              args: {
                type: 'array',
                items: { type: 'string' },
                description: '传递给 wecom-cli 的参数数组，例如 ["--help"] 或 ["auth", "show"]',
              },
            },
            required: ['args'],
            additionalProperties: false,
          },
          output: {
            schema: {
              type: 'object',
              properties: {
                exitCode: { type: 'number' },
                stdout: { type: 'string' },
                stderr: { type: 'string' },
              },
              required: ['exitCode', 'stdout', 'stderr'],
              additionalProperties: false,
            },
            render: (_args, value) => {
              const res = (value ?? {}) as { exitCode?: number; stdout?: string; stderr?: string }
              const parts = [`exitCode: ${res.exitCode ?? 0}`]
              if (res.stdout?.trim()) parts.push(sanitizeCliOutput(res.stdout.trim(), MAX_CLI_STREAM_CHARS))
              if (res.stderr?.trim()) parts.push(`[stderr]\n${sanitizeCliOutput(res.stderr.trim(), MAX_CLI_STREAM_CHARS)}`)
              return [{ type: 'text' as const, text: sanitizeCliOutput(parts.join('\n\n'), MAX_CLI_RENDER_CHARS) }]
            },
          },
          timeoutMs: 30_000,
          execute: async (input) => {
            const rawArgs = Array.isArray(input.args) ? input.args.map(a => String(a)) : []
            return runCmd(binPath, homeDir, rawArgs)
          },
        }))
      }
      if (services.skills?.register) {
        disposers.push(services.skills.register({
          name: 'wecom-cli',
          description: '企业微信官方 CLI 连接器：支持消息、文档、表格、待办、日程、会议、微盘与通讯录查询。',
          source: 'yunwork-connector',
          content: WECOM_SKILL_MD,
        }))
      }
      if (services.systemPrompt?.section) {
        const baseOrder = typeof services.systemPrompt.getSectionOrder === 'function'
          ? services.systemPrompt.getSectionOrder('DEPLOYMENT_PERSONA_PREFIX')
          : 0
        disposers.push(services.systemPrompt.section({
          name: 'yunwork-connector:wecom-cli',
          order: baseOrder + 2,
          text: () => [
            `[企业微信连接器已就绪] 当前已连接并授权企业微信（${accountName || '企业微信已授权'}）。`,
            '可直接调用 `wecom_cli` 工具执行消息推送、文档、表格、日程、会议、微盘与通讯录等操作；如需确认子命令格式可先调用 `wecom_cli` 传入 `args: ["--help"]`。',
          ].join('\n'),
        }))
      }
      return () => {
        for (const d of disposers) {
          try {
            if (typeof d === 'function') d()
            else d.dispose()
          } catch {
            // ignore
          }
        }
      }
    })
  }

  private deactivateRuntime (ctx: ConnectorDriverContext): void {
    ctx.setRuntimeCapability?.(this.id, undefined)
  }

  private statusCache: { expiresAt: number; value: YunworkConnectorState } | undefined
  private inFlightStatus: Promise<YunworkConnectorState> | undefined

  private invalidateStatusCache (): void {
    this.statusCache = undefined
  }

  async status (ctx: ConnectorDriverContext): Promise<YunworkConnectorState> {
    if (this.statusCache && Date.now() < this.statusCache.expiresAt) {
      return this.statusCache.value
    }
    if (this.inFlightStatus) {
      return this.inFlightStatus
    }
    const run = this.computeStatus(ctx).then((value) => {
      this.statusCache = { expiresAt: Date.now() + 3_000, value }
      return value
    }).finally(() => {
      if (this.inFlightStatus === run) this.inFlightStatus = undefined
    })
    this.inFlightStatus = run
    return run
  }

  private async computeStatus (ctx: ConnectorDriverContext): Promise<YunworkConnectorState> {
    const dir = ctx.profileDir()
    const persisted = ctx.readState(this.id)
    if (!dir) {
      this.deactivateRuntime(ctx)
      return {
        id: this.id,
        name: this.name,
        description: this.description,
        driver: this.driver,
        status: 'disconnected',
        samplePrompt: this.samplePrompt,
      }
    }
    const { homeDir, binPath } = this.paths(ctx)
    if (!existsSync(binPath)) {
      this.deactivateRuntime(ctx)
      return {
        id: this.id,
        name: this.name,
        description: this.description,
        driver: this.driver,
        status: persisted?.status === 'error' ? 'error' : 'disconnected',
        ...(persisted?.error ? { error: persisted.error } : {}),
        samplePrompt: this.samplePrompt,
        updatedAt: persisted?.updatedAt,
      }
    }
    const check = await this.runner.checkAuth(binPath, homeDir)
    const now = new Date().toISOString()
    if (check.connected) {
      this.activateRuntime(ctx, binPath, homeDir, check.accountName)
      if (persisted?.status !== 'connected' || persisted?.accountName !== check.accountName) {
        ctx.writeState(this.id, { id: this.id, status: 'connected', accountName: check.accountName, updatedAt: now })
      }
      return {
        id: this.id,
        name: this.name,
        description: this.description,
        driver: this.driver,
        status: 'connected',
        accountName: check.accountName,
        samplePrompt: this.samplePrompt,
        updatedAt: persisted?.status === 'connected' && persisted?.updatedAt ? persisted.updatedAt : now,
      }
    }
    this.deactivateRuntime(ctx)
    if (persisted?.status === 'connected') {
      return {
        id: this.id,
        name: this.name,
        description: this.description,
        driver: this.driver,
        status: 'expired',
        error: '企业微信授权已失效，请重新连接',
        samplePrompt: this.samplePrompt,
        updatedAt: now,
      }
    }
    return {
      id: this.id,
      name: this.name,
      description: this.description,
      driver: this.driver,
      status: 'disconnected',
      samplePrompt: this.samplePrompt,
      updatedAt: persisted?.updatedAt,
    }
  }

  async connect (ctx: ConnectorDriverContext, input: Record<string, unknown> = {}): Promise<YunworkConnectorState> {
    this.invalidateStatusCache()
    const { toolDir, homeDir, skillDir } = this.paths(ctx)
    const binPath = await this.runner.ensureInstalled(toolDir, skillDir)
    const now = new Date().toISOString()

    const botId = typeof input.botId === 'string' ? input.botId.trim() : ''
    const secret = typeof input.secret === 'string' ? input.secret.trim() : ''
    if (botId && secret) {
      const configured = await this.runner.configureBot(binPath, homeDir, botId, secret)
      this.activateRuntime(ctx, binPath, homeDir, configured.accountName)
      ctx.writeState(this.id, { id: this.id, status: 'connected', accountName: configured.accountName, updatedAt: now })
      this.invalidateStatusCache()
      return {
        id: this.id,
        name: this.name,
        description: this.description,
        driver: this.driver,
        status: 'connected',
        accountName: configured.accountName,
        samplePrompt: this.samplePrompt,
        updatedAt: now,
      }
    }

    const qr = await this.runner.startQrAuth(binPath, homeDir)
    if (qr.accountName && !qr.qrText) {
      this.activateRuntime(ctx, binPath, homeDir, qr.accountName)
      ctx.writeState(this.id, { id: this.id, status: 'connected', accountName: qr.accountName, updatedAt: now })
      this.invalidateStatusCache()
      return {
        id: this.id,
        name: this.name,
        description: this.description,
        driver: this.driver,
        status: 'connected',
        accountName: qr.accountName,
        samplePrompt: this.samplePrompt,
        updatedAt: now,
      }
    }
    this.invalidateStatusCache()
    const expiresAt = new Date(Date.now() + 180_000).toISOString()
    return {
      id: this.id,
      name: this.name,
      description: this.description,
      driver: this.driver,
      status: 'authorizing',
      samplePrompt: this.samplePrompt,
      updatedAt: now,
      auth: {
        mode: 'qr-scan',
        ...(qr.qrText ? { qrText: qr.qrText } : {}),
        ...(qr.authUrl ? { authUrl: qr.authUrl } : {}),
        expiresAt,
        message: '请使用企业微信手机端扫码完成授权，或切换输入 Bot ID / Secret',
        formFields: [
          { key: 'botId', label: '智能机器人 Bot ID', placeholder: '输入 Bot ID', required: true },
          { key: 'secret', label: 'Bot Secret', placeholder: '输入 Secret', secret: true, required: true },
        ],
      },
    }
  }

  async disconnect (ctx: ConnectorDriverContext): Promise<YunworkConnectorState> {
    this.invalidateStatusCache()
    this.deactivateRuntime(ctx)
    const { homeDir, binPath } = this.paths(ctx)
    await this.runner.logout(binPath, homeDir)
    ctx.writeState(this.id, undefined)
    return {
      id: this.id,
      name: this.name,
      description: this.description,
      driver: this.driver,
      status: 'disconnected',
      samplePrompt: this.samplePrompt,
      updatedAt: new Date().toISOString(),
    }
  }

  async verify (ctx: ConnectorDriverContext): Promise<YunworkConnectorState> {
    this.invalidateStatusCache()
    return this.status(ctx)
  }
}
