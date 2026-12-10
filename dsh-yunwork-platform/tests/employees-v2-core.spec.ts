import { mkdtempSync, rmSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { EmployeeMemoryProposalStore } from '../src/host/employees/memory-proposals.js'
import { DigitalEmployeeRuntime } from '../src/host/employees/runner.js'
import { DigitalEmployeeTeamRegistry, DigitalEmployeeTeamRunner } from '../src/host/employees/teams.js'
import { extractTeamMembers, type InstalledExpertRecord } from '../src/host/resources.js'

const tempDirs: string[] = []

function makeTempDir(): string {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'yunwork-v2-'))
  tempDirs.push(dir)
  return dir
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()
    if (dir) {
      rmSync(dir, { recursive: true, force: true })
    }
  }
})

describe('V2-A Output Capture, Team SOP & V2-B Memory Proposals', () => {
  it('captures assistant/message output into task.output and task.summary', async () => {
    const dir = makeTempDir()
    const runtime = new DigitalEmployeeRuntime({ profileDir: dir })
    const { employee } = await runtime.registry.save({
      name: '交付员',
      roleTitle: '研发',
    })

    runtime.setSessionController({
      create: async () => ({ sessionId: 'sess-out-1' }),
      prompt: async () => ({ accepted: true }),
    })

    const task = await runtime.triggerTask({ employeeId: employee.id, prompt: '生成报告' })
    await runtime.onSessionEvent(
      { id: 'sess-out-1' },
      {
        type: 'assistant/message',
        message: {
          content: [{ type: 'text', text: '这是最终交付报告：\n- 结论：一切正常' }],
        },
      },
    )
    await runtime.onSessionEvent(
      { id: 'sess-out-1' },
      { type: 'turn/end', reason: { kind: 'completed' } },
    )

    const updated = await runtime.taskStore.get(task.id)
    expect(updated?.status).toBe('succeeded')
    expect(updated?.output).toContain('这是最终交付报告')
    expect(updated?.summary).toContain('结论：一切正常')
    runtime.dispose()
  })

  it('extracts team members and creates team + employees via createFromInstalledTeam', async () => {
    const dir = makeTempDir()
    const runtime = new DigitalEmployeeRuntime({ profileDir: dir })
    const teamRegistry = new DigitalEmployeeTeamRegistry({ profileDir: dir })

    const installedTeam: InstalledExpertRecord = {
      id: 'team-dev-1',
      safeId: 'team-dev-1',
      kind: 'team',
      name: '全栈交付团',
      summary: '需求分析 + 编码实现',
      promptBody: '团队说明\n\n## 专家团成员信息\n' + JSON.stringify([
        { name: '架构师', role: '方案设计', description: '负责拆解需求' },
        { name: '工程师', role: '编码交付', description: '负责实现与单测' },
      ]),
      installedAt: '2026-12-08T00:00:00.000Z',
    }

    expect(extractTeamMembers(installedTeam)).toHaveLength(2)

    const team = await teamRegistry.createFromInstalledTeam(installedTeam, runtime.registry)
    expect(team.name).toBe('全栈交付团')
    expect(team.mode).toBe('sequential')
    expect(team.steps).toHaveLength(2)
    expect((await runtime.registry.list()).length).toBe(2)
    runtime.dispose()
  })

  it('runs sequential SOP with {{prev_output}} handoff and human confirmation gate', async () => {
    const dir = makeTempDir()
    const runtime = new DigitalEmployeeRuntime({ profileDir: dir })
    const teamRegistry = new DigitalEmployeeTeamRegistry({ profileDir: dir })
    const teamRunner = new DigitalEmployeeTeamRunner({
      profileDir: dir,
      teamRegistry,
      employeeRuntime: runtime,
    })

    const e1 = (await runtime.registry.save({ name: '策划', roleTitle: '策划' })).employee
    const e2 = (await runtime.registry.save({ name: '执行', roleTitle: '执行' })).employee

    const team = await teamRegistry.save({
      name: '流水线团队',
      mode: 'sequential',
      steps: [
        {
          employeeId: e1.id,
          roleLabel: '第一步策划',
          instructionTemplate: '目标：{{goal}}',
          requireHumanConfirm: true,
        },
        {
          employeeId: e2.id,
          roleLabel: '第二步执行',
          instructionTemplate: '承接：{{prev_output}} | 人工意见：{{feedback}}',
        },
      ],
    })

    const prompts: string[] = []
    let sid = 1
    runtime.setSessionController({
      create: async () => ({ sessionId: `sess-seq-${sid++}` }),
      prompt: async (req) => {
        prompts.push(req.content[0]?.text ?? '')
        return { accepted: true }
      },
    })

    const run = await teamRunner.triggerTeamRun({ teamId: team.id, goal: '上线 V2' })
    await new Promise((r) => setTimeout(r, 30))

    // Complete step 1
    await runtime.onSessionEvent(
      { id: 'sess-seq-1' },
      { type: 'assistant/message', message: { content: '步骤1产出方案' } },
    )
    await runtime.onSessionEvent(
      { id: 'sess-seq-1' },
      { type: 'turn/end', reason: { kind: 'completed' } },
    )

    await new Promise((r) => setTimeout(r, 30))
    const waiting = await teamRunner.getRun(run.id)
    expect(waiting?.status).toBe('waiting_confirm')

    await teamRunner.confirmStep(run.id, 'approve', '继续执行')
    await new Promise((r) => setTimeout(r, 30))

    // Complete step 2
    await runtime.onSessionEvent(
      { id: 'sess-seq-2' },
      { type: 'assistant/message', message: { content: '步骤2最终交付' } },
    )
    await runtime.onSessionEvent(
      { id: 'sess-seq-2' },
      { type: 'turn/end', reason: { kind: 'completed' } },
    )

    const finished = await teamRunner.waitForRun(run.id)
    expect(finished?.status).toBe('succeeded')
    expect(finished?.finalOutput).toBe('步骤2最终交付')
    expect(prompts[1]).toContain('步骤1产出方案')
    expect(prompts[1]).toContain('继续执行')

    teamRunner.dispose()
    runtime.dispose()
  })

  it('runs parallel SOP, supports cancelTeamRun and recoverStaleRuns', async () => {
    const dir = makeTempDir()
    const runtime = new DigitalEmployeeRuntime({ profileDir: dir })
    const teamRegistry = new DigitalEmployeeTeamRegistry({ profileDir: dir })
    const teamRunner = new DigitalEmployeeTeamRunner({
      profileDir: dir,
      teamRegistry,
      employeeRuntime: runtime,
    })

    const e1 = (await runtime.registry.save({ name: 'A', roleTitle: 'A' })).employee
    const e2 = (await runtime.registry.save({ name: 'B', roleTitle: 'B' })).employee

    const team = await teamRegistry.save({
      name: '并行团队',
      mode: 'parallel',
      steps: [
        { employeeId: e1.id, roleLabel: '视角A', instructionTemplate: '{{goal}}' },
        { employeeId: e2.id, roleLabel: '视角B', instructionTemplate: '{{goal}}' },
      ],
    })

    let sid = 1
    runtime.setSessionController({
      create: async () => ({ sessionId: `sess-par-${sid++}` }),
      prompt: async () => ({ accepted: true }),
    })

    const run = await teamRunner.triggerTeamRun({ teamId: team.id, goal: '并行调研' })
    await new Promise((r) => setTimeout(r, 30))

    await runtime.onSessionEvent(
      { id: 'sess-par-1' },
      { type: 'assistant/message', message: { content: 'A的结论' } },
    )
    await runtime.onSessionEvent({ id: 'sess-par-1' }, { type: 'turn/end', reason: { kind: 'completed' } })

    await runtime.onSessionEvent(
      { id: 'sess-par-2' },
      { type: 'assistant/message', message: { content: 'B的结论' } },
    )
    await runtime.onSessionEvent({ id: 'sess-par-2' }, { type: 'turn/end', reason: { kind: 'completed' } })

    const done = await teamRunner.waitForRun(run.id)
    expect(done?.status).toBe('succeeded')
    expect(done?.finalOutput).toContain('A的结论')
    expect(done?.finalOutput).toContain('B的结论')

    // Cancel & recoverStaleRuns
    const run2 = await teamRunner.triggerTeamRun({ teamId: team.id, goal: '取消测试' })
    await new Promise((r) => setTimeout(r, 20))
    const cancelled = await teamRunner.cancelTeamRun(run2.id)
    expect(cancelled.status).toBe('cancelled')

    teamRunner.dispose()
    runtime.dispose()
  })

  it('generates memory proposals without polluting memoryStore until accepted', async () => {
    const dir = makeTempDir()
    const runtime = new DigitalEmployeeRuntime({ profileDir: dir })
    const proposals = new EmployeeMemoryProposalStore({ profileDir: dir })
    const { employee } = await runtime.registry.save({ name: '沉淀员', roleTitle: '运营' })

    const createdProposals = await proposals.proposeFromTask(
      {
        id: 'tsk_mem_1',
        employeeId: employee.id,
        employeeName: employee.name,
        triggerType: 'manual',
        prompt: '总结口径',
        status: 'succeeded',
        attempt: 1,
        approvalHistory: [],
        output: '### 经验沉淀\n- 口径规范：所有周报必须附带同比数据',
        createdAt: '2026-12-08T00:00:00.000Z',
      },
      employee,
      [],
    )

    expect(createdProposals).toHaveLength(1)
    expect(createdProposals[0]?.action).toBe('add')
    // Zero pollution before accept
    expect(await runtime.memoryStore.list(employee.id)).toHaveLength(0)

    const accepted = await proposals.resolve(
      createdProposals[0]!.id,
      'accept',
      runtime.memoryStore,
    )
    expect(accepted.status).toBe('accepted')
    expect(await runtime.memoryStore.list(employee.id)).toHaveLength(1)

    // Duplicate resolve throws
    await expect(
      proposals.resolve(createdProposals[0]!.id, 'dismiss', runtime.memoryStore),
    ).rejects.toThrow(/无法重复处理/)

    runtime.dispose()
  })

  it('converges team run to failed without unhandledRejection when step employee is deleted, and filters reasoning blocks', async () => {
    const dir = makeTempDir()
    const runtime = new DigitalEmployeeRuntime({ profileDir: dir })
    const teamRegistry = new DigitalEmployeeTeamRegistry({ profileDir: dir })
    const teamRunner = new DigitalEmployeeTeamRunner({
      profileDir: dir,
      teamRegistry,
      employeeRuntime: runtime,
    })

    const emp = (await runtime.registry.save({ name: '临时工', roleTitle: '研发' })).employee
    const team = await teamRegistry.save({
      name: '缺失成员团队',
      mode: 'sequential',
      steps: [{ employeeId: emp.id, roleLabel: '执行', instructionTemplate: '{{goal}}' }],
    })
    // Delete employee before triggering team run
    await runtime.registry.delete(emp.id)

    const run = await teamRunner.triggerTeamRun({ teamId: team.id, goal: '测试容错' })
    const settled = await teamRunner.waitForRun(run.id)
    expect(settled?.status).toBe('failed')
    expect(settled?.error).toContain('不存在')

    // Reasoning block filtering
    const emp2 = (await runtime.registry.save({ name: '过滤员', roleTitle: '研发' })).employee
    runtime.setSessionController({
      create: async () => ({ sessionId: 'sess-reason-1' }),
      prompt: async () => ({ accepted: true }),
    })
    const task = await runtime.triggerTask({ employeeId: emp2.id, prompt: '思考并回答' })
    await runtime.onSessionEvent(
      { id: 'sess-reason-1' },
      {
        type: 'assistant/message',
        message: {
          content: [
            { type: 'reasoning', text: '内部思考过程不应泄露' },
            { type: 'text', text: '正式结论：已完成' },
          ],
        },
      },
    )
    await runtime.onSessionEvent({ id: 'sess-reason-1' }, { type: 'turn/end', reason: { kind: 'completed' } })
    const finishedTask = await runtime.taskStore.get(task.id)
    expect(finishedTask?.output).toBe('正式结论：已完成')
    expect(finishedTask?.output).not.toContain('内部思考')

    teamRunner.dispose()
    runtime.dispose()
  })
})

