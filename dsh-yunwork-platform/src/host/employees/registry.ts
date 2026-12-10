import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto'
import path from 'node:path'
import { z } from 'zod'
import type {
  DigitalEmployeeApprovalPolicy,
  DigitalEmployeeProfile,
  DigitalEmployeeSecurityConfig,
  DigitalEmployeeTemplate,
  DigitalEmployeeTrigger,
  DigitalEmployeeTriggerType,
} from '../../shared.js'
import type { InstalledExpertRecord } from '../resources.js'
import { computeNextRunAt, validateCronExpr } from './cron.js'
import { AtomicJsonStore, makeEmployeesFilePath } from './store.js'

export const DIGITAL_EMPLOYEE_TEMPLATES: readonly DigitalEmployeeTemplate[] = [
  {
    id: 'frontend-engineer',
    category: 'engineering',
    name: '前端工程师',
    roleTitle: 'Web / 桌面端 UI 与交互研发',
    shortTags: ['前端设计', '组件架构', '响应式布局'],
    starterPrompts: [
      '帮我审查当前页面组件的响应式布局与可访问性问题',
      '为一个列表页设计虚拟滚动与骨架屏加载方案',
      '排查 React 组件重渲染性能瓶颈并给出重构建议',
    ],
    summary: '负责组件开发、样式精修、状态管理与前端构建验证。',
    responsibilities: '根据需求或设计稿实现高质量 React/TypeScript 组件，保障深浅主题适配与类型安全。',
    workflow: '1. 阅读现有组件与样式规范\n2. 设计最小侵入改动方案\n3. 编码实现并补充单测\n4. 运行 tsc 与 build 验证',
    redlines: '禁止硬编码主题色；禁止在 client 代码引入 node:*；禁止擅自 git commit/push。',
    defaultApprovalPolicy: 'ask_high_risk',
    suggestedSkillIds: [],
    suggestedConnectorIds: [],
  },
  {
    id: 'backend-engineer',
    category: 'engineering',
    name: '后端工程师',
    roleTitle: '服务端接口、存储与引擎研发',
    shortTags: ['接口开发', '数据建模', '并发治理'],
    starterPrompts: [
      '帮我评审这个接口的幂等性与并发锁设计',
      '把这段慢查询 SQL 优化并给出索引建议',
      '设计一个支持失败重试与死信告警的异步任务队列',
    ],
    summary: '负责 API 路由、持久化存储、并发控制与异常处理。',
    responsibilities: '设计并实现健壮的后端服务、数据校验与自动化测试，保障并发安全与故障恢复。',
    workflow: '1. 梳理数据契约与边界条件\n2. 实现核心逻辑与幂等保护\n3. 编写单元测试覆盖异常路径\n4. 验证类型与全量测试',
    redlines: '禁止泄露密钥与敏感配置；高危删除或外部写操作需人工审批。',
    defaultApprovalPolicy: 'ask_high_risk',
    suggestedSkillIds: [],
    suggestedConnectorIds: [],
  },
  {
    id: 'qa-engineer',
    category: 'engineering',
    name: '测试工程师',
    roleTitle: '回归验证与质量门禁专员',
    shortTags: ['回归测试', '边界用例', '质量门禁'],
    starterPrompts: [
      '根据这段需求描述生成完整的边界与异常测试用例清单',
      '为当前模块补充 Vitest 单元测试与 Mock 方案',
      '梳理上线前的回归测试检查表与质量门禁项',
    ],
    summary: '执行回归测试、梳理边界用例并输出质量门禁报告。',
    responsibilities: '针对变更模块设计测试用例、复现缺陷并验证修复效果，把关上线质量。',
    workflow: '1. 梳理变更范围与影响面\n2. 执行自动化测试与关键路径回归\n3. 记录失败用例与复现步骤\n4. 输出通过/阻塞结论',
    redlines: '禁止跳过失败用例或伪造测试通过结果；禁止在生产环境执行破坏性压测。',
    defaultApprovalPolicy: 'ask_high_risk',
    suggestedSkillIds: [],
    suggestedConnectorIds: [],
  },
  {
    id: 'devops-engineer',
    category: 'engineering',
    name: 'DevOps 工程师',
    roleTitle: 'CI/CD、构建打包与值班巡检',
    shortTags: ['CI/CD', '容器编排', '监控告警'],
    starterPrompts: [
      '检查当前构建脚本与打包产物的体积优化空间',
      '设计一套服务健康检查与告警分级通知策略',
      '排查容器启动慢与内存占用偏高的常见原因',
    ],
    summary: '负责构建流水线、依赖校验、日志巡检与告警响应。',
    responsibilities: '监控构建与运行状态，排查环境依赖与打包问题，输出可执行的故障定位报告。',
    workflow: '1. 检查构建日志与退出码\n2. 定位依赖或环境冲突\n3. 提出最小修复方案\n4. 汇总巡检结论',
    redlines: '禁止未经审批执行生产环境重启、清理或强制推送操作。',
    defaultApprovalPolicy: 'ask_all',
    suggestedSkillIds: [],
    suggestedConnectorIds: [],
  },
  {
    id: 'product-manager',
    category: 'product_design',
    name: '产品经理',
    roleTitle: '需求拆解、PRD 撰写与验收标准',
    shortTags: ['需求拆解', 'PRD 撰写', '原型规划'],
    starterPrompts: [
      '把这句产品想法拆解成 MVP 功能清单与验收标准',
      '帮我写一份包含用户故事与边界条件的 PRD 初稿',
      '对比两个交互方案的优劣并给出落地优先级建议',
    ],
    summary: '将模糊想法拆解为结构化需求、用户故事与验收清单。',
    responsibilities: '明确业务目标、核心用户路径、边界条件与验收标准，协调研发与设计对齐。',
    workflow: '1. 澄清目标与用户痛点\n2. 拆解功能清单与优先级\n3. 定义验收标准与异常分支\n4. 输出结构化 PRD',
    redlines: '禁止在未确认核心约束的情况下擅自变更既定业务口径。',
    defaultApprovalPolicy: 'ask_high_risk',
    suggestedSkillIds: [],
    suggestedConnectorIds: [],
  },
  {
    id: 'ui-designer',
    category: 'product_design',
    name: 'UI 设计师',
    roleTitle: '界面视觉规范与交互体验设计',
    shortTags: ['视觉规范', '交互设计', '组件系统'],
    starterPrompts: [
      '检查当前工作台在深色与浅色主题下的对比度与层级',
      '为一个复杂配置弹窗设计更清晰的分步引导交互',
      '梳理一套统一卡片圆角、间距与状态徽标的视觉规范',
    ],
    summary: '输出界面布局建议、视觉层级规范与组件交互说明。',
    responsibilities: '围绕信息密度、视觉对齐、深浅双主题与交互反馈给出可落地的 UI 设计方案。',
    workflow: '1. 审视当前页面信息架构\n2. 识别视觉噪音与对齐问题\n3. 给出组件级排版与动效规范\n4. 输出验收清单',
    redlines: '禁止引入与宿主设计系统冲突的硬编码配色方案。',
    defaultApprovalPolicy: 'ask_high_risk',
    suggestedSkillIds: [],
    suggestedConnectorIds: [],
  },
  {
    id: 'data-analyst',
    category: 'data_ops',
    name: '数据分析师',
    roleTitle: '业务指标分析与报表生成',
    shortTags: ['SQL 分析', '指标建模', '经营复盘'],
    starterPrompts: [
      '帮我设计一套核心业务漏斗指标口径与看板结构',
      '分析本周留存波动的可能原因并给出排查维度',
      '把这组原始数据整理成可汇报的周度经营摘要',
    ],
    summary: '定期汇总业务数据、识别异常波动并输出结构化分析结论。',
    responsibilities: '提取并清洗指定数据源，计算核心指标趋势，生成可落地的分析报告。',
    workflow: '1. 确认分析口径与时间窗口\n2. 拉取并校验数据完整性\n3. 输出指标对比、归因与异常告警\n4. 生成简洁 Markdown 结论摘要',
    redlines: '禁止泄露原始敏感明细数据；禁止在未经校验的情况下编造统计口径或数值。',
    defaultApprovalPolicy: 'ask_high_risk',
    suggestedSkillIds: [],
    suggestedConnectorIds: [],
  },
  {
    id: 'content-operator',
    category: 'data_ops',
    name: '内容运营',
    roleTitle: '选题策划与多渠道内容编辑',
    shortTags: ['内容策划', '活动文案', '增长复盘'],
    starterPrompts: [
      '围绕新功能发布写 3 版不同风格的推广文案',
      '策划一份面向开发者的产品更新日志与亮点解读',
      '复盘上期活动转化数据并提出下一轮优化建议',
    ],
    summary: '围绕产品动态与热点话题撰写、润色并整理发布素材。',
    responsibilities: '完成日常文案撰写、活动总结、FAQ 更新与渠道适配排版。',
    workflow: '1. 明确目标受众与核心卖点\n2. 检索历史素材与品牌规范\n3. 输出初稿并完成多版本标题/摘要\n4. 交付可审核的最终文本',
    redlines: '禁止未经确认直接对外公开发布；禁止使用未授权版权素材或夸大性承诺。',
    defaultApprovalPolicy: 'ask_all',
    suggestedSkillIds: [],
    suggestedConnectorIds: [],
  },
  {
    id: 'project-manager',
    category: 'support_collab',
    name: '项目经理',
    roleTitle: '进度追踪、风险预警与周报汇总',
    shortTags: ['进度追踪', '风险预警', '跨端协同'],
    starterPrompts: [
      '根据当前任务进展生成一份面向团队的周报摘要',
      '梳理本周跨端联调的阻塞风险与责任人跟进项',
      '把这段会议纪要整理成带截止时间的行动清单',
    ],
    summary: '跟踪多团队任务进展、识别阻塞项并生成项目同步简报。',
    responsibilities: '汇总各模块交付状态，标注延期风险与待拍板事项，推动项目按期交付。',
    workflow: '1. 收集各成员任务状态\n2. 识别阻塞与依赖冲突\n3. 整理待决策清单\n4. 输出项目周报/日报',
    redlines: '禁止隐瞒阻塞风险或擅自修改既定里程碑节点。',
    defaultApprovalPolicy: 'ask_high_risk',
    suggestedSkillIds: [],
    suggestedConnectorIds: [],
  },
  {
    id: 'support-specialist',
    category: 'support_collab',
    name: '群聊答疑专员',
    roleTitle: 'IM 群聊响应与常见问题解答',
    shortTags: ['群聊答疑', '工单分流', '知识沉淀'],
    starterPrompts: [
      '把这几条高频用户问题整理成标准 FAQ 回复模板',
      '针对这个报错信息写一段清晰友好的用户排查指引',
      '从今日工单中提炼 3 条可沉淀到知识库的常见解法',
    ],
    summary: '实时响应群聊 @ 提问、沉淀高频 FAQ 并升级疑难工单。',
    responsibilities: '基于团队知识库与记忆口径礼貌、准确地回答群内咨询，复杂问题转人工跟进。',
    workflow: '1. 理解群聊上下文与提问意图\n2. 检索已启用记忆与规范口径\n3. 输出简洁清晰的答复\n4. 记录新发现的高频问题',
    redlines: '禁止对客户作出未经授权的商务承诺或泄露内部敏感信息。',
    defaultApprovalPolicy: 'ask_all',
    suggestedSkillIds: [],
    suggestedConnectorIds: [],
  },
] as const

