import { randomUUID } from 'node:crypto'
import path from 'node:path'
import { z } from 'zod'
import type {
  DigitalEmployeeTaskRun,
  DigitalEmployeeTeam,
  DigitalEmployeeTeamMode,
  DigitalEmployeeTeamRun,
  DigitalEmployeeTeamStep,
  TeamRunStatus,
  TeamSopRevision,
  TeamStepRunRecord,
} from '../../shared.js'
import { extractTeamMembers, type InstalledExpertRecord } from '../resources.js'
import type { DigitalEmployeeRegistry } from './registry.js'
import type { DigitalEmployeeRuntime } from './runner.js'
import { AtomicJsonStore, makeEmployeesFilePath } from './store.js'

const TeamModeSchema = z.enum(['sequential', 'parallel'])
const TeamRunStatusSchema = z.enum([
  'queued',
  'running',
  'waiting_confirm',
  'succeeded',
  'failed',
  'cancelled',
])

export const DigitalEmployeeTeamStepSchema: z.ZodType<DigitalEmployeeTeamStep> = z.object({
  id: z.string().min(1).max(120),
  employeeId: z.string().min(1).max(120),
  roleLabel: z.string().min(1).max(120),
  instructionTemplate: z.string().max(8000),
  requireHumanConfirm: z.boolean().optional(),
  isLeader: z.boolean().optional(),
  workspaceOverride: z.string().max(1000).optional(),
  modelOverride: z.string().max(200).optional(),
})

export const TeamSopRevisionSchema: z.ZodType<TeamSopRevision> = z.object({
  revisionId: z.string().min(1),
  name: z.string().min(1).max(120),
  description: z.string().max(4000),
  mode: TeamModeSchema,
  steps: z.array(DigitalEmployeeTeamStepSchema).min(1),
  updatedAt: z.string().min(1),
  reason: z.string().optional(),
})

export const DigitalEmployeeTeamSchema: z.ZodType<DigitalEmployeeTeam> = z.object({
  id: z.string().min(1).max(120),
  name: z.string().min(1).max(120),
  description: z.string().max(4000),
  sourceTeamId: z.string().max(120).optional(),
  enabled: z.boolean(),
  mode: TeamModeSchema,
  steps: z.array(DigitalEmployeeTeamStepSchema).min(1),
  currentRevisionId: z.string().optional(),
  revisions: z.array(TeamSopRevisionSchema).optional(),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
})

const TeamsListSchema = z.array(DigitalEmployeeTeamSchema)

export const TeamStepRunRecordSchema: z.ZodType<TeamStepRunRecord> = z.object({
  stepId: z.string().min(1),
  employeeId: z.string().min(1),
  employeeName: z.string().min(1),
  roleLabel: z.string().min(1),
  taskId: z.string().optional(),
  status: TeamRunStatusSchema,
  output: z.string().optional(),
  error: z.string().optional(),
  startedAt: z.string().optional(),
  finishedAt: z.string().optional(),
})

export const DigitalEmployeeTeamRunSchema: z.ZodType<DigitalEmployeeTeamRun> = z.object({
  id: z.string().min(1),
  teamId: z.string().min(1),
  teamName: z.string().min(1),
  mode: TeamModeSchema,
  goal: z.string(),
  status: TeamRunStatusSchema,
  currentStepIndex: z.number().int().nonnegative(),
  steps: z.array(TeamStepRunRecordSchema),
  finalOutput: z.string().optional(),
  error: z.string().optional(),
  createdAt: z.string().min(1),
  startedAt: z.string().optional(),
  finishedAt: z.string().optional(),
})

const TeamRunsListSchema = z.array(DigitalEmployeeTeamRunSchema)

export interface SaveTeamStepInput {
  readonly id?: string
  readonly employeeId: string
  readonly roleLabel: string
  readonly instructionTemplate: string
  readonly requireHumanConfirm?: boolean
  readonly isLeader?: boolean
  readonly workspaceOverride?: string
  readonly modelOverride?: string
}

export interface SaveEmployeeTeamInput {
  readonly id?: string
  readonly name: string
  readonly description?: string
  readonly sourceTeamId?: string
  readonly enabled?: boolean
  readonly mode?: DigitalEmployeeTeamMode
  readonly steps: readonly SaveTeamStepInput[]
}

