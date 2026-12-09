import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import { computeNextRunAt, matchesCron, validateCronExpr } from '../src/host/employees/cron.js'
import { EmployeeMemoryStore } from '../src/host/employees/memory.js'
import { DigitalEmployeeRegistry } from '../src/host/employees/registry.js'
import { EmployeeScheduler } from '../src/host/employees/scheduler.js'
import { AtomicJsonStore } from '../src/host/employees/store.js'
import type { InstalledExpertRecord } from '../src/host/resources.js'

const tempDirs: string[] = []

function makeTempDir(): string {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'yunwork-emp-'))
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

describe('AtomicJsonStore', () => {
  it('serializes concurrent updates without losing any write', async () => {
    const dir = makeTempDir()
    const filePath = path.join(dir, 'counter.json')
    const store = new AtomicJsonStore({
      filePath,
      schema: z.object({ count: z.number(), items: z.array(z.number()) }),
      createDefault: () => ({ count: 0, items: [] }),
    })

    await Promise.all(
      Array.from({ length: 20 }, (_, i) =>
        store.update(async (cur) => {
          await new Promise((resolve) => setTimeout(resolve, i % 3))
          return {
            count: cur.count + 1,
            items: [...cur.items, i],
          }
        }),
      ),
    )

    const final = await store.read()
    expect(final.count).toBe(20)
    expect(final.items).toHaveLength(20)
  })

  it('backs up corrupt JSON files and recovers default state', async () => {
    const dir = makeTempDir()
    const filePath = path.join(dir, 'corrupt.json')
    writeFileSync(filePath, '{ invalid json !!!', 'utf8')

    const store = new AtomicJsonStore({
      filePath,
      schema: z.object({ ok: z.boolean() }),
      createDefault: () => ({ ok: true }),
      now: () => 1234567890,
    })

    const value = await store.read()
    expect(value).toEqual({ ok: true })
    const files = readdirSync(dir)
    expect(files).toContain('corrupt.json.corrupt.1234567890')
  })
})

describe('DigitalEmployeeRegistry', () => {
  it('supports templates, CRUD, and creating from InstalledExpertRecord', async () => {
    const dir = makeTempDir()
    const registry = new DigitalEmployeeRegistry({ profileDir: dir })

    const templates = registry.listTemplates()
    expect(templates).toHaveLength(10)
    expect(templates.every((t) => typeof t.category === 'string' && t.category.length > 0)).toBe(true)

    const { employee } = await registry.save({
      name: '小研',
      roleTitle: '研发工程师',
      responsibilities: '负责日常 PR 审查与单测修复',
      approvalPolicy: 'ask_high_risk',
    })
    expect(employee.id).toMatch(/^emp_/)
    expect((await registry.list()).length).toBe(1)

    const expert: InstalledExpertRecord = {
      id: 'exp-1',
      safeId: 'exp-1',
      kind: 'expert',
      name: '架构专家',
      summary: '系统架构评审',
      promptBody: '负责系统架构设计与风险识别',
      installedAt: '2026-12-07T00:00:00.000Z',
    }
    const fromExpert = await registry.createFromExpert(expert)
    expect(fromExpert.employee.sourceExpertId).toBe('exp-1')
    expect(fromExpert.employee.responsibilities).toBe('负责系统架构设计与风险识别')

    expect(await registry.delete(employee.id)).toBe(true)
    expect(await registry.get(employee.id)).toBeUndefined()
  })

  it('generates hashed webhook tokens and verifies with timingSafeEqual', async () => {
    const dir = makeTempDir()
    const registry = new DigitalEmployeeRegistry({ profileDir: dir })

    const created = await registry.save({
      name: 'Webhook 助手',
      roleTitle: '自动化接收',
      triggers: [
        {
          id: 'trg-hook-1',
          type: 'webhook',
          enabled: true,
          label: 'GitHub Push',
          promptTemplate: '处理推送事件',
        },
      ],
    })

    const plaintext = created.generatedWebhookTokens['trg-hook-1'] ?? ''
    expect(plaintext).toBeTruthy()
    const firstTrigger = created.employee.triggers[0]
    expect(firstTrigger).toBeDefined()
    expect(firstTrigger?.webhookTokenHash).toBeTruthy()
    expect(firstTrigger?.webhookTokenHash).not.toBe(plaintext)
    expect(firstTrigger?.webhookTokenPreview).toContain('...')

    const valid = await registry.verifyWebhookToken('trg-hook-1', plaintext)
    expect(valid?.employee.id).toBe(created.employee.id)

    expect(await registry.verifyWebhookToken('trg-hook-1', 'wrong-token')).toBeNull()

    // Disabling trigger rejects verification
    await registry.save({
      id: created.employee.id,
      name: created.employee.name,
      roleTitle: created.employee.roleTitle,
      triggers: [
        {
          id: 'trg-hook-1',
          type: 'webhook',
          enabled: false,
          label: 'GitHub Push',
          promptTemplate: '处理推送事件',
        },
      ],
    })
    expect(await registry.verifyWebhookToken('trg-hook-1', plaintext)).toBeNull()
  })
})

