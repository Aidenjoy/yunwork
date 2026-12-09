/**
 * Read-and-toggle access to the Host's plugin bundles.
 *
 * Only the two operations that change a boolean are exposed: listing, and switching a bundle or a
 * single plugin row on or off. Installation is deliberately absent — `installBundle` shells out to
 * pnpm, and this plugin keeps its dependency footprint at zero.
 */
import type { YunworkPluginItem, YunworkPluginsResponse } from '../shared.js'
import type { PluginManagerLike } from './connectors/types.js'

/** Localised display text arrives either as a plain string or as a locale map. */
function readLocalized (value: unknown): string | undefined {
  if (typeof value === 'string') {
    const trimmed = value.trim()
    return trimmed || undefined
  }
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>
    for (const key of ['zh-CN', 'zh', 'en', 'default']) {
      const candidate = record[key]
      if (typeof candidate === 'string' && candidate.trim()) return candidate.trim()
    }
    for (const candidate of Object.values(record)) {
      if (typeof candidate === 'string' && candidate.trim()) return candidate.trim()
    }
  }
  return undefined
}

/** `@scope/pkg` reads better as `pkg` when the package carries no title of its own. */
function displayName (name: string): string {
  const trimmed = name.trim()
  if (!trimmed) return name
  const parts = trimmed.split('/')
  return parts[parts.length - 1] || trimmed
}

export interface PluginToggleInput {
  readonly kind: 'bundle' | 'plugin'
  readonly id: string
  readonly enabled: boolean
}

export class YunworkPluginService {
  private manager: PluginManagerLike | undefined

  setPluginManager (manager: PluginManagerLike | undefined): void {
    this.manager = manager
  }

  /** Whether this deployment published a plugin manager at all. */
  isAvailable (): boolean {
    return this.manager !== undefined
  }

  /**
   * The installed bundles, newest state each call.
   * @returns the bundles plus whether the Host exposed a manager.
   */
  async list (): Promise<YunworkPluginsResponse> {
    const manager = this.manager
    if (!manager?.listBundles) {
      return {
        items: [],
        available: false,
        note: '宿主未提供插件管理器，插件板块暂不可用',
      }
    }
    let bundles: Awaited<ReturnType<NonNullable<PluginManagerLike['listBundles']>>>
    try {
      bundles = await manager.listBundles()
    } catch (error) {
      return {
        items: [],
        available: false,
        note: error instanceof Error ? error.message : '读取插件列表失败',
      }
    }

    const items: YunworkPluginItem[] = bundles.map((bundle) => {
      const title = readLocalized(bundle.meta?.title)
      const description = readLocalized(bundle.meta?.description) ?? bundle.description
      return {
        id: bundle.name,
        name: title ?? displayName(bundle.name),
        ...(bundle.version ? { version: bundle.version } : {}),
        ...(description ? { description } : {}),
        ...(bundle.source ? { source: bundle.source } : {}),
        enabled: bundle.enabled !== false,
        installed: bundle.installed !== false,
        removable: bundle.removable === true,
        official: bundle.official === true,
        rowCount: bundle.rows?.length ?? 0,
        ...(bundle.readOnlyReason ? { readOnlyReason: bundle.readOnlyReason } : {}),
      }
    })

    items.sort((left, right) => left.name.localeCompare(right.name))
    return { items, available: true }
  }

  /**
   * Switch one bundle or one plugin row on or off.
   * @param input - which entry, and the state it should hold.
   * @returns nothing; the caller re-reads the list.
   */
  async toggle (input: PluginToggleInput): Promise<void> {
    const manager = this.manager
    if (!manager) throw new Error('宿主未提供插件管理器')
    const id = input.id.trim()
    if (!id) throw new Error('缺少插件标识')

    if (input.kind === 'bundle') {
      if (!manager.setBundleEnabled) throw new Error('宿主不支持启用/停用插件包')
      await manager.setBundleEnabled(id, input.enabled)
      return
    }
    if (!manager.setPluginEnabled) throw new Error('宿主不支持启用/停用单个插件')
    await manager.setPluginEnabled(id, input.enabled)
  }
}
