import { execFile } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { promisify } from 'node:util'
import type { YunworkConnectorState } from '../../shared.js'
import { fetchWithProxy } from '../resources.js'
import type {
  ConnectorDriver,
  ConnectorDriverContext,
  PluginManagerOperationResult,
  ThreeChatStatusView,
} from './types.js'

const execFileAsync = promisify(execFile)
export const THREECHAT_TARBALL_URL = 'https://github.com/3ChatAI-NCT/3chatai-deepseek-harness-plugin/releases/download/v2.1.4/3chat-customer-growth.tgz'

function inspectProfileBundle (
  profileDir: string | undefined,
  pkgName: string,
): { readonly installed: boolean; readonly bundled: boolean } {
  if (!profileDir) return { installed: false, bundled: false }
  const pkgJsonPath = join(profileDir, 'package.json')
  if (!existsSync(pkgJsonPath)) return { installed: false, bundled: false }
  try {
    const raw = JSON.parse(readFileSync(pkgJsonPath, 'utf8')) as {
      dependencies?: Record<string, string>
      devDependencies?: Record<string, string>
      dsh?: { profile?: { bundles?: unknown } }
    }
    const installed = Boolean(raw.dependencies?.[pkgName] || raw.devDependencies?.[pkgName])
    const bundles = Array.isArray(raw.dsh?.profile?.bundles) ? raw.dsh!.profile!.bundles : []
    const bundled = bundles.includes(pkgName)
    return { installed, bundled }
  } catch {
    return { installed: false, bundled: false }
  }
}

function assertPmOk (res: unknown, action: string): void {
  if (!res || typeof res !== 'object') return
  const op = res as PluginManagerOperationResult
  if (op.application === 'failed' || op.application === 'cancelled' || op.error) {
    const detail = op.error?.message || op.packageResult?.output || op.error?.code || op.application || '未知错误'
    throw new Error(`${action}失败：${detail}`)
  }
}

async function installBundleViaPnpmFallback (profileDir: string, spec: string): Promise<void> {
  const pnpmCmd = process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm'
  try {
    await execFileAsync(pnpmCmd, ['add', spec], { cwd: profileDir, timeout: 120_000, windowsHide: true })
  } catch (err) {
    const e = err as { code?: number | string; stderr?: string; message?: string }
    const detail = [e.message, e.stderr?.trim()].filter(Boolean).join(' | ')
    throw new Error(`自动安装 3Chat 插件失败：${detail || '无法调用 pnpm'}`)
  }
}

function mapThreeChatView (
  driver: ThreeChatConnectorDriver,
  view: ThreeChatStatusView,
): YunworkConnectorState {
  const now = new Date().toISOString()
  if (view.connected) {
    return {
      id: driver.id,
      name: driver.name,
      description: driver.description,
      driver: driver.driver,
      status: 'connected',
      ...(view.serverLabel ? { accountName: view.serverLabel } : {}),
      samplePrompt: driver.samplePrompt,
      updatedAt: now,
    }
  }
  if (view.pending || view.authorizationUrl) {
    return {
      id: driver.id,
      name: driver.name,
      description: driver.description,
      driver: driver.driver,
      status: 'authorizing',
      samplePrompt: driver.samplePrompt,
      updatedAt: now,
      auth: {
        mode: 'oauth-browser',
        ...(view.authorizationUrl ? { authUrl: view.authorizationUrl } : {}),
        message: view.message || '请在浏览器完成 3Chat 授权，完成后点击「我已完成授权」',
      },
    }
  }
  if (view.status === 'expired' || view.status === 'reauth-required') {
    return {
      id: driver.id,
      name: driver.name,
      description: driver.description,
      driver: driver.driver,
      status: 'expired',
      error: view.message || '3Chat 授权已过期，请重新连接',
      samplePrompt: driver.samplePrompt,
      updatedAt: now,
    }
  }
  return {
    id: driver.id,
    name: driver.name,
    description: driver.description,
    driver: driver.driver,
    status: 'disconnected',
    ...(view.message && view.status === 'error' ? { status: 'error' as const, error: view.message } : {}),
    samplePrompt: driver.samplePrompt,
    updatedAt: now,
  }
}

export class ThreeChatConnectorDriver implements ConnectorDriver {
  readonly id = '3chat-customer-growth'
  readonly name = '3Chat 私域客户运营'
  readonly description = '连接 3Chat 账号，支持查询客户、定向触达及 7×24 自主接待'
  readonly driver = 'oauth-plugin' as const
  readonly samplePrompt = '帮我查看最近 7 天在 3Chat 活跃的高意向客户，并起草一条回访消息。'

