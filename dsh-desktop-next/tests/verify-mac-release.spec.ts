import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { verifyMacRelease } from '../../dsh-plugin-desktop/scripts/verify-mac-release.ts'
import { macExecutablePath } from '../scripts/mac-application.ts'
import { verifyNextMacEntitlements, NEXT_MAC_REQUIRED_ENTITLEMENTS } from '../scripts/verify-mac-entitlements.ts'
import { expect, it, vi } from 'vitest'
import { expectedMacDmgs, nextMacVerification } from '../scripts/verify-mac-release.ts'

const dmgs = ['/dist/DSH-NEXT-2.0.22-next-arm64.dmg', '/dist/DSH-NEXT-2.0.22-next-x64.dmg',
  '/dist/DSH-NEXT-2.0.22-next-universal.dmg']

it('verifies each DMG as the package its name declares, in the order they were found', () => {
  expect(expectedMacDmgs(dmgs, ['arm64', 'x64', 'universal'])).toEqual([['arm64', dmgs[0]], ['x64', dmgs[1]], ['universal', dmgs[2]]])
  expect(expectedMacDmgs([dmgs[2]!], ['universal'])).toEqual([['universal', dmgs[2]]])
})

it('requires exactly one DMG for each package the build was asked for', () => {
  expect(() => expectedMacDmgs(dmgs.slice(0, 2), ['arm64', 'x64', 'universal'])).toThrow('Expected one macOS DMG each for arm64, x64, universal; found arm64, x64')
  expect(() => expectedMacDmgs(dmgs, ['arm64'])).toThrow('found arm64, universal, x64')
  expect(() => expectedMacDmgs([], ['arm64'])).toThrow('found none')
  expect(() => expectedMacDmgs(['/dist/DSH-NEXT-2.0.22-next.dmg'], ['universal'])).toThrow('must end in -arm64, -x64 or -universal: DSH-NEXT-2.0.22-next.dmg')
})

// Exercise the complete shared DMG verifier; only macOS commands and expensive runtime inspection are substituted.

vi.mock('../scripts/verify-mac-runtime.ts', () => ({ verifyNextMacRuntime: vi.fn() }))

it.each([[false, '定制 Agent'], [true, '定制 Agent'], [false, 'DSH NEXT']] as const)(
  'verifies a DMG with a distinct plist executable (signed=%s, product=%s)', (signed, productName) => {
  const root = mkdtempSync(join(tmpdir(), 'mac-brand-'))
  try {
    const app = join(root, `${productName}.app`)
    mkdirSync(join(app, 'Contents'), { recursive: true })
    const plist = join(app, 'Contents', 'Info.plist')
    writeFileSync(plist, '<?xml version="1.0"?><plist version="1.0"><dict><key>CFBundleExecutable</key><string>Custom Launcher</string></dict></plist>')
    const config = join(root, 'brand.json')
    writeFileSync(config, JSON.stringify({ productName }))
    const calls: [string, ...string[]][] = []
    const options = nextMacVerification(signed, root, {
      YUNWORK_BRAND_CONFIG: config, DSH_MAC_SMOKE_ARCH: 'arm64',
    }, (command, args) => { calls.push([command, ...args]) }, { arch: 'arm64', path: join(root, 'custom-arm64.dmg') })
    // Signature entitlements are checked separately below, against every branded Helper.
    const run = options.run
    const value = { ...options, makeMountPoint: () => root, removeMountPoint: () => {},
      run: (command: string, args: readonly string[]) => {
        if (command === 'codesign') { calls.push([command, ...args]); return }
        run(command, args)
      } }
    expect(verifyMacRelease(value).appPath).toBe(app)
    expect(calls).toContainEqual(['lipo', join(app, 'Contents', 'MacOS', 'Custom Launcher'), '-verify_arch', 'arm64'])
    expect(calls.some(([command, path]) => command === 'lipo' && path?.includes('node_modules'))).toBe(true)
    expect(calls.some(([command]) => command === 'spctl')).toBe(signed)
    expect(calls.some(([command]) => command === 'xcrun')).toBe(signed)
    expect(calls.at(-1)).toEqual(['hdiutil', 'detach', root])
    const targets: string[] = []
    verifyNextMacEntitlements(app, path => {
      targets.push(path)
      return Object.fromEntries(NEXT_MAC_REQUIRED_ENTITLEMENTS.map(key => [key, true]))
    }, ['arm64'])
    expect(targets).toHaveLength(5)
    expect(targets[1]).toBe(join(app, 'Contents', 'Frameworks', `${productName} Helper.app`))
    writeFileSync(plist, '<plist><dict/></plist>')
    expect(() => verifyMacRelease(value)).toThrow(AggregateError)
    expect(calls.at(-1)).toEqual(['hdiutil', 'detach', root])
    expect(() => macExecutablePath(app)).toThrow('Invalid macOS bundle name')
  } finally { rmSync(root, { recursive: true, force: true }) }
})

it('retains the upstream identity and rejects unreadable brand configuration', () => {
  expect(nextMacVerification(false, '/dist', {}).productName).toBe('DSH NEXT')
  expect(() => nextMacVerification(false, '/dist', { YUNWORK_BRAND_CONFIG: '/missing-brand.json' })).toThrow()
})
