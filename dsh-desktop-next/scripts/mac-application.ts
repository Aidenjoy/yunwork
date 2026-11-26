/** Resolve packaging identity and executable names without assuming they are identical. */
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { UPSTREAM_BRAND } from '../src/brand-defaults.ts'

/** Read the same product name override passed to electron-builder, falling back only when absent. */
export function macProductName(env: NodeJS.ProcessEnv): string {
  if (env.YUNWORK_BRAND_CONFIG === undefined) return UPSTREAM_BRAND.productName
  const config = JSON.parse(readFileSync(env.YUNWORK_BRAND_CONFIG, 'utf8')) as { productName?: unknown }
  if (config.productName === undefined) return UPSTREAM_BRAND.productName
  return bundleName(config.productName, env.YUNWORK_BRAND_CONFIG)
}

/** Reject empty names and path components before resolving a file inside a bundle. */
function bundleName(value: unknown, source: string): string {
  if (typeof value !== 'string' || value.trim() === '' || /[/\\\0]/u.test(value) || value === '.' || value === '..') {
    throw new Error(`Invalid macOS bundle name in ${source}: ${String(value)}`)
  }
  return value
}

/** Read CFBundleExecutable from the built plist using electron-builder's existing plist parser. */
export function macExecutablePath(appPath: string): string {
  const path = join(appPath, 'Contents', 'Info.plist')
  const parser = createRequire(createRequire(import.meta.url).resolve('@electron/universal/package.json'))('plist') as { parse(xml: string): Record<string, unknown> }
  const info = parser.parse(readFileSync(path, 'utf8'))
  return join(appPath, 'Contents', 'MacOS', bundleName(info.CFBundleExecutable, path))
}
