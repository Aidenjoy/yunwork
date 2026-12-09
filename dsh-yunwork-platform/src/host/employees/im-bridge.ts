import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto'
import type { IncomingMessage, ServerResponse } from 'node:http'
import path from 'node:path'
import { z } from 'zod'
import {
  YUNWORK_IM_BRIDGE_PREFIX,
  type DigitalEmployeeImChannel,
  type DigitalEmployeeTaskRun,
  type ImChannelPlatform,
  type ImInboundEventRecord,
  type ImKeywordRoute,
  type ImThreadSessionBinding,
} from '../../shared.js'
import type { DigitalEmployeeRuntime } from './runner.js'
import { AtomicJsonStore, makeEmployeesFilePath } from './store.js'
import type { DigitalEmployeeTeamRegistry, DigitalEmployeeTeamRunner } from './teams.js'

const PlatformSchema = z.enum(['wecom', 'feishu', 'dingtalk', 'threechat', 'generic'])

const KeywordRouteSchema: z.ZodType<ImKeywordRoute> = z.object({
  keyword: z.string().min(1).max(120),
  employeeId: z.string().max(120).optional(),
  teamId: z.string().max(120).optional(),
})

export const DigitalEmployeeImChannelSchema: z.ZodType<DigitalEmployeeImChannel> = z.object({
  id: z.string().min(1).max(120),
  name: z.string().min(1).max(120),
  platform: PlatformSchema,
  enabled: z.boolean(),
  defaultEmployeeId: z.string().max(120).optional(),
  defaultTeamId: z.string().max(120).optional(),
  keywordRoutes: z.array(KeywordRouteSchema),
  inboundTokenHash: z.string().min(1),
  inboundTokenPreview: z.string().min(1),
  outboundWebhookUrl: z.string().max(2000).optional(),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
})

const ChannelsListSchema = z.array(DigitalEmployeeImChannelSchema)

export const ImThreadSessionBindingSchema: z.ZodType<ImThreadSessionBinding> = z.object({
  key: z.string().min(1),
  channelId: z.string().min(1),
  threadId: z.string().min(1),
  employeeId: z.string().min(1),
  sessionId: z.string().min(1),
  lastMessageAt: z.string().min(1),
  messageCount: z.number().int().positive(),
})

const ThreadBindingsSchema = z.array(ImThreadSessionBindingSchema)

export const ImInboundEventRecordSchema: z.ZodType<ImInboundEventRecord> = z.object({
  id: z.string().min(1),
  channelId: z.string().min(1),
  channelName: z.string().min(1),
  platform: PlatformSchema,
  threadId: z.string().min(1),
  senderName: z.string().optional(),
  text: z.string(),
  routedToType: z.enum(['employee', 'team', 'ignored']),
  routedToId: z.string().optional(),
  routedToName: z.string().optional(),
  taskId: z.string().optional(),
  teamRunId: z.string().optional(),
  sessionId: z.string().optional(),
  reusedSession: z.boolean(),
  outboundStatus: z.enum(['skipped', 'sent', 'failed']).optional(),
  outboundError: z.string().optional(),
  receivedAt: z.string().min(1),
})

const EventsListSchema = z.array(ImInboundEventRecordSchema)

export interface SaveImChannelInput {
  readonly id?: string
  readonly name: string
  readonly platform?: ImChannelPlatform
  readonly enabled?: boolean
  readonly defaultEmployeeId?: string
  readonly defaultTeamId?: string
  readonly keywordRoutes?: readonly ImKeywordRoute[]
  readonly outboundWebhookUrl?: string
  readonly rotateToken?: boolean
}

export interface SaveImChannelResult {
  readonly channel: DigitalEmployeeImChannel
  readonly createdToken?: string
}

function hashToken(raw: string): string {
  return createHash('sha256').update(raw, 'utf8').digest('hex')
}

