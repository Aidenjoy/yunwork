/**
 * The tool list and rule table the security page draws.
 *
 * Tool names are read from the running Host rather than hardcoded, so the three-state switchboard
 * always lists what this deployment can actually call. When the Host has not published its tools
 * yet the page still renders the rule half, and the tool half says so.
 */
import type {
  DigitalEmployeeSecurityCatalog,
  DigitalEmployeeToolView,
} from '../../../shared.js'
import { SECURITY_CATEGORIES, SECURITY_SEVERITIES, listSecurityRuleViews } from './rules.js'

/** What the Host's tool registry exposes; `definitions()` is the scoped, visible list. */
export interface ToolsCatalogLike {
  definitions?(scope?: unknown, toolSet?: unknown): ReadonlyArray<{ readonly name: string; readonly description?: string }>
}

const TOOL_CATEGORY_LABELS: readonly { readonly id: string; readonly label: string; readonly hints: readonly string[] }[] = [
  { id: 'shell', label: '命令执行', hints: ['shell', 'bash', 'exec', 'terminal', 'command', 'powershell', 'pwsh', 'cmd'] },
  { id: 'file', label: '文件读写', hints: ['read', 'write', 'edit', 'file', 'notebook', 'patch'] },
  { id: 'search', label: '搜索', hints: ['search', 'grep', 'glob'] },
  { id: 'code', label: '代码分析', hints: ['code', 'lint', 'ast', 'symbol', 'lsp'] },
  { id: 'web', label: '网页与联网', hints: ['fetch', 'http', 'url', 'browse', 'web'] },
  { id: 'plan', label: '计划与待办', hints: ['plan', 'todo'] },
  { id: 'media', label: '媒体生成', hints: ['image', 'video', 'audio', 'media'] },
  { id: 'interaction', label: '交互确认', hints: ['ask', 'question', 'confirm', 'approve'] },
  { id: 'agent', label: '任务调度', hints: ['agent', 'task', 'skill'] },
]

/**
 * File one tool under the group the page shows.
 * @param toolName - the registered tool name.
 * @returns a stable category id, `general` when nothing matches.
 */
export function categorizeTool (toolName: string): string {
  const lower = toolName.toLowerCase()
  for (const group of TOOL_CATEGORY_LABELS) {
    if (group.hints.some((hint) => lower.includes(hint))) return group.id
  }
  return 'general'
}

const CATEGORY_ORDER = [
  ...TOOL_CATEGORY_LABELS.map((group) => group.id),
  'general',
]

export class SecurityCatalogService {
  private tools: ToolsCatalogLike | undefined

  setToolsService (tools: ToolsCatalogLike | undefined): void {
    this.tools = tools
  }

  /** The tools this Host can call, grouped and ordered for the settings page. */
  listTools (): readonly DigitalEmployeeToolView[] {
    let definitions: ReadonlyArray<{ readonly name: string; readonly description?: string }> = []
    try {
      definitions = this.tools?.definitions?.() ?? []
    } catch {
      definitions = []
    }
    const seen = new Set<string>()
    const items: DigitalEmployeeToolView[] = []
    for (const definition of definitions) {
      const name = typeof definition?.name === 'string' ? definition.name.trim() : ''
      if (!name || seen.has(name)) continue
      seen.add(name)
      items.push({
        name,
        description: typeof definition.description === 'string' ? definition.description.trim() : '',
        category: categorizeTool(name),
      })
    }
    const rank = (category: string): number => {
      const index = CATEGORY_ORDER.indexOf(category)
      return index === -1 ? CATEGORY_ORDER.length : index
    }
    return items.sort((left, right) => {
      const byCategory = rank(left.category) - rank(right.category)
      return byCategory !== 0 ? byCategory : left.name.localeCompare(right.name)
    })
  }

  /** The rule table plus the two label maps, as one answer. */
  catalog (): DigitalEmployeeSecurityCatalog {
    return {
      tools: this.listTools(),
      rules: listSecurityRuleViews(),
      categories: SECURITY_CATEGORIES,
      severities: SECURITY_SEVERITIES,
    }
  }
}
