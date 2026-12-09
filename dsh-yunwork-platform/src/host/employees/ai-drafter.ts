import { z } from 'zod'
import type {
  DigitalEmployeeProfile,
  EmployeeDraftResult,
  TeamSopDraftResult,
} from '../../shared.js'
import { validateCronExpr } from './cron.js'

export type LlmCompleteFn = (
  systemPrompt: string,
  userPrompt: string,
  signal: AbortSignal,
) => Promise<string>

const LlmEmployeeDraftSchema = z.object({
  name: z.string().min(1).max(60),
  roleTitle: z.string().min(1).max(80),
  responsibilities: z.string().min(1).max(4000),
  workflow: z.string().min(1).max(4000),
  redlines: z.string().min(1).max(4000),
  approvalPolicy: z.enum(['auto_approve', 'ask_high_risk', 'ask_all']),
  skillIds: z.array(z.string()).default([]),
  connectorIds: z.array(z.string()).default([]),
  suggestedTrigger: z
    .object({
      type: z.enum(['cron', 'interval', 'webhook']),
      label: z.string().min(1).max(80),
      cronExpr: z.string().max(60).optional(),
      intervalMinutes: z.number().int().positive().optional(),
      promptTemplate: z.string().max(2000),
    })
    .optional(),
})

const LlmTeamDraftSchema = z.object({
  name: z.string().min(1).max(80),
  description: z.string().max(1000).default(''),
  mode: z.enum(['sequential', 'parallel']),
  steps: z
    .array(
      z.object({
        roleLabel: z.string().min(1).max(80),
        employeeId: z.string().optional(),
        suggestedEmployeeName: z.string().min(1).max(80),
        instructionTemplate: z.string().min(1).max(4000),
        requireHumanConfirm: z.boolean().optional(),
      }),
    )
    .min(1)
    .max(8),
})

function extractJsonText(raw: string): string {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(raw)
  if (fenced?.[1]) return fenced[1].trim()
  const firstBrace = raw.indexOf('{')
  const lastBrace = raw.lastIndexOf('}')
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    return raw.slice(firstBrace, lastBrace + 1)
  }
  return raw.trim()
}

function validatePrompt(prompt: string): string {
  const trimmed = prompt.trim()
  if (!trimmed) throw new Error('描述不能为空')
  if (trimmed.length > 2000) throw new Error('描述长度不能超过 2000 字符')
  return trimmed
}

export class EmployeeAiDrafter {
  private llmComplete?: LlmCompleteFn
  private readonly timeoutMs: number

  constructor(options: { readonly llmComplete?: LlmCompleteFn; readonly timeoutMs?: number } = {}) {
    this.llmComplete = options.llmComplete
    this.timeoutMs = Math.max(500, options.timeoutMs ?? 15_000)
  }

  setLlmComplete(fn?: LlmCompleteFn): void {
    this.llmComplete = fn
  }