function createInboundToken(): { plaintext: string; hash: string; preview: string } {
  const plaintext = `yim_${randomBytes(24).toString('base64url')}`
  return {
    plaintext,
    hash: hashToken(plaintext),
    preview: `${plaintext.slice(0, 8)}...${plaintext.slice(-4)}`,
  }
}

function constantTimeHexEqual(aHex: string, bHex: string): boolean {
  const aBuf = Buffer.from(aHex, 'utf8')
  const bBuf = Buffer.from(bHex, 'utf8')
  if (aBuf.length !== bBuf.length) return false
  return timingSafeEqual(aBuf, bBuf)
}

function validateOutboundUrl(url?: string): string | undefined {
  const trimmed = url?.trim()
  if (!trimmed) return undefined
  let parsed: URL
  try {
    parsed = new URL(trimmed)
  } catch {
    throw new Error('无效的 outboundWebhookUrl')
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('outboundWebhookUrl 仅支持 http:// 或 https://')
  }
  return trimmed
}

export class DigitalEmployeeImBridge {
  private readonly channelsStore: AtomicJsonStore<DigitalEmployeeImChannel[]>
  private readonly threadsStore: AtomicJsonStore<ImThreadSessionBinding[]>
  private readonly eventsStore: AtomicJsonStore<ImInboundEventRecord[]>
  private readonly employeeRuntime: DigitalEmployeeRuntime
  private readonly teamRegistry: DigitalEmployeeTeamRegistry
  private readonly teamRunner: DigitalEmployeeTeamRunner
  private readonly fetchFn: typeof fetch
  private readonly now: () => string
  private readonly maxEvents: number
  private readonly unsubTaskSettled: () => void

  constructor(options: {
    readonly profileDir?: string | (() => string | undefined)
    readonly employeeRuntime: DigitalEmployeeRuntime
    readonly teamRegistry: DigitalEmployeeTeamRegistry
    readonly teamRunner: DigitalEmployeeTeamRunner
    readonly fetchFn?: typeof fetch
    readonly maxEvents?: number
    readonly now?: () => string
  }) {
    this.channelsStore = new AtomicJsonStore({
      filePath: makeEmployeesFilePath(options.profileDir, 'im-channels.json'),
      schema: ChannelsListSchema,
      createDefault: () => [],
    })
    this.threadsStore = new AtomicJsonStore({
      filePath: makeEmployeesFilePath(options.profileDir, 'im-threads.json'),
      schema: ThreadBindingsSchema,
      createDefault: () => [],
    })
    this.eventsStore = new AtomicJsonStore({
      filePath: makeEmployeesFilePath(options.profileDir, 'im-events.json'),
      schema: EventsListSchema,
      createDefault: () => [],
    })
    this.employeeRuntime = options.employeeRuntime
    this.teamRegistry = options.teamRegistry
    this.teamRunner = options.teamRunner
    this.fetchFn = options.fetchFn ?? globalThis.fetch.bind(globalThis)
    this.maxEvents = Math.max(1, options.maxEvents ?? 200)
    this.now = options.now ?? (() => new Date().toISOString())

    this.unsubTaskSettled = this.employeeRuntime.subscribeTaskSettled((task) => {
      void this.handleTaskSettledForOutbound(task)
    })
  }

  dispose(): void {
    this.unsubTaskSettled()
  }

  async listChannels(): Promise<readonly DigitalEmployeeImChannel[]> {
    return this.channelsStore.read()
  }

  async getChannel(id: string): Promise<DigitalEmployeeImChannel | undefined> {
    const items = await this.channelsStore.read()
    return items.find((c) => c.id === id)
  }

