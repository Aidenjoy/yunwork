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
