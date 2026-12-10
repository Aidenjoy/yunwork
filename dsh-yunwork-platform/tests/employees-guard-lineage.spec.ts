/**
 * Two runtime invariants that used to be bypassable.
 *
 * 1. The guard resolved a session by exact id, so a tool call made from a subagent session fell
 *    straight through to the Host — `deny` and the approval flow could be dodged by delegating.
 * 2. A pending question was only ever resolved by an explicit answer, so a turn that ended, was
 *    cancelled, timed out or aborted left the task hanging on a question nobody could answer.
 */
import { mkdtempSync, rmSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { DigitalEmployeeRuntime } from '../src/host/employees/runner.js'
import type { DigitalEmployeeSecurityConfig } from '../src/shared.js'

const tempDirs: string[] = []

function makeTempDir(): string {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'yunwork-guard-'))
  tempDirs.push(dir)
  return dir
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()
    if (dir) rmSync(dir, { recursive: true, force: true })
  }
})

const DENY_SECURITY: DigitalEmployeeSecurityConfig = {
  toolGuard: { enabled: true, disabledRuleIds: [] },
  fileGuard: { enabled: false, protectedPaths: [], imWorkspaceOnly: false },
  toolPolicies: { blocked_tool: 'deny' },
  localSecurityMode: false,
}

async function startRun(options: { readonly security?: DigitalEmployeeSecurityConfig } = {}): Promise<{
  readonly runtime: DigitalEmployeeRuntime
  readonly taskId: string
  readonly sessionId: string
}> {
  const runtime = new DigitalEmployeeRuntime({ profileDir: makeTempDir() })
  const { employee } = await runtime.registry.save({ name: '守卫员', roleTitle: '守卫' })
  if (options.security) {
    await runtime.registry.save({
      id: employee.id,
      name: employee.name,
      roleTitle: employee.roleTitle,
      security: options.security,
    })
  }
  runtime.setSessionController({
    create: async () => ({ sessionId: 'sess-parent' }),
    prompt: async () => ({ accepted: true }),
  })
  const task = await runtime.triggerTask({ employeeId: employee.id, prompt: '执行' })
  return { runtime, taskId: task.id, sessionId: 'sess-parent' }
}

const allowNext = async () => ({ kind: 'allow' as const })

describe('subagent session guard', () => {
  it('applies a deny rule to a subagent session bound by lineage', async () => {
    const { runtime, sessionId } = await startRun({ security: DENY_SECURITY })
    runtime.bindSubagentSession(sessionId, 'sess-child')

    const decision = await runtime.handlePreToolExecute(
      { name: 'blocked_tool', arguments: {}, agent: { id: 'sess-child' } },
      allowNext,
    )

    expect(decision).toEqual({ kind: 'deny', reason: expect.stringContaining('不可使用') })
    runtime.dispose()
  })

  it('applies a deny rule to a subagent the Host reports through session.header.parentSession', async () => {
    const { runtime, sessionId } = await startRun({ security: DENY_SECURITY })
    runtime.onAgentCreated({
      id: 'sess-child-2',
      ctx: { inject: () => ({ dispose: () => undefined }) },
      session: { header: { parentSession: sessionId } },
    } as never)

    const decision = await runtime.handlePreToolExecute(
      { name: 'blocked_tool', arguments: {}, agent: { id: 'sess-child-2' } },
      allowNext,
    )

    expect(decision.kind).toBe('deny')
    runtime.dispose()
  })

  it('follows a grandchild session up to the run', async () => {
    const { runtime, sessionId } = await startRun({ security: DENY_SECURITY })
    runtime.bindSubagentSession(sessionId, 'sess-child')
    runtime.bindSubagentSession('sess-child', 'sess-grandchild')

    const decision = await runtime.handlePreToolExecute(
      { name: 'blocked_tool', arguments: {}, agent: { id: 'sess-grandchild' } },
      allowNext,
    )

    expect(decision.kind).toBe('deny')
    expect(runtime.getActiveRun('sess-grandchild')?.taskId).toBeDefined()
    runtime.dispose()
  })

  it('keeps the approval waterfall deny for a subagent session', async () => {
    const { runtime, sessionId } = await startRun({ security: DENY_SECURITY })
    runtime.bindSubagentSession(sessionId, 'sess-child')

    const outcome = await runtime.handleApprovalRequest(
      { agent: { id: 'sess-child' }, toolName: 'blocked_tool' },
      async () => 'allowed-once',
    )

    expect(outcome).toBe('rejected')
    runtime.dispose()
  })

  it('still hands an unrelated session straight back to the Host', async () => {
    const { runtime } = await startRun({ security: DENY_SECURITY })

    const decision = await runtime.handlePreToolExecute(
      { name: 'blocked_tool', arguments: {}, agent: { id: 'sess-ordinary-chat' } },
      allowNext,
    )

    expect(decision).toEqual({ kind: 'allow' })
    runtime.dispose()
  })
})

describe('pending question teardown', () => {
  it('answers and clears the question when the turn ends', async () => {
    const { runtime, taskId, sessionId } = await startRun()

    const answered = runtime.handleUserQuestionRequest(
      { agent: { id: sessionId }, questions: [{ id: 'q1' }] },
      async () => ({ answers: [] }),
    )
    expect(runtime.getPendingQuestion(taskId)).toBeDefined()

    await runtime.onSessionEvent({ id: sessionId }, { type: 'turn/end', reason: { kind: 'completed' } })

    const answers = await answered
    expect(answers.answers[0]?.selected).toEqual([])
    expect(answers.answers[0]?.custom).toBeTruthy()
    expect(runtime.getPendingQuestion(taskId)).toBeUndefined()
    runtime.dispose()
  })

  it('answers and clears the question when the task is cancelled', async () => {
    const { runtime, taskId, sessionId } = await startRun()

    const answered = runtime.handleUserQuestionRequest(
      { agent: { id: sessionId }, questions: [{ id: 'q1' }] },
      async () => ({ answers: [] }),
    )
    await runtime.cancelTask(taskId, '用户取消')

    await expect(answered).resolves.toMatchObject({ answers: [{ id: 'q1', selected: [] }] })
    expect(runtime.getPendingQuestion(taskId)).toBeUndefined()
    runtime.dispose()
  })

  it('answers and clears the question when the request signal aborts', async () => {
    const { runtime, taskId, sessionId } = await startRun()
    const controller = new AbortController()

    const answered = runtime.handleUserQuestionRequest(
      { agent: { id: sessionId }, questions: [{ id: 'q1' }], signal: controller.signal },
      async () => ({ answers: [] }),
    )
    expect(runtime.getPendingQuestion(taskId)).toBeDefined()

    controller.abort()

    await expect(answered).resolves.toMatchObject({ answers: [{ id: 'q1', selected: [] }] })
    expect(runtime.getPendingQuestion(taskId)).toBeUndefined()
    runtime.dispose()
  })

  it('answers every outstanding question when the runtime is disposed', async () => {
    const { runtime, taskId, sessionId } = await startRun()

    const answered = runtime.handleUserQuestionRequest(
      { agent: { id: sessionId }, questions: [{ id: 'q1' }] },
      async () => ({ answers: [] }),
    )
    runtime.dispose()

    await expect(answered).resolves.toMatchObject({ answers: [{ id: 'q1', selected: [] }] })
    expect(runtime.getPendingQuestion(taskId)).toBeUndefined()
  })
})