export class DigitalEmployeeTeamRegistry {
  private readonly store: AtomicJsonStore<DigitalEmployeeTeam[]>
  private readonly now: () => string

  constructor(options: { readonly profileDir?: string | (() => string | undefined); readonly now?: () => string } = {}) {
    this.store = new AtomicJsonStore<DigitalEmployeeTeam[]>({
      filePath: makeEmployeesFilePath(options.profileDir, 'teams.json'),
      schema: TeamsListSchema,
      createDefault: () => [],
    })
    this.now = options.now ?? (() => new Date().toISOString())
  }

  async list(): Promise<readonly DigitalEmployeeTeam[]> {
    return this.store.read()
  }

  async get(id: string): Promise<DigitalEmployeeTeam | undefined> {
    const items = await this.store.read()
    return items.find((item) => item.id === id)
  }

  async save(input: SaveEmployeeTeamInput): Promise<DigitalEmployeeTeam> {
    if (!input.name.trim()) {
      throw new Error('团队名称不能为空')
    }
    if (!input.steps || input.steps.length === 0) {
      throw new Error('团队至少需要 1 个协作步骤')
    }
    let seenLeader = false
    const normalizedSteps = input.steps.map((s) => {
      if (s.isLeader) {
        if (seenLeader) return { ...s, isLeader: false }
        seenLeader = true
      }
      return s
    })
    input = { ...input, steps: normalizedSteps }

    const timestamp = this.now()
    let saved: DigitalEmployeeTeam | undefined

    await this.store.update((items) => {
      const existing = input.id ? items.find((item) => item.id === input.id) : undefined
      const teamId = existing?.id ?? input.id ?? `team_${randomUUID().slice(0, 8)}`
      const steps: DigitalEmployeeTeamStep[] = input.steps.map((s) => ({
        id: s.id ?? `step_${randomUUID().slice(0, 8)}`,
        employeeId: s.employeeId,
        roleLabel: s.roleLabel.trim() || '成员',
        instructionTemplate: s.instructionTemplate,
        ...(s.requireHumanConfirm !== undefined ? { requireHumanConfirm: s.requireHumanConfirm } : {}),
        ...(s.isLeader !== undefined ? { isLeader: s.isLeader } : {}),
        ...(s.workspaceOverride !== undefined ? { workspaceOverride: s.workspaceOverride } : {}),
        ...(s.modelOverride !== undefined ? { modelOverride: s.modelOverride } : {}),
      }))

      const nextName = input.name.trim()
      const nextDescription = (input.description ?? existing?.description ?? '').trim()
      const nextMode = input.mode ?? existing?.mode ?? 'sequential'
      const nextEnabled = input.enabled ?? existing?.enabled ?? true

      const normalizeStepsForCompare = (list: readonly DigitalEmployeeTeamStep[]) =>
        list.map((s) => ({
          id: s.id,
          employeeId: s.employeeId,
          roleLabel: s.roleLabel,
          instructionTemplate: s.instructionTemplate,
          requireHumanConfirm: Boolean(s.requireHumanConfirm),
          isLeader: Boolean(s.isLeader),
          workspaceOverride: s.workspaceOverride ?? null,
          modelOverride: s.modelOverride ?? null,
        }))

      const contentUnchanged =
        existing !== undefined &&
        existing.name === nextName &&
        existing.description === nextDescription &&
        existing.mode === nextMode &&
        JSON.stringify(normalizeStepsForCompare(existing.steps)) ===
          JSON.stringify(normalizeStepsForCompare(steps))

      let currentRevisionId = existing?.currentRevisionId
      let nextRevisions = [...(existing?.revisions ?? [])]

      if (!contentUnchanged || nextRevisions.length === 0) {
        const revisionId = `trev_${randomUUID().slice(0, 8)}`
        const rev: TeamSopRevision = {
          revisionId,
          name: nextName,
          description: nextDescription,
          mode: nextMode,
          steps,
          updatedAt: timestamp,
        }
        nextRevisions = [...nextRevisions, rev].slice(-20)
        currentRevisionId = revisionId
      }

      const next: DigitalEmployeeTeam = {
        id: teamId,
        name: nextName,
        description: nextDescription,
        ...(input.sourceTeamId ?? existing?.sourceTeamId
          ? { sourceTeamId: input.sourceTeamId ?? existing?.sourceTeamId }
          : {}),
        enabled: nextEnabled,
        mode: nextMode,
        steps,
        ...(currentRevisionId ? { currentRevisionId } : {}),
        revisions: nextRevisions,
        createdAt: existing?.createdAt ?? timestamp,
        updatedAt: timestamp,
      }

      saved = next
      if (!existing) return [...items, next]
      return items.map((item) => (item.id === teamId ? next : item))
    })

    if (!saved) throw new Error('Failed to save digital employee team')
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

  async rollback(teamId: string, targetRevisionId: string): Promise<DigitalEmployeeTeam> {
    const timestamp = this.now()
    let rolledBack: DigitalEmployeeTeam | undefined

    await this.store.update((items) => {
      const existing = items.find((t) => t.id === teamId)
      if (!existing) throw new Error(`团队不存在：${teamId}`)
      const target = (existing.revisions ?? []).find((r) => r.revisionId === targetRevisionId)
      if (!target) throw new Error(`团队 SOP 版本不存在：${targetRevisionId}`)

      const revisionId = `trev_${randomUUID().slice(0, 8)}`
      const rev: TeamSopRevision = {
        revisionId,
        name: target.name,
        description: target.description,
        mode: target.mode,
        steps: target.steps,
        updatedAt: timestamp,
        reason: `回滚至版本 ${targetRevisionId}`,
      }

      const next: DigitalEmployeeTeam = {
        ...existing,
        name: target.name,
        description: target.description,
        mode: target.mode,
        steps: target.steps,
        currentRevisionId: revisionId,
        revisions: [...(existing.revisions ?? []), rev].slice(-20),
        updatedAt: timestamp,
      }
      rolledBack = next
      return items.map((t) => (t.id === teamId ? next : t))
    })

    if (!rolledBack) throw new Error('Failed to rollback team SOP')
    return rolledBack
  }

  async createFromInstalledTeam(
    teamRecord: InstalledExpertRecord,
    employeeRegistry: DigitalEmployeeRegistry,
  ): Promise<DigitalEmployeeTeam> {
    const members = extractTeamMembers(teamRecord)
    const existingEmployees = await employeeRegistry.list()
    const effectiveMembers =
      members.length > 0
        ? members
        : [{ name: teamRecord.name, role: '团队主理人', description: teamRecord.promptBody }]

    const steps: SaveTeamStepInput[] = []
    for (let i = 0; i < effectiveMembers.length; i += 1) {
      const member = effectiveMembers[i]!
      let matched = existingEmployees.find(
        (e) => e.name.toLowerCase() === member.name.toLowerCase(),
      )
      if (!matched) {
        const created = await employeeRegistry.save({
          name: member.name,
          roleTitle: member.role ?? '团队成员',
          responsibilities: member.description ?? teamRecord.promptBody,
          approvalPolicy: 'ask_high_risk',
        })
        matched = created.employee
      }
      steps.push({
        employeeId: matched.id,
        roleLabel: member.role ?? member.name,
        instructionTemplate:
          i === 0
            ? '团队目标：{{goal}}\n请完成你的职责部分并输出结构化结论。'
            : '团队目标：{{goal}}\n\n上一步产出：\n{{prev_output}}\n\n请基于以上信息继续完成你的职责部分。',
      })
    }

    return this.save({
      name: teamRecord.name,
      description: teamRecord.summary ?? `由专家团「${teamRecord.name}」一键组建`,
      sourceTeamId: teamRecord.id,
      mode: 'sequential',
      steps,
    })
  }
}

interface PendingConfirmEntry {
  readonly resolve: (result: { readonly decision: 'approve' | 'reject'; readonly feedback?: string }) => void
  settled: boolean
}

function interpolateInstruction(
  template: string,
  vars: { readonly goal: string; readonly prevOutput: string; readonly feedback: string },
): string {
  const base = template.trim() || '团队目标：{{goal}}'
  return base
    .replace(/\{\{goal\}\}/g, vars.goal)
    .replace(/\{\{prev_output\}\}/g, vars.prevOutput)
    .replace(/\{\{feedback\}\}/g, vars.feedback)
}

export class DigitalEmployeeTeamRunner {
  private readonly store: AtomicJsonStore<DigitalEmployeeTeamRun[]>
  private readonly teamRegistry: DigitalEmployeeTeamRegistry
  private readonly employeeRuntime: DigitalEmployeeRuntime
  private readonly maxRuns: number
  private readonly stepTimeoutMs: number
  private readonly now: () => string
  private readonly pendingConfirms = new Map<string, PendingConfirmEntry>()
  private readonly runPromises = new Map<string, Promise<DigitalEmployeeTeamRun>>()
  private readonly cancelledRunIds = new Set<string>()

