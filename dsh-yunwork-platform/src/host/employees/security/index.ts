/**
 * The digital employee guard: a rule table, a pure evaluator, and the configuration normaliser.
 * Everything the runtime and the settings page need is re-exported here.
 */
export { SECURITY_CATEGORIES, SECURITY_RULES, SECURITY_RULE_IDS, SECURITY_SEVERITIES, findSecurityRule, listSecurityRuleViews, type SecurityRule } from './rules.js'
export { defaultSecurityConfig, normalizeProtectedPath, resolveSecurityConfig } from './config.js'
export {
  collectPathCandidates,
  describeRule,
  evaluateToolCall,
  isSensitiveToolName,
  matchSecurityRule,
  type ToolCallDecision,
  type ToolCallEvaluationInput,
} from './evaluator.js'
export { categorizeTool, SecurityCatalogService, type ToolsCatalogLike } from './catalog.js'