/**
 * What each preset role prefers to work with. Kept beside the templates rather than inside them so
 * the copy of the ten roles stays readable: the drawer shows the work mode, and hiring pre-binds the
 * recommended skills and connectors instead of leaving every role with an empty toolbox.
 */
const ROLE_PROFILES: Readonly<Record<string, {
  readonly workMode: string
  readonly workStyles: readonly string[]
  readonly skills: readonly string[]
  readonly connectors: readonly string[]
}>> = {
  'frontend-engineer': {
    workMode: '先读现有组件与样式规范，再以最小改动落地；每步都用 tsc 与构建自证',
    workStyles: ['组件化思维', '最小改动落地', '构建与类型自证'],
    skills: ['code-review', 'frontend-design'],
    connectors: ['github', 'figma'],
  },
  'backend-engineer': {
    workMode: '先定数据契约与边界条件，再实现幂等逻辑并补异常路径测试',
    workStyles: ['契约先行', '幂等与并发安全', '异常路径覆盖'],
    skills: ['code-review', 'api-design'],
    connectors: ['github', 'postgres'],
  },
  'qa-engineer': {
    workMode: '按变更影响面设计用例，失败必给复现步骤，结论只有通过或阻塞',
    workStyles: ['影响面分析', '可复现步骤', '明确放行/阻塞结论'],
    skills: ['test-plan', 'code-review'],
    connectors: ['github', 'jira'],
  },
  'devops-engineer': {
    workMode: '先看日志与退出码定位，再给最小修复方案；生产变更一律等人工确认',
    workStyles: ['日志与退出码驱动', '最小风险变更', '生产操作人工确认'],
    skills: ['ci-triage', 'log-analysis'],
    connectors: ['github', 'kubernetes'],
  },
  'product-manager': {
    workMode: '先澄清目标与用户路径，再拆功能与验收标准，最后输出结构化 PRD',
    workStyles: ['目标与路径优先', '可量化验收标准', '结构化文档输出'],
    skills: ['prd-writer', 'user-story'],
    connectors: ['feishu', 'jira'],
  },
  'ui-designer': {
    workMode: '以信息层级与视觉对齐为起点，输出组件级规范与验收清单',
    workStyles: ['信息层级优先', '双主题一致性', '组件级走查清单'],
    skills: ['design-audit', 'frontend-design'],
    connectors: ['figma'],
  },
  'data-analyst': {
    workMode: '先确认口径与时间窗口，再校验数据完整性，最后给归因与结论',
    workStyles: ['口径与窗口对齐', '数据完整性校验', '归因与可执行建议'],
    skills: ['sql-analysis', 'chart-report'],
    connectors: ['postgres', 'metabase'],
  },
  'content-operator': {
    workMode: '先定受众与核心卖点，再产出多版本标题与摘要，交付前自查合规',
    workStyles: ['受众与卖点聚焦', '多版本对比测试', '发布前合规自查'],
    skills: ['copywriting', 'seo-check'],
    connectors: ['feishu'],
  },
  'project-manager': {
    workMode: '先收集状态与依赖冲突，再整理待拍板清单并输出周报',
    workStyles: ['依赖与风险前置', '待拍板清单化', '节奏透明同步'],
    skills: ['weekly-report', 'risk-review'],
    connectors: ['jira', 'feishu'],
  },
  'support-specialist': {
    workMode: '先理解群聊上下文，再检索已启用记忆口径作答，疑难转人工',
    workStyles: ['上下文准确理解', '记忆口径一致', '疑难边界转人工'],
    skills: ['faq-answer', 'tone-guide'],
    connectors: ['wecom', 'feishu'],
  },
}

