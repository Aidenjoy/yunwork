import type { YunworkConnectorState } from '../../shared.js'
import { sanitizeResourceId } from '../resources.js'
import type { ConnectorDriver, ConnectorDriverContext } from './types.js'

function isValidHttpUrl (raw: unknown): raw is string {
  if (typeof raw !== 'string') return false
  const trimmed = raw.trim()
  if (!trimmed || /[\s\\]/.test(trimmed)) return false
  try {
    const u = new URL(trimmed)
    return (u.protocol === 'http:' || u.protocol === 'https:') && !u.username && !u.password
  } catch {
    return false
  }
}

export class McpRemoteConnectorDriver implements ConnectorDriver {
  readonly driver = 'mcp-remote' as const

  constructor (
    readonly id: string,
    readonly name = id,
    readonly description = '自定义远端 MCP 连接器',
    readonly samplePrompt = `请使用 ${name} 连接器帮我查询数据。`,
  ) {}

  private readServerEntry (ctx: ConnectorDriverContext): { url?: string } | undefined {
    const safeId = sanitizeResourceId(this.id)
    const entry = ctx.settings.describe({ redactSecrets: true }).find(e => e.ns === 'mcp-manager')
    const servers = ((entry?.user ?? entry?.value) as { servers?: Record<string, { url?: string }> } | undefined)?.servers
    return servers?.[safeId]
  }

  async status (ctx: ConnectorDriverContext): Promise<YunworkConnectorState> {
    const srv = this.readServerEntry(ctx)
    const persisted = ctx.readState(this.id)
    const connected = Boolean(srv && isValidHttpUrl(srv.url))
    return {
      id: this.id,
      name: this.name,
      description: this.description,
      driver: this.driver,
      status: connected ? 'connected' : (persisted?.status === 'error' ? 'error' : 'disconnected'),
      ...(connected && srv?.url ? { accountName: new URL(srv.url).host } : {}),
      ...(persisted?.error ? { error: persisted.error } : {}),
      samplePrompt: this.samplePrompt,
      updatedAt: persisted?.updatedAt,
    }
  }

  async connect (ctx: ConnectorDriverContext, input: Record<string, unknown> = {}): Promise<YunworkConnectorState> {
    const rawUrl = input.url
    if (!isValidHttpUrl(rawUrl)) {
      return {
        id: this.id,
        name: this.name,
        description: this.description,
        driver: this.driver,
        status: 'authorizing',
        samplePrompt: this.samplePrompt,
        auth: {
          mode: 'form',
          message: '请填写 MCP 服务端点配置',
          formFields: [
            { key: 'url', label: 'MCP 服务 URL', placeholder: 'https://example.com/mcp', required: true },
            { key: 'apiKey', label: 'API Key（可选）', placeholder: 'Bearer Token', secret: true },
          ],
        },
      }
    }

    const safeId = sanitizeResourceId(this.id)
    const headers: Record<string, string> = {}
    if (input.headers && typeof input.headers === 'object' && !Array.isArray(input.headers)) {
      for (const [k, v] of Object.entries(input.headers)) {
        if (typeof v === 'string' && v.trim()) headers[k] = v.trim()
      }
    }
    if (typeof input.apiKey === 'string' && input.apiKey.trim()) {
      headers.Authorization = input.apiKey.trim().startsWith('Bearer ')
        ? input.apiKey.trim()
        : `Bearer ${input.apiKey.trim()}`
    }
    const value: Record<string, unknown> = {
      transport: 'streamable-http',
      url: rawUrl.trim(),
      ...(Object.keys(headers).length > 0 ? { headers } : {}),
    }
    await ctx.settings.mutate('mcp-manager', [{ op: 'set', path: ['servers', safeId], value }])
    const now = new Date().toISOString()
    const accountName = new URL(rawUrl.trim()).host
    ctx.writeState(this.id, { id: this.id, status: 'connected', accountName, updatedAt: now })
    return {
      id: this.id,
      name: this.name,
      description: this.description,
      driver: this.driver,
      status: 'connected',
      accountName,
      samplePrompt: this.samplePrompt,
      updatedAt: now,
    }
  }

  async disconnect (ctx: ConnectorDriverContext): Promise<YunworkConnectorState> {
    const safeId = sanitizeResourceId(this.id)
    await ctx.settings.mutate('mcp-manager', [{ op: 'delete', path: ['servers', safeId] }])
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
    const srv = this.readServerEntry(ctx)
    if (!srv || !isValidHttpUrl(srv.url)) {
      ctx.writeState(this.id, { id: this.id, status: 'disconnected', updatedAt: new Date().toISOString() })
      return this.status(ctx)
    }
    return this.status(ctx)
  }
}
