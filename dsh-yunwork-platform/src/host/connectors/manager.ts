import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import type { YunworkConnectorsStatusResponse, YunworkConnectorState } from '../../shared.js'
import type { SettingsMutator } from '../resources.js'
import { McpRemoteConnectorDriver } from './mcp-remote.js'
import { ThreeChatConnectorDriver } from './threechat.js'
import type {
  ConnectorDriver,
  ConnectorDriverContext,
  ConnectorPersistedRecord,
  ConnectorRuntimeServices,
  PluginManagerLike,
  RuntimeDisposer,
  SkillsServiceLike,
  SystemPromptServiceLike,
  ThreeChatServiceLike,
  ToolsServiceLike,
} from './types.js'
import { WeComConnectorDriver, type WeComCliRunner } from './wecom.js'

function disposeSafely (disposer: RuntimeDisposer | undefined): void {
  if (!disposer) return
  try {
    if (typeof disposer === 'function') disposer()
    else disposer.dispose()
  } catch {
    // ignore disposal error
  }
}

export class YunworkConnectorManager {
  private readonly drivers = new Map<string, ConnectorDriver>()
  private pluginManager: PluginManagerLike | undefined
  private threeChat: ThreeChatServiceLike | undefined
  private openExternal: ((url: string) => Promise<void> | void) | undefined
  private runtimeServices: ConnectorRuntimeServices = {}
  private readonly capabilityRegistrars = new Map<string, (services: ConnectorRuntimeServices) => RuntimeDisposer>()
  private readonly capabilityDisposers = new Map<string, RuntimeDisposer>()

  constructor (
    private readonly profileDir: () => string | undefined,
    private readonly settings: SettingsMutator,
    options?: {
      readonly wecomRunner?: WeComCliRunner
      readonly threeChatDownload?: (url: string) => Promise<Buffer>
    },
  ) {
    this.register(new ThreeChatConnectorDriver(options?.threeChatDownload))
    this.register(new WeComConnectorDriver(options?.wecomRunner))
  }

  register (driver: ConnectorDriver): void {
    this.drivers.set(driver.id, driver)
  }

  registeredIds (): string[] {
    return [...this.drivers.keys()]
  }

  setPluginManager (pm: PluginManagerLike | undefined): void {
    this.pluginManager = pm
  }

  setThreeChat (svc: ThreeChatServiceLike | undefined): void {
    this.threeChat = svc
  }

  setOpenExternal (fn: ((url: string) => Promise<void> | void) | undefined): void {
    this.openExternal = fn
  }

  private refreshCapabilities (): void {
    for (const [id, registrar] of this.capabilityRegistrars.entries()) {
      disposeSafely(this.capabilityDisposers.get(id))
      this.capabilityDisposers.set(id, registrar(this.runtimeServices))
    }
  }

  setToolsService (tools: ToolsServiceLike | undefined): void {
    this.runtimeServices = { ...this.runtimeServices, tools }
    this.refreshCapabilities()
  }

  setSkillsService (skills: SkillsServiceLike | undefined): void {
    this.runtimeServices = { ...this.runtimeServices, skills }
    this.refreshCapabilities()
  }

  setSystemPromptService (systemPrompt: SystemPromptServiceLike | undefined): void {
    this.runtimeServices = { ...this.runtimeServices, systemPrompt }
    this.refreshCapabilities()
  }

  async syncRuntimeCapabilities (): Promise<void> {
    await this.getAllStatus().catch((err) => {
      console.error('[yunwork-platform] Failed to sync connector runtime capabilities:', err)
    })
  }

  dispose (): void {
    for (const disposer of this.capabilityDisposers.values()) {
      disposeSafely(disposer)
    }
    this.capabilityDisposers.clear()
    this.capabilityRegistrars.clear()
  }

  private storePath (): string | undefined {
    const dir = this.profileDir()
    return dir ? join(dir, '.yunwork-connectors.json') : undefined
  }

  private readStore (): Record<string, ConnectorPersistedRecord> {
    const p = this.storePath()
    if (!p || !existsSync(p)) return {}
    try {
      const parsed = JSON.parse(readFileSync(p, 'utf8')) as unknown
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
        ? parsed as Record<string, ConnectorPersistedRecord>
        : {}
    } catch {
      return {}
    }
  }

  private context (): ConnectorDriverContext {
    return {
      profileDir: this.profileDir,
      settings: this.settings,
      getPluginManager: () => this.pluginManager,
      getThreeChat: () => this.threeChat,
      openExternal: this.openExternal,
      readState: (id: string) => this.readStore()[id],
      writeState: (id: string, record: ConnectorPersistedRecord | undefined) => {
        const p = this.storePath()
        if (!p) return
        const next = { ...this.readStore() }
        if (record) next[id] = record
        else delete next[id]
        mkdirSync(dirname(p), { recursive: true })
        writeFileSync(p, JSON.stringify(next, null, 2), 'utf8')
      },
      setRuntimeCapability: (id, registrar) => {
        if (!registrar) {
          disposeSafely(this.capabilityDisposers.get(id))
          this.capabilityDisposers.delete(id)
          this.capabilityRegistrars.delete(id)
          return
        }
        const hadSame = this.capabilityRegistrars.has(id)
        this.capabilityRegistrars.set(id, registrar)
        if (!hadSame || !this.capabilityDisposers.has(id)) {
          disposeSafely(this.capabilityDisposers.get(id))
          this.capabilityDisposers.set(id, registrar(this.runtimeServices))
        }
      },
    }
  }

  private resolveDriver (id: string, name?: string, description?: string): ConnectorDriver {
    const existing = this.drivers.get(id)
    if (existing) return existing
    return new McpRemoteConnectorDriver(id, name || id, description)
  }

  async getAllStatus (): Promise<YunworkConnectorsStatusResponse> {
    const ctx = this.context()
    const items = await Promise.all([...this.drivers.values()].map(d => d.status(ctx)))
    return { items }
  }

  async connect (id: string, input?: Record<string, unknown>): Promise<YunworkConnectorState> {
    if (!id.trim()) throw new Error('缺少连接器 ID')
    const driver = this.resolveDriver(
      id.trim(),
      typeof input?.name === 'string' ? input.name : undefined,
      typeof input?.description === 'string' ? input.description : undefined,
    )
    return driver.connect(this.context(), input)
  }

  async disconnect (id: string): Promise<YunworkConnectorState> {
    if (!id.trim()) throw new Error('缺少连接器 ID')
    const driver = this.resolveDriver(id.trim())
    return driver.disconnect(this.context())
  }

  async verify (id: string): Promise<YunworkConnectorState> {
    if (!id.trim()) throw new Error('缺少连接器 ID')
    const driver = this.resolveDriver(id.trim())
    return driver.verify(this.context())
  }
}