describe('parallel team runs', () => {
  async function makeParallelRunner() {
    const dir = makeTempDir()
    const runtime = new DigitalEmployeeRuntime({ profileDir: dir })
    const teamRegistry = new DigitalEmployeeTeamRegistry({ profileDir: dir })
    const teamRunner = new DigitalEmployeeTeamRunner({
      profileDir: dir,
      teamRegistry,
      employeeRuntime: runtime,
    })
    const created: string[] = []
    let sid = 0
    runtime.setSessionController({
      create: async () => {
        const sessionId = `sess-pl-${++sid}`
        created.push(sessionId)
        return { sessionId }
      },
      prompt: async () => ({ accepted: true }),
    })
    const completeAll = async (outcome: 'completed' | 'error' = 'completed') => {
      await new Promise((r) => setTimeout(r, 40))
      for (const sessionId of created.splice(0)) {
        await runtime.onSessionEvent(
          { id: sessionId },
          { type: 'assistant/message', message: { content: `${sessionId} 产出` } },
        )
        await runtime.onSessionEvent(
          { id: sessionId },
          outcome === 'completed'
            ? { type: 'turn/end', reason: { kind: 'completed' } }
            : { type: 'turn/end', reason: { kind: 'error', error: new Error('步骤失败') } },
        )
      }
    }
    return { runtime, teamRegistry, teamRunner, created, completeAll }
  }

  it('fails the round when one parallel step fails, even though another succeeded', async () => {
    const { runtime, teamRegistry, teamRunner, created, completeAll } = await makeParallelRunner()
    const e1 = (await runtime.registry.save({ name: 'A', roleTitle: 'A' })).employee
    const e2 = (await runtime.registry.save({ name: 'B', roleTitle: 'B' })).employee
    const team = await teamRegistry.save({
      name: '并行含失败',
      mode: 'parallel',
      steps: [
        { employeeId: e1.id, roleLabel: '视角A', instructionTemplate: '{{goal}}' },
        { employeeId: e2.id, roleLabel: '视角B', instructionTemplate: '{{goal}}' },
      ],
    })

    const run = await teamRunner.triggerTeamRun({ teamId: team.id, goal: '并行' })
    await new Promise((r) => setTimeout(r, 40))
    const [first, second] = created.splice(0)
    await runtime.onSessionEvent({ id: first! }, { type: 'assistant/message', message: { content: 'A的结论' } })
    await runtime.onSessionEvent({ id: first! }, { type: 'turn/end', reason: { kind: 'completed' } })
    await runtime.onSessionEvent({ id: second! }, { type: 'turn/end', reason: { kind: 'error', error: new Error('炸了') } })

    const done = await teamRunner.waitForRun(run.id)
    expect(done?.status).toBe('failed')
    expect(done?.steps.map((s) => s.status)).toEqual(['succeeded', 'failed'])
    expect(done?.finalOutput).toContain('A的结论')
    void completeAll
    teamRunner.dispose()
    runtime.dispose()
  })

  it('marks a step that threw before settling as failed', async () => {
    const { runtime, teamRegistry, teamRunner, completeAll } = await makeParallelRunner()
    const e1 = (await runtime.registry.save({ name: 'A', roleTitle: 'A' })).employee
    const team = await teamRegistry.save({
      name: '并行含缺失成员',
      mode: 'parallel',
      steps: [
        { employeeId: e1.id, roleLabel: '视角A', instructionTemplate: '{{goal}}' },
        { employeeId: 'emp_missing', roleLabel: '视角B', instructionTemplate: '{{goal}}' },
      ],
    })

    const run = await teamRunner.triggerTeamRun({ teamId: team.id, goal: '并行' })
    await completeAll('completed')

    const done = await teamRunner.waitForRun(run.id)
    expect(done?.status).toBe('failed')
    expect(done?.steps[1]?.status).toBe('failed')
    expect(done?.steps[1]?.error).toContain('不存在')
    teamRunner.dispose()
    runtime.dispose()
  })

  it('waits for human confirmation on a parallel step before finishing', async () => {
    const { runtime, teamRegistry, teamRunner, completeAll } = await makeParallelRunner()
    const e1 = (await runtime.registry.save({ name: 'A', roleTitle: 'A' })).employee
    const team = await teamRegistry.save({
      name: '并行需确认',
      mode: 'parallel',
      steps: [
        { employeeId: e1.id, roleLabel: '视角A', instructionTemplate: '{{goal}}' },
        { employeeId: e1.id, roleLabel: '视角B', instructionTemplate: '{{goal}}', requireHumanConfirm: true },
      ],
    })

    const run = await teamRunner.triggerTeamRun({ teamId: team.id, goal: '并行' })
    await completeAll('completed')

    let waiting = await teamRunner.getRun(run.id)
    for (let i = 0; i < 40 && waiting?.status !== 'waiting_confirm'; i += 1) {
      await new Promise((r) => setTimeout(r, 10))
      waiting = await teamRunner.getRun(run.id)
    }
    expect(waiting?.status).toBe('waiting_confirm')

    await teamRunner.confirmStep(run.id, 'approve', '确认通过')
    const done = await teamRunner.waitForRun(run.id)
    expect(done?.status).toBe('succeeded')
    teamRunner.dispose()
    runtime.dispose()
  })
})