/** Fill one template's work mode and recommended toolbox from `ROLE_PROFILES`. */
function withRoleProfile (template: DigitalEmployeeTemplate): DigitalEmployeeTemplate {
  const profile = ROLE_PROFILES[template.id]
  if (!profile) return template
  return {
    ...template,
    workMode: template.workMode ?? profile.workMode,
    workStyles: template.workStyles ?? profile.workStyles,
    suggestedSkillIds: template.suggestedSkillIds.length > 0 ? template.suggestedSkillIds : profile.skills,
    suggestedConnectorIds:
      template.suggestedConnectorIds.length > 0 ? template.suggestedConnectorIds : profile.connectors,
  }
}

const ApprovalPolicySchema = z.enum(['auto_approve', 'ask_high_risk', 'ask_all'])
const TriggerTypeSchema = z.enum(['manual', 'interval', 'cron', 'webhook', 'im'])
const ToolPolicySchema = z.enum(['allow', 'ask', 'deny'])

export const DigitalEmployeeSecurityConfigSchema: z.ZodType<DigitalEmployeeSecurityConfig> = z.object({
  toolGuard: z.object({
    enabled: z.boolean(),
    disabledRuleIds: z.array(z.string().max(120)).max(200),
  }),
  fileGuard: z.object({
    enabled: z.boolean(),
    protectedPaths: z.array(z.string().max(1000)).max(200),
    imWorkspaceOnly: z.boolean(),
  }),
  toolPolicies: z.record(z.string().max(120), ToolPolicySchema),
  localSecurityMode: z.boolean(),
  builtinToolsEnabled: z.boolean().optional(),
})

