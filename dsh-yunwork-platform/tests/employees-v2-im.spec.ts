import { EventEmitter } from 'node:events'
import { mkdtempSync, rmSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { DigitalEmployeeImBridge, handleImInboundHttpRequest } from '../src/host/employees/im-bridge.js'
import { DigitalEmployeeRuntime } from '../src/host/employees/runner.js'
import { DigitalEmployeeTeamRegistry, DigitalEmployeeTeamRunner } from '../src/host/employees/teams.js'

const tempDirs: string[] = []

function makeTempDir(): string {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'yunwork-im-'))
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

function createMockHttp(options: {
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
  let raw = ''
  const res = {
    get statusCode() {
      return statusCode
    },
    set statusCode(code: number) {
      statusCode = code
    },
    setHeader() {},
    end(chunk?: string) {
      if (chunk) raw += chunk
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
      json: raw ? (JSON.parse(raw) as Record<string, unknown>) : undefined,
    }),
  }
}

describe('V2-C Unified IM Inbound Adapter', () => {
  it('supports channel CRUD, token rotation, and timingSafeEqual verification', async () => {
    const dir = makeTempDir()
    const runtime = new DigitalEmployeeRuntime({ profileDir: dir })
    const teamRegistry = new DigitalEmployeeTeamRegistry({ profileDir: dir })
    const teamRunner = new DigitalEmployeeTeamRunner({ profileDir: dir, teamRegistry, employeeRuntime: runtime })
    const bridge = new DigitalEmployeeImBridge({ profileDir: dir, employeeRuntime: runtime, teamRegistry, teamRunner })

    const created = await bridge.saveChannel({ name: '企微研发群', platform: 'wecom' })
    expect(created.createdToken).toMatch(/^yim_/)
    expect(await bridge.verifyChannelToken(created.channel.id, created.createdToken!)).not.toBeNull()
    expect(await bridge.verifyChannelToken(created.channel.id, 'wrong')).toBeNull()

    const rotated = await bridge.saveChannel({
      id: created.channel.id,
      name: '企微研发群',
      rotateToken: true,
    })
    expect(rotated.createdToken).toBeTruthy()
    expect(rotated.createdToken).not.toBe(created.createdToken)
    expect(await bridge.verifyChannelToken(created.channel.id, created.createdToken!)).toBeNull()
    expect(await bridge.verifyChannelToken(created.channel.id, rotated.createdToken!)).not.toBeNull()

    expect(await bridge.deleteChannel(created.channel.id)).toBe(true)
    bridge.dispose()
    teamRunner.dispose()
    runtime.dispose()
  })

  it('routes by priority (@mention > keyword > thread binding > default > ignored) and reuses sessionId', async () => {
    const dir = makeTempDir()
    const runtime = new DigitalEmployeeRuntime({ profileDir: dir })
    const teamRegistry = new DigitalEmployeeTeamRegistry({ profileDir: dir })
    const teamRunner = new DigitalEmployeeTeamRunner({ profileDir: dir, teamRegistry, employeeRuntime: runtime })
    const bridge = new DigitalEmployeeImBridge({ profileDir: dir, employeeRuntime: runtime, teamRegistry, teamRunner })

    const empA = (await runtime.registry.save({ name: '小研', roleTitle: '研发' })).employee
    const empB = (await runtime.registry.save({ name: '小数', roleTitle: '数据' })).employee

    let sid = 1
    let failFirstReuse = false
    runtime.setSessionController({
      create: async () => ({ sessionId: `sess-im-${sid++}` }),
      prompt: async (req) => {
        if (failFirstReuse && req.sessionId === 'sess-im-1') {
          throw new Error('session expired')
        }
        return { accepted: true }
      },
    })

    const ch = (
      await bridge.saveChannel({
        name: '综合群',
        platform: 'feishu',
        defaultEmployeeId: empB.id,
        keywordRoutes: [{ keyword: '报表', employeeId: empB.id }],
      })
    ).channel

    // 1. @小研 wins over keyword 报表
    const ev1 = await bridge.handleInboundMessage({
      channelId: ch.id,
      threadId: 'thread-1',
      senderName: '张三',
      text: '@小研 看一下这个报表问题',
    })
    expect(ev1.routedToId).toBe(empA.id)
    expect(ev1.sessionId).toBe('sess-im-1')
    expect(ev1.reusedSession).toBe(false)
    await runtime.onSessionEvent({ id: 'sess-im-1' }, { type: 'turn/end', reason: { kind: 'completed' } })

    // 2. Follow-up in same thread-1 without @mention reuses empA and sess-im-1
    const ev2 = await bridge.handleInboundMessage({
      channelId: ch.id,
      threadId: 'thread-1',
      text: '继续帮我查下日志',
    })
    expect(ev2.routedToId).toBe(empA.id)
    expect(ev2.sessionId).toBe('sess-im-1')
    expect(ev2.reusedSession).toBe(true)
    await runtime.onSessionEvent({ id: 'sess-im-1' }, { type: 'turn/end', reason: { kind: 'completed' } })

    // 3. If old session fails, gracefully falls back to a new session
    failFirstReuse = true
    const ev3 = await bridge.handleInboundMessage({
      channelId: ch.id,
      threadId: 'thread-1',
      text: '再来一次',
    })
    expect(ev3.sessionId).toBe('sess-im-2')
    expect(ev3.reusedSession).toBe(false)

    // 4. Channel without default or match -> ignored
    const chEmpty = (await bridge.saveChannel({ name: '空群', platform: 'generic' })).channel
    const evIgnored = await bridge.handleInboundMessage({
      channelId: chEmpty.id,
      threadId: 't-x',
      text: '随便聊聊',
    })
    expect(evIgnored.routedToType).toBe('ignored')

    bridge.dispose()
    teamRunner.dispose()
    runtime.dispose()
  })

  it('handles anonymous HTTP inbound requests and outbound callbacks safely', async () => {
    const dir = makeTempDir()
    const runtime = new DigitalEmployeeRuntime({ profileDir: dir })
    const teamRegistry = new DigitalEmployeeTeamRegistry({ profileDir: dir })
    const teamRunner = new DigitalEmployeeTeamRunner({ profileDir: dir, teamRegistry, employeeRuntime: runtime })

    const fetchMock = vi.fn(async () => new Response('ok', { status: 200 }))
    const bridge = new DigitalEmployeeImBridge({
      profileDir: dir,
      employeeRuntime: runtime,
      teamRegistry,
      teamRunner,
      fetchFn: fetchMock as unknown as typeof fetch,
    })

    const emp = (await runtime.registry.save({ name: '客服', roleTitle: '客服' })).employee
    runtime.setSessionController({
      create: async () => ({ sessionId: 'sess-http-1' }),
      prompt: async () => ({ accepted: true }),
    })

    const created = await bridge.saveChannel({
      name: 'HTTP 群',
      platform: 'generic',
      defaultEmployeeId: emp.id,
      outboundWebhookUrl: 'https://example.com/im-reply',
    })
    const token = created.createdToken!

    const getCase = createMockHttp({ method: 'GET', url: `/api/yunwork/im/inbound/${created.channel.id}` })
    await handleImInboundHttpRequest(bridge, getCase.req, getCase.res)
    expect(getCase.getResult().statusCode).toBe(405)

    const badAuth = createMockHttp({
      method: 'POST',
      url: `/api/yunwork/im/inbound/${created.channel.id}`,
      headers: { authorization: 'Bearer bad' },
    })
    await handleImInboundHttpRequest(bridge, badAuth.req, badAuth.res)
    expect(badAuth.getResult().statusCode).toBe(401)

    const okCase = createMockHttp({
      method: 'POST',
      url: `/api/yunwork/im/inbound/${created.channel.id}`,
      headers: { 'x-yunwork-token': token },
      body: JSON.stringify({ threadId: 't-http', senderName: '李四', text: '你好' }),
    })
    okCase.emitBody()
    await handleImInboundHttpRequest(bridge, okCase.req, okCase.res)
    expect(okCase.getResult().statusCode).toBe(202)

    // Complete task -> triggers outbound callback
    await runtime.onSessionEvent(
      { id: 'sess-http-1' },
      { type: 'assistant/message', message: { content: '已收到，正在处理' } },
    )
    await runtime.onSessionEvent({ id: 'sess-http-1' }, { type: 'turn/end', reason: { kind: 'completed' } })
    await new Promise((r) => setTimeout(r, 30))

    expect(fetchMock).toHaveBeenCalledTimes(1)
    const events = await bridge.listEvents({ channelId: created.channel.id })
    expect(events[0]?.outboundStatus).toBe('sent')

    bridge.dispose()
    teamRunner.dispose()
    runtime.dispose()
  })

  it('falls back to a new session when the previous task on the same thread is still running', async () => {
    const dir = makeTempDir()
    const runtime = new DigitalEmployeeRuntime({ profileDir: dir })
    const teamRegistry = new DigitalEmployeeTeamRegistry({ profileDir: dir })
    const teamRunner = new DigitalEmployeeTeamRunner({ profileDir: dir, teamRegistry, employeeRuntime: runtime })
    const bridge = new DigitalEmployeeImBridge({ profileDir: dir, employeeRuntime: runtime, teamRegistry, teamRunner })

    const emp = (await runtime.registry.save({ name: '值班员', roleTitle: '运维' })).employee
    let sid = 1
    runtime.setSessionController({
      create: async () => ({ sessionId: `sess-conc-im-${sid++}` }),
      prompt: async () => ({ accepted: true }),
    })

    const ch = (
      await bridge.saveChannel({
        name: '并发群',
        platform: 'wecom',
        defaultEmployeeId: emp.id,
      })
    ).channel

    // First message starts sess-conc-im-1 (still running, no turn/end yet)
    const ev1 = await bridge.handleInboundMessage({
      channelId: ch.id,
      threadId: 'thread-busy',
      text: '任务1',
    })
    expect(ev1.sessionId).toBe('sess-conc-im-1')
    expect(ev1.reusedSession).toBe(false)

    // Second message on same thread while first is still running -> must NOT clobber sess-conc-im-1
    const ev2 = await bridge.handleInboundMessage({
      channelId: ch.id,
      threadId: 'thread-busy',
      text: '任务2',
    })
    expect(ev2.sessionId).toBe('sess-conc-im-2')
    expect(ev2.reusedSession).toBe(false)

    await runtime.onSessionEvent(
      { id: 'sess-conc-im-1' },
      { type: 'assistant/message', message: { content: [{ type: 'text', text: '结果1' }] } },
    )
    await runtime.onSessionEvent({ id: 'sess-conc-im-1' }, { type: 'turn/end', reason: { kind: 'completed' } })

    await runtime.onSessionEvent(
      { id: 'sess-conc-im-2' },
      { type: 'assistant/message', message: { content: [{ type: 'text', text: '结果2' }] } },
    )
    await runtime.onSessionEvent({ id: 'sess-conc-im-2' }, { type: 'turn/end', reason: { kind: 'completed' } })

    const t1 = await runtime.taskStore.get(ev1.taskId!)
    const t2 = await runtime.taskStore.get(ev2.taskId!)
    expect(t1?.output).toBe('结果1')
    expect(t2?.output).toBe('结果2')

    bridge.dispose()
    teamRunner.dispose()
    runtime.dispose()
  })
})
