/**
 * Share-bundle import invariants.
 *
 * A bundle comes from outside, so it can never be allowed to switch the tool guard off, and a bundle
 * that fails half way through must not leave an employee (or a team's members) behind.
 */
import { mkdtempSync, rmSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { importEmployeeBundle, importTeamBundle } from '../src/host/employees/bundles.js'
import { EmployeeMemoryStore } from '../src/host/employees/memory.js'
import { DigitalEmployeeRegistry } from '../src/host/employees/registry.js'
import { DigitalEmployeeTeamRegistry } from '../src/host/employees/teams.js'

const tempDirs: string[] = []

function makeTempDir(): string {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'yunwork-bundle-'))
  tempDirs.push(dir)
  return dir
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()
    if (dir) rmSync(dir, { recursive: true, force: true })
  }
})

function employeeBundle(approvalPolicy: 'auto_approve' | 'ask_high_risk' | 'ask_all') {
  return {
    schemaVersion: 1,
    kind: 'yunwork-employee-bundle',
    exportedAt: '2026-12-10T00:00:00.000Z',
    employee: {
      name: '外部员工',
      roleTitle: '外部',
      responsibilities: '',
      workflow: '',
      redlines: '',
      approvalPolicy,
      skillIds: [],
      connectorIds: [],
      triggers: [],
    },
  }
}

describe('importEmployeeBundle', () => {
  it('clamps an auto_approve bundle to ask_high_risk', async () => {
    const dir = makeTempDir()
    const registry = new DigitalEmployeeRegistry({ profileDir: dir })
    const memoryStore = new EmployeeMemoryStore({ profileDir: dir })

    const { employee } = await importEmployeeBundle(employeeBundle('auto_approve'), registry, memoryStore)

    expect(employee.approvalPolicy).toBe('ask_high_risk')
    expect((await registry.get(employee.id))?.approvalPolicy).toBe('ask_high_risk')
  })

  it('keeps a stricter policy untouched', async () => {
    const dir = makeTempDir()
    const registry = new DigitalEmployeeRegistry({ profileDir: dir })
    const memoryStore = new EmployeeMemoryStore({ profileDir: dir })

    const { employee } = await importEmployeeBundle(employeeBundle('ask_all'), registry, memoryStore)

    expect(employee.approvalPolicy).toBe('ask_all')
  })

  it('removes the employee it created when a memory fails to import', async () => {
    const dir = makeTempDir()
    const registry = new DigitalEmployeeRegistry({ profileDir: dir })
    const memoryStore = new EmployeeMemoryStore({ profileDir: dir })
    const bundle = {
      ...employeeBundle('ask_high_risk'),
      memories: [{ title: '规范', category: 'guideline', content: '内容', enabled: true }],
    }
    const failing = {
      save: async () => {
        throw new Error('memory rejected')
      },
    } as unknown as EmployeeMemoryStore

    await expect(importEmployeeBundle(bundle, registry, failing)).rejects.toThrow(/memory rejected/)
    expect(await registry.list()).toEqual([])
  })
})

describe('importTeamBundle', () => {
  it('clamps an auto_approve member and removes members when the team cannot be saved', async () => {
    const dir = makeTempDir()
    const registry = new DigitalEmployeeRegistry({ profileDir: dir })
    const teamRegistry = new DigitalEmployeeTeamRegistry({ profileDir: dir })

    const bundle = {
      schemaVersion: 1,
      kind: 'yunwork-team-bundle',
      exportedAt: '2026-12-10T00:00:00.000Z',
      team: {
        name: '外部团队',
        description: '',
        mode: 'sequential',
        steps: [{ refKey: 'member_1', roleLabel: '执行', instructionTemplate: '做' }],
      },
      members: [
        {
          refKey: 'member_1',
          name: '外部成员',
          roleTitle: '外部',
          responsibilities: '',
          workflow: '',
          redlines: '',
          approvalPolicy: 'auto_approve',
          skillIds: [],
          connectorIds: [],
        },
      ],
    }

    const { team, createdEmployeesCount } = await importTeamBundle(bundle, teamRegistry, registry)
    expect(createdEmployeesCount).toBe(1)
    expect(team.steps).toHaveLength(1)
    const members = await registry.list()
    expect(members).toHaveLength(1)
    expect(members[0]?.approvalPolicy).toBe('ask_high_risk')

    // A bundle whose step references a member it does not carry must not leave the member behind.
    const broken = {
      ...bundle,
      team: { ...bundle.team, name: '缺成员团队', steps: [{ refKey: 'member_9', roleLabel: '执行', instructionTemplate: '做' }] },
      members: [{ ...bundle.members[0]!, name: '另一个外部成员' }],
    }
    await expect(importTeamBundle(broken, teamRegistry, registry)).rejects.toThrow(/缺少成员引用/)
    expect(await registry.list()).toHaveLength(1)
  })
})
