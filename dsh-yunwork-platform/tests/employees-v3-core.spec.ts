import { mkdtempSync, rmSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { EmployeeAiDrafter } from '../src/host/employees/ai-drafter.js'
import {
  exportEmployeeBundle,
  exportTeamBundle,
  importEmployeeBundle,
  importTeamBundle,
} from '../src/host/employees/bundles.js'
import { EmployeeMemoryStore } from '../src/host/employees/memory.js'
import { DigitalEmployeeRegistry } from '../src/host/employees/registry.js'
import { DigitalEmployeeTeamRegistry } from '../src/host/employees/teams.js'

const tempDirs: string[] = []

function makeTempDir(): string {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'yunwork-v3-'))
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

describe('V3 AI Drafter, SOP Revisions & Share Bundles', () => {
  it('drafts employee and team SOP via LLM and gracefully falls back to heuristic on error', async () => {
    const llmDrafter = new EmployeeAiDrafter({
      llmComplete: async (_sys, user) => {
        if (user.includes('团队')) {
          return JSON.stringify({
            name: 'AI 研发团',
            description: '自动化研发团队',
            mode: 'sequential',
            steps: [
              {
                roleLabel: '方案',
                suggestedEmployeeName: '架构师',
                instructionTemplate: '{{goal}}',
                requireHumanConfirm: true,
              },
            ],
          })
        }
        return JSON.stringify({
          name: 'AI 小研',
          roleTitle: '研发工程师',
          responsibilities: '负责代码审查',
          workflow: '1. 审查 2. 汇报',
          redlines: '禁止提交',
          approvalPolicy: 'ask_high_risk',
          skillIds: ['code-review', 'nonexistent-skill'],
          connectorIds: ['wecom'],
        })
      },
    })

    const empRes = await llmDrafter.draftEmployee('帮我建一个代码审查员', {
      availableSkills: [{ id: 'code-review', name: '代码审查' }],
      availableConnectors: [{ id: 'wecom', name: '企业微信' }],
    })
    expect(empRes.source).toBe('llm')
    expect(empRes.draft.skillIds).toEqual(['code-review'])

    const teamRes = await llmDrafter.draftTeamSop('帮我建一个研发团队', { existingEmployees: [] })
    expect(teamRes.source).toBe('llm')
    expect(teamRes.draft.steps).toHaveLength(1)

    // Fallback on throwing / malformed LLM
    const brokenDrafter = new EmployeeAiDrafter({
      llmComplete: async () => '{ broken json',
    })
    const fallbackEmp = await brokenDrafter.draftEmployee('需要一个每天写周报的运营专员', {
      availableSkills: [],
      availableConnectors: [],
    })
    expect(fallbackEmp.source).toBe('heuristic')
    expect(fallbackEmp.warning).toContain('降级')

    const fallbackTeam = await brokenDrafter.draftTeamSop('并行多视角调研竞品', {
      existingEmployees: [],
    })
    expect(fallbackTeam.source).toBe('heuristic')
    expect(fallbackTeam.draft.mode).toBe('parallel')
  })

  it('tracks team SOP revisions, ignores enabled-only toggle, and supports rollback', async () => {
    const dir = makeTempDir()
    const teamRegistry = new DigitalEmployeeTeamRegistry({ profileDir: dir })

    const v1 = await teamRegistry.save({
      name: '版本团队',
      description: '初版',
      mode: 'sequential',
      steps: [{ employeeId: 'emp_1', roleLabel: '初版步骤', instructionTemplate: '{{goal}}' }],
    })
    expect(v1.revisions).toHaveLength(1)
    const rev1 = v1.currentRevisionId!

    const v2 = await teamRegistry.save({
      id: v1.id,
      name: '版本团队 v2',
      description: '新版',
      mode: 'parallel',
      steps: [{ employeeId: 'emp_1', roleLabel: '新版步骤', instructionTemplate: '{{goal}}' }],
    })
    expect(v2.revisions).toHaveLength(2)

    // Toggle enabled only -> must NOT append revision
    const toggled = await teamRegistry.save({
      id: v1.id,
      name: v2.name,
      description: v2.description,
      mode: v2.mode,
      enabled: false,
      steps: v2.steps,
    })
    expect(toggled.revisions).toHaveLength(2)

    const rolled = await teamRegistry.rollback(v1.id, rev1)
    expect(rolled.name).toBe('版本团队')
    expect(rolled.mode).toBe('sequential')
    expect(rolled.revisions).toHaveLength(3)
  })

  it('exports sanitized employee bundle without secrets/cwd and imports into new employee', async () => {
    const dir = makeTempDir()
    const registry = new DigitalEmployeeRegistry({ profileDir: dir })
    const memoryStore = new EmployeeMemoryStore({ profileDir: dir })

    const { employee } = await registry.save({
      name: '导出员工',
      roleTitle: '运维',
      cwd: 'C:\\secret\\workspace',
      triggers: [
        {
          type: 'webhook',
          label: 'Hook',
          promptTemplate: 'hi {{payload}}',
        },
      ],
    })
    await memoryStore.save(employee.id, {
      title: '启用记忆',
      category: 'guideline',
      content: '只读操作',
      enabled: true,
    })

    const bundle = exportEmployeeBundle(employee, await memoryStore.list(employee.id))
    const rawJson = JSON.stringify(bundle)
    expect(rawJson).not.toContain('webhookTokenHash')
    expect(rawJson).not.toContain('webhookTokenPreview')
    expect(rawJson).not.toContain('C:\\secret\\workspace')

    const imported = await importEmployeeBundle(bundle, registry, memoryStore)
    expect(imported.employee.id).not.toBe(employee.id)
    expect(imported.importedMemoriesCount).toBe(1)
    expect(Object.keys(imported.createdWebhookTokens)).toHaveLength(1)
  })

  it('exports and imports team bundle into empty registry and rejects invalid schemaVersion', async () => {
    const dir1 = makeTempDir()
    const reg1 = new DigitalEmployeeRegistry({ profileDir: dir1 })
    const teamReg1 = new DigitalEmployeeTeamRegistry({ profileDir: dir1 })

    const e1 = (await reg1.save({ name: '策划', roleTitle: '产品' })).employee
    const team = await teamReg1.save({
      name: '分享团队',
      mode: 'sequential',
      steps: [{ employeeId: e1.id, roleLabel: '策划', instructionTemplate: '{{goal}}' }],
    })

    const bundle = await exportTeamBundle(team, reg1)

    const dir2 = makeTempDir()
    const reg2 = new DigitalEmployeeRegistry({ profileDir: dir2 })
    const teamReg2 = new DigitalEmployeeTeamRegistry({ profileDir: dir2 })

    const imported = await importTeamBundle(bundle, teamReg2, reg2)
    expect(imported.createdEmployeesCount).toBe(1)
    expect(imported.team.steps[0]?.employeeId).not.toBe(e1.id)
    expect((await reg2.list()).length).toBe(1)

    await expect(
      importTeamBundle({ schemaVersion: 99, kind: 'yunwork-team-bundle' }, teamReg2, reg2),
    ).rejects.toThrow()
  })

  it('supports dynamic setLlmComplete binding/unbinding and strips invalid cronExpr from LLM draft', async () => {
    const drafter = new EmployeeAiDrafter()
    expect(
      (await drafter.draftEmployee('研发助手', { availableSkills: [], availableConnectors: [] })).source,
    ).toBe('heuristic')

    drafter.setLlmComplete(async () =>
      JSON.stringify({
        name: '动态绑定员',
        roleTitle: '研发',
        responsibilities: '写代码',
        workflow: '1. 写 2. 测',
        redlines: '无',
        approvalPolicy: 'ask_high_risk',
        skillIds: [],
        connectorIds: [],
        suggestedTrigger: {
          type: 'cron',
          label: '坏定时',
          cronExpr: '99 99 * * *',
          promptTemplate: 'hi',
        },
      }),
    )

    const boundRes = await drafter.draftEmployee('研发助手', {
      availableSkills: [],
      availableConnectors: [],
    })
    expect(boundRes.source).toBe('llm')
    expect(boundRes.draft.suggestedTrigger).toBeUndefined()

    drafter.setLlmComplete(undefined)
    const unboundRes = await drafter.draftEmployee('研发助手', {
      availableSkills: [],
      availableConnectors: [],
    })
    expect(unboundRes.source).toBe('heuristic')

    const teamRes = await drafter.draftTeamSop(
      '请帮我创建一个每天早上自动巡检线上报错日志并生成日报发送给研发群的复杂任务',
      { existingEmployees: [] },
    )
    expect(teamRes.source).toBe('heuristic')
    expect(teamRes.draft.name.length).toBeLessThanOrEqual(18)
    expect(teamRes.draft.name.endsWith('协作流程')).toBe(true)
  })
})
