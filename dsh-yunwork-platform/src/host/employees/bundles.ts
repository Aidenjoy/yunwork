import { z } from 'zod'
import type {
  DigitalEmployeeProfile,
  DigitalEmployeeTeam,
  EmployeeMemoryEntry,
  YunworkEmployeeShareBundle,
  YunworkTeamShareBundle,
} from '../../shared.js'
import type { EmployeeMemoryStore } from './memory.js'
import type { DigitalEmployeeRegistry } from './registry.js'
import type { DigitalEmployeeTeamRegistry } from './teams.js'

const ApprovalPolicySchema = z.enum(['auto_approve', 'ask_high_risk', 'ask_all'])
const TriggerTypeSchema = z.enum(['manual', 'interval', 'cron', 'webhook', 'im'])
const MemoryCategorySchema = z.enum(['guideline', 'preference', 'fact', 'lesson'])

const EmployeeShareBundleSchema = z.object({
  schemaVersion: z.literal(1),
  kind: z.literal('yunwork-employee-bundle'),
  exportedAt: z.string().min(1),
  employee: z.object({
    name: z.string().min(1).max(120),
    roleTitle: z.string().min(1).max(120),
    responsibilities: z.string().max(16000),
    workflow: z.string().max(16000),
    redlines: z.string().max(16000),
    approvalPolicy: ApprovalPolicySchema,
    skillIds: z.array(z.string().max(120)),
    connectorIds: z.array(z.string().max(120)),
    triggers: z.array(
      z.object({
        type: TriggerTypeSchema,
        enabled: z.boolean(),
        label: z.string().max(120),
        promptTemplate: z.string().max(8000),
        intervalMinutes: z.number().int().positive().optional(),
        cronExpr: z.string().max(120).optional(),
      }),
    ),
  }),
  memories: z
    .array(
      z.object({
        title: z.string().min(1).max(120),
        category: MemoryCategorySchema,
        content: z.string().max(8000),
        enabled: z.boolean(),
      }),
    )
    .optional(),
})

const TeamShareBundleSchema = z.object({
  schemaVersion: z.literal(1),
  kind: z.literal('yunwork-team-bundle'),
  exportedAt: z.string().min(1),
  team: z.object({
    name: z.string().min(1).max(120),
    description: z.string().max(4000),
    mode: z.enum(['sequential', 'parallel']),
    steps: z
      .array(
        z.object({
          refKey: z.string().min(1).max(120),
          roleLabel: z.string().min(1).max(120),
          instructionTemplate: z.string().max(8000),
          requireHumanConfirm: z.boolean().optional(),
        }),
      )
      .min(1),
  }),
  members: z
    .array(
      z.object({
        refKey: z.string().min(1).max(120),
        name: z.string().min(1).max(120),
        roleTitle: z.string().min(1).max(120),
        responsibilities: z.string().max(16000),
        workflow: z.string().max(16000),
        redlines: z.string().max(16000),
        approvalPolicy: ApprovalPolicySchema,
        skillIds: z.array(z.string().max(120)),
        connectorIds: z.array(z.string().max(120)),
      }),
    )
    .min(1),
})

export function exportEmployeeBundle(
  employee: DigitalEmployeeProfile,
  memories?: readonly EmployeeMemoryEntry[],
): YunworkEmployeeShareBundle {
  const activeMemories = (memories ?? [])
    .filter((m) => m.enabled)
    .map((m) => ({
      title: m.title,
      category: m.category,
      content: m.content,
      enabled: true,
    }))

  return {
    schemaVersion: 1,
    kind: 'yunwork-employee-bundle',
    exportedAt: new Date().toISOString(),
    employee: {
      name: employee.name,
      roleTitle: employee.roleTitle,
      responsibilities: employee.responsibilities,
      workflow: employee.workflow,
      redlines: employee.redlines,
      approvalPolicy: employee.approvalPolicy,
      skillIds: [...employee.skillIds],
      connectorIds: [...employee.connectorIds],
      triggers: employee.triggers.map((t) => ({
        type: t.type,
        enabled: t.enabled,
        label: t.label,
        promptTemplate: t.promptTemplate,
        ...(t.intervalMinutes !== undefined ? { intervalMinutes: t.intervalMinutes } : {}),
        ...(t.cronExpr !== undefined ? { cronExpr: t.cronExpr } : {}),
      })),
    },
    ...(activeMemories.length > 0 ? { memories: activeMemories } : {}),
  }
}

/**
 * A share bundle comes from outside, so it can never switch the tool guard off.
 * @param policy - the policy the bundle asks for.
 * @returns the policy to store, with `auto_approve` clamped to `ask_high_risk`.
 */
function clampImportedApprovalPolicy(
  policy: DigitalEmployeeProfile['approvalPolicy'],
): DigitalEmployeeProfile['approvalPolicy'] {
  return policy === 'auto_approve' ? 'ask_high_risk' : policy
}

