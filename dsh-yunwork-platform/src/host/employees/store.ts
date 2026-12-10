import { randomBytes } from 'node:crypto'
import { copyFileSync, mkdirSync, readFileSync, renameSync, statSync, unlinkSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import type { z } from 'zod'

/** Resolve the root directory for Digital Employee persistence under `profileDir`. */
export function resolveEmployeesRootDir(
  profileDir?: string | (() => string | undefined),
): string | undefined {
  const dir = typeof profileDir === 'function' ? profileDir() : profileDir
  if (!dir) return undefined
  return path.join(dir, '.yunwork-employees')
}

export function makeEmployeesFilePath(
  profileDir: string | (() => string | undefined) | undefined,
  filename: string,
): () => string | undefined {
  return () => {
    const root = resolveEmployeesRootDir(profileDir)
    return root ? path.join(root, filename) : undefined
  }
}

export interface AtomicJsonStoreOptions<T> {
  /** Target JSON file path (or getter); when omitted, operates in-memory only. */
  readonly filePath?: string | (() => string | undefined)
  readonly schema: z.ZodType<T>
  readonly createDefault: () => T
  readonly now?: () => number
}

const fileLocks = new Map<string, Promise<unknown>>()

function withSerializedLock<R>(lockKey: string | undefined, fn: () => Promise<R> | R): Promise<R> {
  if (!lockKey) {
    return Promise.resolve().then(fn)
  }
  const previous = fileLocks.get(lockKey) ?? Promise.resolve()
  const current = previous.catch(() => undefined).then(fn)
  const settled = current.then(
    () => undefined,
    () => undefined,
  )
  fileLocks.set(lockKey, settled)
  return current.finally(() => {
    if (fileLocks.get(lockKey) === settled) {
      fileLocks.delete(lockKey)
    }
  })
}

function sleepSync(ms: number): void {
  try {
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms)
  } catch {
    const end = Date.now() + ms
    while (Date.now() < end) {
      // Fallback busy wait for environments without SharedArrayBuffer
    }
  }
}

function renameWithRetry(src: string, dest: string): void {
  const backoffs = [20, 40, 80]
  for (let attempt = 0; attempt <= backoffs.length; attempt += 1) {
    try {
      renameSync(src, dest)
      return
    } catch (error) {
      const code =
        error && typeof error === 'object' && 'code' in error
          ? (error as { code?: unknown }).code
          : undefined
      if ((code === 'EPERM' || code === 'EBUSY') && attempt < backoffs.length) {
        sleepSync(backoffs[attempt] ?? 20)
        continue
      }
      throw error
    }
  }
}

function isEnoent(error: unknown): boolean {
  return Boolean(
    error &&
      typeof error === 'object' &&
      'code' in error &&
      (error as { code?: unknown }).code === 'ENOENT',
  )
}

/** Transient OS-level failures: the file is fine, the handle is not. Never treat these as corruption. */
const TRANSIENT_READ_CODES = new Set(['EPERM', 'EBUSY', 'EMFILE', 'EACCES'])

function errorCode(error: unknown): string | undefined {
  return error && typeof error === 'object' && 'code' in error
    ? (error as { code?: unknown }).code as string | undefined
    : undefined
}

function isTransientReadError(error: unknown): boolean {
  const code = errorCode(error)
  return code !== undefined && TRANSIENT_READ_CODES.has(code)
}

/** Read a file, retrying the transient OS-level failures the write side already retries. */
function readFileWithRetry(filePath: string): string {
  const backoffs = [20, 40, 80]
  for (let attempt = 0; attempt <= backoffs.length; attempt += 1) {
    try {
      return readFileSync(filePath, 'utf8')
    } catch (error) {
      if (isTransientReadError(error) && attempt < backoffs.length) {
        sleepSync(backoffs[attempt] ?? 20)
        continue
      }
      throw error
    }
  }
  // Unreachable: the loop either returns or throws.
  throw new Error(`读取失败：${filePath}`)
}

interface StatSignature {
  readonly mtimeMs: number
  readonly size: number
}

function statSignature(filePath: string): StatSignature | undefined {
  try {
    const stat = statSync(filePath)
    return { mtimeMs: stat.mtimeMs, size: stat.size }
  } catch {
    return undefined
  }
}

/**
 * Zero-dependency atomic JSON store with in-process per-file serialization,
 * temp-file + `renameSync` atomic replacement, and corrupt-file backup recovery.
 */
export class AtomicJsonStore<T> {
  private readonly filePathInput?: string | (() => string | undefined)
  private readonly schema: z.ZodType<T>
  private readonly createDefault: () => T
  private readonly now: () => number
  private memoryValue?: T
  /** Last value read from or written to disk, keyed by the stat signature it was read at. */
  private cache?: { readonly signature: StatSignature; readonly value: T }