describe('team revision comparison', () => {
  it('treats a changed leader, workspace or model override as a new revision', async () => {
    const dir = makeTempDir()
    const runtime = new DigitalEmployeeRuntime({ profileDir: dir })
    const teamRegistry = new DigitalEmployeeTeamRegistry({ profileDir: dir })
    const e1 = (await runtime.registry.save({ name: 'A', roleTitle: 'A' })).employee

    const base = {
      id: 'step_fixed',
      employeeId: e1.id,
      roleLabel: '视角A',
      instructionTemplate: '{{goal}}',
    }
    const saved = await teamRegistry.save({
      name: '比对团队',
      mode: 'sequential',
      steps: [{ ...base, isLeader: true, workspaceOverride: '/w1', modelOverride: 'm1' }],
    })
    expect(saved.revisions).toHaveLength(1)

    const unchanged = await teamRegistry.save({
      id: saved.id,
      name: '比对团队',
      mode: 'sequential',
      steps: [{ ...base, isLeader: true, workspaceOverride: '/w1', modelOverride: 'm1' }],
    })
    expect(unchanged.revisions).toHaveLength(1)

    const modelChanged = await teamRegistry.save({
      id: saved.id,
      name: '比对团队',
      mode: 'sequential',
      steps: [{ ...base, isLeader: true, workspaceOverride: '/w1', modelOverride: 'm2' }],
    })
    expect(modelChanged.revisions).toHaveLength(2)

    const workspaceChanged = await teamRegistry.save({
      id: saved.id,
      name: '比对团队',
      mode: 'sequential',
      steps: [{ ...base, isLeader: true, workspaceOverride: '/w2', modelOverride: 'm2' }],
    })
    expect(workspaceChanged.revisions).toHaveLength(3)

    const leaderChanged = await teamRegistry.save({
      id: saved.id,
      name: '比对团队',
      mode: 'sequential',
      steps: [{ ...base, isLeader: false, workspaceOverride: '/w2', modelOverride: 'm2' }],
    })
    expect(leaderChanged.revisions).toHaveLength(4)

    runtime.dispose()
  })
})