  constructor(options: {
    readonly profileDir?: string | (() => string | undefined)
    readonly teamRegistry: DigitalEmployeeTeamRegistry
    readonly employeeRuntime: DigitalEmployeeRuntime
    readonly maxRuns?: number
    readonly stepTimeoutMs?: number
    readonly now?: () => string
  }) {
    this.store = new AtomicJsonStore<DigitalEmployeeTeamRun[]>({
      filePath: makeEmployeesFilePath(options.profileDir, 'team-runs.json'),
      schema: TeamRunsListSchema,
      createDefault: () => [],
    })
    this.teamRegistry = options.teamRegistry
    this.employeeRuntime = options.employeeRuntime
    this.maxRuns = Math.max(1, options.maxRuns ?? 200)
    this.stepTimeoutMs = Math.max(10, options.stepTimeoutMs ?? 16 * 60 * 1000)
    this.now = options.now ?? (() => new Date().toISOString())
  }

  async listRuns(filter?: { readonly teamId?: string; readonly limit?: number }): Promise<readonly DigitalEmployeeTeamRun[]> {
    const items = await this.store.read()
    let sorted = items.slice().sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    if (filter?.teamId) {
      sorted = sorted.filter((r) => r.teamId === filter.teamId)
    }
    if (filter?.limit && filter.limit > 0) {
      sorted = sorted.slice(0, filter.limit)
    }
    return sorted
  }