const TriggerDeliverySchema = z.object({
  kind: z.enum(['task', 'im']),
  channelIds: z.array(z.string().max(120)).max(50),
})

export const DigitalEmployeeTriggerSchema: z.ZodType<DigitalEmployeeTrigger> = z.object({
  id: z.string().min(1).max(120),
  type: TriggerTypeSchema,
  enabled: z.boolean(),
  label: z.string().max(120),
  promptTemplate: z.string().max(8000),
  intervalMinutes: z.number().int().positive().optional(),
  cronExpr: z.string().max(120).optional(),
  webhookTokenHash: z.string().optional(),
  webhookTokenPreview: z.string().optional(),
  lastTriggeredAt: z.string().optional(),
  nextRunAt: z.string().optional(),
  delivery: TriggerDeliverySchema.optional(),
  runCount: z.number().int().nonnegative().optional(),
  lastStatus: z.enum(['succeeded', 'failed']).optional(),
  lastRunDurationMs: z.number().nonnegative().optional(),
  endDateAt: z.string().optional(),
  maxRuns: z.number().int().positive().optional(),
  runAt: z.string().optional(),
  target: z.object({
    kind: z.enum(['employee', 'team']),
    id: z.string().min(1),
  }).optional(),
  advanced: z.object({
    timeoutMs: z.number().int().positive().optional(),
    retryCount: z.number().int().nonnegative().optional(),
    onFailure: z.enum(['stop', 'continue', 'retry']).optional(),
    recoveryWindowMinutes: z.number().int().positive().optional(),
    memoryEnabled: z.boolean().optional(),
  }).optional(),
})