describe('EmployeeMemoryStore', () => {
  it('tracks revisions, excludes disabled entries, supports rollback, and enforces maxChars', async () => {
    const dir = makeTempDir()
    let tick = 1
    const memoryStore = new EmployeeMemoryStore({
      profileDir: dir,
      maxRevisions: 5,
      now: () => `2026-12-07T10:00:0${tick++}.000Z`,
    })

    const v1 = await memoryStore.save('emp-1', {
      title: '代码规范',
      category: 'guideline',
      content: '所有函数必须有清晰类型定义',
    })
    const rev1 = v1.currentRevisionId

    const v2 = await memoryStore.save('emp-1', {
      id: v1.id,
      title: '代码规范',
      category: 'guideline',
      content: '所有函数必须有清晰类型定义，且禁止使用 any',
      reason: '补充 any 限制',
    })
    expect(v2.revisions).toHaveLength(2)

    await memoryStore.save('emp-1', {
      title: '已禁用条目',
      category: 'preference',
      content: '这条不应该出现在上下文中',
      enabled: false,
    })

    const ctxBefore = await memoryStore.buildPromptContext('emp-1', 4000)
    expect(ctxBefore).toContain('禁止使用 any')
    expect(ctxBefore).not.toContain('已禁用条目')

    const rolled = await memoryStore.rollback('emp-1', v1.id, rev1, '恢复初版')
    expect(rolled.content).toBe('所有函数必须有清晰类型定义')
    expect(rolled.revisions).toHaveLength(3)

    const truncated = await memoryStore.buildPromptContext('emp-1', 35)
    expect(truncated.length).toBeLessThanOrEqual(35)

    // Toggling enabled without content change does NOT append a new revision
    const toggled = await memoryStore.save('emp-1', {
      id: v1.id,
      title: rolled.title,
      category: rolled.category,
      content: rolled.content,
      enabled: false,
    })
    expect(toggled.revisions).toHaveLength(3)

    // maxChars smaller than header still obeys maxChars
    const tiny = await memoryStore.buildPromptContext('emp-1', 5)
    expect(tiny.length).toBeLessThanOrEqual(5)
  })
})

