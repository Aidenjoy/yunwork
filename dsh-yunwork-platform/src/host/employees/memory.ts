import { createHash, randomUUID } from 'node:crypto'
import path from 'node:path'
import { z } from 'zod'
import type {
  EmployeeMemoryCategory,
  EmployeeMemoryEntry,
  EmployeeMemoryRevision,
  MemoryDiffLine,
  MemoryDiffResult,
} from '../../shared.js'
import { AtomicJsonStore, makeEmployeesFilePath } from './store.js'

const MemoryCategorySchema = z.string().trim().min(1).max(40)

/** Above this many lines on either side, `computeLineDiff` degrades instead of building an O(m*n) table. */
const MAX_DIFF_LINES = 1500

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
  readonly baseRevisionId?: string
}

export function validateMemoryContentSecurity(
  text: string,
): { readonly ok: true } | { readonly ok: false; readonly code: 'SECRET_DETECTED' | 'ABS_PATH_DETECTED'; readonly message: string } {
  if (/(?:sk-[A-Za-z0-9]{16,}|AKIA[0-9A-Z]{16}|-----BEGIN [A-Z ]*PRIVATE KEY-----)/.test(text)) {
    return {
      ok: false,
      code: 'SECRET_DETECTED',
      message: '记忆内容疑似包含密钥或私钥（sk- / AKIA / PRIVATE KEY），已拦截保存',
    }
  }
  if (/(?:[A-Za-z]:\\(?:Users|Windows|Program Files)[^\s"']*|(?:\/Users\/|\/home\/)[^\s"']+)/.test(text)) {
    return {
      ok: false,
      code: 'ABS_PATH_DETECTED',
      message: '记忆内容包含本机绝对路径，已拦截保存以防隐私泄露',
    }
  }
  return { ok: true }
}

export function computeLineDiff(fromText: string, toText: string): MemoryDiffLine[] {
  const a = fromText.split(/\r?\n/)
  const b = toText.split(/\r?\n/)
  const m = a.length
  const n = b.length
  // The LCS table below is O(m*n); past this size it stalls the UI, so degrade to a summary instead.
  if (m > MAX_DIFF_LINES || n > MAX_DIFF_LINES) {
    return [
      { type: 'del', text: `（内容过大，已降级为简化对比：原内容 ${m} 行）` },
      { type: 'add', text: `（新内容 ${n} 行，未做逐行对比）` },
    ]
  }
  const dp: number[][] = Array.from({ length: m + 1 }, () => Array<number>(n + 1).fill(0))
  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      dp[i]![j] = a[i] === b[j] ? 1 + dp[i + 1]![j + 1]! : Math.max(dp[i + 1]![j]!, dp[i]![j + 1]!)
    }
  }
  const out: MemoryDiffLine[] = []
  let i = 0
  let j = 0
  while (i < m && j < n) {
    if (a[i] === b[j]) {
      out.push({ type: 'same', text: a[i]! })
      i++
      j++
    } else if (dp[i + 1]![j]! >= dp[i]![j + 1]!) {
      out.push({ type: 'del', text: a[i]! })
      i++
    } else {
      out.push({ type: 'add', text: b[j]! })
      j++
    }
  }
  while (i < m) out.push({ type: 'del', text: a[i++]! })
  while (j < n) out.push({ type: 'add', text: b[j++]! })
  return out
}

function sanitizeEmployeeId(employeeId: string): string {
  const cleaned = employeeId.replace(/[^A-Za-z0-9_.-]+/g, '_')
  const base = cleaned || 'default'
  if (base === employeeId) return base
  // Two ids that clean to the same name would share one file, so keep a hash of the original id.
  return `${base}-${createHash('sha256').update(employeeId).digest('hex').slice(0, 8)}`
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
    const sec = validateMemoryContentSecurity(`${input.title}\n${input.content}`)
    if (!sec.ok) {
      const err = new Error(sec.message) as Error & { code?: string; status?: number }
      err.code = sec.code
      err.status = 400
      throw err
    }

    const timestamp = this.now()
    let saved: EmployeeMemoryEntry | undefined

    await this.getStore(employeeId).update((entries) => {
      const existing = input.id ? entries.find((entry) => entry.id === input.id) : undefined
      if (existing && input.baseRevisionId && input.baseRevisionId !== existing.currentRevisionId) {
        const err = new Error('记忆已被其他操作更新，存在版本冲突') as Error & {
          code?: string
          status?: number
          latest?: EmployeeMemoryEntry
        }
        err.code = 'MEMORY_CONFLICT'
        err.status = 409
        err.latest = existing
        throw err
      }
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
        reason: reason ?? `回滚至版本 ${targetRevisionId}`,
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

  async diffRevisions(
    employeeId: string,
    memoryId: string,
    fromRev: string,
    toRev: string,
  ): Promise<MemoryDiffResult> {
    const entries = await this.list(employeeId)
    const entry = entries.find((e) => e.id === memoryId)
    if (!entry) throw new Error(`记忆条目不存在：${memoryId}`)
    const fromItem = entry.revisions.find((r) => r.revisionId === fromRev)
    const toItem = entry.revisions.find((r) => r.revisionId === toRev)
    if (!fromItem || !toItem) throw new Error('指定的记忆版本不存在')
    return {
      fromRev,
      toRev,
      lines: computeLineDiff(fromItem.content, toItem.content),
    }
  }

  async readDocument(employeeId: string): Promise<string> {
    const entries = await this.list(employeeId)
    return entries
      .map((e) => `## [${e.category}] ${e.title}\n${e.content.trim()}`)
      .join('\n\n')
  }

  async writeDocument(employeeId: string, text: string, reason = '整份文档编辑'): Promise<EmployeeMemoryEntry> {
    const sec = validateMemoryContentSecurity(text)
    if (!sec.ok) {
      const err = new Error(sec.message) as Error & { code?: string; status?: number }
      err.code = sec.code
      err.status = 400
      throw err
    }
    const existing = await this.list(employeeId)
    const docEntry = existing.find((e) => e.title === 'MEMORY.md')
    return this.save(employeeId, {
      id: docEntry?.id,
      title: 'MEMORY.md',
      category: 'guideline',
      content: text,
      enabled: true,
      reason,
    })
  }
}