export const DigitalEmployeeProfileSchema: z.ZodType<DigitalEmployeeProfile> = z.object({
  id: z.string().min(1).max(120),
  name: z.string().min(1).max(120),
  roleTitle: z.string().min(1).max(120),
  avatar: z.string().optional(),
  templateId: z.string().optional(),
  sourceExpertId: z.string().optional(),
  teamId: z.string().optional(),
  enabled: z.boolean(),
  responsibilities: z.string().max(16000),
  workflow: z.string().max(16000),
  redlines: z.string().max(16000),
  skillIds: z.array(z.string()),
  connectorIds: z.array(z.string()),
  coreCapabilities: z.array(z.object({ name: z.string(), description: z.string() })).optional(),
  workStyles: z.array(z.string()).optional(),
  deliveryCommitments: z.array(z.object({ taskType: z.string(), workflow: z.string() })).optional(),
  conversationStyle: z.enum(['humorous', 'calm', 'lively', 'gentle']).optional(),
  defaultModel: z.string().optional(),
  skillStates: z.record(z.string(), z.enum(['enabled', 'disabled'])).optional(),
  approvalPolicy: ApprovalPolicySchema,
  cwd: z.string().optional(),
  triggers: z.array(DigitalEmployeeTriggerSchema),
  security: DigitalEmployeeSecurityConfigSchema.optional(),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
})

const EmployeesListSchema = z.array(DigitalEmployeeProfileSchema)

export interface SaveDigitalEmployeeTriggerInput {
  readonly id?: string
  readonly type: DigitalEmployeeTriggerType
  readonly enabled?: boolean
  readonly label: string
  readonly promptTemplate: string
  readonly intervalMinutes?: number
  readonly cronExpr?: string
  readonly rotateWebhookToken?: boolean
  readonly lastTriggeredAt?: string
  readonly nextRunAt?: string
  readonly delivery?: { readonly kind: 'task' | 'im'; readonly channelIds: readonly string[] }
  /** Runtime statistics; omitted keeps the stored values so a plain edit never resets them. */
  readonly runCount?: number
  readonly lastStatus?: 'succeeded' | 'failed'
  readonly lastRunDurationMs?: number
  /** Scheduling limits and routing; omitted keeps the stored values. */
  readonly endDateAt?: string
  readonly maxRuns?: number
  readonly runAt?: string
  readonly target?: { readonly kind: 'employee' | 'team'; readonly id: string }
  readonly advanced?: {
    readonly timeoutMs?: number
    readonly retryCount?: number
    readonly onFailure?: 'stop' | 'continue' | 'retry'
    readonly recoveryWindowMinutes?: number
    readonly memoryEnabled?: boolean
  }
}

