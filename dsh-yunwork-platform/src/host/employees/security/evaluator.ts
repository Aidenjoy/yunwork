/**
 * The decision one tool call gets before it runs.
 *
 * Pure functions only: the runtime hands in the employee's guard configuration and the parsed
 * arguments, and gets back `allow`, `ask` or `deny` with the wording the task inbox shows. Keeping
 * it pure is what makes the twenty-nine rules testable without a Host, a session or a filesystem.
 */
import path from 'node:path'
import type {
  DigitalEmployeeSecurityConfig,
  DigitalEmployeeSecuritySeverity,
  DigitalEmployeeTriggerType,
} from '../../../shared.js'
import { findSecurityRule, SECURITY_RULES, type SecurityRule } from './rules.js'

export type ToolCallDecision =
  | { readonly kind: 'allow' }
  | { readonly kind: 'deny'; readonly reason: string; readonly ruleId: string }
  | {
      readonly kind: 'ask'
      readonly reason: string
      /** Chinese wording that goes straight into the task inbox. */
      readonly displayReason: string
      readonly ruleId?: string
      readonly severity?: DigitalEmployeeSecuritySeverity
      readonly decidedBy: 'tool-guard' | 'file-guard' | 'tool-policy'
    }

export interface ToolCallEvaluationInput {
  readonly toolName: string
  readonly args: unknown
  readonly security: DigitalEmployeeSecurityConfig
  /** How the run started; `im` runs are held to the workspace when the file guard says so. */
  readonly triggerType?: DigitalEmployeeTriggerType
  readonly cwd?: string
  readonly tempDir?: string
  readonly homeDir?: string
  readonly platform?: NodeJS.Platform
}

const PATH_ARG_KEYS = new Set([
  'path',
  'file_path',
  'filepath',
  'paths',
  'target',
  'targets',
  'cwd',
  'dir',
  'directory',
  'source',
  'destination',
  'dest',
  'filename',
  'file',
])

const MAX_WALK_DEPTH = 6
const MAX_CANDIDATES = 400

/** Strip every non-alphanumeric character so `web_fetch` and `WebFetch` compare equal. */
function compact(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, '')
}

const SHELL_HINTS = ['bash', 'shell', 'exec', 'terminal', 'powershell', 'pwsh', 'cmd', 'command', 'console']
const WEB_HINTS = ['webfetch', 'fetch', 'http', 'websearch', 'browse', 'url']

function hasHint (compactName: string, hints: readonly string[]): boolean {
  return hints.some((hint) => compactName.includes(hint))
}

function ruleToolApplies (ruleTool: string, compactName: string): boolean {
  const ruleCompact = compact(ruleTool)
  if (!ruleCompact) return false
  if (compactName === ruleCompact) return true
  // A rule written for `Bash` also covers `exec_shell` / `shell_exec`; one written for `WebFetch`
  // covers `web_fetch`, because both spellings appear across Host builds.
  if (SHELL_HINTS.includes(ruleCompact) || hasHint(ruleCompact, SHELL_HINTS)) {
    return hasHint(compactName, SHELL_HINTS)
  }
  if (WEB_HINTS.includes(ruleCompact) || hasHint(ruleCompact, WEB_HINTS)) {
    return hasHint(compactName, WEB_HINTS)
  }
  return false
}

function ruleAppliesToTool (rule: SecurityRule, toolName: string): boolean {
  const compactName = compact(toolName)
  return rule.tools.some((tool) => ruleToolApplies(tool, compactName))
}

function readArg (args: unknown, key: string): unknown {
  if (!args || typeof args !== 'object' || Array.isArray(args)) return undefined
  const record = args as Record<string, unknown>
  if (key in record) return record[key]
  const lower = key.toLowerCase()
  for (const [name, value] of Object.entries(record)) {
    if (name.toLowerCase() === lower) return value
  }
  return undefined
}

function asText (value: unknown): string {
  if (typeof value === 'string') return value
  if (Array.isArray(value)) {
    return value.filter((item): item is string => typeof item === 'string').join(' ')
  }
  return ''
}

function collectStrings (value: unknown, depth = 0, out: string[] = []): string[] {
  if (out.length >= MAX_CANDIDATES || depth > MAX_WALK_DEPTH) return out
  if (typeof value === 'string') {
    out.push(value)
    return out
  }
  if (Array.isArray(value)) {
    for (const item of value) collectStrings(item, depth + 1, out)
    return out
  }
  if (value && typeof value === 'object') {
    for (const item of Object.values(value as Record<string, unknown>)) collectStrings(item, depth + 1, out)
  }
  return out
}

const URL_SCHEME = /^[a-z][a-z0-9+.-]*:\/\//i

