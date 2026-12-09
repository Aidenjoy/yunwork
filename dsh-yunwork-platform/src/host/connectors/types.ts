import type {
  YunworkConnectorDriverKind,
  YunworkConnectorPhase,
  YunworkConnectorState,
} from '../../shared.js'
import type { SettingsMutator } from '../resources.js'

export interface PluginManagerOperationResult {
  readonly application?: string
  readonly error?: { readonly code?: string; readonly message?: string }
  readonly packageResult?: { readonly output?: string }
}

export interface PluginManagerLike {
  installBundle?(spec: string): Promise<unknown>
  setBundleEnabled?(name: string, enabled: boolean): Promise<unknown>
  setPluginEnabled?(id: string, enabled: boolean): Promise<unknown>
  listBundles?(): Promise<ReadonlyArray<{
    readonly name: string
    readonly version?: string
    readonly description?: string
    readonly source?: string
    readonly enabled?: boolean
    readonly installed?: boolean
    readonly removable?: boolean
    readonly official?: boolean
    readonly readOnlyReason?: string
    readonly rows?: ReadonlyArray<{ readonly rowId?: string; readonly moduleName?: string }>
    readonly meta?: { readonly title?: unknown; readonly description?: unknown }
  }>>
  listPlugins?(): Promise<ReadonlyArray<{
    readonly entryId: string
    readonly patchId?: string
    readonly bundleName?: string
    readonly enabled?: boolean
    readonly error?: string
  }>>
}

export interface ThreeChatStatusView {
  readonly status?: string
  readonly connected?: boolean
  readonly pending?: boolean
  readonly authorizationUrl?: string
  readonly message?: string
  readonly serverLabel?: string
}

export interface ThreeChatServiceLike {
  selectLocale?(locale: string): Promise<unknown>
  status(locale?: string): Promise<ThreeChatStatusView>
  connect(locale?: string): Promise<ThreeChatStatusView>
  disconnect(locale?: string): Promise<ThreeChatStatusView>
  check(locale?: string): Promise<ThreeChatStatusView>
}

export interface ConnectorPersistedRecord {
  readonly id: string
  readonly status: YunworkConnectorPhase
  readonly accountName?: string
  readonly error?: string
  readonly updatedAt: string
}

export type RuntimeDisposer = (() => void) | { dispose(): unknown }

export interface ToolsServiceLike {
  register(definition: {
    readonly name: string
    readonly description: string
    readonly parameters: Record<string, unknown>
    readonly output: {
      readonly schema: Record<string, unknown>
      readonly render: (args: unknown, value: unknown) => ReadonlyArray<{ readonly type: 'text'; readonly text: string }>
    }
    readonly timeoutMs?: number
    readonly execute: (args: Record<string, unknown>) => Promise<unknown>
  }): RuntimeDisposer
}

export interface SkillsServiceLike {
  register(skill: {
    readonly name: string
    readonly description: string
    readonly source: string
    readonly content: string
  }): RuntimeDisposer
}

export interface SystemPromptServiceLike {
  section(def: {
    readonly name: string
    readonly order: number
    readonly text: () => string
  }): RuntimeDisposer
  getSectionOrder?(key: string): number
}

export interface ConnectorRuntimeServices {
  readonly tools?: ToolsServiceLike
  readonly skills?: SkillsServiceLike
  readonly systemPrompt?: SystemPromptServiceLike
}

export interface ConnectorDriverContext {
  readonly profileDir: () => string | undefined
  readonly settings: SettingsMutator
  readonly getPluginManager: () => PluginManagerLike | undefined
  readonly getThreeChat: () => ThreeChatServiceLike | undefined
  readonly openExternal?: (url: string) => Promise<void> | void
  readonly readState: (id: string) => ConnectorPersistedRecord | undefined
  readonly writeState: (id: string, record: ConnectorPersistedRecord | undefined) => void
  readonly setRuntimeCapability?: (id: string, registrar: ((services: ConnectorRuntimeServices) => RuntimeDisposer) | undefined) => void
}

export interface ConnectorDriver {
  readonly id: string
  readonly name: string
  readonly description: string
  readonly driver: YunworkConnectorDriverKind
  readonly samplePrompt: string
  status(ctx: ConnectorDriverContext): Promise<YunworkConnectorState>
  connect(ctx: ConnectorDriverContext, input?: Record<string, unknown>): Promise<YunworkConnectorState>
  disconnect(ctx: ConnectorDriverContext): Promise<YunworkConnectorState>
  verify(ctx: ConnectorDriverContext): Promise<YunworkConnectorState>
}