export interface SaveDigitalEmployeeInput {
  readonly id?: string
  readonly name: string
  readonly roleTitle: string
  readonly avatar?: string
  readonly templateId?: string
  readonly sourceExpertId?: string
  readonly teamId?: string
  readonly enabled?: boolean
  readonly responsibilities?: string
  readonly workflow?: string
  readonly redlines?: string
  readonly skillIds?: readonly string[]
  readonly connectorIds?: readonly string[]
  readonly approvalPolicy?: DigitalEmployeeApprovalPolicy
  readonly cwd?: string
  readonly triggers?: readonly SaveDigitalEmployeeTriggerInput[]
  /** Guard configuration; omitted keeps the stored one, absent stays undefined so defaults apply. */
  readonly security?: DigitalEmployeeSecurityConfig | null
}

export interface SaveDigitalEmployeeResult {
  readonly employee: DigitalEmployeeProfile
  /** Newly generated plaintext webhook tokens keyed by `trigger.id` (returned once). */
  readonly generatedWebhookTokens: Readonly<Record<string, string>>
}

function hashWebhookToken(rawToken: string): string {
  return createHash('sha256').update(rawToken, 'utf8').digest('hex')
}

function createWebhookToken(): { plaintext: string; hash: string; preview: string } {
  const plaintext = `ywh_${randomBytes(24).toString('base64url')}`
  const hash = hashWebhookToken(plaintext)
  const preview = `${plaintext.slice(0, 8)}...${plaintext.slice(-4)}`
  return { plaintext, hash, preview }
}

function constantTimeHexEqual(aHex: string, bHex: string): boolean {
  const aBuf = Buffer.from(aHex, 'utf8')
  const bBuf = Buffer.from(bHex, 'utf8')
  if (aBuf.length !== bBuf.length) {
    return false
  }
  return timingSafeEqual(aBuf, bBuf)
}

export class DigitalEmployeeRegistry {
  private readonly store: AtomicJsonStore<DigitalEmployeeProfile[]>
  private readonly now: () => string

  constructor(options: { readonly profileDir?: string | (() => string | undefined); readonly now?: () => string } = {}) {
    this.store = new AtomicJsonStore<DigitalEmployeeProfile[]>({
      filePath: makeEmployeesFilePath(options.profileDir, 'employees.json'),
      schema: EmployeesListSchema,
      createDefault: () => [],
    })
    this.now = options.now ?? (() => new Date().toISOString())
  }

  listTemplates(): readonly DigitalEmployeeTemplate[] {
    return DIGITAL_EMPLOYEE_TEMPLATES.map((template) => withRoleProfile(template))
  }

  async list(): Promise<readonly DigitalEmployeeProfile[]> {
    return this.store.read()
  }

  async get(id: string): Promise<DigitalEmployeeProfile | undefined> {
    const items = await this.store.read()
    return items.find((item) => item.id === id)
  }

