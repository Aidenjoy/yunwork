import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { parseCatalogSnapshot } from '../src/contracts/validate.js'
import { MarketInstallService } from '../src/install/service.js'
import {
  isTarballUpdateAvailable,
  resolveInstalledTarballVersion,
  validateTarballUrl,
  verifyTarballIntegrity,
} from '../src/install/tarball.js'

const tempDirs: string[] = []
afterEach(() => {
  while (tempDirs.length > 0) {
    rmSync(tempDirs.pop()!, { recursive: true, force: true })
  }
})

const SOURCE_ID = '018f1f77-a5c4-7b73-a9ae-0242ac120002'

function baseSnapshot(pkg: Record<string, unknown>) {
  const snapshot = JSON.parse(
    readFileSync(new URL('../docs/examples/catalog-snapshot.example.json', import.meta.url), 'utf8'),
  ) as Record<string, any>
  const item = snapshot.items[0]
  item.id = 'item-1'
  item.latestVersion = '1.2.0'
  item.package = pkg
  item.provenance.itemId = 'item-1'
  snapshot.source.sourceRecordId = SOURCE_ID
  item.provenance.sourceRecordId = SOURCE_ID
  return snapshot
}

describe('tarball plugin installation', () => {
  it('parses catalog snapshot with tarballUrl, integrity, and sha256 while keeping npm compatibility', () => {
    const sha256 = createHash('sha256').update('tarball-bytes').digest('hex')
    const parsed = parseCatalogSnapshot(
      baseSnapshot({
        registry: 'npm',
        name: '@yundashi/demo-plugin',
        tarballUrl: 'https://cdn.yundashi.com/plugins/demo-1.2.0.tgz',
        integrity: 'sha256-abc123==',
        sha256,
      }),
    )
    expect(parsed.items[0]?.package?.tarballUrl).toBe('https://cdn.yundashi.com/plugins/demo-1.2.0.tgz')
    expect(parsed.items[0]?.package?.sha256).toBe(sha256)

    const npmOnly = parseCatalogSnapshot(baseSnapshot({ registry: 'npm', name: '@yundashi/demo-plugin' }))
    expect(npmOnly.items[0]?.package?.tarballUrl).toBeUndefined()
  })

  it('enforces https:// in production, .tgz suffix, no query params, and allows http:// only for insecureOrigin', () => {
    expect(validateTarballUrl('https://cdn.yundashi.com/a/b-1.0.0.tgz')).toBe('https://cdn.yundashi.com/a/b-1.0.0.tgz')
    expect(() => validateTarballUrl('http://192.168.110.152:5174/p.tgz')).toThrow(/https:\/\//u)
    expect(validateTarballUrl('http://192.168.110.152:5174/p.tgz', { insecureOrigin: 'http://192.168.110.152:5174' })).toBe(
      'http://192.168.110.152:5174/p.tgz',
    )
    expect(() => validateTarballUrl('https://cdn.yundashi.com/p.zip')).toThrow(/\.tgz/u)
    expect(() => validateTarballUrl('https://cdn.yundashi.com/p.tgz?token=1')).toThrow(/query/u)
  })

  it('verifies tarball sha256 and rejects mismatches', async () => {
    const payload = Buffer.from('hello-tarball')
    const goodSha = createHash('sha256').update(payload).digest('hex')
    const mockFetch = vi.fn(async () => new Response(payload, { status: 200 })) as unknown as typeof fetch

    await expect(verifyTarballIntegrity('https://cdn.yundashi.com/p.tgz', { sha256: goodSha }, mockFetch)).resolves.toBeUndefined()
    await expect(verifyTarballIntegrity('https://cdn.yundashi.com/p.tgz', { sha256: '0'.repeat(64) }, mockFetch)).rejects.toThrow(/mismatch/u)
  })

  it('passes tarballUrl directly to manager.installBundle (Path A)', async () => {
    const installBundle = vi.fn(async (_spec: string, _opts?: unknown) => ({ application: 'applied' as const, bundle: '@yundashi/demo-plugin', version: '1.2.0' }))
    const manager = {
      listBundles: vi.fn(async () => []),
      listPlugins: vi.fn(async () => []),
      installBundle,
      setBundleEnabled: vi.fn(async () => ({ application: 'applied' as const })),
      removeBundle: vi.fn(async () => ({ application: 'applied' as const })),
    }
    const service = new MarketInstallService(
      () => ({ name: 'desktop', dir: tempDirs[0] ?? tmpdir() }),
      manager as never,
      { verify: async (c) => ({ packageName: c.packageName!, version: c.catalogVersion ?? '1.2.0' }) },
    )
    const snapshot = parseCatalogSnapshot(
      baseSnapshot({
        registry: 'npm',
        name: '@yundashi/demo-plugin',
        tarballUrl: 'https://cdn.yundashi.com/plugins/demo-1.2.0.tgz',
      }),
    )
    service.observeCatalog(snapshot)
    const preview = await service.previewInstall(SOURCE_ID, 'item-1', new AbortController().signal)
    expect(preview.version).toBe('1.2.0')
    await service.executeInstall(preview.intent, new AbortController().signal)
    expect(installBundle).toHaveBeenCalledWith('https://cdn.yundashi.com/plugins/demo-1.2.0.tgz', { enabled: true, saveExact: true })
  })

  it('resolves real SemVer from node_modules/<pkg>/package.json when dependency version is a tarball URL', () => {
    const profileDir = mkdtempSync(join(tmpdir(), 'yundashi-tarball-'))
    tempDirs.push(profileDir)
    const pkgDir = join(profileDir, 'node_modules', '@yundashi', 'demo-plugin')
    mkdirSync(pkgDir, { recursive: true })
    writeFileSync(join(pkgDir, 'package.json'), JSON.stringify({ name: '@yundashi/demo-plugin', version: '1.2.0' }), 'utf8')

    const resolved = resolveInstalledTarballVersion(
      '@yundashi/demo-plugin',
      'https://cdn.yundashi.com/plugins/demo-1.2.0.tgz',
      profileDir,
    )
    expect(resolved).toBe('1.2.0')
    expect(isTarballUpdateAvailable(resolved, '1.2.0')).toBe(false)
    expect(isTarballUpdateAvailable(resolved, '1.3.0')).toBe(true)
  })
})