  constructor (
    private readonly downloadTarball: (url: string) => Promise<Buffer> = async (url) => {
      const res = await fetchWithProxy(url)
      if (res.status < 200 || res.status >= 300) {
        throw new Error(`下载 3Chat 插件包失败：HTTP ${res.status}`)
      }
      return res.body
    },
  ) {}

  private async prepareInstallSpec (profileDir: string | undefined): Promise<string> {
    if (!profileDir) return THREECHAT_TARBALL_URL
    const toolsDir = join(profileDir, '.yunwork-tools')
    const localTgz = join(toolsDir, '3chat-customer-growth-2.1.4.tgz')
    if (existsSync(localTgz)) {
      try {
        if (statSync(localTgz).size > 0) return localTgz
      } catch {
        // re-download
      }
    }
    const buf = await this.downloadTarball(THREECHAT_TARBALL_URL)
    if (buf.length === 0) {
      throw new Error('下载的 3Chat 插件包为空')
    }
    const head = buf.subarray(0, 64).toString('utf8').trimStart()
    if (head.startsWith('<') || /^<!doctype\b/i.test(head)) {
      throw new Error('下载的 3Chat 插件包返回了 HTML 页面，请检查网络或代理')
    }
    mkdirSync(toolsDir, { recursive: true })
    writeFileSync(localTgz, buf)
    return localTgz
  }

  private async ensureService (ctx: ConnectorDriverContext): Promise<{
    readonly svc: ReturnType<ConnectorDriverContext['getThreeChat']>
    readonly installedNow: boolean
  }> {
    let svc = ctx.getThreeChat()
    if (svc) return { svc, installedNow: false }

    const pm = ctx.getPluginManager()
    const profileDir = ctx.profileDir()
    const before = inspectProfileBundle(profileDir, this.id)
    let installedNow = false

    if (pm?.installBundle) {
      if (!before.installed) {
        const spec = await this.prepareInstallSpec(profileDir)
        const installRes = await pm.installBundle(spec).catch((err: unknown) => {
          const msg = err instanceof Error ? err.message : String(err)
          if (/already-installed/i.test(msg)) return undefined
          throw err
        })
        assertPmOk(installRes, '自动安装 3Chat 插件')
        installedNow = true
      }
      if (pm.setBundleEnabled) {
        const enRes = await pm.setBundleEnabled(this.id, true)
        assertPmOk(enRes, '启用 3Chat 插件包')
      }
      if (pm.listPlugins && pm.setPluginEnabled) {
        const rows = await pm.listPlugins().catch(() => [])
        for (const row of rows) {
          if ((row.bundleName === this.id || row.entryId === this.id || row.entryId.startsWith(`${this.id}/`)) && row.enabled === false) {
            const pRes = await pm.setPluginEnabled(row.entryId, true)
            assertPmOk(pRes, '启用 3Chat 插件条目')
          }
        }
      } else {
        await pm.setPluginEnabled?.(this.id, true).catch(() => {})
      }
      svc = ctx.getThreeChat()
      const after = inspectProfileBundle(profileDir, this.id)
      return { svc, installedNow: Boolean(svc) || after.installed || installedNow }
    }

    if (profileDir) {
      if (!before.installed) {
        const spec = await this.prepareInstallSpec(profileDir)
        await installBundleViaPnpmFallback(profileDir, spec)
        installedNow = true
      }
      svc = ctx.getThreeChat()
      const after = inspectProfileBundle(profileDir, this.id)
      return { svc, installedNow: Boolean(svc) || after.installed || installedNow }
    }

    return { svc: undefined, installedNow: false }
  }

  private needsRestartState (): YunworkConnectorState {
    const now = new Date().toISOString()
    return {
      id: this.id,
      name: this.name,
      description: this.description,
      driver: this.driver,
      status: 'needs_restart',
      samplePrompt: this.samplePrompt,
      updatedAt: now,
      auth: {
        mode: 'restart-required',
        message: '3Chat 插件已安装完成，重启应用后自动进入授权',
      },
    }
  }