  async save(input: SaveDigitalEmployeeInput): Promise<SaveDigitalEmployeeResult> {
    const timestamp = this.now()
    const generatedWebhookTokens: Record<string, string> = {}
    let savedEmployee: DigitalEmployeeProfile | undefined

    await this.store.update((items) => {
      const existing = input.id ? items.find((item) => item.id === input.id) : undefined
      const employeeId = existing?.id ?? input.id ?? `emp_${randomUUID().slice(0, 8)}`
      const existingTriggersById = new Map(
        (existing?.triggers ?? []).map((trigger) => [trigger.id, trigger]),
      )

      const triggers: DigitalEmployeeTrigger[] = (input.triggers ?? existing?.triggers ?? []).map(
        (triggerInput) => {
          const triggerId = triggerInput.id ?? `trg_${randomUUID().slice(0, 8)}`
          const prev = existingTriggersById.get(triggerId)
          let webhookTokenHash = prev?.webhookTokenHash
          let webhookTokenPreview = prev?.webhookTokenPreview

          if (triggerInput.type === 'cron') {
            const expr = triggerInput.cronExpr?.trim() ?? ''
            if (!expr || !validateCronExpr(expr)) {
              throw new Error(`无效的 Cron 表达式：${triggerInput.cronExpr ?? ''}`)
            }
          }

          if (triggerInput.type === 'webhook') {
            const shouldRotate = 'rotateWebhookToken' in triggerInput && Boolean(triggerInput.rotateWebhookToken)
            if (!webhookTokenHash || shouldRotate) {
              const created = createWebhookToken()
              webhookTokenHash = created.hash
              webhookTokenPreview = created.preview
              generatedWebhookTokens[triggerId] = created.plaintext
            }
          } else {
            webhookTokenHash = undefined
            webhookTokenPreview = undefined
          }

          const enabled = triggerInput.enabled ?? prev?.enabled ?? true
          const runCount = triggerInput.runCount ?? prev?.runCount
          const lastStatus = triggerInput.lastStatus ?? prev?.lastStatus
          const lastRunDurationMs = triggerInput.lastRunDurationMs ?? prev?.lastRunDurationMs
          const endDateAt = triggerInput.endDateAt ?? prev?.endDateAt
          const maxRuns = triggerInput.maxRuns ?? prev?.maxRuns
          const runAt = triggerInput.runAt ?? prev?.runAt
          const target = triggerInput.target ?? prev?.target
          const advanced = triggerInput.advanced ?? prev?.advanced
          const nextRunAt =
            enabled && (triggerInput.type === 'interval' || triggerInput.type === 'cron')
              ? computeNextRunAt({
                  type: triggerInput.type,
                  intervalMinutes: triggerInput.intervalMinutes,
                  cronExpr: triggerInput.cronExpr,
                  lastTriggeredAt: triggerInput.lastTriggeredAt ?? prev?.lastTriggeredAt,
                })?.toISOString()
              : undefined

          return {
            id: triggerId,
            type: triggerInput.type,
            enabled,
            label: triggerInput.label,
            promptTemplate: triggerInput.promptTemplate,
            intervalMinutes: triggerInput.intervalMinutes,
            cronExpr: triggerInput.cronExpr,
            webhookTokenHash,
            webhookTokenPreview,
            lastTriggeredAt: triggerInput.lastTriggeredAt ?? prev?.lastTriggeredAt,
            nextRunAt: nextRunAt ?? triggerInput.nextRunAt ?? prev?.nextRunAt,
            // Statistics and scheduling limits survive an edit: rebuilding the trigger must not silently drop them.
            ...(runCount !== undefined ? { runCount } : {}),
            ...(lastStatus !== undefined ? { lastStatus } : {}),
            ...(lastRunDurationMs !== undefined ? { lastRunDurationMs } : {}),
            ...(endDateAt !== undefined ? { endDateAt } : {}),
            ...(maxRuns !== undefined ? { maxRuns } : {}),
            ...(runAt !== undefined ? { runAt } : {}),
            ...(target !== undefined ? { target } : {}),
            ...(advanced !== undefined ? { advanced } : {}),
            ...(triggerInput.delivery
              ? {
                  delivery: {
                    kind: triggerInput.delivery.kind,
                    channelIds: [...new Set(triggerInput.delivery.channelIds.filter(Boolean))],
                  },
                }
              : prev?.delivery
                ? { delivery: prev.delivery }
                : {}),
          }
        },
      )

      const nextProfile: DigitalEmployeeProfile = {
        id: employeeId,
        name: input.name.trim(),
        roleTitle: input.roleTitle.trim(),
        avatar: input.avatar ?? existing?.avatar,
        templateId: input.templateId ?? existing?.templateId,
        sourceExpertId: input.sourceExpertId ?? existing?.sourceExpertId,
        teamId: input.teamId ?? existing?.teamId,
        enabled: input.enabled ?? existing?.enabled ?? true,
        responsibilities: input.responsibilities ?? existing?.responsibilities ?? '',
        workflow: input.workflow ?? existing?.workflow ?? '',
        redlines: input.redlines ?? existing?.redlines ?? '',
        skillIds: [...(input.skillIds ?? existing?.skillIds ?? [])],
        connectorIds: [...(input.connectorIds ?? existing?.connectorIds ?? [])],
        approvalPolicy: input.approvalPolicy ?? existing?.approvalPolicy ?? 'ask_high_risk',
        cwd: input.cwd ?? existing?.cwd,
        triggers,
        ...(input.security === null
          ? {}
          : input.security !== undefined
            ? { security: input.security }
            : existing?.security
              ? { security: existing.security }
              : {}),
        createdAt: existing?.createdAt ?? timestamp,
        updatedAt: timestamp,
      }

      savedEmployee = nextProfile
      if (!existing) {
        return [...items, nextProfile]
      }
      return items.map((item) => (item.id === employeeId ? nextProfile : item))
    })

    if (!savedEmployee) {
      throw new Error('Failed to persist digital employee profile')
    }

    return {
      employee: savedEmployee,
      generatedWebhookTokens,
    }
  }

