import { randomUUID } from 'node:crypto'
import path from 'node:path'
import { z } from 'zod'
import type {
  EmployeeMemoryCategory,
  EmployeeMemoryEntry,
  EmployeeMemoryRevision,
} from '../../shared.js'
import { AtomicJsonStore, makeEmployeesFilePath } from './store.js'

const MemoryCategorySchema = z.enum(['guideline', 'preference', 'fact', 'lesson'])

export const EmployeeMemoryRevisionSchema: z.ZodType<EmployeeMemoryRevision> = z.object({
  revisionId: z.string().min(1),
  content: z.string(),
  title: z.string(),
  category: MemoryCategorySchema,
  enabled: z.boolean(),
  updatedAt: z.string().min(1),
  reason: z.string().optional(),
})

export const EmployeeMemoryEntrySchema: z.ZodType<EmployeeMemoryEntry> = z.object({
  id: z.string().min(1),
  employeeId: z.string().min(1),
  title: z.string().min(1),
  category: MemoryCategorySchema,
  content: z.string(),
  enabled: z.boolean(),
  currentRevisionId: z.string().min(1),
  revisions: z.array(EmployeeMemoryRevisionSchema),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
})

const MemoryEntriesSchema = z.array(EmployeeMemoryEntrySchema)

export interface SaveEmployeeMemoryInput {
  readonly id?: string
  readonly title: string
  readonly category?: EmployeeMemoryCategory
  readonly content: string
  readonly enabled?: boolean
  readonly reason?: string
}

function sanitizeEmployeeId(employeeId: string): string {
  const cleaned = employeeId.replace(/[^A-Za-z0-9_.-]+/g, '_')
  return cleaned || 'default'
}

export class EmployeeMemoryStore {
  private readonly profileDir?: string | (() => string | undefined)
  private readonly maxRevisions: number
  private readonly now: () => string
  private readonly stores = new Map<string, AtomicJsonStore<EmployeeMemoryEntry[]>>()

  constructor(
    options: {
      readonly profileDir?: string | (() => string | undefined)
      readonly maxRevisions?: number
      readonly now?: () => string
    } = {},
  ) {
    this.profileDir = options.profileDir
    this.maxRevisions = Math.max(1, options.maxRevisions ?? 20)
    this.now = options.now ?? (() => new Date().toISOString())
  }

  private getStore(employeeId: string): AtomicJsonStore<EmployeeMemoryEntry[]> {
    const safeId = sanitizeEmployeeId(employeeId)
    let store = this.stores.get(safeId)
    if (!store) {
      store = new AtomicJsonStore<EmployeeMemoryEntry[]>({
        filePath: makeEmployeesFilePath(this.profileDir, path.join('memories', `${safeId}.json`)),
        schema: MemoryEntriesSchema,
        createDefault: () => [],
      })
      this.stores.set(safeId, store)
    }
    return store
  }

  async list(employeeId: string): Promise<readonly EmployeeMemoryEntry[]> {
    return this.getStore(employeeId).read()
  }