  async status (ctx: ConnectorDriverContext): Promise<YunworkConnectorState> {
    const svc = ctx.getThreeChat()
    const persisted = ctx.readState(this.id)
    if (!svc) {
      if (persisted?.status === 'needs_restart') {
        const profileCheck = inspectProfileBundle(ctx.profileDir(), this.id)
        if (!profileCheck.installed) {
          ctx.writeState(this.id, undefined)
          return {
            id: this.id,
            name: this.name,
            description: this.description,
            driver: this.driver,
            status: 'error',
            error: '3Chat 插件未成功写入 Profile，请点击「重试连接」重新安装',
            samplePrompt: this.samplePrompt,
          }
        }
        const rows = await ctx.getPluginManager()?.listPlugins?.().catch(() => []) ?? []
        const failedRow = rows.find(r => (r.bundleName === this.id || r.entryId === this.id || r.entryId.startsWith(`${this.id}/`)) && r.error)
        if (failedRow?.error) {
          ctx.writeState(this.id, undefined)
          return {
            id: this.id,
            name: this.name,
            description: this.description,
            driver: this.driver,
            status: 'error',
            error: `3Chat 插件加载失败：${failedRow.error}`,
            samplePrompt: this.samplePrompt,
          }
        }
        return this.needsRestartState()
      }
      return {
        id: this.id,
        name: this.name,
        description: this.description,
        driver: this.driver,
        status: persisted?.status === 'connected' ? 'expired' : 'disconnected',
        ...(persisted?.status === 'connected' ? { error: '3Chat 插件尚未加载或未启用，请重新连接' } : {}),
        samplePrompt: this.samplePrompt,
        updatedAt: persisted?.updatedAt,
      }
    }
    try {
      const view = await svc.status('zh')
      const state = mapThreeChatView(this, view)
      if (state.status === 'connected') {
        ctx.writeState(this.id, { id: this.id, status: 'connected', accountName: state.accountName, updatedAt: state.updatedAt ?? new Date().toISOString() })
        return state
      }
      if (persisted?.status === 'needs_restart') {
        ctx.writeState(this.id, undefined)
        if (state.status === 'disconnected') {
          await svc.selectLocale?.('zh')
          const oauthView = await svc.connect('zh')
          const oauthState = mapThreeChatView(this, oauthView)
          if (oauthState.status === 'connected') {
            ctx.writeState(this.id, { id: this.id, status: 'connected', accountName: oauthState.accountName, updatedAt: new Date().toISOString() })
          }
          return oauthState
        }
      }
      return state
    } catch (err) {
      return {
        id: this.id,
        name: this.name,
        description: this.description,
        driver: this.driver,
        status: 'error',
        error: err instanceof Error ? err.message : '读取 3Chat 状态失败',
        samplePrompt: this.samplePrompt,
      }
    }
  }

  async connect (ctx: ConnectorDriverContext): Promise<YunworkConnectorState> {
    const { svc, installedNow } = await this.ensureService(ctx)
    if (!svc) {
      const profileCheck = inspectProfileBundle(ctx.profileDir(), this.id)
      if (installedNow && (!ctx.profileDir() || profileCheck.installed)) {
        const restartState = this.needsRestartState()
        ctx.writeState(this.id, { id: this.id, status: 'needs_restart', updatedAt: restartState.updatedAt ?? new Date().toISOString() })
        return restartState
      }
      ctx.writeState(this.id, undefined)
      return {
        id: this.id,
        name: this.name,
        description: this.description,
        driver: this.driver,
        status: 'error',
        error: '3Chat 插件未能安装到当前 Profile（可能缺少插件管理器或网络下载失败）',
        samplePrompt: this.samplePrompt,
      }
    }
    await svc.selectLocale?.('zh')
    const view = await svc.connect('zh')
    if (view.authorizationUrl) {
      try {
        await ctx.openExternal?.(view.authorizationUrl)
      } catch {
        // user can also click "重新打开浏览器" in ConnectorAuthModal
      }
    }
    const state = mapThreeChatView(this, view)
    if (state.status === 'connected') {
      ctx.writeState(this.id, { id: this.id, status: 'connected', accountName: state.accountName, updatedAt: new Date().toISOString() })
    }
    return state
  }

  async disconnect (ctx: ConnectorDriverContext): Promise<YunworkConnectorState> {
    const svc = ctx.getThreeChat()
    if (svc) {
      await svc.disconnect('zh').catch(() => {})
    }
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
    const svc = ctx.getThreeChat()
    if (!svc) return this.status(ctx)
    const view = await svc.check('zh')
    const state = mapThreeChatView(this, view)
    if (state.status === 'connected') {
      ctx.writeState(this.id, { id: this.id, status: 'connected', accountName: state.accountName, updatedAt: new Date().toISOString() })
    }
    return state
  }
}