  async getRun(runId: string): Promise<DigitalEmployeeTeamRun | undefined> {
    const items = await this.store.read()
    return items.find((r) => r.id === runId)
  }

  async recoverStaleRuns(): Promise<number> {
    const timestamp = this.now()
    let recovered = 0
    await this.store.update((items) =>
      items.map((item) => {
        if (item.status === 'queued' || item.status === 'running' || item.status === 'waiting_confirm') {
          recovered += 1
          return {
            ...item,
            status: 'failed',
            error: '宿主重启导致团队协作中断',
            finishedAt: timestamp,
          }
        }
        return item
      }),
    )
    return recovered
  }

  private async updateRun(
    runId: string,
    updater: (cur: DigitalEmployeeTeamRun) => DigitalEmployeeTeamRun,
  ): Promise<DigitalEmployeeTeamRun | undefined> {
    let updated: DigitalEmployeeTeamRun | undefined
    await this.store.update((items) =>
      items.map((item) => {
        if (item.id !== runId) return item
        updated = updater(item)
        return updated
      }),
    )
    return updated
  }

  private waitForTaskSettlement(taskId: string): Promise<DigitalEmployeeTaskRun> {
    return new Promise<DigitalEmployeeTaskRun>((resolve, reject) => {
      let settled = false
      let timer: ReturnType<typeof setTimeout> | undefined
      const finish = (task: DigitalEmployeeTaskRun) => {
        if (settled) return
        settled = true
        if (timer !== undefined) clearTimeout(timer)
        unsub()
        resolve(task)
      }
      const unsub = this.employeeRuntime.subscribeTaskSettled((task) => {
        if (task.id === taskId) finish(task)
      })
      timer = setTimeout(() => {
        if (settled) return
        settled = true
        unsub()
        reject(new Error(`团队步骤等待任务 ${taskId} 超时`))
      }, this.stepTimeoutMs)
      if (typeof timer.unref === 'function') {
        timer.unref()
      }
      void this.employeeRuntime.taskStore.get(taskId).then((cur) => {
        if (
          cur &&
          (cur.status === 'succeeded' || cur.status === 'failed' || cur.status === 'cancelled')
        ) {
          finish(cur)
        }
      })
    })
  }