  async saveChannel(input: SaveImChannelInput): Promise<SaveImChannelResult> {
    if (!input.name.trim()) throw new Error('频道名称不能为空')
    const outboundWebhookUrl = validateOutboundUrl(input.outboundWebhookUrl)
    const timestamp = this.now()
    let saved: DigitalEmployeeImChannel | undefined
    let createdToken: string | undefined

    await this.channelsStore.update((items) => {
      const existing = input.id ? items.find((c) => c.id === input.id) : undefined
      const channelId = existing?.id ?? input.id ?? `imc_${randomUUID().slice(0, 8)}`
      let inboundTokenHash = existing?.inboundTokenHash
      let inboundTokenPreview = existing?.inboundTokenPreview

      if (!inboundTokenHash || input.rotateToken) {
        const tok = createInboundToken()
        inboundTokenHash = tok.hash
        inboundTokenPreview = tok.preview
        createdToken = tok.plaintext
      }

      const next: DigitalEmployeeImChannel = {
        id: channelId,
        name: input.name.trim(),
        platform: input.platform ?? existing?.platform ?? 'generic',
        enabled: input.enabled ?? existing?.enabled ?? true,
        ...(input.defaultEmployeeId !== undefined
          ? input.defaultEmployeeId
            ? { defaultEmployeeId: input.defaultEmployeeId }
            : {}
          : existing?.defaultEmployeeId
            ? { defaultEmployeeId: existing.defaultEmployeeId }
            : {}),
        ...(input.defaultTeamId !== undefined
          ? input.defaultTeamId
            ? { defaultTeamId: input.defaultTeamId }
            : {}
          : existing?.defaultTeamId
            ? { defaultTeamId: existing.defaultTeamId }
            : {}),
        keywordRoutes: [...(input.keywordRoutes ?? existing?.keywordRoutes ?? [])],
        inboundTokenHash,
        inboundTokenPreview: inboundTokenPreview!,
        ...(outboundWebhookUrl ? { outboundWebhookUrl } : {}),
        createdAt: existing?.createdAt ?? timestamp,
        updatedAt: timestamp,
      }

      saved = next
      if (!existing) return [...items, next]
      return items.map((c) => (c.id === channelId ? next : c))
    })

    if (!saved) throw new Error('Failed to save IM channel')
    return { channel: saved, ...(createdToken ? { createdToken } : {}) }
  }

  async deleteChannel(id: string): Promise<boolean> {
    let deleted = false
    await this.channelsStore.update((items) => {
      const next = items.filter((c) => c.id !== id)
      deleted = next.length !== items.length
      return next
    })
    return deleted
  }

  async verifyChannelToken(channelId: string, rawToken: string): Promise<DigitalEmployeeImChannel | null> {
    if (!channelId || !rawToken) return null
    const channel = await this.getChannel(channelId)
    if (!channel || !channel.enabled) return null
    const candidateHash = hashToken(rawToken)
    return constantTimeHexEqual(channel.inboundTokenHash, candidateHash) ? channel : null
  }

  async listEvents(filter?: {
    readonly channelId?: string
    readonly limit?: number
  }): Promise<readonly ImInboundEventRecord[]> {
    const items = await this.eventsStore.read()
    let sorted = items.slice().sort((a, b) => b.receivedAt.localeCompare(a.receivedAt))
    if (filter?.channelId) {
      sorted = sorted.filter((e) => e.channelId === filter.channelId)
    }
    if (filter?.limit && filter.limit > 0) {
      sorted = sorted.slice(0, filter.limit)
    }
    return sorted
  }

  async listThreads(channelId?: string): Promise<readonly ImThreadSessionBinding[]> {
    const items = await this.threadsStore.read()
    return channelId ? items.filter((t) => t.channelId === channelId) : items
  }

