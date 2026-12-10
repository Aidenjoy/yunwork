/**
 * `AtomicJsonStore` read-path invariants.
 *
 * A locked or unreadable file is not a corrupt file: treating it as one renamed the user's data to
 * `.corrupt.*` and handed back an empty store. Only a JSON syntax error or a top-level shape
 * violation may back the file up, and an array schema drops the bad records instead of the whole file.
 *
 * The read path is also polled constantly, so an unchanged file is served from a `statSync` signature
 * cache rather than re-read and re-parsed.
 */
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { z } from 'zod'

const fsState = { failReads: 0, readCalls: 0 }

vi.mock('node:fs', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs')>()
  return {
    ...actual,
    readFileSync: ((file: unknown, options?: unknown) => {
      fsState.readCalls += 1
      if (fsState.failReads > 0) {
        fsState.failReads -= 1
        throw Object.assign(new Error('file is locked by another process'), { code: 'EPERM' })
      }
      return (actual.readFileSync as unknown as (f: unknown, o?: unknown) => unknown)(file, options)
    }) as typeof actual.readFileSync,
  }
})

const { AtomicJsonStore } = await import('../src/host/employees/store.js')

const ItemSchema = z.array(z.object({ id: z.string(), n: z.number() }))

const tempDirs: string[] = []

function makeTempDir(): string {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'yunwork-store-'))
  tempDirs.push(dir)
  return dir
}

function makeStore(filePath: string) {
  return new AtomicJsonStore<z.infer<typeof ItemSchema>>({
    filePath,
    schema: ItemSchema,
    createDefault: () => [],
    now: () => 1234567890,
  })
}

function corruptBackups(dir: string): string[] {
  return readdirSync(dir).filter((name) => name.includes('.corrupt.'))
}

beforeEach(() => {
  fsState.failReads = 0
  fsState.readCalls = 0
})

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()
    if (dir) rmSync(dir, { recursive: true, force: true })
  }
})

describe('AtomicJsonStore read resilience', () => {
  it('drops only the records that fail the schema, without backing the file up', async () => {
    const dir = makeTempDir()
    const file = path.join(dir, 'items.json')
    writeFileSync(file, JSON.stringify([{ id: 'a', n: 1 }, { id: 'b' }, { id: 'c', n: 3 }]), 'utf8')

    const items = await makeStore(file).read()

    expect(items).toEqual([{ id: 'a', n: 1 }, { id: 'c', n: 3 }])
    expect(corruptBackups(dir)).toEqual([])
  })

  it('still backs a file up when the JSON itself cannot be parsed', async () => {
    const dir = makeTempDir()
    const file = path.join(dir, 'items.json')
    writeFileSync(file, '{ not json !!!', 'utf8')

    expect(await makeStore(file).read()).toEqual([])
    expect(corruptBackups(dir)).toEqual(['items.json.corrupt.1234567890'])
  })

  it('retries a transient lock instead of declaring the file corrupt', async () => {
    const dir = makeTempDir()
    const file = path.join(dir, 'items.json')
    writeFileSync(file, JSON.stringify([{ id: 'a', n: 1 }]), 'utf8')

    fsState.failReads = 2
    const items = await makeStore(file).read()

    expect(items).toEqual([{ id: 'a', n: 1 }])
    expect(corruptBackups(dir)).toEqual([])
  })

  it('serves the last known value when the file stays locked', async () => {
    const dir = makeTempDir()
    const file = path.join(dir, 'items.json')
    writeFileSync(file, JSON.stringify([{ id: 'a', n: 1 }]), 'utf8')
    const store = makeStore(file)
    expect(await store.read()).toEqual([{ id: 'a', n: 1 }])

    // A different size moves the stat signature, so the read is actually attempted again.
    writeFileSync(file, JSON.stringify([{ id: 'a', n: 1 }, { id: 'b', n: 2 }]), 'utf8')
    fsState.failReads = 99

    expect(await store.read()).toEqual([{ id: 'a', n: 1 }])
    expect(corruptBackups(dir)).toEqual([])
  })

  it('throws instead of wiping data when the path cannot be read at all', async () => {
    const dir = makeTempDir()
    const asDirectory = path.join(dir, 'items.json')
    mkdirSync(asDirectory)

    await expect(makeStore(asDirectory).read()).rejects.toThrow()
    expect(corruptBackups(dir)).toEqual([])
  })
})

describe('AtomicJsonStore read cache', () => {
  it('does not re-read a file whose stat signature is unchanged', async () => {
    const dir = makeTempDir()
    const file = path.join(dir, 'items.json')
    writeFileSync(file, JSON.stringify([{ id: 'a', n: 1 }]), 'utf8')
    const store = makeStore(file)

    await store.read()
    const readsAfterFirst = fsState.readCalls
    await store.read()
    await store.read()

    expect(fsState.readCalls).toBe(readsAfterFirst)
  })

  it('picks up a file that changed on disk, and keeps the cache in step with its own writes', async () => {
    const dir = makeTempDir()
    const file = path.join(dir, 'items.json')
    writeFileSync(file, JSON.stringify([{ id: 'a', n: 1 }]), 'utf8')
    const store = makeStore(file)
    expect(await store.read()).toEqual([{ id: 'a', n: 1 }])

    writeFileSync(file, JSON.stringify([{ id: 'a', n: 1 }, { id: 'b', n: 2 }]), 'utf8')
    expect(await store.read()).toHaveLength(2)

    await store.write([{ id: 'c', n: 3 }])
    expect(await store.read()).toEqual([{ id: 'c', n: 3 }])
  })
})

describe('task list route', () => {
  it('caps the list by default so polling does not parse the whole file', () => {
    const source = readFileSync(new URL('../src/index.ts', import.meta.url), 'utf8')
    expect(source).toMatch(/const limit =[\s\S]{0,200}?: 200/)
  })
})
