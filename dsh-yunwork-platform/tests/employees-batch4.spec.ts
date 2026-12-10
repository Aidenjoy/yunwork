import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { EmployeeMemoryStore, computeLineDiff, validateMemoryContentSecurity } from '../src/host/employees/memory.js'
import { collectHumanActions } from '../src/host/employees/board.js'
import { evaluateToolCall } from '../src/host/employees/security/evaluator.js'
import { categorizeTool } from '../src/host/employees/security/catalog.js'
import { SECURITY_SEVERITIES } from '../src/host/employees/security/rules.js'
import { EmployeeTaskStore } from '../src/host/employees/tasks.js'
import { DigitalEmployeeTeamRegistry } from '../src/host/employees/teams.js'
import type { DigitalEmployeeSecurityConfig } from '../src/shared.js'

const tempDirs: string[] = []
function makeTempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'yunwork-b4-'))
  tempDirs.push(dir)
  return dir
}

afterEach(() => {
  while (tempDirs.length > 0) {
    rmSync(tempDirs.pop()!, { recursive: true, force: true })
  }
})

describe('Batch 4: Memory diff, optimistic lock & security validation', () => {
  it('computes line-level diff and diffs revisions', async () => {
    const diff = computeLineDiff('a\nb\nc', 'a\nx\nc')
    expect(diff).toEqual([
      { type: 'same', text: 'a' },
      { type: 'del', text: 'b' },
      { type: 'add', text: 'x' },
      { type: 'same', text: 'c' },
    ])

    const dir = makeTempDir()
    const store = new EmployeeMemoryStore({ profileDir: dir })
    const v1 = await store.save('emp_1', { title: '规范', category: '自定义分类', content: 'line1\nline2' })
    const v2 = await store.save('emp_1', { id: v1.id, title: '规范', content: 'line1\nline3' })
    const revDiff = await store.diffRevisions('emp_1', v1.id, v1.currentRevisionId, v2.currentRevisionId)
    expect(revDiff.lines.some((l) => l.type === 'del' && l.text === 'line2')).toBe(true)
    expect(revDiff.lines.some((l) => l.type === 'add' && l.text === 'line3')).toBe(true)
  })

  it('rejects 409 optimistic lock conflict and blocks secrets/absolute paths', async () => {
    const dir = makeTempDir()
    const store = new EmployeeMemoryStore({ profileDir: dir })
    const v1 = await store.save('emp_1', { title: 'k', content: 'v1' })
    await store.save('emp_1', { id: v1.id, title: 'k', content: 'v2' })

    await expect(
      store.save('emp_1', { id: v1.id, title: 'k', content: 'v3', baseRevisionId: v1.currentRevisionId }),
    ).rejects.toMatchObject({ code: 'MEMORY_CONFLICT', status: 409 })

    expect(validateMemoryContentSecurity('sk-1234567890abcdef123456')).toMatchObject({
      ok: false,
      code: 'SECRET_DETECTED',
    })
    expect(validateMemoryContentSecurity('C:\\Users\\alice\\secret.txt')).toMatchObject({
      ok: false,
      code: 'ABS_PATH_DETECTED',
    })
  })
})

describe('Batch 4: Security 5 severities, catalog & Team unique Leader', () => {
  it('supports 5 security severities and categorizes grep/glob under search', () => {
    expect(SECURITY_SEVERITIES.map((s) => s.id)).toEqual(['CRITICAL', 'HIGH', 'MEDIUM', 'LOW', 'INFO'])
    expect(categorizeTool('grep_search')).toBe('search')
    expect(categorizeTool('glob')).toBe('search')
    expect(categorizeTool('read_file')).toBe('file')
  })

  it('enforces a single Leader per team on save', async () => {
    const dir = makeTempDir()
    const registry = new DigitalEmployeeTeamRegistry({ profileDir: dir })
    const saved = await registry.save({
      name: '研发组',
      description: 'desc',
      mode: 'sequential',
      steps: [
        { id: 's1', employeeId: 'e1', roleLabel: 'R1', instructionTemplate: 't1', isLeader: true },
        { id: 's2', employeeId: 'e2', roleLabel: 'R2', instructionTemplate: 't2', isLeader: true },
      ],
    })
    expect(saved.steps[0]?.isLeader).toBe(true)
    expect(saved.steps[1]?.isLeader).toBe(false)
  })
})