  async save(employeeId: string, input: SaveEmployeeMemoryInput): Promise<EmployeeMemoryEntry> {
    const timestamp = this.now()
    let saved: EmployeeMemoryEntry | undefined

    await this.getStore(employeeId).update((entries) => {
      const existing = input.id ? entries.find((entry) => entry.id === input.id) : undefined
      const memoryId = existing?.id ?? input.id ?? `mem_${randomUUID().slice(0, 8)}`
      const category = input.category ?? existing?.category ?? 'guideline'
      const enabled = input.enabled ?? existing?.enabled ?? true
      const title = input.title.trim()

      const contentUnchanged =
        existing !== undefined &&
        existing.title === title &&
        existing.category === category &&
        existing.content === input.content

      if (contentUnchanged && existing) {
        const nextEntry: EmployeeMemoryEntry = {
          ...existing,
          enabled,
          updatedAt: timestamp,
        }
        saved = nextEntry
        return entries.map((entry) => (entry.id === memoryId ? nextEntry : entry))
      }

      const revisionId = `rev_${randomUUID().slice(0, 8)}`
      const revision: EmployeeMemoryRevision = {
        revisionId,
        title,
        category,
        content: input.content,
        enabled,
        updatedAt: timestamp,
        reason: input.reason,
      }

      const nextRevisions = [...(existing?.revisions ?? []), revision].slice(-this.maxRevisions)

      const nextEntry: EmployeeMemoryEntry = {
        id: memoryId,
        employeeId,
        title,
        category,
        content: input.content,
        enabled,
        currentRevisionId: revisionId,
        revisions: nextRevisions,
        createdAt: existing?.createdAt ?? timestamp,
        updatedAt: timestamp,
      }

      saved = nextEntry
      if (!existing) {
        return [...entries, nextEntry]
      }
      return entries.map((entry) => (entry.id === memoryId ? nextEntry : entry))
    })

    if (!saved) {
      throw new Error('Failed to save employee memory entry')
    }
    return saved
  }

  async delete(employeeId: string, memoryId: string): Promise<boolean> {
    let deleted = false
    await this.getStore(employeeId).update((entries) => {
      const next = entries.filter((entry) => entry.id !== memoryId)
      deleted = next.length !== entries.length
      return next
    })
    return deleted
  }

  async rollback(
    employeeId: string,
    memoryId: string,
    targetRevisionId: string,
    reason?: string,
  ): Promise<EmployeeMemoryEntry> {
    const timestamp = this.now()
    let rolledBack: EmployeeMemoryEntry | undefined

    await this.getStore(employeeId).update((entries) => {
      const existing = entries.find((entry) => entry.id === memoryId)
      if (!existing) {
        throw new Error(`Memory entry "${memoryId}" not found for employee "${employeeId}"`)
      }
      const target = existing.revisions.find((rev) => rev.revisionId === targetRevisionId)
      if (!target) {
        throw new Error(`Revision "${targetRevisionId}" not found for memory "${memoryId}"`)
      }

      const revisionId = `rev_${randomUUID().slice(0, 8)}`
      const rollbackRevision: EmployeeMemoryRevision = {
        revisionId,
        title: target.title,
        category: target.category,
        content: target.content,
        enabled: target.enabled,
        updatedAt: timestamp,
        reason: reason ?? `Rollback to ${targetRevisionId}`,
      }

      const nextRevisions = [...existing.revisions, rollbackRevision].slice(-this.maxRevisions)
      const nextEntry: EmployeeMemoryEntry = {
        ...existing,
        title: target.title,
        category: target.category,
        content: target.content,
        enabled: target.enabled,
        currentRevisionId: revisionId,
        revisions: nextRevisions,
        updatedAt: timestamp,
      }

      rolledBack = nextEntry
      return entries.map((entry) => (entry.id === memoryId ? nextEntry : entry))
    })

    if (!rolledBack) {
      throw new Error('Failed to rollback employee memory entry')
    }
    return rolledBack
  }

  async buildPromptContext(employeeId: string, maxChars = 4000): Promise<string> {
    if (maxChars <= 0) return ''
    const entries = await this.list(employeeId)
    const active = entries
      .filter((entry) => entry.enabled)
      .slice()
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))

    if (active.length === 0) return ''

    const header = '## 员工记忆与经验\n'
    if (maxChars <= header.length) {
      return header.slice(0, maxChars).trimEnd()
    }
    let output = header

    for (const entry of active) {
      const block = `- [${entry.category}] ${entry.title}: ${entry.content.trim()}\n`
      if (output.length + block.length > maxChars) {
        const remaining = maxChars - output.length
        if (remaining > 16) {
          output += `${block.slice(0, remaining - 4)}...\n`
        }
        break
      }
      output += block
    }

    return output.trimEnd()
  }
}
