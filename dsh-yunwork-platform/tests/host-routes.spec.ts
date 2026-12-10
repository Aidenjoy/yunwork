/**
 * Host route-registration invariants.
 *
 * The Host keys exact Fetch routes by path alone: `registerFetchRoute` throws on a second registration for a path it
 * already holds. That throw happens inside the plugin's own `apply`, so it aborts the plugin and every route declared
 * after the offending entry never reaches the Host — the application loads with a silently truncated API and the shell
 * window lands on `#recovery`. No unit test caught that because nothing exercised the registration itself.
 *
 * These tests read `src/index.ts` as source, which is where the two facts that matter are visible: that no path is
 * declared twice in a way that would reach `register` twice, and that the grouping helper the file registers through
 * is the one that collapses same-path entries into one `register` call.
 */
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const INDEX_SOURCE = readFileSync(fileURLToPath(new URL('../src/index.ts', import.meta.url)), 'utf8')

/** One `[YUNWORK_ROUTES.x, 'METHOD', handler]` entry of a route table. */
interface Entry {
  readonly name: string
  readonly method: string
  readonly line: number
}

/** Every route-table entry in the file, with the line it is declared on. */
function routeEntries(source: string): Entry[] {
  const out: Entry[] = []
  const lines = source.split('\n')
  const re = /\[\s*YUNWORK_ROUTES\.(\w+)\s*,\s*'(GET|POST|HEAD)'/
  lines.forEach((line, index) => {
    const match = re.exec(line)
    if (match?.[1] !== undefined && match[2] !== undefined) out.push({ name: match[1], method: match[2], line: index + 1 })
  })
  return out
}

/** The constant name → path mapping the route table refers to. */
function routePaths(source: string): Map<string, string> {
  const shared = readFileSync(fileURLToPath(new URL('../src/shared.ts', import.meta.url)), 'utf8')
  const out = new Map<string, string>()
  for (const match of shared.matchAll(/^\s{2}(\w+):\s*'([^']+)',/gm)) {
    if (match[1] !== undefined && match[2] !== undefined) out.set(match[1], match[2])
  }
  return out
}

describe('host route registration', () => {
  it('declares every route-table entry against a known route constant', () => {
    const paths = routePaths(INDEX_SOURCE)
    const unknown = routeEntries(INDEX_SOURCE).filter((entry) => !paths.has(entry.name))
    expect(unknown).toEqual([])
  })

  it('never registers one path twice, so no route is lost to a duplicate-path throw', () => {
    const paths = routePaths(INDEX_SOURCE)
    // What the Host would see if each table entry became its own `register` call: a path registered more than once
    // throws, and the throw aborts the plugin. Entries that share a path are legal only because registration groups
    // them, which the next test pins.
    const byPath = new Map<string, Entry[]>()
    for (const entry of routeEntries(INDEX_SOURCE)) {
      const path = paths.get(entry.name)
      if (path === undefined) continue
      byPath.set(path, [...(byPath.get(path) ?? []), entry])
    }
    const shared = [...byPath.entries()].filter(([, entries]) => entries.length > 1)
    // Every shared path must differ in method: two entries for one path and one method would still be a duplicate.
    const colliding = shared.filter(([, entries]) => new Set(entries.map((e) => e.method)).size !== entries.length)
    expect(colliding.map(([path, entries]) => `${path} @ ${entries.map((e) => `${e.method}:${e.line}`).join(',')}`)).toEqual([])
  })

  it('registers both route tables through the grouping helper, not a per-entry register loop', () => {
    // The regression this guards: `for (const [path, method, run] of routes) register({ path, methods: [method] })`
    // turns one path answering two methods into two registrations, and the Host throws on the second. The signature
    // is a register call that takes its single method straight from the table entry.
    expect(INDEX_SOURCE).not.toMatch(/\.register\(\s*\{[\s\S]{0,200}?methods:\s*\[\s*method\s*\]/)
    const grouped = INDEX_SOURCE.match(/registerRouteTable\(\s*inner\s*,\s*(\w+)\s*,/g) ?? []
    expect(grouped.length).toBe(2)
  })

  it('groups same-path entries into one registration that dispatches on the request method', () => {
    const helper = /function registerRouteTable[\s\S]*?\n}\n/.exec(INDEX_SOURCE)?.[0] ?? ''
    expect(helper).not.toBe('')
    // One `register` per grouped path, and the handler resolves the method before running it.
    expect(helper).toMatch(/for\s*\(\s*const\s*\[\s*path\s*,\s*methods\s*\]\s*of\s*byPath\s*\)/)
    expect(helper).toMatch(/methods:\s*\[\.\.\.methods\.keys\(\)\]/)
    expect(helper).toMatch(/methods\.get\(method\)/)
    // A method the path does not answer must not reach the handler.
    expect(helper).toMatch(/status:\s*405/)
  })

  it('keeps the memory-document route answering both methods from one path', () => {
    const entries = routeEntries(INDEX_SOURCE).filter((entry) => entry.name === 'employeeMemoryDocument')
    expect(entries.map((entry) => entry.method).sort()).toEqual(['GET', 'POST'])
  })
})