describe('QA 2.2.0 regression: Windows backslash dir, Chinese rollback reason', () => {
  it('intercepts child paths under Windows backslash protected directory', () => {
    const security: DigitalEmployeeSecurityConfig = {
      toolGuard: { enabled: false, disabledRuleIds: [] },
      fileGuard: { enabled: true, protectedPaths: ['C:\\Users\\ye.yang\\'], imWorkspaceOnly: false },
      toolPolicies: {},
      localSecurityMode: false,
    }
    const verdict = evaluateToolCall({
      toolName: 'read_file',
      args: { path: 'C:\\Users\\ye.yang\\secret.txt' },
      security,
      triggerType: 'manual',
      platform: 'win32',
    })
    expect(verdict).toMatchObject({ kind: 'ask', decidedBy: 'file-guard' })
  })

  it('uses Chinese default reason on memory rollback', async () => {
    const dir = makeTempDir()
    const store = new EmployeeMemoryStore({ profileDir: dir })
    const v1 = await store.save('emp_1', { title: 't', content: 'c1' })
    await store.save('emp_1', { id: v1.id, title: 't', content: 'c2' })
    const rolled = await store.rollback('emp_1', v1.id, v1.currentRevisionId)
    const lastRev = rolled.revisions[rolled.revisions.length - 1]
    expect(lastRev?.reason).toContain('回滚至版本')
  })

  it('preserves sourceTaskId on memory_proposal human actions', () => {
    const actions = collectHumanActions(
      [],
      [],
      [
        {
          id: 'prop_1',
          employeeId: 'emp_1',
          employeeName: '助手',
          action: 'add',
          title: '新规范',
          category: 'guideline',
          content: '内容',
          reason: '沉淀规范',
          taskId: 'tsk_abc',
          status: 'pending',
          createdAt: '2026-12-10T00:00:00Z',
        },
      ],
    )
    expect(actions[0]?.taskId).toBe('tsk_abc')
  })

  it('preserves multi-turn messages in DigitalEmployeeTaskStore without overwriting', async () => {
    const dir = makeTempDir()
    const store = new EmployeeTaskStore({ profileDir: dir })
    const t1 = await store.create({
      employeeId: 'emp_1',
      employeeName: '助手',
      triggerType: 'manual',
      prompt: '第一轮问题',
    })
    await store.update(t1.id, (cur) => ({
      ...cur,
      status: 'succeeded',
      output: '第一轮回答',
      messages: [
        { id: `${cur.id}-u1`, role: 'user', text: '第一轮问题', createdAt: cur.createdAt },
        { id: `${cur.id}-a1`, role: 'assistant', text: '第一轮回答', createdAt: cur.createdAt, status: 'succeeded' },
      ],
    }))
    const t2 = await store.update(t1.id, (cur) => ({
      ...cur,
      prompt: '第二轮问题',
      attempt: cur.attempt + 1,
      messages: [
        ...(cur.messages ?? []),
        { id: `${cur.id}-u2`, role: 'user', text: '第二轮问题', createdAt: cur.createdAt },
        { id: `${cur.id}-a2`, role: 'assistant', text: '第二轮回答', createdAt: cur.createdAt, status: 'succeeded' },
      ],
    }))
    expect(t2?.messages?.map((m) => m.text)).toEqual([
      '第一轮问题',
      '第一轮回答',
      '第二轮问题',
      '第二轮回答',
    ])
  })
})