  async triggerTeamRun(input: { readonly teamId: string; readonly goal: string }): Promise<DigitalEmployeeTeamRun> {
    const team = await this.teamRegistry.get(input.teamId)
    if (!team) throw new Error(`团队不存在：${input.teamId}`)
    if (!team.enabled) throw new Error(`团队已停用：${team.name}`)

    const employees = await this.employeeRuntime.registry.list()
    const empById = new Map(employees.map((e) => [e.id, e]))
    const initialSteps: TeamStepRunRecord[] = team.steps.map((s) => ({
      stepId: s.id,
      employeeId: s.employeeId,
      employeeName: empById.get(s.employeeId)?.name ?? s.employeeId,
      roleLabel: s.roleLabel,
      status: 'queued',
    }))

    const run: DigitalEmployeeTeamRun = {
      id: `trun_${randomUUID().slice(0, 8)}`,
      teamId: team.id,
      teamName: team.name,
      mode: team.mode,
      goal: input.goal,
      status: 'running',
      currentStepIndex: 0,
      steps: initialSteps,
      createdAt: this.now(),
      startedAt: this.now(),
    }

    await this.store.update((items) => [run, ...items].slice(0, this.maxRuns))

    const execPromise = this.executeRun(run.id, team, input.goal)
      .catch(async (err) => {
        const message = err instanceof Error ? err.message : String(err)
        const failed = await this.updateRun(run.id, (cur) => ({
          ...cur,
          status: 'failed',
          error: message,
          finishedAt: this.now(),
        })).catch(() => undefined)
        return failed ?? { ...run, status: 'failed' as const, error: message, finishedAt: this.now() }
      })
      .finally(() => {
        this.runPromises.delete(run.id)
        this.cancelledRunIds.delete(run.id)
      })
    this.runPromises.set(run.id, execPromise)
    return run
  }

  async waitForRun(runId: string): Promise<DigitalEmployeeTeamRun | undefined> {
    const p = this.runPromises.get(runId)
    if (p) await p
    return this.getRun(runId)
  }

  private async executeRun(
    runId: string,
    team: DigitalEmployeeTeam,
    goal: string,
  ): Promise<DigitalEmployeeTeamRun> {
    try {
      if (team.mode === 'parallel') {
        return await this.executeParallel(runId, team, goal)
      }
      return await this.executeSequential(runId, team, goal)
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      const failed = await this.updateRun(runId, (cur) => ({
        ...cur,
        status: 'failed',
        error: message,
        finishedAt: this.now(),
      }))
      return failed ?? (await this.getRun(runId))!
    }
  }

