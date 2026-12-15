import type { DigitalEmployeeTaskRun, DigitalEmployeeTriggerType } from '../../shared.js'
import type { DigitalEmployeeRuntime } from './runner.js'

/**
 * The `POST /api/yunwork/tasks/trigger` handler, kept out of the plugin wiring so a test can drive
 * an HTTP body all the way into the runtime and assert what the session actually selected.
 *
 * The model is read from `model` with `modelId` as the fallback, because both spellings are in the
 * wild: the picker posts `model`, older clients and the IM bridge post `modelId`.
 */
export async function handleTaskTriggerRequest(
  body: Record<string, unknown>,
  runtime: DigitalEmployeeRuntime,
): Promise<{ readonly task: DigitalEmployeeTaskRun }> {
  const employeeId = String(body.employeeId ?? '').trim()
  if (!employeeId) throw new Error('missing employeeId')
  const triggerId = typeof body.triggerId === 'string' ? body.triggerId.trim() : undefined
  let prompt = typeof body.prompt === 'string' ? body.prompt.trim() : ''
  let triggerType: DigitalEmployeeTriggerType = 'manual'
  if (triggerId) {
    const emp = await runtime.registry.get(employeeId)
    const trg = emp?.triggers.find((t) => t.id === triggerId)
    if (!trg) throw new Error(`触发器不存在：${triggerId}`)
    triggerType = trg.type
    if (!prompt) {
      prompt = trg.promptTemplate.trim() || `执行触发器任务：${trg.label}`
    }
  }
  if (!prompt) throw new Error('missing prompt')

  const reuseSessionId =
    typeof body.reuseSessionId === 'string' ? body.reuseSessionId.trim() || undefined : undefined
  const reuseTaskId =
    typeof body.reuseTaskId === 'string' ? body.reuseTaskId.trim() || undefined : undefined
  const retry = body.retry === true
  const model =
    (typeof body.model === 'string' ? body.model.trim() : '') ||
    (typeof body.modelId === 'string' ? body.modelId.trim() : '') ||
    undefined
  const provider = typeof body.provider === 'string' ? body.provider.trim() || undefined : undefined
  const cwd = typeof body.cwd === 'string' ? body.cwd.trim() || undefined : undefined

  const task = await runtime.triggerTask({
    employeeId,
    triggerId,
    triggerType,
    prompt,
    ...(reuseSessionId ? { reuseSessionId } : {}),
    ...(reuseTaskId ? { reuseTaskId } : {}),
    ...(retry ? { retry: true } : {}),
    ...(model ? { model } : {}),
    ...(provider ? { provider } : {}),
    ...(cwd ? { cwd } : {}),
  })
  return { task }
}