export async function importEmployeeBundle(
  rawBundle: unknown,
  employeeRegistry: DigitalEmployeeRegistry,
  memoryStore: EmployeeMemoryStore,
): Promise<{
  readonly employee: DigitalEmployeeProfile
  readonly createdWebhookTokens: Readonly<Record<string, string>>
  readonly importedMemoriesCount: number
}> {
  const bundle = EmployeeShareBundleSchema.parse(rawBundle)
  const saved = await employeeRegistry.save({
    name: bundle.employee.name,
    roleTitle: bundle.employee.roleTitle,
    responsibilities: bundle.employee.responsibilities,
    workflow: bundle.employee.workflow,
    redlines: bundle.employee.redlines,
    approvalPolicy: clampImportedApprovalPolicy(bundle.employee.approvalPolicy),
    skillIds: bundle.employee.skillIds,
    connectorIds: bundle.employee.connectorIds,
    triggers: bundle.employee.triggers.map((t) => ({
      type: t.type,
      enabled: t.enabled,
      label: t.label,
      promptTemplate: t.promptTemplate,
      ...(t.intervalMinutes !== undefined ? { intervalMinutes: t.intervalMinutes } : {}),
      ...(t.cronExpr !== undefined ? { cronExpr: t.cronExpr } : {}),
    })),
  })

  let importedMemoriesCount = 0
  try {
    for (const mem of bundle.memories ?? []) {
      await memoryStore.save(saved.employee.id, {
        title: mem.title,
        category: mem.category,
        content: mem.content,
        enabled: mem.enabled,
        reason: '从分享包导入',
      })
      importedMemoriesCount += 1
    }
  } catch (error) {
    // A half-imported bundle must not leave an employee behind that no bundle can complete.
    await employeeRegistry.delete(saved.employee.id).catch(() => {})
    throw error
  }

  return {
    employee: saved.employee,
    createdWebhookTokens: saved.generatedWebhookTokens,
    importedMemoriesCount,
  }
}

export async function exportTeamBundle(
  team: DigitalEmployeeTeam,
  employeeRegistry: DigitalEmployeeRegistry,
): Promise<YunworkTeamShareBundle> {
  const allEmployees = await employeeRegistry.list()
  const empById = new Map(allEmployees.map((e) => [e.id, e]))

  const refByEmpId = new Map<string, string>()
  const members: YunworkTeamShareBundle['members'][number][] = []
  let seq = 1

  const steps = team.steps.map((step) => {
    let refKey = refByEmpId.get(step.employeeId)
    if (!refKey) {
      refKey = `member_${seq++}`
      refByEmpId.set(step.employeeId, refKey)
      const emp = empById.get(step.employeeId)
      members.push({
        refKey,
        name: emp?.name ?? step.roleLabel,
        roleTitle: emp?.roleTitle ?? step.roleLabel,
        responsibilities: emp?.responsibilities ?? '',
        workflow: emp?.workflow ?? '',
        redlines: emp?.redlines ?? '',
        approvalPolicy: emp?.approvalPolicy ?? 'ask_high_risk',
        skillIds: emp ? [...emp.skillIds] : [],
        connectorIds: emp ? [...emp.connectorIds] : [],
      })
    }
    return {
      refKey,
      roleLabel: step.roleLabel,
      instructionTemplate: step.instructionTemplate,
      ...(step.requireHumanConfirm !== undefined
        ? { requireHumanConfirm: step.requireHumanConfirm }
        : {}),
    }
  })

  return {
    schemaVersion: 1,
    kind: 'yunwork-team-bundle',
    exportedAt: new Date().toISOString(),
    team: {
      name: team.name,
      description: team.description,
      mode: team.mode,
      steps,
    },
    members,
  }
}

export async function importTeamBundle(
  rawBundle: unknown,
  teamRegistry: DigitalEmployeeTeamRegistry,
  employeeRegistry: DigitalEmployeeRegistry,
): Promise<{
  readonly team: DigitalEmployeeTeam
  readonly createdEmployeesCount: number
}> {
  const bundle = TeamShareBundleSchema.parse(rawBundle)
  const existingEmployees = await employeeRegistry.list()
  const empIdByRef = new Map<string, string>()
  const createdEmployeeIds: string[] = []
  let createdEmployeesCount = 0

  try {
    for (const member of bundle.members) {
      const matched = existingEmployees.find(
        (e) =>
          e.name.toLowerCase() === member.name.toLowerCase() &&
          e.roleTitle.toLowerCase() === member.roleTitle.toLowerCase(),
      )
      if (matched) {
        empIdByRef.set(member.refKey, matched.id)
      } else {
        const created = await employeeRegistry.save({
          name: member.name,
          roleTitle: member.roleTitle,
          responsibilities: member.responsibilities,
          workflow: member.workflow,
          redlines: member.redlines,
          approvalPolicy: clampImportedApprovalPolicy(member.approvalPolicy),
          skillIds: member.skillIds,
          connectorIds: member.connectorIds,
        })
        empIdByRef.set(member.refKey, created.employee.id)
        createdEmployeeIds.push(created.employee.id)
        createdEmployeesCount += 1
      }
    }

    const team = await teamRegistry.save({
      name: bundle.team.name,
      description: bundle.team.description,
      mode: bundle.team.mode,
      steps: bundle.team.steps.map((s) => {
        const employeeId = empIdByRef.get(s.refKey)
        if (!employeeId) throw new Error(`分享包缺少成员引用：${s.refKey}`)
        return {
          employeeId,
          roleLabel: s.roleLabel,
          instructionTemplate: s.instructionTemplate,
          ...(s.requireHumanConfirm !== undefined
            ? { requireHumanConfirm: s.requireHumanConfirm }
            : {}),
        }
      }),
    })

    return { team, createdEmployeesCount }
  } catch (error) {
    // Members created for a team that could not be saved would be orphans; remove them before rethrowing.
    for (const id of createdEmployeeIds) {
      await employeeRegistry.delete(id).catch(() => {})
    }
    throw error
  }
}