describe('Cron parser & EmployeeScheduler', () => {
  it('validates and matches 5-field cron expressions and rejects invalid cron on save', async () => {
    expect(validateCronExpr('*/15 9-18 * * 1-5')).toBe(true)
    expect(validateCronExpr('0 0 1,15 * 0,7')).toBe(true)
    expect(validateCronExpr('60 * * * *')).toBe(false)
    expect(validateCronExpr('* * *')).toBe(false)

    // 2026-12-07 is Monday (dayOfWeek = 1)
    const mondayMorning = new Date(2026, 11, 7, 9, 30, 0)
    expect(matchesCron('*/15 9-18 * * 1-5', mondayMorning)).toBe(true)
    expect(matchesCron('0 9 * * 1-5', mondayMorning)).toBe(false)

    const next = computeNextRunAt(
      { type: 'cron', cronExpr: '45 9 * * 1-5' },
      mondayMorning,
    )
    expect(next?.getHours()).toBe(9)
    expect(next?.getMinutes()).toBe(45)

    // Impossible date (Feb 30) finishes in < 10ms with pruning
    const t0 = Date.now()
    const impossible = computeNextRunAt({ type: 'cron', cronExpr: '0 0 30 2 *' }, mondayMorning)
    expect(impossible).toBeUndefined()
    expect(Date.now() - t0).toBeLessThan(10)

    const dir = makeTempDir()
    const registry = new DigitalEmployeeRegistry({ profileDir: dir })
    await expect(
      registry.save({
        name: '坏 Cron',
        roleTitle: '测试',
        triggers: [
          {
            type: 'cron',
            label: 'bad',
            promptTemplate: 'hi',
            cronExpr: 'invalid cron',
          },
        ],
      }),
    ).rejects.toThrow(/Cron/)
  })

  it('catches onTrigger errors without unhandled rejection and continues next minute', async () => {
    const dir = makeTempDir()
    const registry = new DigitalEmployeeRegistry({ profileDir: dir })
    await registry.save({
      name: '容错调度员',
      roleTitle: '巡检',
      triggers: [
        {
          id: 'trg-err-1',
          type: 'cron',
          enabled: true,
          label: '每分钟',
          promptTemplate: '执行巡检',
          cronExpr: '* * * * *',
        },
      ],
    })

    let calls = 0
    const scheduler = new EmployeeScheduler({
      registry,
      onTrigger: async () => {
        calls += 1
        if (calls === 1) throw new Error('boom')
      },
    })

    expect(await scheduler.tick(new Date(2026, 11, 7, 10, 1, 0))).toBe(0)
    expect(await scheduler.tick(new Date(2026, 11, 7, 10, 2, 0))).toBe(1)
    expect(calls).toBe(2)
    scheduler.dispose()
  })

  it('deduplicates triggers within the same minute and cleans up on stop', async () => {
    const dir = makeTempDir()
    const registry = new DigitalEmployeeRegistry({ profileDir: dir })
    await registry.save({
      name: '定时巡检员',
      roleTitle: '巡检',
      triggers: [
        {
          id: 'trg-cron-1',
          type: 'cron',
          enabled: true,
          label: '每分钟',
          promptTemplate: '执行巡检',
          cronExpr: '* * * * *',
        },
      ],
    })

    const onTrigger = vi.fn()
    const scheduler = new EmployeeScheduler({ registry, onTrigger, tickIntervalMs: 30_000 })

    const t1 = new Date(2026, 11, 7, 10, 5, 10)
    const t2SameMinute = new Date(2026, 11, 7, 10, 5, 45)
    const t3NextMinute = new Date(2026, 11, 7, 10, 6, 5)

    expect(await scheduler.tick(t1)).toBe(1)
    expect(await scheduler.tick(t2SameMinute)).toBe(0)
    expect(await scheduler.tick(t3NextMinute)).toBe(1)
    expect(onTrigger).toHaveBeenCalledTimes(2)

    scheduler.start()
    expect(scheduler.isRunning()).toBe(true)
    scheduler.stop()
    expect(scheduler.isRunning()).toBe(false)
    scheduler.dispose()
  })

  it('provides preset templates across all 4 DigitalEmployeeCategory values', async () => {
    const dir = makeTempDir()
    const registry = new DigitalEmployeeRegistry({ profileDir: dir })
    const templates = registry.listTemplates()
    expect(templates.length).toBeGreaterThanOrEqual(10)
    for (const cat of ['engineering', 'product_design', 'data_ops', 'support_collab'] as const) {
      expect(templates.some((t) => t.category === cat)).toBe(true)
    }
  })
})
