import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { sameResource } from '../src/shared.js'
import {
  cloneGitSourceToTempDir,
  parseGitSourceUrl,
  resolveRecommended,
  YunworkResourcesService,
} from '../src/host/resources.js'

describe('sameResource & resolveRecommended', () => {
  it('normalizes gitcode:skill:, connector:, dsh-, and -cli variants', () => {
    expect(sameResource('gitcode:skill:code-review', 'code-review')).toBe(true)
    expect(sameResource('connector:wecom', 'wecom-cli')).toBe(true)
    expect(sameResource('dsh-figma', 'figma')).toBe(true)
    expect(sameResource('github', 'postgres')).toBe(false)
  })

  it('resolves matched skills/connectors and marks unresolved ones without passing fake IDs', () => {
    const res = resolveRecommended(
      ['code-review', 'non-existent-skill'],
      ['wecom-cli', 'unknown-mcp'],
      [{ id: 'gitcode:skill:code-review', kind: 'skill', name: 'Code Review', installed: true }],
      [{ id: 'connector:wecom', kind: 'connector', name: '企业微信', status: 'needs_auth' } as never],
    )
    expect(res.resolvedSkillIds).toEqual(['gitcode:skill:code-review'])
    expect(res.resolvedConnectorIds).toEqual(['connector:wecom'])
    expect(res.skills[0]).toMatchObject({ matched: true, statusLabel: '已就绪' })
    expect(res.skills[1]).toMatchObject({ matched: false, statusLabel: '推荐但未上架' })
    expect(res.connectors[0]).toMatchObject({ matched: true, statusLabel: '未连接' })
    expect(res.connectors[1]).toMatchObject({ matched: false, statusLabel: '推荐但未上架' })
  })
})

describe('YunworkResourceManager Batch 2 pipeline', () => {
  it('batches settings.describe once per listResources, annotates stdio connectors, deduplicates connectors, and filters installed=false', async () => {
    const describeSpy = vi.fn(() => [
      { ns: 'mcp-manager', user: { servers: { 'wecom-cli': { command: 'npx' } } } },
    ])
    const manager = new YunworkResourcesService(
      () => 'https://example.invalid',
      {
        describe: describeSpy,
        mutate: vi.fn(async () => ({})),
      },
      () => undefined,
    )

    // Seed cache directly to avoid network
    const cache = (manager as unknown as { cache: Map<string, { expiresAt: number; data: unknown }> }).cache
    cache.set('kind=connector&limit=100&offset=0', {
      expiresAt: Date.now() + 60_000,
      data: {
        total: 3,
        items: [
          {
            id: 'wecom-cli',
            kind: 'connector',
            name: 'WeCom CLI',
            servers: [{ name: 'wecom', transport: 'stdio' }],
          },
          {
            id: 'connector:wecom',
            kind: 'connector',
            name: 'WeCom Cloud',
            servers: [{ name: 'wecom', url: 'https://wecom.example/mcp' }],
          },
          {
            id: 'stdio-only',
            kind: 'connector',
            name: 'Stdio Only',
            servers: [{ name: 'local', transport: 'stdio' }],
          },
        ],
      },
    })

    const allRes = await manager.listResources({ kind: 'connector', limit: 100, offset: 0 })
    expect(describeSpy).toHaveBeenCalledTimes(1)
    expect(allRes.items).toHaveLength(2)
    const stdioItem = allRes.items.find((i) => i.id === 'stdio-only')
    expect(stdioItem?.requiresConfig).toBe(true)
    expect(stdioItem?.configHint).toBeTruthy()

    const cloudOnly = await manager.listResources({ kind: 'connector', installed: false, limit: 100, offset: 0 })
    expect(cloudOnly.items.map((i) => i.id)).toEqual(['stdio-only'])
  })
})

describe('Git source URL parsing & shallow clone', () => {
  it('parses .git, #branch, git@host:org/repo.git, and /tree/branch/subpath', () => {
    expect(parseGitSourceUrl('https://example.com/org/repo.git#v1.2')).toEqual({
      cloneUrl: 'https://example.com/org/repo.git',
      ref: 'v1.2',
      host: 'example.com',
      owner: 'org',
      repo: 'repo',
    })
    expect(parseGitSourceUrl('git@github.com:org/repo.git')).toEqual({
      cloneUrl: 'git@github.com:org/repo.git',
      host: 'github.com',
      owner: 'org',
      repo: 'repo',
    })
    expect(parseGitSourceUrl('https://github.com/org/repo/tree/main/skills/foo')).toEqual({
      cloneUrl: 'https://github.com/org/repo.git',
      ref: 'main',
      subpath: 'skills/foo',
      host: 'github.com',
      owner: 'org',
      repo: 'repo',
    })
  })

  it('excludes direct archive/doc links and rejects malicious flags or traversal', () => {
    expect(parseGitSourceUrl('https://github.com/org/repo/archive/main.zip')).toBeUndefined()
    expect(parseGitSourceUrl('https://example.com/skill.tgz')).toBeUndefined()
    expect(parseGitSourceUrl('https://example.com/SKILL.md')).toBeUndefined()
    expect(parseGitSourceUrl('--upload-pack=evil')).toBeUndefined()
    expect(parseGitSourceUrl('-u=evil')).toBeUndefined()
    expect(parseGitSourceUrl('https://github.com/org/repo/tree/main/../../etc')).toBeUndefined()
  })

  it('clones shallowly, extracts subpath, strips .git, and cleans up on failure', async () => {
    const execMock = vi.fn(async (_file: string, args: readonly string[]) => {
      const targetDir = args[args.length - 1]!
      mkdirSync(join(targetDir, '.git'), { recursive: true })
      mkdirSync(join(targetDir, 'skills', 'demo'), { recursive: true })
      writeFileSync(join(targetDir, 'skills', 'demo', 'SKILL.md'), '# Demo')
      return { stdout: '', stderr: '' }
    })

    const res = await cloneGitSourceToTempDir(
      { cloneUrl: 'https://github.com/org/repo.git', ref: 'main', subpath: 'skills/demo' },
      { execFileFn: execMock },
    )
    expect(execMock).toHaveBeenCalledWith(
      'git',
      ['clone', '--depth', '1', '--branch', 'main', '--', 'https://github.com/org/repo.git', res.tmpDir],
      expect.objectContaining({ env: expect.objectContaining({ GIT_TERMINAL_PROMPT: '0' }) }),
    )
    expect(existsSync(join(res.tmpDir, '.git'))).toBe(false)
    expect(existsSync(join(res.rootDir, 'SKILL.md'))).toBe(true)
    rmSync(res.tmpDir, { recursive: true, force: true })

    await expect(
      cloneGitSourceToTempDir(
        { cloneUrl: 'https://github.com/org/repo.git' },
        {
          execFileFn: async () => {
            throw new Error('Authentication failed')
          },
        },
      ),
    ).rejects.toThrow(/Git 克隆失败/)
  })
})