  async handleInboundMessage(input: {
    readonly channelId: string
    readonly threadId: string
    readonly senderName?: string
    readonly text: string
  }): Promise<ImInboundEventRecord> {
    const channel = await this.getChannel(input.channelId)
    if (!channel) throw new Error(`IM 频道不存在：${input.channelId}`)
    if (!channel.enabled) throw new Error(`IM 频道已停用：${channel.name}`)

    const employees = (await this.employeeRuntime.registry.list()).filter((e) => e.enabled)
    const teams = (await this.teamRegistry.list()).filter((t) => t.enabled)
    const empById = new Map(employees.map((e) => [e.id, e]))
    const teamById = new Map(teams.map((t) => [t.id, t]))

    const text = input.text.trim()
    const bindingKey = `${channel.id}:${input.threadId}`
    const bindings = await this.threadsStore.read()
    const existingBinding = bindings.find((b) => b.key === bindingKey)

    let targetType: 'employee' | 'team' | 'ignored' = 'ignored'
    let targetId: string | undefined
    let targetName: string | undefined
    let reuseSessionId: string | undefined
    let explicitUnknownMention = false

    // Priority 1: @employee or @team mention
    const mentionMatch = /[@＠]([^\s@＠:：,，]+)/.exec(text)
    if (mentionMatch?.[1]) {
      const mention = mentionMatch[1].trim().toLowerCase()
      const emp = employees.find((e) => e.name.toLowerCase() === mention)
      if (emp) {
        targetType = 'employee'
        targetId = emp.id
        targetName = emp.name
      } else {
        const team = teams.find((t) => t.name.toLowerCase() === mention)
        if (team) {
          targetType = 'team'
          targetId = team.id
          targetName = team.name
        } else if (text.startsWith('@') || text.startsWith('＠')) {
          explicitUnknownMention = true
        }
      }
    }

    // Priority 2: keywordRoutes (skipped if user explicitly @mentioned an unknown name)
    if (targetType === 'ignored' && !explicitUnknownMention) {
      const lowerText = text.toLowerCase()
      for (const route of channel.keywordRoutes) {
        if (!lowerText.includes(route.keyword.toLowerCase())) continue
        if (route.employeeId && empById.has(route.employeeId)) {
          const emp = empById.get(route.employeeId)!
          targetType = 'employee'
          targetId = emp.id
          targetName = emp.name
          break
        }
        if (route.teamId && teamById.has(route.teamId)) {
          const team = teamById.get(route.teamId)!
          targetType = 'team'
          targetId = team.id
          targetName = team.name
          break
        }
      }
    }

    // Priority 3: existing thread binding
    if (targetType === 'ignored' && !explicitUnknownMention && existingBinding && empById.has(existingBinding.employeeId)) {
      const emp = empById.get(existingBinding.employeeId)!
      targetType = 'employee'
      targetId = emp.id
      targetName = emp.name
      reuseSessionId = existingBinding.sessionId
    }

    // Priority 4: channel default fallback
    if (targetType === 'ignored' && !explicitUnknownMention) {
      if (channel.defaultEmployeeId && empById.has(channel.defaultEmployeeId)) {
        const emp = empById.get(channel.defaultEmployeeId)!
        targetType = 'employee'
        targetId = emp.id
        targetName = emp.name
      } else if (channel.defaultTeamId && teamById.has(channel.defaultTeamId)) {
        const team = teamById.get(channel.defaultTeamId)!
        targetType = 'team'
        targetId = team.id
        targetName = team.name
      }
    }

    if (
      targetType === 'employee' &&
      !reuseSessionId &&
      existingBinding &&
      existingBinding.employeeId === targetId
    ) {
      reuseSessionId = existingBinding.sessionId
    }

    const cappedText = text.length > 8192 ? `${text.slice(0, 8192)}\n...[truncated]` : text
    const prompt = [
      `[IM 渠道：${channel.name} (${channel.platform})]`,
      `[线程：${input.threadId}]`,
      ...(input.senderName ? [`[发送人：${input.senderName}]`] : []),
      cappedText,
    ].join('\n')

    const eventId = `imev_${randomUUID().slice(0, 8)}`
    let taskId: string | undefined
    let teamRunId: string | undefined
    let sessionId: string | undefined
    let reusedSession = false

    const baseEvent: ImInboundEventRecord = {
      id: eventId,
      channelId: channel.id,
      channelName: channel.name,
      platform: channel.platform,
      threadId: input.threadId,
      ...(input.senderName ? { senderName: input.senderName } : {}),
      text: cappedText,
      routedToType: targetType,
      ...(targetId ? { routedToId: targetId } : {}),
      ...(targetName ? { routedToName: targetName } : {}),
      reusedSession: false,
      outboundStatus: channel.outboundWebhookUrl && targetType !== 'ignored' ? undefined : 'skipped',
      receivedAt: this.now(),
    }
    await this.eventsStore.update((cur) => [baseEvent, ...cur].slice(0, this.maxEvents))

    if (targetType === 'employee' && targetId) {
      const task = await this.employeeRuntime.triggerTask({
        employeeId: targetId,
        triggerId: channel.id,
        triggerType: 'im',
        prompt,
        ...(reuseSessionId ? { reuseSessionId } : {}),
      })
      taskId = task.id
      sessionId = task.sessionId
      reusedSession = Boolean(task.reusedSession)

      if (sessionId) {
        const nowIso = this.now()
        await this.threadsStore.update((cur) => {
          const prev = cur.find((b) => b.key === bindingKey)
          const nextBinding: ImThreadSessionBinding = {
            key: bindingKey,
            channelId: channel.id,
            threadId: input.threadId,
            employeeId: targetId!,
            sessionId: sessionId!,
            lastMessageAt: nowIso,
            messageCount: (prev?.messageCount ?? 0) + 1,
          }
          if (!prev) return [nextBinding, ...cur]
          return cur.map((b) => (b.key === bindingKey ? nextBinding : b))
        })
      }
    } else if (targetType === 'team' && targetId) {
      const run = await this.teamRunner.triggerTeamRun({
        teamId: targetId,
        goal: prompt,
      })
      teamRunId = run.id
    }

    const eventRecord: ImInboundEventRecord = {
      ...baseEvent,
      ...(taskId ? { taskId } : {}),
      ...(teamRunId ? { teamRunId } : {}),
      ...(sessionId ? { sessionId } : {}),
      reusedSession,
    }

    await this.eventsStore.update((cur) =>
      cur.map((e) => (e.id === eventId ? eventRecord : e)),
    )
    return eventRecord
  }

