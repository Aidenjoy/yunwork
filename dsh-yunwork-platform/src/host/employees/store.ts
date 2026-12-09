import { randomBytes } from 'node:crypto'
import { copyFileSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs'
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

  private readSyncUnsafe(): T {
    const filePath = this.resolveFilePath()
    if (!filePath) {
      if (this.memoryValue === undefined) {
        this.memoryValue = this.createDefault()
      }
      return this.memoryValue
    }

    let raw: string
    try {
      raw = readFileSync(filePath, 'utf8')
    } catch (error) {
      if (isEnoent(error)) {
        return this.createDefault()
      }
      this.backupCorruptFile()
      return this.createDefault()
    }

    try {
      const parsedJson = JSON.parse(raw) as unknown
      const validated = this.schema.safeParse(parsedJson)
      if (!validated.success) {
        this.backupCorruptFile()
        return this.createDefault()
      }
      return validated.data
    } catch {
      this.backupCorruptFile()
      return this.createDefault()
    }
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
