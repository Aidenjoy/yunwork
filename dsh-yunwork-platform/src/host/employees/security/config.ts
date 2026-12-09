/**
 * Normalisation for a digital employee's guard configuration.
 *
 * Stored profiles predate this feature, so every read goes through here: a missing field takes
 * the documented default, and every list is de-duplicated and capped so the settings page can
 * render whatever it is handed without defensive checks of its own.
 */
import path from 'node:path'
import type {
  DigitalEmployeeApprovalPolicy,
  DigitalEmployeeSecurityConfig,
  DigitalEmployeeToolPolicy,
} from '../../../shared.js'
import { SECURITY_RULE_IDS } from './rules.js'

const MAX_POLICY_ENTRIES = 400
const MAX_PROTECTED_PATHS = 200

const TOOL_POLICY_VALUES: readonly DigitalEmployeeToolPolicy[] = ['allow', 'ask', 'deny']

/** One protected path, normalised so a directory keeps its trailing separator. */
export function normalizeProtectedPath(raw: string): string | undefined {
  const trimmed = raw.trim()
  if (!trimmed) return undefined
  const isDirectory = trimmed.endsWith('/') || trimmed.endsWith('\\')
  const trimmedForParse = isDirectory ? trimmed.slice(0, -1) : trimmed
  if (!trimmedForParse) return undefined
  const normalized = path.normalize(trimmedForParse).replace(/\\/g, '/')
  return isDirectory ? `${normalized.replace(/\/+$/, '')}/` : normalized
}

/**
 * The configuration in force for one employee.
 * @param stored - whatever the profile carries, possibly nothing.
 * @param approvalPolicy - decides whether the command guard starts armed.
 * @returns a complete configuration with no undefined fields.
 */
export function resolveSecurityConfig(
  stored: DigitalEmployeeSecurityConfig | undefined,
  approvalPolicy: DigitalEmployeeApprovalPolicy,
): DigitalEmployeeSecurityConfig {
  const defaults = defaultSecurityConfig(approvalPolicy)
  if (!stored) return defaults

  const disabled = Array.isArray(stored.toolGuard?.disabledRuleIds)
    ? stored.toolGuard.disabledRuleIds.filter((id) => SECURITY_RULE_IDS.includes(id))
    : []
  const protectedPaths = Array.isArray(stored.fileGuard?.protectedPaths)
    ? stored.fileGuard.protectedPaths
        .map((item) => normalizeProtectedPath(item))
        .filter((item): item is string => item !== undefined)
    : []

  const toolPolicies: Record<string, DigitalEmployeeToolPolicy> = {}
  for (const [tool, policy] of Object.entries(stored.toolPolicies ?? {})) {
    if (TOOL_POLICY_VALUES.includes(policy) && tool.trim()) toolPolicies[tool.trim()] = policy
    if (Object.keys(toolPolicies).length >= MAX_POLICY_ENTRIES) break
  }

  return {
    toolGuard: {
      enabled: typeof stored.toolGuard?.enabled === 'boolean' ? stored.toolGuard.enabled : defaults.toolGuard.enabled,
      disabledRuleIds: [...new Set(disabled)],
    },
    fileGuard: {
      enabled: typeof stored.fileGuard?.enabled === 'boolean' ? stored.fileGuard.enabled : defaults.fileGuard.enabled,
      protectedPaths: [...new Set(protectedPaths)].slice(0, MAX_PROTECTED_PATHS),
      imWorkspaceOnly:
        typeof stored.fileGuard?.imWorkspaceOnly === 'boolean'
          ? stored.fileGuard.imWorkspaceOnly
          : defaults.fileGuard.imWorkspaceOnly,
    },
    toolPolicies,
    localSecurityMode:
      typeof stored.localSecurityMode === 'boolean' ? stored.localSecurityMode : defaults.localSecurityMode,
  }
}

/** The documented defaults: the command guard follows the approval policy, the rest stays off. */
export function defaultSecurityConfig(
  approvalPolicy: DigitalEmployeeApprovalPolicy,
): DigitalEmployeeSecurityConfig {
  return {
    toolGuard: { enabled: approvalPolicy !== 'auto_approve', disabledRuleIds: [] },
    fileGuard: { enabled: false, protectedPaths: [], imWorkspaceOnly: true },
    toolPolicies: {},
    localSecurityMode: false,
  }
}
