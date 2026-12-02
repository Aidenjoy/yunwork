import { describe, expect, it, vi } from 'vitest'
import { MarketInstallService, isNewerSemver } from '../src/install/service.js'

describe('isNewerSemver', () => {
  it('compares semantic versions accurately', () => {
    expect(isNewerSemver('1.0.9', '1.0.8')).toBe(true)
    expect(isNewerSemver('2.0.0', '1.9.9')).toBe(true)
    expect(isNewerSemver('v1.1.0', '1.0.9')).toBe(true)
    expect(isNewerSemver('1.0.9', '1.0.9')).toBe(false)
    expect(isNewerSemver('1.0.8', '1.0.9')).toBe(false)
  })
})

describe('MarketInstallService catalog/tarball update fallback', () => {
  it('detects newer catalog tarball version and upgrades in-place via installBundle', async () => {
    let installedVersion: string | undefined = '1.0.8'
    const removeBundle = vi.fn(async () => {
      installedVersion = undefined
      return { application: 'applied' as const }
    })
    const installBundle = vi.fn(async (spec: string) => {
      if (installedVersion !== undefined) throw new Error('already-installed')
      expect(spec).toBe('https://cdn.example.com/plugin-1.0.9.tgz')
      installedVersion = '1.0.9'
      return { application: 'applied' as const }
    })
    const manager = {
      listBundles: async () => installedVersion === undefined ? [] : [{
        name: '@yundashi/dsh-remote-control',
        version: installedVersion,
        installed: true,
        enabled: true,
        removable: true,
        official: false,
        bundled: false,
        updatable: true,
      }],
      listPlugins: async () => [],
      installBundle,
      setBundleEnabled: async () => ({ application: 'applied' as const }),
      removeBundle,
      listVersions: async () => ({ status: 'failed' as const, problem: 'not-found' as const }),
      updateBundle: vi.fn(),
    }

    const service = new MarketInstallService(
      () => ({ name: 'default', dir: '/tmp/profile' }),
      manager as never,
      { verify: vi.fn() } as never,
      {
        catalogUpdateLookup: async (packageName) => {
          if (packageName !== '@yundashi/dsh-remote-control') return undefined
          return { version: '1.0.9', spec: 'https://cdn.example.com/plugin-1.0.9.tgz' }
        },
      },
    )

    const preview = await service.previewUpdatePackage('@yundashi/dsh-remote-control', new AbortController().signal)
    expect(preview.fromVersion).toBe('1.0.8')
    expect(preview.version).toBe('1.0.9')

    const result = await service.executeUpdate(preview.intent, new AbortController().signal)
    expect(result.outcome).toBe('updated')
    expect(result.version).toBe('1.0.9')
    expect(installBundle).toHaveBeenCalledTimes(1)
    expect(manager.updateBundle).not.toHaveBeenCalled()

    // After upgrade, no newer version is available
    await expect(
      service.previewUpdatePackage('@yundashi/dsh-remote-control', new AbortController().signal),
    ).rejects.toThrow()
  })
})
