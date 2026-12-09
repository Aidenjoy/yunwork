import { randomUUID } from 'node:crypto'
import path from 'node:path'
import { z } from 'zod'
import type {
  DigitalEmployeeProfile,
  DigitalEmployeeTaskRun,
  EmployeeMemoryCategory,
  EmployeeMemoryEntry,
  EmployeeMemoryProposal,
  MemoryProposalStatus,
} from '../../shared.js'
import type { EmployeeMemoryStore } from './memory.js'
import { AtomicJsonStore, makeEmployeesFilePath } from './store.js'

const MemoryCategorySchema = z.enum(['guideline', 'preference', 'fact', 'lesson'])
const ProposalActionSchema = z.enum(['add', 'update', 'deprecate'])
const ProposalStatusSchema = z.enum(['pending', 'accepted', 'dismissed'])

export const EmployeeMemoryProposalSchema: z.ZodType<EmployeeMemoryProposal> = z.object({
  id: z.string().min(1),
  employeeId: z.string().min(1),
  employeeName: z.string().min(1),
  taskId: z.string().min(1),
  action: ProposalActionSchema,
  targetMemoryId: z.string().optional(),
  title: z.string().min(1).max(120),
  category: MemoryCategorySchema,
  content: z.string().min(1).max(4000),
  reason: z.string().max(500),
  status: ProposalStatusSchema,
  createdAt: z.string().min(1),
  resolvedAt: z.string().optional(),
})

const ProposalsListSchema = z.array(EmployeeMemoryProposalSchema)

const PROPOSAL_KEYWORDS = ['口径', '规范', '结论', '注意', '偏好', '记住', 'sop', '原则', '教训']

function extractCandidateBullets(output: string): string[] {
  const lines = output.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
  const candidates: string[] = []
  let inSection = false

  for (const line of lines) {
    if (/^#{1,4}\s*(经验沉淀|记忆建议|复盘总结)/.test(line)) {
      inSection = true
      continue
    }
    if (inSection && /^#{1,4}\s+/.test(line)) {
      inSection = false
    }
    const clean = line.replace(/^[-*•\d.]+\s*/, '').trim()
    if (!clean) continue
    if (inSection || PROPOSAL_KEYWORDS.some((kw) => clean.toLowerCase().includes(kw))) {
      candidates.push(clean)
    }
    if (candidates.length >= 3) break
  }

  return candidates
}

export class EmployeeMemoryProposalStore {
  private readonly store: AtomicJsonStore<EmployeeMemoryProposal[]>
  private readonly maxProposals: number
  private readonly now: () => string

  constructor(
    options: {
      readonly profileDir?: string | (() => string | undefined)
      readonly maxProposals?: number
      readonly now?: () => string
    } = {},
  ) {
    this.store = new AtomicJsonStore<EmployeeMemoryProposal[]>({
      filePath: makeEmployeesFilePath(options.profileDir, 'memory-proposals.json'),
      schema: ProposalsListSchema,
      createDefault: () => [],
    })
    this.maxProposals = Math.max(1, options.maxProposals ?? 300)
    this.now = options.now ?? (() => new Date().toISOString())
  }

  async list(filter?: {
    readonly employeeId?: string
    readonly status?: MemoryProposalStatus
  }): Promise<readonly EmployeeMemoryProposal[]> {
    const items = await this.store.read()
    let sorted = items.slice().sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    if (filter?.employeeId) {
      sorted = sorted.filter((p) => p.employeeId === filter.employeeId)
    }
    if (filter?.status) {
      sorted = sorted.filter((p) => p.status === filter.status)
    }
    return sorted
  }

  async proposeFromTask(
    task: DigitalEmployeeTaskRun,
    employee: DigitalEmployeeProfile,
    existingMemories: readonly EmployeeMemoryEntry[],
  ): Promise<readonly EmployeeMemoryProposal[]> {
    if (task.status !== 'succeeded' || !task.output?.trim()) {
      return []
    }

    const existing = await this.store.read()
    const alreadyForTask = existing.filter((p) => p.taskId === task.id)
    if (alreadyForTask.length > 0) {
      return alreadyForTask
    }

    const bullets = extractCandidateBullets(task.output)
    if (bullets.length === 0) return []

    const content = bullets.join('\n').slice(0, 4000)
    const firstLine = bullets[0] ?? '任务经验沉淀'
    const title = firstLine.slice(0, 48)
    const category: EmployeeMemoryCategory = firstLine.includes('偏好')
      ? 'preference'
      : firstLine.includes('口径') || firstLine.includes('规范')
        ? 'guideline'
        : 'lesson'

    const overlap = existingMemories.find(
      (m) =>
        m.enabled &&
        (m.title.toLowerCase().includes(title.slice(0, 8).toLowerCase()) ||
          title.toLowerCase().includes(m.title.slice(0, 8).toLowerCase())),
    )

    if (overlap && overlap.content.trim() === content.trim()) {
      return []
    }

    const proposal: EmployeeMemoryProposal = {
      id: `mprop_${randomUUID().slice(0, 8)}`,
      employeeId: employee.id,
      employeeName: employee.name,
      taskId: task.id,
      action: overlap ? 'update' : 'add',
      ...(overlap ? { targetMemoryId: overlap.id } : {}),
      title: overlap ? overlap.title : title,
      category,
      content,
      reason: `来自任务 ${task.id} 的交付经验提炼`,
      status: 'pending',
      createdAt: this.now(),
    }

    await this.store.update((items) => [proposal, ...items].slice(0, this.maxProposals))
    return [proposal]
  }

  async resolve(
    proposalId: string,
    decision: 'accept' | 'dismiss',
    memoryStore: EmployeeMemoryStore,
    override?: {
      readonly title?: string
      readonly content?: string
      readonly category?: EmployeeMemoryCategory
    },
  ): Promise<EmployeeMemoryProposal> {
    const items = await this.store.read()
    const target = items.find((p) => p.id === proposalId)
    if (!target) throw new Error(`记忆提案不存在：${proposalId}`)
    if (target.status !== 'pending') {
      throw new Error(`记忆提案当前状态为 ${target.status}，无法重复处理`)
    }

    if (decision === 'accept') {
      if (target.action === 'deprecate' && target.targetMemoryId) {
        const list = await memoryStore.list(target.employeeId)
        const mem = list.find((m) => m.id === target.targetMemoryId)
        if (mem) {
          await memoryStore.save(target.employeeId, {
            id: mem.id,
            title: mem.title,
            category: mem.category,
            content: mem.content,
            enabled: false,
          })
        }
      } else {
        await memoryStore.save(target.employeeId, {
          ...(target.action === 'update' && target.targetMemoryId
            ? { id: target.targetMemoryId }
            : {}),
          title: override?.title?.trim() || target.title,
          category: override?.category ?? target.category,
          content: override?.content?.trim() || target.content,
          enabled: true,
          reason: target.reason,
        })
      }
    }

    const nextStatus: MemoryProposalStatus = decision === 'accept' ? 'accepted' : 'dismissed'
    let updated: EmployeeMemoryProposal | undefined
    await this.store.update((cur) =>
      cur.map((p) => {
        if (p.id !== proposalId) return p
        updated = { ...p, status: nextStatus, resolvedAt: this.now() }
        return updated
      }),
    )

    return updated ?? { ...target, status: nextStatus, resolvedAt: this.now() }
  }

  async deleteByEmployee(employeeId: string): Promise<number> {
    let removed = 0
    await this.store.update((cur) => {
      const next = cur.filter((p) => p.employeeId !== employeeId)
      removed = cur.length - next.length
      return next
    })
    return removed
  }
}