  private async executeSequential(
    runId: string,
    team: DigitalEmployeeTeam,
    goal: string,
  ): Promise<DigitalEmployeeTeamRun> {
    let prevOutput = ''
    let feedback = ''

    for (let i = 0; i < team.steps.length; i += 1) {
      if (this.cancelledRunIds.has(runId)) {
        return (await this.getRun(runId))!
      }
      const step = team.steps[i]!
      const prompt = interpolateInstruction(step.instructionTemplate, { goal, prevOutput, feedback })

      await this.updateRun(runId, (cur) => ({
        ...cur,
        currentStepIndex: i,
        steps: cur.steps.map((s, idx) =>
          idx === i ? { ...s, status: 'running', startedAt: this.now() } : s,
        ),
      }))

      const task = await this.employeeRuntime.triggerTask({
        employeeId: step.employeeId,
        prompt,
        teamRunId: runId,
        teamStepId: step.id,
      })

      await this.updateRun(runId, (cur) => ({
        ...cur,
        steps: cur.steps.map((s, idx) => (idx === i ? { ...s, taskId: task.id } : s)),
      }))

      const settled = await this.waitForTaskSettlement(task.id)
      if (settled.status !== 'succeeded') {
        const finalStatus: TeamRunStatus = settled.status === 'cancelled' ? 'cancelled' : 'failed'
        const updated = await this.updateRun(runId, (cur) => ({
          ...cur,
          status: finalStatus,
          error: settled.error ?? `步骤 ${step.roleLabel} 未完成`,
          finishedAt: this.now(),
          steps: cur.steps.map((s, idx) =>
            idx === i
              ? { ...s, status: finalStatus, error: settled.error, finishedAt: this.now() }
              : s,
          ),
        }))
        return updated!
      }

      const stepOutput = settled.output ?? settled.summary ?? ''
      prevOutput = stepOutput
      await this.updateRun(runId, (cur) => ({
        ...cur,
        steps: cur.steps.map((s, idx) =>
          idx === i
            ? { ...s, status: 'succeeded', output: stepOutput, finishedAt: this.now() }
            : s,
        ),
      }))

      if (step.requireHumanConfirm) {
        await this.updateRun(runId, (cur) => ({ ...cur, status: 'waiting_confirm' }))
        const confirmResult = await new Promise<{ readonly decision: 'approve' | 'reject'; readonly feedback?: string }>(
          (resolve) => {
            this.pendingConfirms.set(runId, { resolve, settled: false })
          },
        )
        if (confirmResult.decision === 'reject' || this.cancelledRunIds.has(runId)) {
          const cancelled = await this.updateRun(runId, (cur) => ({
            ...cur,
            status: 'cancelled',
            error: confirmResult.feedback || '人工确认驳回，终止后续步骤',
            finishedAt: this.now(),
          }))
          return cancelled!
        }
        feedback = confirmResult.feedback ?? ''
        await this.updateRun(runId, (cur) => ({ ...cur, status: 'running' }))
      }
    }

    const done = await this.updateRun(runId, (cur) => ({
      ...cur,
      status: 'succeeded',
      finalOutput: prevOutput,
      finishedAt: this.now(),
    }))
    return done!
  }

  private async executeParallel(
    runId: string,
    team: DigitalEmployeeTeam,
    goal: string,
  ): Promise<DigitalEmployeeTeamRun> {
    await this.updateRun(runId, (cur) => ({
      ...cur,
      steps: cur.steps.map((s) => ({ ...s, status: 'running', startedAt: this.now() })),
    }))

    const results = await Promise.allSettled(
      team.steps.map(async (step, idx) => {
        const prompt = interpolateInstruction(step.instructionTemplate, {
          goal,
          prevOutput: '',
          feedback: '',
        })
        const task = await this.employeeRuntime.triggerTask({
          employeeId: step.employeeId,
          prompt,
          teamRunId: runId,
          teamStepId: step.id,
        })
        await this.updateRun(runId, (cur) => ({
          ...cur,
          steps: cur.steps.map((s, i) => (i === idx ? { ...s, taskId: task.id } : s)),
        }))
        const settled = await this.waitForTaskSettlement(task.id)
        return { idx, step, settled }
      }),
    )

    const outputs: string[] = []
    const stepsAwaitingConfirm: number[] = []
    let anyFailed = false

    for (let idx = 0; idx < results.length; idx += 1) {
      const result = results[idx]!
      const step = team.steps[idx]!

      if (result.status === 'rejected') {
        // A step that threw before it could settle must still be recorded, or the run would look healthy.
        anyFailed = true
        const message = result.reason instanceof Error ? result.reason.message : String(result.reason)
        await this.updateRun(runId, (cur) => ({
          ...cur,
          steps: cur.steps.map((s, i) =>
            i === idx ? { ...s, status: 'failed', error: message, finishedAt: this.now() } : s,
          ),
        }))
        continue
      }

      const { settled } = result.value
      const ok = settled.status === 'succeeded'
      if (!ok) anyFailed = true
      const out = settled.output ?? settled.summary ?? ''
      if (out) outputs.push(`### ${step.roleLabel}\n${out}`)
      await this.updateRun(runId, (cur) => ({
        ...cur,
        steps: cur.steps.map((s, i) =>
          i === idx
            ? {
                ...s,
                status: ok ? 'succeeded' : settled.status === 'cancelled' ? 'cancelled' : 'failed',
                ...(out ? { output: out } : {}),
                ...(settled.error ? { error: settled.error } : {}),
                finishedAt: this.now(),
              }
            : s,
        ),
      }))
      if (ok && step.requireHumanConfirm) stepsAwaitingConfirm.push(idx)
    }

    // Human confirmation is asked one step at a time, in step order, once every parallel step has settled.
    for (const idx of stepsAwaitingConfirm) {
      if (this.cancelledRunIds.has(runId)) break
      await this.updateRun(runId, (cur) => ({ ...cur, status: 'waiting_confirm' }))
      const confirmResult = await new Promise<{ readonly decision: 'approve' | 'reject'; readonly feedback?: string }>(
        (resolve) => {
          this.pendingConfirms.set(runId, { resolve, settled: false })
        },
      )
      if (confirmResult.decision === 'reject' || this.cancelledRunIds.has(runId)) {
        const cancelled = await this.updateRun(runId, (cur) => ({
          ...cur,
          status: 'cancelled',
          error: confirmResult.feedback || '人工确认驳回，终止本次运行',
          finishedAt: this.now(),
          steps: cur.steps.map((s, i) =>
            i === idx
              ? {
                  ...s,
                  status: 'cancelled',
                  error: confirmResult.feedback || '人工确认驳回',
                  finishedAt: this.now(),
                }
              : s,
          ),
        }))
        return cancelled!
      }
      await this.updateRun(runId, (cur) => ({ ...cur, status: 'running' }))
    }

    // One failed step fails the round: a partially delivered SOP is not a success.
    const finalStatus: TeamRunStatus = this.cancelledRunIds.has(runId)
      ? 'cancelled'
      : anyFailed
        ? 'failed'
        : 'succeeded'
    const done = await this.updateRun(runId, (cur) => ({
      ...cur,
      status: finalStatus,
      ...(finalStatus === 'failed' && !cur.error ? { error: '存在未完成的步骤，本次运行判为失败' } : {}),
      finalOutput: outputs.join('\n\n'),
      finishedAt: this.now(),
    }))
    return done!
  }