  constructor(options: AtomicJsonStoreOptions<T>) {
    this.filePathInput = options.filePath
    this.schema = options.schema
    this.createDefault = options.createDefault
    this.now = options.now ?? (() => Date.now())
  }

  get filePath(): string | undefined {
    return this.resolveFilePath()
  }

  private resolveFilePath(): string | undefined {
    const raw =
      typeof this.filePathInput === 'function' ? this.filePathInput() : this.filePathInput
    return raw ? path.resolve(raw) : undefined
  }

  async read(): Promise<T> {
    return withSerializedLock(this.resolveFilePath(), () => this.readSyncUnsafe())
  }

  async write(value: T): Promise<T> {
    return withSerializedLock(this.resolveFilePath(), () => this.writeSyncUnsafe(value))
  }

  async update(updater: (current: T) => T | Promise<T>): Promise<T> {
    return withSerializedLock(this.resolveFilePath(), async () => {
      const current = this.readSyncUnsafe()
      const next = await updater(current)
      return this.writeSyncUnsafe(next)
    })
  }

  /**
   * Validate parsed JSON against the schema.
   *
   * An array schema validates record by record and drops the records that fail, so one bad row never
   * wipes the whole file. Only a top-level shape violation (or a JSON syntax error) counts as corruption.
   */
  private validate(parsedJson: unknown): { readonly ok: true; readonly data: T } | { readonly ok: false } {
    const validated = this.schema.safeParse(parsedJson)
    if (validated.success) return { ok: true, data: validated.data }

    const element = (this.schema as unknown as { element?: z.ZodType<unknown> }).element
    if (Array.isArray(parsedJson) && element) {
      const kept = parsedJson.filter((item) => element.safeParse(item).success)
      const revalidated = this.schema.safeParse(kept)
      if (revalidated.success) return { ok: true, data: revalidated.data }
    }
    return { ok: false }
  }

  private readSyncUnsafe(): T {
    const filePath = this.resolveFilePath()
    if (!filePath) {
      if (this.memoryValue === undefined) {
        this.memoryValue = this.createDefault()
      }
      return this.memoryValue
    }

    const signature = statSignature(filePath)
    if (signature && this.cache && this.cache.signature.mtimeMs === signature.mtimeMs && this.cache.signature.size === signature.size) {
      return this.cache.value
    }

    let raw: string
    try {
      raw = readFileWithRetry(filePath)
    } catch (error) {
      if (isEnoent(error)) {
        this.cache = undefined
        return this.createDefault()
      }
      // A locked or unreadable file is not corruption: serve the last known value, or surface the error.
      if (this.cache) return this.cache.value
      throw error
    }

    let parsedJson: unknown
    try {
      parsedJson = JSON.parse(raw) as unknown
    } catch {
      // Only a JSON syntax error means the file itself is damaged.
      this.backupCorruptFile()
      this.cache = undefined
      return this.createDefault()
    }

    const validated = this.validate(parsedJson)
    if (!validated.ok) {
      this.backupCorruptFile()
      this.cache = undefined
      return this.createDefault()
    }
    if (signature) {
      this.cache = { signature, value: validated.data }
    }
    return validated.data
  }

  private writeSyncUnsafe(value: T): T {
    const validated = this.schema.parse(value)
    const filePath = this.resolveFilePath()
    if (!filePath) {
      this.memoryValue = validated
      return validated
    }

    const dir = path.dirname(filePath)
    const base = path.basename(filePath)
    mkdirSync(dir, { recursive: true })
    const tmpPath = path.join(dir, `.${base}.${randomBytes(6).toString('hex')}.tmp`)
    const payload = `${JSON.stringify(validated, null, 2)}\n`

    try {
      writeFileSync(tmpPath, payload, { encoding: 'utf8', mode: 0o600 })
      renameWithRetry(tmpPath, filePath)
    } catch (error) {
      try {
        unlinkSync(tmpPath)
      } catch {
        // Ignore cleanup failure for temp file.
      }
      throw error
    }

    const signature = statSignature(filePath)
    this.cache = signature ? { signature, value: validated } : undefined

    return validated
  }

  private backupCorruptFile(): void {
    const filePath = this.resolveFilePath()
    if (!filePath) return
    const backupPath = `${filePath}.corrupt.${this.now()}`
    try {
      renameSync(filePath, backupPath)
    } catch {
      try {
        copyFileSync(filePath, backupPath)
      } catch {
        // Best-effort backup; never crash Host.
      }
    }
  }
}