function looksLikePath (token: string): boolean {
  if (!token || URL_SCHEME.test(token)) return false
  if (token.startsWith('/') || token.startsWith('~') || token.startsWith('./') || token.startsWith('../')) return true
  if (/^[A-Za-z]:[\\/]/.test(token)) return true
  if (token.includes('\\')) return true
  return false
}

function tokenize (text: string): string[] {
  return text
    .split(/[\s"'`;,()|&<>]+/)
    .map((token) => token.trim())
    .filter((token) => token.length > 0 && token.length <= 4096)
}

function expandPath (raw: string, homeDir?: string): string {
  const trimmed = raw.trim()
  if (trimmed === '~') return (homeDir ?? trimmed).replace(/\\/g, '/')
  if (trimmed.startsWith('~/') || trimmed.startsWith('~\\')) {
    const rest = trimmed.slice(2)
    return `${(homeDir ?? '~').replace(/\\/g, '/')}/${rest.replace(/\\/g, '/')}`
  }
  return trimmed.replace(/\\/g, '/')
}

function normalizeForCompare (value: string, platform: NodeJS.Platform): string {
  const collapsed = value.replace(/\\/g, '/').replace(/\/{2,}/g, '/')
  const withoutTrailing = collapsed.length > 1 ? collapsed.replace(/\/+$/, '') : collapsed
  return platform === 'win32' ? withoutTrailing.toLowerCase() : withoutTrailing
}

function isInside (candidate: string, root: string, platform: NodeJS.Platform): boolean {
  const child = normalizeForCompare(candidate, platform)
  const parent = normalizeForCompare(root, platform)
  if (!parent) return false
  if (child === parent) return true
  return child.startsWith(`${parent}/`)
}

/**
 * Every path a call could touch: the dedicated path arguments plus path-shaped tokens inside any
 * string (a shell command, a script body) so `rm -rf /etc` is seen the same way as `{path:'/etc'}`.
 * @param args - the parsed tool arguments.
 * @param homeDir - the home directory `~` expands to.
 * @param mode - `declared` keeps only the dedicated path arguments and the command text.
 */
export function collectPathCandidates (
  args: unknown,
  homeDir?: string,
  mode: 'all' | 'declared' = 'all',
): string[] {
  const found = new Set<string>()

  for (const key of PATH_ARG_KEYS) {
    const value = readArg(args, key)
    if (value === undefined) continue
    for (const text of collectStrings(value)) {
      if (text.trim()) found.add(expandPath(text, homeDir))
    }
  }

  const scanTexts = mode === 'declared'
    ? [asText(readArg(args, 'command'))].filter((text) => text.length > 0)
    : collectStrings(args)

  for (const text of scanTexts) {
    if (text.length > 64_000) continue
    for (const token of tokenize(text)) {
      if (!looksLikePath(token)) continue
      found.add(expandPath(token.replace(/^[('"]+|[)'",.]+$/g, ''), homeDir))
      if (found.size >= MAX_CANDIDATES) break
    }
  }

  return [...found].filter((item) => item.length > 0)
}

function matchesPattern (pattern: string, value: string): boolean {
  try {
    return new RegExp(pattern, 'i').test(value)
  } catch {
    return false
  }
}

/**
 * The first guard rule a call trips, critical rules before high ones.
 * @param toolName - the tool the model asked for.
 * @param args - its parsed arguments.
 * @param security - the employee's guard configuration.
 * @returns the matching rule, or undefined when none applied.
 */
export function matchSecurityRule (
  toolName: string,
  args: unknown,
  security: DigitalEmployeeSecurityConfig,
): SecurityRule | undefined {
  if (!security.toolGuard.enabled) return undefined
  const disabled = new Set(security.toolGuard.disabledRuleIds)
  const matches: SecurityRule[] = []

  for (const rule of SECURITY_RULES) {
    if (disabled.has(rule.id)) continue
    if (!ruleAppliesToTool(rule, toolName)) continue
    const values = rule.params
      .map((param) => asText(readArg(args, param)))
      .filter((value) => value.length > 0)
    if (values.length === 0) continue

    for (const value of values) {
      const hit = rule.patterns.some((pattern) => matchesPattern(pattern, value))
      if (!hit) continue
      const exempt = (rule.excludePatterns ?? []).some((pattern) => matchesPattern(pattern, value))
      if (exempt) continue
      matches.push(rule)
      break
    }
  }

  if (matches.length === 0) return undefined
  const critical = matches.find((rule) => rule.severity === 'CRITICAL')
  return critical ?? matches[0]
}

function severityLabel (severity: DigitalEmployeeSecuritySeverity): string {
  return severity === 'CRITICAL' ? '严重风险' : '高风险'
}

/**
 * Decide one call.
 * @param input - the tool, its arguments and the employee's guard configuration.
 * @returns `deny` for a forbidden tool, `ask` for a guarded one, and `allow` otherwise.
 */
export function evaluateToolCall (input: ToolCallEvaluationInput): ToolCallDecision {
  const security = input.security
  const toolPolicy = security.toolPolicies[input.toolName]

  if (toolPolicy === 'deny') {
    return {
      kind: 'deny',
      ruleId: 'TOOL_POLICY_DENY',
      reason: `工具 ${input.toolName} 被该数字员工的工具权限设为「不可使用」`,
    }
  }

  const rule = matchSecurityRule(input.toolName, input.args, security)
  if (rule) {
    const severity = severityLabel(rule.severity)
    return {
      kind: 'ask',
      ruleId: rule.id,
      severity: rule.severity,
      decidedBy: 'tool-guard',
      reason: `${severity} ${rule.title}（${rule.id}）：${rule.description}`,
      displayReason: `命中${severity}规则「${rule.title}」：${rule.description} 建议：${rule.remediation}`,
    }
  }

  const platform = input.platform ?? process.platform
  const candidates = collectPathCandidates(input.args, input.homeDir)

  if (security.fileGuard.enabled && security.fileGuard.protectedPaths.length > 0) {
    const protectedPaths = security.fileGuard.protectedPaths
    for (const candidate of candidates) {
      for (const protectedPath of protectedPaths) {
        const isDirectory = protectedPath.endsWith('/') || protectedPath.endsWith('\\')
        const target = protectedPath.replace(/[/\\]+$/, '')
        const hit = isDirectory
          ? isInside(candidate, target, platform)
          : normalizeForCompare(candidate, platform) === normalizeForCompare(target, platform)
        if (!hit) continue
        return {
          kind: 'ask',
          decidedBy: 'file-guard',
          reason: `访问受保护路径 ${protectedPath}：${candidate}`,
          displayReason: `即将访问受保护路径「${protectedPath}」，需要你确认后才能继续。`,
        }
      }
    }
    // A shell command quoting the path rather than passing it as an argument still touches it.
    const commandText = asText(readArg(input.args, 'command'))
    if (commandText) {
      for (const protectedPath of protectedPaths) {
        const target = protectedPath.replace(/\/+$/, '')
        if (target && commandText.replace(/\\/g, '/').includes(target)) {
          return {
            kind: 'ask',
            decidedBy: 'file-guard',
            reason: `命令涉及受保护路径 ${protectedPath}`,
            displayReason: `命令中出现受保护路径「${protectedPath}」，需要你确认后才能继续。`,
          }
        }
      }
    }
  }

  if (
    input.triggerType === 'im' &&
    security.fileGuard.imWorkspaceOnly
  ) {
    const imCandidates = collectPathCandidates(input.args, input.homeDir, 'declared')
    const roots = [input.cwd, input.tempDir].filter((root): root is string => Boolean(root && root.trim()))
    if (roots.length > 0) {
      for (const candidate of imCandidates) {
        const absolute = path.isAbsolute(expandPath(candidate, input.homeDir))
        if (!absolute) continue
        const allowed = roots.some((root) => isInside(candidate, root, platform))
        if (allowed) continue
        return {
          kind: 'ask',
          decidedBy: 'file-guard',
          reason: `IM 任务越界访问 ${candidate}`,
          displayReason: `IM 聊天任务只能访问当前工作目录与临时目录，本次要访问「${candidate}」，需要你确认。`,
        }
      }
    }
  }

  if (toolPolicy === 'ask') {
    return {
      kind: 'ask',
      decidedBy: 'tool-policy',
      reason: `工具 ${input.toolName} 被设为「每次询问」`,
      displayReason: `该数字员工的工具权限要求「${input.toolName}」每次调用都先问你。`,
    }
  }

  return { kind: 'allow' }
}

/**
 * Whether a tool counts as sensitive for the coarse approval policy, replacing the old keyword
 * scan with the rule table's own tool list.
 * @param toolName - the tool the model asked for.
 * @returns true when the tool reaches the shell, the filesystem or the network.
 */
export function isSensitiveToolName (toolName: string): boolean {
  const compactName = compact(toolName)
  if (!compactName) return false
  if (hasHint(compactName, SHELL_HINTS)) return true
  if (hasHint(compactName, WEB_HINTS)) return true
  const fileHints = ['write', 'edit', 'delete', 'remove', 'mkdir', 'rmdir', 'patch', 'move', 'copy', 'rename']
  return fileHints.some((hint) => compactName.includes(hint))
}

/** The reason text for one rule id, for hosts that only keep the id. */
export function describeRule (ruleId: string): string | undefined {
  const rule = findSecurityRule(ruleId)
  return rule ? `${rule.title}（${rule.severity}）` : undefined
}
