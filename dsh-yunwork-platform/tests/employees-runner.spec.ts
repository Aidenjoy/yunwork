import { EventEmitter } from 'node:events'
import { mkdtempSync, rmSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  DigitalEmployeeRuntime,
  handleEmployeeWebhookRequest,
  isHighRiskApprovalRequest,
  type EmployeeAgentsLookup,
  type SessionControllerLike,
} from '../src/host/employees/runner.js'
import { EmployeeTaskStore } from '../src/host/employees/tasks.js'
import { ensureEmployeeWorkspace } from '../src/host/employees/workspace.js'
import type { AgentLike } from '../src/host/resources.js'

const tempDirs: string[] = []

function makeTempDir(): string {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'yunwork-runner-'))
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

function createMockAgent(sessionId: string, capturedSections: { name: string; text: string }[]): AgentLike & { cancel: (cause?: unknown) => unknown } {
  return {
    id: sessionId,
    cancel: vi.fn((_cause?: unknown) => undefined),
    ctx: {
      inject(deps: readonly string[], fn: (scope: Record<string, unknown>) => void) {
        if (deps.includes('systemPrompt')) {
          fn({
            systemPrompt: {
              getSectionOrder: () => 10,
              section(def: { name: string; order: number; text: () => string }) {
                capturedSections.push({ name: def.name, text: def.text() })
                return () => undefined
              },
            },
          })
        }
        return () => undefined
      },
    },
  }
}

function createMockWebhookReqRes(options: {
  method: string
  url: string
  headers?: Record<string, string>
  body?: string
}) {
  const req = new EventEmitter() as IncomingMessage & EventEmitter
  req.method = options.method
  req.url = options.url
  req.headers = options.headers ?? {}

  let statusCode = 200
  let rawResponse = ''
  const responseHeaders: Record<string, string> = {}

  const res = {
    get statusCode() {
      return statusCode
    },
    set statusCode(code: number) {
      statusCode = code
    },
    setHeader(name: string, value: string) {
      responseHeaders[name.toLowerCase()] = value
    },
    end(chunk?: string) {
      if (chunk) rawResponse += chunk
    },
  } as unknown as ServerResponse

  const emitBody = () => {
    setTimeout(() => {
      if (options.body !== undefined) {
        req.emit('data', Buffer.from(options.body, 'utf8'))
      }
      req.emit('end')
    }, 10)
  }

  return {
    req,
    res,
    emitBody,
    getResult: () => ({
      statusCode,
      headers: responseHeaders,
      json: rawResponse ? (JSON.parse(rawResponse) as Record<string, unknown>) : undefined,
    }),
  }
}

