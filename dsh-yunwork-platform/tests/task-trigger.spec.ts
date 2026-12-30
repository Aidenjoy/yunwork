/**
 * `POST /api/yunwork/tasks/trigger` end to end: an HTTP body has to reach the runtime and the session
 * has to actually select the model the caller asked for.
 *
 * The route used to read only `body.modelId` and forward it as `modelId`, which `triggerTask` never
 * reads — the model picker posts `model`, so every chosen model was silently dropped.
 */
import { mkdtempSync, rmSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { DigitalEmployeeRuntime } from '../src/host/employees/runner.js'
import { handleTaskTriggerRequest } from '../src/host/employees/task-trigger.js'

const tempDirs: string[] = []

function makeTempDir(): string {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'yunwork-trigger-'))
  tempDirs.push(dir)
  return dir
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()
    if (dir) rmSync(dir, { recursive: true, force: true })
  }
})

interface SelectedModel {
  readonly sessionId: string
  readonly provider: string
  readonly model: string
}

async function makeRuntime(): Promise<{
  readonly runtime: DigitalEmployeeRuntime
  readonly employeeId: string
  readonly selected: SelectedModel[]
  readonly created: { readonly workspaceId?: string; readonly cwd?: string }[]
}> {
  const runtime = new DigitalEmployeeRuntime({ profileDir: makeTempDir() })
  const { employee } = await runtime.registry.save({ name: '值班员', roleTitle: '值班' })
  const selected: SelectedModel[] = []
  const created: { readonly workspaceId?: string; readonly cwd?: string }[] = []
  let sid = 0
  runtime.setSessionController({
    create: async (req) => {
      created.push(req)
      return { sessionId: `sess-${++sid}` }
    },
    selectModel: async (req) => {
      selected.push({ sessionId: req.sessionId, provider: req.provider, model: req.model })
      return undefined
    },
    prompt: async () => ({ accepted: true }),
  })
  return { runtime, employeeId: employee.id, selected, created }
}

describe('task trigger route', () => {
  it('passes body.model and body.provider through to the session', async () => {
    const { runtime, employeeId, selected } = await makeRuntime()

    const { task } = await handleTaskTriggerRequest(
      { employeeId, prompt: '巡检', model: 'model-a', provider: 'provider-a' },
      runtime,
    )

    expect(task.status).toBe('running')
    expect(selected).toEqual([{ sessionId: 'sess-1', provider: 'provider-a', model: 'model-a' }])
    runtime.dispose()
  })

  it('falls back to body.modelId when body.model is absent', async () => {
    const { runtime, employeeId, selected } = await makeRuntime()

    await handleTaskTriggerRequest({ employeeId, prompt: '巡检', modelId: 'model-legacy' }, runtime)

    expect(selected).toEqual([{ sessionId: 'sess-1', provider: 'yunwork', model: 'model-legacy' }])
    runtime.dispose()
  })

  it('selects nothing when the caller names no model', async () => {
    const { runtime, employeeId, selected } = await makeRuntime()

    await handleTaskTriggerRequest({ employeeId, prompt: '巡检' }, runtime)

    expect(selected).toEqual([])
    runtime.dispose()
  })

  it('still rejects a request without an employee or a prompt', async () => {
    const { runtime, employeeId } = await makeRuntime()

    await expect(handleTaskTriggerRequest({ prompt: '巡检' }, runtime)).rejects.toThrow(/employeeId/)
    await expect(handleTaskTriggerRequest({ employeeId }, runtime)).rejects.toThrow(/prompt/)
    runtime.dispose()
  })
})