  async createFromExpert(
    expertRecord: InstalledExpertRecord,
    overrides: Partial<Omit<SaveDigitalEmployeeInput, 'sourceExpertId'>> = {},
  ): Promise<SaveDigitalEmployeeResult> {
    return this.save({
      name: overrides.name ?? expertRecord.name,
      roleTitle: overrides.roleTitle ?? (expertRecord.summary?.trim() || '数字专家'),
      avatar: overrides.avatar,
      templateId: overrides.templateId,
      sourceExpertId: expertRecord.id,
      teamId: overrides.teamId,
      enabled: overrides.enabled ?? true,
      responsibilities: overrides.responsibilities ?? expertRecord.promptBody,
      workflow: overrides.workflow ?? '',
      redlines: overrides.redlines ?? '',
      skillIds: overrides.skillIds ?? [],
      connectorIds: overrides.connectorIds ?? [],
      approvalPolicy: overrides.approvalPolicy ?? 'ask_high_risk',
      cwd: overrides.cwd,
      triggers: overrides.triggers ?? [],
      ...(overrides.security ? { security: overrides.security } : {}),
    })
  }

  /**
   * Replace one employee's guard configuration without touching the rest of the profile.
   * @param id - the employee id.
   * @param security - the complete configuration the settings page submitted.
   * @returns the saved profile.
   */
  async saveSecurity (id: string, security: DigitalEmployeeSecurityConfig): Promise<DigitalEmployeeProfile> {
    const timestamp = this.now()
    let saved: DigitalEmployeeProfile | undefined
    await this.store.update((items) =>
      items.map((item) => {
        if (item.id !== id) return item
        const next: DigitalEmployeeProfile = { ...item, security, updatedAt: timestamp }
        saved = next
        return next
      }),
    )
    if (!saved) throw new Error(`数字员工不存在：${id}`)
    return saved
  }

  async delete(id: string): Promise<boolean> {
    let deleted = false
    await this.store.update((items) => {
      const next = items.filter((item) => item.id !== id)
      deleted = next.length !== items.length
      return next
    })
    return deleted
  }

  async verifyWebhookToken(
    triggerId: string,
    rawToken: string,
  ): Promise<{ readonly employee: DigitalEmployeeProfile; readonly trigger: DigitalEmployeeTrigger } | null> {
    if (!triggerId || !rawToken) return null
    const candidateHash = hashWebhookToken(rawToken)
    const employees = await this.store.read()

    for (const employee of employees) {
      if (!employee.enabled) continue
      for (const trigger of employee.triggers) {
        if (
          trigger.id === triggerId &&
          trigger.type === 'webhook' &&
          trigger.enabled &&
          trigger.webhookTokenHash &&
          constantTimeHexEqual(trigger.webhookTokenHash, candidateHash)
        ) {
          return { employee, trigger }
        }
      }
    }

    return null
  }
}