describe('DigitalEmployeeRuntime', () => {
  it('runs manual trigger end-to-end and injects profile + enabled memories only', async () => {
    const dir = makeTempDir()
    const runtime = new DigitalEmployeeRuntime({ profileDir: dir })
    const capturedSections: { name: string; text: string }[] = []

    const { employee } = await runtime.registry.save({
      name: '研发小助手',
      roleTitle: '研发工程师',
      responsibilities: '编写高质量 TypeScript 代码',
      workflow: '先写测试再实现',
      redlines: '禁止提交密钥',
      approvalPolicy: 'ask_high_risk',
    })

    await runtime.memoryStore.save(employee.id, {
      title: '启用记忆',
      category: 'guideline',
      content: '使用 strict mode',
      enabled: true,
    })
    await runtime.memoryStore.save(employee.id, {
      title: '禁用记忆',
      category: 'preference',
      content: '不应被注入的内容',
      enabled: false,
    })

    let seq = 1
    const promptSpy = vi.fn(async (_req: unknown, signal: AbortSignal) => {
      expect(signal).toBeInstanceOf(AbortSignal)
      signal.throwIfAborted()
      return { accepted: true as const }
    })
    const sessionController: SessionControllerLike = {
      create: vi.fn(async () => ({ sessionId: `sess-${seq++}` })),
      prompt: promptSpy,
      cancel: vi.fn(async () => ({})),
    }
    const agent = createMockAgent('sess-1', capturedSections)
    const agents: EmployeeAgentsLookup = {
      get: (id) => (id === 'sess-1' ? agent : undefined),
    }

    runtime.setSessionController(sessionController)
    runtime.setAgents(agents)

    const runningTask = await runtime.triggerTask({
      employeeId: employee.id,
      prompt: '请检查 PR #42',
    })

    expect(runningTask.status).toBe('running')
    expect(runningTask.sessionId).toBe('sess-1')
    expect(capturedSections).toHaveLength(1)
    expect(capturedSections[0]?.text).toContain('编写高质量 TypeScript 代码')
    expect(capturedSections[0]?.text).toContain('使用 strict mode')
    expect(capturedSections[0]?.text).not.toContain('不应被注入的内容')

    await runtime.onSessionEvent(
      { id: 'sess-1' },
      { type: 'turn/end', reason: { kind: 'completed' }, text: '已完成 PR #42 检查' },
    )

    const finished = await runtime.taskStore.get(runningTask.id)
    expect(finished?.status).toBe('succeeded')
    expect(finished?.summary).toBe('已完成 PR #42 检查')
    runtime.dispose()
  })

  it('handles approval/request waterfall for auto_approve, ask_high_risk, and normal sessions', async () => {
    const dir = makeTempDir()
    const runtime = new DigitalEmployeeRuntime({ profileDir: dir })

    const autoEmp = (
      await runtime.registry.save({
        name: '全自动员工',
        roleTitle: '自动',
        approvalPolicy: 'auto_approve',
      })
    ).employee

    const askEmp = (
      await runtime.registry.save({
        name: '谨慎员工',
        roleTitle: '高危审批',
        approvalPolicy: 'ask_high_risk',
      })
    ).employee

    let nextSession = 1
    runtime.setSessionController({
      create: async () => ({ sessionId: `sess-${nextSession++}` }),
      prompt: async () => ({ accepted: true }),
    })

    const nextFallback = vi.fn(async () => 'unavailable' as const)
    const normalOutcome = await runtime.handleApprovalRequest(
      { agent: { id: 'normal-session' }, toolName: 'exec_shell' },
      nextFallback,
    )
    expect(normalOutcome).toBe('unavailable')
    expect(nextFallback).toHaveBeenCalledTimes(1)

    const tAuto = await runtime.triggerTask({ employeeId: autoEmp.id, prompt: 'run' })
    const autoOutcome = await runtime.handleApprovalRequest(
      { agent: { id: tAuto.sessionId! }, toolName: 'exec_shell', reason: 'run tests' },
      nextFallback,
    )
    expect(autoOutcome).toBe('allowed-once')
    const tAutoAfter = await runtime.taskStore.get(tAuto.id)
    expect(tAutoAfter?.approvalHistory).toHaveLength(1)

    const tAsk = await runtime.triggerTask({ employeeId: askEmp.id, prompt: 'deploy' })
    const approvalPromise = runtime.handleApprovalRequest(
      { agent: { id: tAsk.sessionId! }, toolName: 'exec_shell', reason: 'rm -rf dist' },
      nextFallback,
    )

    // Allow async store update to settle
    await new Promise((r) => setTimeout(r, 20))
    const waiting = await runtime.taskStore.get(tAsk.id)
    expect(waiting?.status).toBe('waiting_approval')
    expect(waiting?.pendingApproval?.toolName).toBe('exec_shell')

    await runtime.approveTask(tAsk.id, 'approved', '确认放行')
    expect(await approvalPromise).toBe('allowed-once')
    const resumed = await runtime.taskStore.get(tAsk.id)
    expect(resumed?.status).toBe('running')
    expect(resumed?.pendingApproval).toBeUndefined()
    expect(resumed?.approvalHistory).toHaveLength(1)

    runtime.dispose()
  })

  it('supports cancelTask, retryTask, and recoverStaleTasks', async () => {
    const dir = makeTempDir()
    const runtime = new DigitalEmployeeRuntime({ profileDir: dir })
    const { employee } = await runtime.registry.save({
      name: '任务员工',
      roleTitle: '测试',
      approvalPolicy: 'ask_all',
    })

    const cancelSpy = vi.fn(async () => ({}))
    let sid = 1
    runtime.setSessionController({
      create: async () => ({ sessionId: `sess-${sid++}` }),
      prompt: async () => ({ accepted: true }),
      cancel: cancelSpy,
    })

    const task1 = await runtime.triggerTask({ employeeId: employee.id, prompt: 'task one' })
    const cancelled = await runtime.cancelTask(task1.id)
    expect(cancelled.status).toBe('cancelled')
    expect(cancelSpy).toHaveBeenCalledWith({ sessionId: 'sess-1' })

    const retried = await runtime.retryTask(task1.id)
    expect(retried.retryOfTaskId).toBe(task1.id)
    expect(retried.attempt).toBe(2)
    expect(retried.status).toBe('running')
    runtime.dispose()

    // Simulate Host restart recovery
    const freshTaskStore = new EmployeeTaskStore({ profileDir: dir })
    const recoveredCount = await freshTaskStore.recoverStaleTasks()
    expect(recoveredCount).toBe(1)
    const recoveredTask = await freshTaskStore.get(retried.id)
    expect(recoveredTask?.status).toBe('failed')
    expect(recoveredTask?.error).toContain('宿主重启')
  })

  it('handles anonymous webhook requests with auth, method, and body size guards', async () => {
    const dir = makeTempDir()
    const runtime = new DigitalEmployeeRuntime({ profileDir: dir })
    runtime.setSessionController({
      create: async () => ({ sessionId: 'sess-wh-1' }),
      prompt: async () => ({ accepted: true }),
    })

    const created = await runtime.registry.save({
      name: 'Webhook 员工',
      roleTitle: '集成',
      triggers: [
        {
          id: 'trg-wh-1',
          type: 'webhook',
          enabled: true,
          label: 'Deploy Hook',
          promptTemplate: '处理事件：{{payload}}',
        },
      ],
    })
    const token = created.generatedWebhookTokens['trg-wh-1'] ?? ''

    // 405 on GET
    const getCase = createMockWebhookReqRes({
      method: 'GET',
      url: '/api/yunwork/webhooks/trg-wh-1',
    })
    await handleEmployeeWebhookRequest(runtime, getCase.req, getCase.res)
    expect(getCase.getResult().statusCode).toBe(405)

    // 401 on wrong token
    const badAuth = createMockWebhookReqRes({
      method: 'POST',
      url: '/api/yunwork/webhooks/trg-wh-1',
      headers: { authorization: 'Bearer wrong-token' },
    })
    await handleEmployeeWebhookRequest(runtime, badAuth.req, badAuth.res)
    expect(badAuth.getResult().statusCode).toBe(401)

    // 413 on oversized body (>256KB)
    const hugeCase = createMockWebhookReqRes({
      method: 'POST',
      url: '/api/yunwork/webhooks/trg-wh-1',
      headers: { 'x-yunwork-token': token },
      body: 'x'.repeat(256 * 1024 + 10),
    })
    hugeCase.emitBody()
    await handleEmployeeWebhookRequest(runtime, hugeCase.req, hugeCase.res)
    expect(hugeCase.getResult().statusCode).toBe(413)

    // 202 on valid request
    const okCase = createMockWebhookReqRes({
      method: 'POST',
      url: '/api/yunwork/webhooks/trg-wh-1',
      headers: { authorization: `Bearer ${token}` },
      body: JSON.stringify({ event: 'release', version: '2.1.3' }),
    })
    okCase.emitBody()
    await handleEmployeeWebhookRequest(runtime, okCase.req, okCase.res)
    const okResult = okCase.getResult()
    expect(okResult.statusCode).toBe(202)
    expect(okResult.json?.ok).toBe(true)
    expect(typeof okResult.json?.taskId).toBe('string')

    runtime.dispose()
  })

  it('queues concurrent approval requests without deadlock and rejects late approvals', async () => {
    const dir = makeTempDir()
    const runtime = new DigitalEmployeeRuntime({ profileDir: dir })
    const { employee } = await runtime.registry.save({
      name: '并发审批员工',
      roleTitle: '研发',
      approvalPolicy: 'ask_all',
    })

    runtime.setSessionController({
      create: async () => ({ sessionId: 'sess-conc-1' }),
      prompt: async () => ({ accepted: true }),
    })

    const task = await runtime.triggerTask({ employeeId: employee.id, prompt: 'parallel tools' })
    const p1 = runtime.handleApprovalRequest(
      { agent: { id: 'sess-conc-1' }, toolName: 'write_file', callId: 'call-1', reason: 'write a' },
      async () => 'unavailable',
    )
    const p2 = runtime.handleApprovalRequest(
      { agent: { id: 'sess-conc-1' }, toolName: 'exec_shell', callId: 'call-2', reason: 'run b' },
      async () => 'unavailable',
    )

    await new Promise((r) => setTimeout(r, 20))
    const waiting1 = await runtime.taskStore.get(task.id)
    expect(waiting1?.status).toBe('waiting_approval')
    expect(waiting1?.pendingApproval?.requestId).toBe('call-1')

    // Approve first -> still waiting_approval for call-2
    const afterFirst = await runtime.approveTask(task.id, 'approved', 'ok 1')
    expect(afterFirst.status).toBe('waiting_approval')
    expect(afterFirst.pendingApproval?.requestId).toBe('call-2')
    expect(await p1).toBe('allowed-once')

    // Approve second -> queue empty -> running
    const afterSecond = await runtime.approveTask(task.id, 'rejected', 'no 2')
    expect(afterSecond.status).toBe('running')
    expect(afterSecond.pendingApproval).toBeUndefined()
    expect(await p2).toBe('rejected')

    // Complete task, then late approval must be rejected
    await runtime.onSessionEvent(
      { id: 'sess-conc-1' },
      { type: 'turn/end', reason: { kind: 'completed' }, text: 'done' },
    )
    await expect(runtime.approveTask(task.id, 'approved')).rejects.toThrow(/无法执行审批/)
    const finalTask = await runtime.taskStore.get(task.id)
    expect(finalTask?.status).toBe('succeeded')
    runtime.dispose()
  })

  it('converges task to failed on agent/disposed, and rejects an unanswered approval', async () => {
    const dir = makeTempDir()
    const runtime = new DigitalEmployeeRuntime({
      profileDir: dir,
      approvalTimeoutMs: 40,
    })
    const { employee } = await runtime.registry.save({
      name: '超时与销毁测试',
      roleTitle: '测试',
      approvalPolicy: 'ask_all',
    })

    let sid = 1
    runtime.setSessionController({
      create: async () => ({ sessionId: `sess-td-${sid++}` }),
      prompt: async () => ({ accepted: true }),
    })

    // Case 1: agent/disposed
    const tDisposed = await runtime.triggerTask({ employeeId: employee.id, prompt: 'dispose me' })
    await runtime.onAgentDisposed('sess-td-1')
    const disposedAfter = await runtime.taskStore.get(tDisposed.id)
    expect(disposedAfter?.status).toBe('failed')
    expect(disposedAfter?.error).toContain('意外终止')

    // Case 2: an unanswered approval counts as a refusal, and the run keeps going
    const tTimeout = await runtime.triggerTask({ employeeId: employee.id, prompt: 'timeout me' })
    const pTimeout = runtime.handleApprovalRequest(
      { agent: { id: 'sess-td-2' }, toolName: 'exec_shell' },
      async () => 'unavailable',
    )
    expect(await pTimeout).toBe('rejected')
    await new Promise((r) => setTimeout(r, 20))
    const timeoutAfter = await runtime.taskStore.get(tTimeout.id)
    expect(timeoutAfter?.status).toBe('running')
    expect(timeoutAfter?.pendingApproval).toBeUndefined()
    const timeoutRecord = timeoutAfter?.approvalHistory.at(-1)
    expect(timeoutRecord?.decision).toBe('rejected')
    expect(timeoutRecord?.timedOut).toBe(true)
    expect(timeoutRecord?.feedback).toContain('超时')

    runtime.dispose()
  })

  it('registers bound skills via resolveSkillById and uses word-boundary high-risk matching', async () => {
    const dir = makeTempDir()
    const registeredSkills: Array<{ name: string; description?: string; content: string }> = []
    const runtime = new DigitalEmployeeRuntime({
      profileDir: dir,
      resolveSkillById: (id) =>
        id === 'code-review'
          ? { name: 'code-review', description: '代码审查', content: '# Code Review Skill' }
          : undefined,
    })

    const { employee } = await runtime.registry.save({
      name: '技能员工',
      roleTitle: '研发',
      skillIds: ['code-review', 'missing-skill'],
    })

    runtime.setSessionController({
      create: async () => ({ sessionId: 'sess-skill-1' }),
      prompt: async () => ({ accepted: true }),
    })
    runtime.setAgents({
      get: (id) =>
        id === 'sess-skill-1'
          ? {
              id: 'sess-skill-1',
              ctx: {
                inject(deps: readonly string[], fn: (scope: Record<string, unknown>) => void) {
                  if (deps.includes('skills')) {
                    fn({
                      skills: {
                        register(def: { name: string; description?: string; content: string }) {
                          registeredSkills.push(def)
                        },
                      },
                    })
                  }
                  return () => undefined
                },
              },
            }
          : undefined,
    })

    await runtime.triggerTask({ employeeId: employee.id, prompt: 'review' })
    expect(registeredSkills).toEqual([
      { name: 'code-review', description: '代码审查', content: '# Code Review Skill' },
    ])

    expect(isHighRiskApprovalRequest({ toolName: 'confirm_dialog' })).toBe(false)
    expect(isHighRiskApprovalRequest({ toolName: 'format_text' })).toBe(false)
    expect(isHighRiskApprovalRequest({ toolName: 'shell_exec' })).toBe(true)
    expect(isHighRiskApprovalRequest({ toolName: 'delete_file' })).toBe(true)

    runtime.dispose()
  })

  it('extracts real LlmFailure and agent/error details instead of generic failure message', async () => {
    const dir = makeTempDir()
    const runtime = new DigitalEmployeeRuntime({ profileDir: dir })
    const { employee } = await runtime.registry.save({ name: '错误详情员', roleTitle: '研发' })

    let sid = 1
    runtime.setSessionController({
      create: async () => ({ sessionId: `sess-err-${sid++}` }),
      prompt: async () => ({ accepted: true }),
    })

    // Case 1: LlmFailure plain object in turn/end reason.error
    const t1 = await runtime.triggerTask({ employeeId: employee.id, prompt: 'p1' })
    await runtime.onSessionEvent(
      { id: 'sess-err-1' },
      {
        type: 'turn/end',
        reason: {
          kind: 'error',
          error: { code: 'LLM_RATE_LIMIT', message: 'API quota exceeded' },
        },
      },
    )
    const r1 = await runtime.taskStore.get(t1.id)
    expect(r1?.status).toBe('failed')
    expect(r1?.error).toBe('LLM_RATE_LIMIT: API quota exceeded')

    // Case 2: agent/error cached before turn/end
    const t2 = await runtime.triggerTask({ employeeId: employee.id, prompt: 'p2' })
    runtime.onAgentError('sess-err-2', new Error('model not configured'))
    await runtime.onSessionEvent(
      { id: 'sess-err-2' },
      { type: 'turn/end', reason: { kind: 'error' } },
    )
    const r2 = await runtime.taskStore.get(t2.id)
    expect(r2?.status).toBe('failed')
    expect(r2?.error).toBe('model not configured')

    runtime.dispose()
  })

  it('unpacks nested host SessionEvent { type, seq, time, data }, handles user-questions/request, enforces taskTimeoutMs, and defaults cwd to homedir', async () => {
    const dir = makeTempDir()
    const runtime = new DigitalEmployeeRuntime({
      profileDir: dir,
      taskTimeoutMs: 40,
    })
    const { employee } = await runtime.registry.save({
      name: '全链路员',
      roleTitle: '研发',
    })

    const createSpy = vi.fn(async (_req: { cwd?: string }) => ({ sessionId: 'sess-nested-1' }))
    let sid = 0
    runtime.setSessionController({
      create: async (req) => {
        sid += 1
        if (sid === 1) return createSpy(req)
        return { sessionId: `sess-nested-${sid}` }
      },
      prompt: async () => ({ accepted: true }),
    })

    const t1 = await runtime.triggerTask({ employeeId: employee.id, prompt: 'run nested' })
    // No Workspace configured, so the session keeps the plain `{ cwd }` shape.
    expect(createSpy).toHaveBeenCalledWith({ cwd: os.homedir() })

    // Nested host event format: { type, seq, time, data }
    await runtime.onSessionEvent(
      { id: 'sess-nested-1' },
      {
        type: 'assistant/message',
        seq: 1,
        time: Date.now(),
        data: {
          message: {
            role: 'assistant',
            content: [
              { type: 'reasoning', text: '思考' },
              { type: 'text', text: '最终交付' },
            ],
          },
        },
      },
    )
    await runtime.onSessionEvent(
      { id: 'sess-nested-1' },
      {
        type: 'turn/end',
        seq: 2,
        time: Date.now(),
        data: { reason: { kind: 'completed' } },
      },
    )

    const r1 = await runtime.taskStore.get(t1.id)
    expect(r1?.status).toBe('succeeded')
    expect(r1?.output).toBe('最终交付')

    // user-questions/request: active employee session auto-answers; normal session delegates to next()
    const t2 = await runtime.triggerTask({ employeeId: employee.id, prompt: 'question test', triggerType: 'cron' })
    const nextQuestion = vi.fn(async () => ({ answers: [{ id: 'q1', selected: ['opt'] }] }))
    const autoAns = await runtime.handleUserQuestionRequest(
      { agent: { id: 'sess-nested-2' }, questions: [{ id: 'q1' }] },
      nextQuestion,
    )
    expect(nextQuestion).not.toHaveBeenCalled()
    expect(autoAns.answers[0]?.custom).toContain('数字员工自主执行模式')

    const normalAns = await runtime.handleUserQuestionRequest(
      { agent: { id: 'normal-user-session' }, questions: [{ id: 'q1' }] },
      nextQuestion,
    )
    expect(nextQuestion).toHaveBeenCalledTimes(1)
    expect(normalAns.answers[0]?.selected).toEqual(['opt'])

    // Watchdog taskTimeoutMs converges stuck t2 to failed
    await new Promise((r) => setTimeout(r, 70))
    const r2 = await runtime.taskStore.get(t2.id)
    expect(r2?.status).toBe('failed')
    expect(r2?.error).toContain('超时')

    runtime.dispose()
  })

  it('holds interactive user-questions/request for manual tasks and resumes when answered', async () => {
    const dir = makeTempDir()
    const runtime = new DigitalEmployeeRuntime({ profileDir: dir })
    const { employee } = await runtime.registry.save({
      name: '问答员工',
      roleTitle: '研发',
    })

    runtime.setSessionController({
      create: async () => ({ sessionId: 'sess-q-1' }),
      prompt: async () => ({ accepted: true }),
    })

    const task = await runtime.triggerTask({
      employeeId: employee.id,
      prompt: '帮我重构模块',
      triggerType: 'manual',
    })

    const qPromise = runtime.handleUserQuestionRequest(
      {
        agent: { id: 'sess-q-1' },
        questions: [
          {
            id: 'q-arch',
            prompt: '请选择重构方案',
            options: [{ id: 'opt-a', label: '方案 A' }],
          } as { id: string },
        ],
      },
      async () => ({ answers: [] }),
    )

    const pending = runtime.getPendingQuestion(task.id)
    expect(pending?.taskId).toBe(task.id)
    expect(pending?.questions[0]?.prompt).toBe('请选择重构方案')

    const answered = runtime.answerUserQuestion({
      taskId: task.id,
      answers: [{ id: 'q-arch', selected: ['opt-a'], custom: '优先保证兼容性' }],
    })
    expect(answered).toBe(true)
    expect(runtime.getPendingQuestion(task.id)).toBeUndefined()

    const finalAns = await qPromise
    expect(finalAns.answers[0]?.selected).toEqual(['opt-a'])
    expect(finalAns.answers[0]?.custom).toBe('优先保证兼容性')

    runtime.dispose()
  })

  it('files isolated sessions under the employee Workspace and forwards selected model via selectModel', async () => {
    const dir = makeTempDir()
    const runtime = new DigitalEmployeeRuntime({ profileDir: dir })
    const { employee } = await runtime.registry.save({
      name: '模型测试员',
      roleTitle: '研发',
    })

    // Isolation is what keeps employee sessions out of the main sidebar, and it
    // rides on `workspaceId` — `origin` is not part of the session contract.
    runtime.setEmployeeWorkspaceId('ws-employee-iso')

    const createSpy = vi.fn(async (_req: { workspaceId?: string; cwd?: string }) => ({ sessionId: 'sess-iso-1' }))
    const selectModelSpy = vi.fn(async () => ({}))
    const promptSpy = vi.fn(async () => ({ accepted: true as const }))

    runtime.setSessionController({
      create: createSpy,
      selectModel: selectModelSpy,
      prompt: promptSpy,
    })

    await runtime.triggerTask({
      employeeId: employee.id,
      prompt: '测试模型透传与隔离',
      model: 'deepseek-v4.1-flash',
      provider: 'yunwork',
    })

    expect(createSpy).toHaveBeenCalledWith(
      expect.objectContaining({ workspaceId: 'ws-employee-iso' }),
    )
    expect(createSpy.mock.calls[0]?.[0]).not.toHaveProperty('origin')
    expect(selectModelSpy).toHaveBeenCalledWith({
      sessionId: 'sess-iso-1',
      provider: 'yunwork',
      model: 'deepseek-v4.1-flash',
    })

    runtime.dispose()
  })

  it('sends only workspaceId when isolation is ready and falls back to cwd when it is not', async () => {
    const dir = makeTempDir()
    const runtime = new DigitalEmployeeRuntime({ profileDir: dir })
    const { employee } = await runtime.registry.save({
      name: '隔离分支员',
      roleTitle: '研发',
    })

    const createSpy = vi.fn(async (_req: { workspaceId?: string; cwd?: string }) => ({
      sessionId: `sess-branch-${createSpy.mock.calls.length}`,
    }))
    runtime.setSessionController({
      create: createSpy,
      prompt: async () => ({ accepted: true }),
    })

    const workspaceDir = path.join(dir, 'employees-workspace')

    // Branch 1: no registry, so `ensureEmployeeWorkspace` yields undefined and the
    // runtime keeps the old `{ cwd }` shape instead of failing the task.
    const unavailable = await ensureEmployeeWorkspace({}, workspaceDir)
    expect(unavailable).toBeUndefined()
    runtime.setEmployeeWorkspaceId(unavailable)
    await runtime.triggerTask({ employeeId: employee.id, prompt: '无 workspace' })
    expect(createSpy).toHaveBeenLastCalledWith({ cwd: os.homedir() })

    // Branch 2: isolation registered, so the session carries the Workspace id and
    // nothing else — no `cwd`, and never an `origin` field.
    const workspaceId = await ensureEmployeeWorkspace(
      {
        workspaceRegistry: {
          resolveByPath: vi.fn(async () => undefined),
          create: vi.fn(async () => ({ id: 'ws-employee-test' })),
        },
      },
      workspaceDir,
    )
    expect(workspaceId).toBe('ws-employee-test')
    runtime.setEmployeeWorkspaceId(workspaceId)
    await runtime.triggerTask({ employeeId: employee.id, prompt: '有 workspace' })
    expect(createSpy).toHaveBeenLastCalledWith({ workspaceId: 'ws-employee-test' })
    expect(createSpy.mock.calls[1]?.[0]).not.toHaveProperty('cwd')
    expect(createSpy.mock.calls[1]?.[0]).not.toHaveProperty('origin')

    runtime.dispose()
  })
})