describe('task-level cwd', () => {
  it('lets the request cwd win over the employee cwd', async () => {
    const { runtime, employeeId, created } = await makeRuntime()
    await runtime.registry.save({ id: employeeId, name: '值班员', roleTitle: '值班', cwd: '/employee/cwd' })

    await handleTaskTriggerRequest({ employeeId, prompt: '巡检', cwd: '/task/cwd' }, runtime)

    expect(created[0]?.cwd).toBe('/task/cwd')
    runtime.dispose()
  })

  it('falls back to the employee cwd, then to the home directory', async () => {
    const { runtime, employeeId, created } = await makeRuntime()
    await runtime.registry.save({ id: employeeId, name: '值班员', roleTitle: '值班', cwd: '/employee/cwd' })

    await handleTaskTriggerRequest({ employeeId, prompt: '巡检' }, runtime)
    expect(created[0]?.cwd).toBe('/employee/cwd')

    await runtime.registry.save({ id: employeeId, name: '值班员', roleTitle: '值班', cwd: '   ' })
    await handleTaskTriggerRequest({ employeeId, prompt: '巡检', cwd: '   ' }, runtime)
    expect(created[1]?.cwd).toBe(os.homedir())
    runtime.dispose()
  })
})

describe('model fallback and in-place retry', () => {
  it('auto-fills provider for bare model name and falls back to default available model when model is omitted', async () => {
    const selected: SelectedModel[] = []
    let sid = 0
    const runtime = new DigitalEmployeeRuntime({
      profileDir: makeTempDir(),
      resolveAvailableModels: () => ({
        items: [
          { id: 'deepseek-v4.1-flash', provider: 'llm-pi-ai' },
          { id: 'deepseek-r1', provider: 'llm-pi-ai' },
        ],
        defaultModelId: 'deepseek-v4.1-flash',
      }),
    })
    runtime.setSessionController({
      create: async () => ({ sessionId: `sess-${++sid}` }),
      selectModel: async (req) => {
        selected.push({ sessionId: req.sessionId, provider: req.provider, model: req.model })
        return undefined
      },
      prompt: async () => ({ accepted: true }),
    })
    const { employee } = await runtime.registry.save({ name: '值班员', roleTitle: '值班' })

    // 1. Bare model name without provider -> auto-fills provider from available models
    await handleTaskTriggerRequest({ employeeId: employee.id, prompt: '任务1', model: 'deepseek-r1' }, runtime)
    // 2. No model passed -> falls back to host defaultModelId
    await handleTaskTriggerRequest({ employeeId: employee.id, prompt: '任务2' }, runtime)

    expect(selected).toEqual([
      { sessionId: 'sess-1', provider: 'llm-pi-ai', model: 'deepseek-r1' },
      { sessionId: 'sess-2', provider: 'llm-pi-ai', model: 'deepseek-v4.1-flash' },
    ])
    runtime.dispose()
  })

  it('returns clear Chinese error when no available models exist', async () => {
    const runtime = new DigitalEmployeeRuntime({
      profileDir: makeTempDir(),
      resolveAvailableModels: () => ({ items: [] }),
    })
    runtime.setSessionController({
      create: async () => ({ sessionId: 'sess-1' }),
      selectModel: async () => undefined,
      prompt: async () => ({ accepted: true }),
    })
    const { employee } = await runtime.registry.save({ name: '值班员', roleTitle: '值班' })

    const { task } = await handleTaskTriggerRequest({ employeeId: employee.id, prompt: '巡检' }, runtime)
    expect(task.status).toBe('failed')
    expect(task.error).toContain('当前没有可用的模型')
    runtime.dispose()
  })

  it('retries failed task in place without creating duplicate task or duplicate user message', async () => {
    const runtime = new DigitalEmployeeRuntime({ profileDir: makeTempDir() })
    let sid = 0
    runtime.setSessionController({
      create: async () => ({ sessionId: `sess-${++sid}` }),
      selectModel: async () => undefined,
      prompt: async () => ({ accepted: true }),
    })
    const { employee } = await runtime.registry.save({ name: '值班员', roleTitle: '值班' })

    const { task: initial } = await handleTaskTriggerRequest({ employeeId: employee.id, prompt: '巡检' }, runtime)
    await runtime.taskStore.update(initial.id, (cur) => ({
      ...cur,
      status: 'failed',
      error: 'Select an available model before sending a message.',
      finishedAt: '2026-12-14T00:00:00.000Z',
      messages: [
        { id: `${cur.id}-u1`, role: 'user', text: '巡检', createdAt: cur.createdAt },
        {
          id: `${cur.id}-a1`,
          role: 'assistant',
          text: 'Select an available model before sending a message.',
          createdAt: '2026-12-14T00:00:00.000Z',
          status: 'failed',
          error: 'Select an available model before sending a message.',
        },
      ],
    }))

    const { task: retried } = await handleTaskTriggerRequest(
      {
        employeeId: employee.id,
        prompt: '巡检',
        reuseTaskId: initial.id,
        reuseSessionId: initial.sessionId,
        retry: true,
      },
      runtime,
    )

    const allTasks = await runtime.taskStore.list({ employeeId: employee.id })
    expect(allTasks).toHaveLength(1)
    expect(retried.id).toBe(initial.id)
    expect(retried.status).toBe('running')
    expect(retried.error).toBeUndefined()
    expect(retried.finishedAt).toBeUndefined()
    expect(retried.messages).toHaveLength(1)
    expect(retried.messages?.[0]?.role).toBe('user')
    expect(retried.messages?.[0]?.text).toBe('巡检')
    runtime.dispose()
  })

  it('creates a new session on the same task.id when reuseSessionId is expired during retry', async () => {
    const runtime = new DigitalEmployeeRuntime({ profileDir: makeTempDir() })
    let sid = 0
    runtime.setSessionController({
      create: async () => ({ sessionId: `sess-${++sid}` }),
      selectModel: async () => undefined,
      prompt: async (req) => {
        if (req.sessionId === 'sess-expired') {
          throw new Error('session expired')
        }
        return { accepted: true }
      },
    })
    const { employee } = await runtime.registry.save({ name: '值班员', roleTitle: '值班' })

    const created = await runtime.taskStore.create({
      employeeId: employee.id,
      employeeName: employee.name,
      triggerType: 'manual',
      prompt: '巡检',
    })
    await runtime.taskStore.update(created.id, (cur) => ({
      ...cur,
      status: 'failed',
      sessionId: 'sess-expired',
      error: 'session expired',
    }))

    const { task: retried } = await handleTaskTriggerRequest(
      {
        employeeId: employee.id,
        prompt: '巡检',
        reuseTaskId: created.id,
        reuseSessionId: 'sess-expired',
        retry: true,
      },
      runtime,
    )

    const allTasks = await runtime.taskStore.list({ employeeId: employee.id })
    expect(allTasks).toHaveLength(1)
    expect(retried.id).toBe(created.id)
    expect(retried.sessionId).toBe('sess-1')
    expect(retried.status).toBe('running')
    runtime.dispose()
  })

  it('rejects retry when task is running or waiting_approval', async () => {
    const runtime = new DigitalEmployeeRuntime({ profileDir: makeTempDir() })
    runtime.setSessionController({
      create: async () => ({ sessionId: 'sess-1' }),
      prompt: async () => ({ accepted: true }),
    })
    const { employee } = await runtime.registry.save({ name: '值班员', roleTitle: '值班' })
    const task = await runtime.taskStore.create({
      employeeId: employee.id,
      employeeName: employee.name,
      triggerType: 'manual',
      prompt: '巡检',
    })
    await runtime.taskStore.update(task.id, (cur) => ({ ...cur, status: 'waiting_approval' }))

    await expect(
      handleTaskTriggerRequest({ employeeId: employee.id, prompt: '巡检', reuseTaskId: task.id, retry: true }, runtime),
    ).rejects.toThrow(/正在执行或等待审批中/)

    await runtime.taskStore.update(task.id, (cur) => ({ ...cur, status: 'running' }))
    await expect(
      handleTaskTriggerRequest({ employeeId: employee.id, prompt: '巡检', reuseTaskId: task.id, retry: true }, runtime),
    ).rejects.toThrow(/正在执行或等待审批中/)
    runtime.dispose()
  })

  it('falls back to available host model when employee.defaultModel is delisted and clears stale output/summary on retry', async () => {
    const selected: SelectedModel[] = []
    let sid = 0
    const runtime = new DigitalEmployeeRuntime({
      profileDir: makeTempDir(),
      resolveAvailableModels: () => ({
        items: [{ id: 'deepseek-v4.1-flash', provider: 'llm-pi-ai' }],
        defaultModelId: 'deepseek-v4.1-flash',
      }),
    })
    runtime.setSessionController({
      create: async () => ({ sessionId: `sess-${++sid}` }),
      selectModel: async (req) => {
        selected.push({ sessionId: req.sessionId, provider: req.provider, model: req.model })
        return undefined
      },
      prompt: async () => ({ accepted: true }),
    })
    const { employee } = await runtime.registry.save({
      name: '值班员',
      roleTitle: '值班',
      defaultModel: 'delisted-model-old',
    } as never)

    const { task } = await handleTaskTriggerRequest({ employeeId: employee.id, prompt: '巡检' }, runtime)
    expect(selected).toEqual([{ sessionId: 'sess-1', provider: 'llm-pi-ai', model: 'deepseek-v4.1-flash' }])

    await runtime.taskStore.update(task.id, (cur) => ({
      ...cur,
      status: 'failed',
      output: 'old output',
      summary: 'old summary',
      error: 'err',
    }))
    const { task: retried } = await handleTaskTriggerRequest(
      { employeeId: employee.id, prompt: '巡检', reuseTaskId: task.id, retry: true },
      runtime,
    )
    expect(retried.output).toBeUndefined()
    expect(retried.summary).toBeUndefined()
    runtime.dispose()
  })

  it('uses real provider id for selectModel and maps async model-unavailable error to Chinese', async () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'yunwork-provider-check-'))
    tempDirs.push(dir)
    const runtime = new DigitalEmployeeRuntime({
      profileDir: () => dir,
      resolveAvailableModels: async () => ({
        defaultModelId: 'deepseek-v4.1-flash',
        items: [{ id: 'deepseek-v4.1-flash', label: 'deepseek-v4.1-flash', provider: 'yunwork' }],
      }),
    })
    const selected: Array<{ sessionId: string; provider: string; model: string }> = []
    runtime.setSessionController({
      create: async () => ({ sessionId: 'sess-real-provider' }),
      selectModel: async (req) => {
        if (req.provider !== 'yunwork') {
          throw new Error('Select an available model before sending a message.')
        }
        selected.push(req)
        return undefined
      },
      prompt: async () => ({ accepted: true }),
    })
    const { employee } = await runtime.registry.save({
      name: '前端工程师',
      roleTitle: '前端',
    } as never)

    const { task } = await handleTaskTriggerRequest({ employeeId: employee.id, prompt: '你好' }, runtime)
    expect(selected).toEqual([
      { sessionId: 'sess-real-provider', provider: 'yunwork', model: 'deepseek-v4.1-flash' },
    ])

    await runtime.onSessionEvent(
      { id: 'sess-real-provider' },
      {
        type: 'turn/end',
        data: {
          reason: { kind: 'error', error: { message: 'Select an available model before sending a message.' } },
        },
      },
    )
    const settled = await runtime.taskStore.get(task.id)
    expect(settled?.status).toBe('failed')
    expect(settled?.error).toBe('所选模型当前不可用，请切换其他可用模型后重试')
    runtime.dispose()
  })

  it('reads the optional llm service without declaring an inject dependency', async () => {
    const mod = await import('../src/index.js')
    const { readOptionalLlmService } = mod
    // Cordis treats every key of a plugin's `inject` as a required service; `{ optional: [...] }`
    // would make the plugin wait for a service literally named "optional" and never apply.
    expect((mod as { inject?: unknown }).inject).toBeUndefined()

    const llm = { listProviders: () => [] }
    expect(readOptionalLlmService({ get: (name: string) => (name === 'llm' ? llm : undefined) })).toBe(llm)
    expect(readOptionalLlmService({ get: () => undefined })).toBeUndefined()

    const strictCtx = {}
    Object.defineProperty(strictCtx, 'llm', {
      get() {
        throw new Error('cannot get property "llm" without inject')
      },
    })
    expect(() => readOptionalLlmService(strictCtx)).not.toThrow()
    expect(readOptionalLlmService(strictCtx)).toBeUndefined()

    const strictWithGet = {
      get(name: string) {
        if (name === 'llm') throw new Error('cannot get property "llm" without inject')
        return undefined
      },
    }
    expect(() => readOptionalLlmService(strictWithGet)).not.toThrow()
    expect(readOptionalLlmService(strictWithGet)).toBeUndefined()
  })
})