  async confirmStep(
    runId: string,
    decision: 'approve' | 'reject',
    feedback?: string,
  ): Promise<DigitalEmployeeTeamRun> {
    const run = await this.getRun(runId)
    if (!run) throw new Error(`团队运行不存在：${runId}`)
    if (run.status !== 'waiting_confirm') {
      throw new Error(`团队运行当前状态为 ${run.status}，无法确认`)
    }
    const pending = this.pendingConfirms.get(runId)
    if (!pending || pending.settled) {
      throw new Error(`未找到挂起的人工确认项：${runId}`)
    }
    pending.settled = true
    this.pendingConfirms.delete(runId)
    pending.resolve({ decision, feedback })
    return (await this.getRun(runId)) ?? run
  }

  async cancelTeamRun(runId: string): Promise<DigitalEmployeeTeamRun> {
    const run = await this.getRun(runId)
    if (!run) throw new Error(`团队运行不存在：${runId}`)
    if (run.status === 'succeeded' || run.status === 'failed' || run.status === 'cancelled') {
      return run
    }
    this.cancelledRunIds.add(runId)

    const pending = this.pendingConfirms.get(runId)
    if (pending && !pending.settled) {
      pending.settled = true
      this.pendingConfirms.delete(runId)
      pending.resolve({ decision: 'reject', feedback: '已取消' })
    }

    for (const step of run.steps) {
      if (step.taskId && (step.status === 'running' || step.status === 'queued')) {
        await this.employeeRuntime.cancelTask(step.taskId).catch(() => {})
      }
    }

    const updated = await this.updateRun(runId, (cur) => ({
      ...cur,
      status: 'cancelled',
      finishedAt: this.now(),
    }))
    return updated ?? run
  }

  dispose(): void {
    for (const [runId, pending] of this.pendingConfirms.entries()) {
      if (!pending.settled) {
        pending.settled = true
        pending.resolve({ decision: 'reject', feedback: '宿主关闭' })
      }
      this.pendingConfirms.delete(runId)
    }
  }
}