  private async handleTaskSettledForOutbound(task: DigitalEmployeeTaskRun): Promise<void> {
    try {
      const events = await this.eventsStore.read()
      const matchedEvent = events.find((e) => e.taskId === task.id)
      if (!matchedEvent) return

      const channel = await this.getChannel(matchedEvent.channelId)
      if (!channel?.outboundWebhookUrl) return

      try {
        const res = await this.fetchFn(channel.outboundWebhookUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json; charset=utf-8' },
          body: JSON.stringify({
            channelId: channel.id,
            threadId: matchedEvent.threadId,
            taskId: task.id,
            routedToName: matchedEvent.routedToName ?? task.employeeName,
            status: task.status,
            summary: task.summary,
            output: task.output,
            error: task.error,
          }),
          signal: AbortSignal.timeout(10_000),
        })
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`)
        }
        await this.eventsStore.update((cur) =>
          cur.map((e) => (e.id === matchedEvent.id ? { ...e, outboundStatus: 'sent' } : e)),
        )
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err)
        await this.eventsStore.update((cur) =>
          cur.map((e) =>
            e.id === matchedEvent.id ? { ...e, outboundStatus: 'failed', outboundError: msg } : e,
          ),
        )
      }
    } catch (err) {
      console.error('[yunwork-employees] IM outbound callback error:', err)
    }
  }
}

const MAX_IM_BODY_BYTES = 256 * 1024
const CHANNEL_ID_PATTERN = /^[A-Za-z0-9_.-]+$/

function sendJson(res: ServerResponse, statusCode: number, body: unknown): void {
  res.statusCode = statusCode
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('Cache-Control', 'no-store')
  res.end(JSON.stringify(body))
}

function extractToken(req: IncomingMessage): string {
  const auth = req.headers.authorization
  if (typeof auth === 'string') {
    const m = /^Bearer\s+(.+)$/i.exec(auth.trim())
    if (m?.[1]) return m[1].trim()
  }
  const custom = req.headers['x-yunwork-token']
  return typeof custom === 'string' ? custom.trim() : ''
}

function readLimitedBody(req: IncomingMessage, maxBytes: number): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = []
    let total = 0
    let tooLarge = false

    const onData = (chunk: Buffer | string) => {
      if (tooLarge) return
      const buf = typeof chunk === 'string' ? Buffer.from(chunk, 'utf8') : chunk
      total += buf.length
      if (total > maxBytes) {
        tooLarge = true
        req.off('data', onData)
        req.off('end', onEnd)
        req.off('error', onError)
        req.resume?.()
        reject(Object.assign(new Error('Payload Too Large'), { statusCode: 413 }))
        return
      }
      chunks.push(buf)
    }
    const onEnd = () => {
      if (!tooLarge) resolve(Buffer.concat(chunks).toString('utf8'))
    }
    const onError = (err: Error) => {
      if (!tooLarge) reject(err)
    }

    req.on('data', onData)
    req.on('end', onEnd)
    req.on('error', onError)
  })
}

export async function handleImInboundHttpRequest(
  bridge: DigitalEmployeeImBridge,
  req: IncomingMessage,
  res: ServerResponse,
): Promise<void> {
  if ((req.method ?? 'GET').toUpperCase() !== 'POST') {
    sendJson(res, 405, { ok: false, error: 'Method Not Allowed' })
    return
  }

  const pathname = (req.url ?? '/').split('?')[0] ?? '/'
  const prefix = `${YUNWORK_IM_BRIDGE_PREFIX}/`
  const channelId = pathname.startsWith(prefix) ? pathname.slice(prefix.length) : ''
  if (!channelId || !CHANNEL_ID_PATTERN.test(channelId)) {
    sendJson(res, 400, { ok: false, error: 'Invalid channelId' })
    return
  }

  const token = extractToken(req)
  const channel = await bridge.verifyChannelToken(channelId, token)
  if (!channel) {
    req.resume?.()
    sendJson(res, 401, { ok: false, error: 'Unauthorized IM channel token' })
    return
  }

  let rawBody = ''
  try {
    rawBody = await readLimitedBody(req, MAX_IM_BODY_BYTES)
  } catch (err) {
    const status =
      err && typeof err === 'object' && 'statusCode' in err
        ? Number((err as { statusCode?: unknown }).statusCode)
        : 400
    sendJson(res, status === 413 ? 413 : 400, {
      ok: false,
      error: status === 413 ? 'Payload Too Large' : 'Failed to read body',
    })
    return
  }

  let parsed: Record<string, unknown> = {}
  if (rawBody.trim()) {
    try {
      const json = JSON.parse(rawBody) as unknown
      if (json && typeof json === 'object') {
        parsed = json as Record<string, unknown>
      }
    } catch {
      sendJson(res, 400, { ok: false, error: 'Invalid JSON body' })
      return
    }
  }

  const threadId = String(
    parsed.threadId ?? parsed.chatId ?? parsed.conversationId ?? 'default',
  ).trim()
  const text = String(parsed.text ?? parsed.content ?? parsed.message ?? '').trim()
  const senderName =
    typeof parsed.senderName === 'string'
      ? parsed.senderName
      : typeof parsed.sender === 'string'
        ? parsed.sender
        : undefined

  if (!text) {
    sendJson(res, 400, { ok: false, error: 'Missing message text' })
    return
  }

  const event = await bridge.handleInboundMessage({
    channelId: channel.id,
    threadId,
    senderName,
    text,
  })

  if (event.routedToType === 'ignored') {
    sendJson(res, 200, { ok: true, ignored: true, eventId: event.id })
    return
  }

  sendJson(res, 202, {
    ok: true,
    eventId: event.id,
    routedToType: event.routedToType,
    ...(event.taskId ? { taskId: event.taskId } : {}),
    ...(event.teamRunId ? { teamRunId: event.teamRunId } : {}),
    reusedSession: event.reusedSession,
  })
}