  private async callLlmWithTimeout(
    fn: LlmCompleteFn,
    systemPrompt: string,
    userPrompt: string,
  ): Promise<string> {
    let timer: ReturnType<typeof setTimeout> | undefined
    try {
      const signal = AbortSignal.timeout(this.timeoutMs)
      const timeoutPromise = new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => reject(new Error(`LLM 调用超时（${this.timeoutMs}ms）`)), this.timeoutMs)
      })
      return await Promise.race([fn(systemPrompt, userPrompt, signal), timeoutPromise])
    } finally {
      if (timer !== undefined) clearTimeout(timer)
    }
  }

  async draftEmployee(
    prompt: string,
    context: {
      readonly availableSkills: readonly { readonly id: string; readonly name: string }[]
      readonly availableConnectors: readonly { readonly id: string; readonly name: string }[]
    },
  ): Promise<EmployeeDraftResult> {
    const cleanPrompt = validatePrompt(prompt)
    const validSkillIds = new Set(context.availableSkills.map((s) => s.id))
    const validConnectorIds = new Set(context.availableConnectors.map((c) => c.id))

    if (this.llmComplete) {
      try {
        const sys = [
          '你是数字员工岗位设计助手。请严格输出一个 JSON 对象，不要包含多余解释。',
          `可用技能 ID: ${JSON.stringify(context.availableSkills)}`,
          `可用连接器 ID: ${JSON.stringify(context.availableConnectors)}`,
          '字段要求: name, roleTitle, responsibilities, workflow, redlines, approvalPolicy(auto_approve|ask_high_risk|ask_all), skillIds, connectorIds, 可选 suggestedTrigger。',
        ].join('\n')
        const raw = await this.callLlmWithTimeout(this.llmComplete, sys, cleanPrompt)
        const parsed = LlmEmployeeDraftSchema.parse(JSON.parse(extractJsonText(raw)))
        const validTrigger =
          parsed.suggestedTrigger &&
          (parsed.suggestedTrigger.type !== 'cron' ||
            validateCronExpr(parsed.suggestedTrigger.cronExpr ?? ''))
            ? parsed.suggestedTrigger
            : undefined
        return {
          draft: {
            ...parsed,
            suggestedTrigger: validTrigger,
            skillIds: parsed.skillIds.filter((id) => validSkillIds.has(id)),
            connectorIds: parsed.connectorIds.filter((id) => validConnectorIds.has(id)),
          },
          source: 'llm',
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err)
        return this.heuristicEmployeeDraft(cleanPrompt, context, `LLM 生成降级：${msg}`)
      }
    }

    return this.heuristicEmployeeDraft(cleanPrompt, context)
  }

  private heuristicEmployeeDraft(
    prompt: string,
    context: {
      readonly availableSkills: readonly { readonly id: string; readonly name: string }[]
      readonly availableConnectors: readonly { readonly id: string; readonly name: string }[]
    },
    warning?: string,
  ): EmployeeDraftResult {
    const lower = prompt.toLowerCase()
    const presets: Array<{
      readonly keys: readonly string[]
      readonly name: string
      readonly roleTitle: string
      readonly policy: 'auto_approve' | 'ask_high_risk' | 'ask_all'
      readonly responsibilities: string
      readonly workflow: string
      readonly redlines: string
      readonly cronExpr: string
    }> = [
      {
        keys: ['测试', 'qa', '质量', '回归'],
        name: '小测',
        roleTitle: '测试与质量专员',
        policy: 'ask_high_risk',
        responsibilities: `围绕「${prompt.slice(0, 60)}」执行回归测试、缺陷复现与质量门禁汇报。`,
        workflow: '1. 确认变更范围\n2. 运行自动化测试\n3. 记录失败用例与复现步骤\n4. 输出质量结论',
        redlines: '禁止跳过失败用例或伪造测试结果；禁止在生产环境执行破坏性压测。',
        cronExpr: '0 9 * * 1-5',
      },
      {
        keys: ['数据', '报表', '指标', '分析'],
        name: '小数',
        roleTitle: '数据分析师',
        policy: 'ask_high_risk',
        responsibilities: `围绕「${prompt.slice(0, 60)}」汇总核心指标、识别异常波动并输出分析报告。`,
        workflow: '1. 确认统计口径\n2. 拉取并清洗数据\n3. 输出趋势对比与异常归因\n4. 生成 Markdown 摘要',
        redlines: '禁止泄露原始敏感明细数据；禁止编造未校验的统计口径。',
        cronExpr: '0 8 * * 1-5',
      },
      {
        keys: ['运营', '文案', '内容', '周报', '公众号'],
        name: '小运',
        roleTitle: '内容运营专员',
        policy: 'ask_all',
        responsibilities: `围绕「${prompt.slice(0, 60)}」完成选题策划、文案撰写与多渠道排版。`,
        workflow: '1. 明确受众与核心卖点\n2. 检索历史素材\n3. 输出初稿与多版本标题\n4. 提交人工审核',
        redlines: '禁止未经人工确认直接对外公开发布；禁止使用未授权素材。',
        cronExpr: '0 10 * * 1,3,5',
      },
      {
        keys: ['客服', '工单', '答疑', '群'],
        name: '小服',
        roleTitle: '智能客服专员',
        policy: 'ask_all',
        responsibilities: `围绕「${prompt.slice(0, 60)}」响应客户咨询、整理常见问题并升级疑难工单。`,
        workflow: '1. 识别用户诉求\n2. 检索知识库口径\n3. 生成礼貌准确的回复草案\n4. 疑难问题转人工',
        redlines: '禁止对客户作出未经授权的退款或商务承诺。',
        cronExpr: '*/30 * * * *',
      },
    ]

    const matched = presets.find((p) => p.keys.some((k) => lower.includes(k))) ?? {
      keys: [],
      name: '小研',
      roleTitle: '研发工程师',
      policy: 'ask_high_risk' as const,
      responsibilities: `围绕「${prompt.slice(0, 80)}」完成需求拆解、代码实现、单测验证与交付汇报。`,
      workflow: '1. 阅读上下文与代码约定\n2. 制定最小可行方案\n3. 编码并补充单测\n4. 运行检查并汇报',
      redlines: '禁止擅自执行 git commit/push；禁止修改无关配置与生产密钥。',
      cronExpr: '0 9 * * 1-5',
    }

    const matchedSkills = context.availableSkills
      .filter((s) => lower.includes(s.name.toLowerCase()) || lower.includes(s.id.toLowerCase()))
      .map((s) => s.id)

    return {
      draft: {
        name: matched.name,
        roleTitle: matched.roleTitle,
        responsibilities: matched.responsibilities,
        workflow: matched.workflow,
        redlines: matched.redlines,
        approvalPolicy: matched.policy,
        skillIds: matchedSkills,
        connectorIds: [],
        suggestedTrigger: {
          type: 'cron',
          label: '定时执行',
          cronExpr: matched.cronExpr,
          promptTemplate: prompt,
        },
      },
      source: 'heuristic',
      ...(warning ? { warning } : {}),
    }
  }

  async draftTeamSop(
    prompt: string,
    context: {
      readonly existingEmployees: readonly DigitalEmployeeProfile[]
    },
  ): Promise<TeamSopDraftResult> {
    const cleanPrompt = validatePrompt(prompt)
    const empById = new Map(context.existingEmployees.map((e) => [e.id, e]))

    if (this.llmComplete) {
      try {
        const empSummary = context.existingEmployees.map((e) => ({
          id: e.id,
          name: e.name,
          roleTitle: e.roleTitle,
        }))
        const sys = [
          '你是数字员工团队 SOP 编排助手。请严格输出一个 JSON 对象。',
          `已有数字员工: ${JSON.stringify(empSummary)}`,
          '字段要求: name, description, mode(sequential|parallel), steps(roleLabel, employeeId?, suggestedEmployeeName, instructionTemplate 需含 {{goal}} 或 {{prev_output}}, requireHumanConfirm?)。',
        ].join('\n')
        const raw = await this.callLlmWithTimeout(this.llmComplete, sys, cleanPrompt)
        const parsed = LlmTeamDraftSchema.parse(JSON.parse(extractJsonText(raw)))
        return {
          draft: {
            ...parsed,
            steps: parsed.steps.map((s) => ({
              ...s,
              ...(s.employeeId && empById.has(s.employeeId) ? { employeeId: s.employeeId } : {}),
            })),
          },
          source: 'llm',
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err)
        return this.heuristicTeamDraft(cleanPrompt, context.existingEmployees, `LLM 生成降级：${msg}`)
      }
    }

    return this.heuristicTeamDraft(cleanPrompt, context.existingEmployees)
  }

  private heuristicTeamDraft(
    prompt: string,
    existingEmployees: readonly DigitalEmployeeProfile[],
    warning?: string,
  ): TeamSopDraftResult {
    const isParallel = /并行|同时|汇总|多视角/.test(prompt)
    const findEmp = (keywords: readonly string[]) =>
      existingEmployees.find((e) =>
        keywords.some(
          (k) => e.name.toLowerCase().includes(k) || e.roleTitle.toLowerCase().includes(k),
        ),
      )

    const planner = findEmp(['策划', '产品', '架构', '分析'])
    const executor = findEmp(['研发', '工程', '运营', '执行'])
    const reviewer = findEmp(['测试', '质量', '审核', 'qa'])

    const steps = isParallel
      ? [
          {
            roleLabel: '视角一：方案与数据',
            ...(planner ? { employeeId: planner.id } : {}),
            suggestedEmployeeName: planner?.name ?? '分析师',
            instructionTemplate: '团队目标：{{goal}}\n请从数据与可行性角度给出分析结论。',
          },
          {
            roleLabel: '视角二：执行与落地',
            ...(executor ? { employeeId: executor.id } : {}),
            suggestedEmployeeName: executor?.name ?? '执行专员',
            instructionTemplate: '团队目标：{{goal}}\n请从落地执行角度给出实施方案。',
          },
        ]
      : [
          {
            roleLabel: '需求拆解与方案',
            ...(planner ? { employeeId: planner.id } : {}),
            suggestedEmployeeName: planner?.name ?? '策划专家',
            instructionTemplate: '团队目标：{{goal}}\n请输出清晰的拆解方案与验收标准。',
            requireHumanConfirm: true,
          },
          {
            roleLabel: '执行与交付',
            ...(executor ? { employeeId: executor.id } : {}),
            suggestedEmployeeName: executor?.name ?? '研发工程师',
            instructionTemplate: '团队目标：{{goal}}\n\n方案参考：\n{{prev_output}}\n\n请完成核心交付。',
          },
          {
            roleLabel: '质量验收',
            ...(reviewer ? { employeeId: reviewer.id } : {}),
            suggestedEmployeeName: reviewer?.name ?? '质量专员',
            instructionTemplate: '团队目标：{{goal}}\n\n交付结果：\n{{prev_output}}\n\n请执行验收并输出最终结论。',
          },
        ]

    const cleanedTitle = prompt
      .replace(/^(请帮我|帮我|请|需要|想要|创建一个|做一个|搭建一个|建立一个)+/, '')
      .replace(/[。，、！？\s]+/g, '')
      .slice(0, 14)
    const shortName = !cleanedTitle
      ? '智能协作流程'
      : /(流程|团队|小组)$/.test(cleanedTitle)
        ? cleanedTitle
        : `${cleanedTitle}协作流程`

    return {
      draft: {
        name: shortName,
        description: `围绕「${prompt.slice(0, 120)}」生成的协作 SOP`,
        mode: isParallel ? 'parallel' : 'sequential',
        steps,
      },
      source: 'heuristic',
      ...(warning ? { warning } : {}),
    }
  }
}
