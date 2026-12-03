import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, renameSync, rmdirSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { delimiter, dirname, join, resolve } from 'node:path'
import { createInterface } from 'node:readline'
import { parseArgs } from 'node:util'
import { resolveProfile } from './resolve-profile.mjs'

const root = resolve(import.meta.dirname, '..', '..')
const dist = join(root, 'dsh-desktop-next', 'dist')
const [arch, ...args] = process.argv.slice(2)
const semver = /^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)(?:-(?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*)(?:\.(?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*))*)?$/u

function readJson (path) {
  return JSON.parse(readFileSync(join(root, path), 'utf8'))
}

async function readVersion () {
  const input = createInterface({ input: process.stdin })
  process.stdout.write('请输入版本号（例如 2.1.3）：')
  try {
    for await (const line of input) return line.trim()
  } finally {
    input.close()
  }
}

// Use the repo's minimum Node version from nvm when the current shell uses another release.
function buildNode () {
  const minimumVersion = readJson('package.json').engines.node.slice(1)
  const [major, minor, patch] = process.versions.node.split('.').map(Number)
  const [minMajor, minMinor, minPatch] = minimumVersion.split('.').map(Number)
  if (major === minMajor && (minor > minMinor || (minor === minMinor && patch >= minPatch))) return process.execPath

  const nvmNode = join(process.env.NVM_DIR || join(homedir(), '.nvm'), 'versions', 'node', `v${minimumVersion}`, 'bin', 'node')
  if (existsSync(nvmNode)) return nvmNode
  throw new Error(`请先切换到项目要求的 Node.js（^${minimumVersion}），当前为 ${process.version}`)
}

async function main () {
  if (arch !== 'arm64' && arch !== 'x64') throw new Error('请使用对应架构的 .sh 脚本')
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: { help: { type: 'boolean', short: 'h' }, 'dry-run': { type: 'boolean' } },
  })
  if (values.help) {
    console.log(`用法：package-macos-${arch}.sh [--dry-run] [版本号]`)
    console.log('省略版本号时会提示输入。--dry-run 只查看打包参数。')
    return
  }
  if (positionals.length > 1) throw new Error('只接受一个版本号参数')
  const version = positionals[0] ?? await readVersion()
  if (!version || !semver.test(version)) throw new Error('版本号格式无效，请输入 2.1.3 或 2.1.3-rc.1 这样的版本号')

  // Override local endpoint settings using the checked-in production profile.
  const production = readJson('yunwork-shell/profiles/prod.json')
  const environment = {
    ...process.env,
    CSC_IDENTITY_AUTO_DISCOVERY: 'false',
    DSH_MAC_SMOKE_ARCH: arch,
    DSH_MAC_SMOKE_TARGET: 'dmg',
    YUNWORK_API_BASE_URL: production.apiBaseUrl,
    YUNWORK_AUTH_BASE_URL: production.authBaseUrl,
    YUNWORK_ANYWHERE_SERVER_URL: production.anywhereServerUrl,
    YUNWORK_ANYWHERE_WEB_URL: production.anywhereWebUrl,
    YUNWORK_UPDATE_FEED_URL: production.updateFeedUrl,
    YUNWORK_INSECURE: String(production.insecure),
    YUNWORK_PRODUCT_VERSION: version,
  }
  const profile = resolveProfile({ env: 'prod', environment })
  const filename = `${profile.artifactPrefix}-${version}-${arch}.dmg`
  const outputDir = join(dist, 'yunwork-mac', version, arch)
  const output = join(outputDir, filename)
  console.log(`云大师 ${version} · ${arch} · ${profile.anywhereServerUrl}`)
  console.log(`安装包：${output}`)
  if (values['dry-run']) return

  if (process.platform !== 'darwin') throw new Error('macOS DMG 需要在 Mac 上打包')
  const node = buildNode()
  environment.PATH = [dirname(node), process.env.PATH].filter(Boolean).join(delimiter)

  // Both architectures share mac-smoke and the generated brand files during packaging.
  mkdirSync(dist, { recursive: true })
  const lock = join(dist, '.yunwork-mac-packaging')
  try {
    mkdirSync(lock)
  } catch (error) {
    if (error.code !== 'EEXIST') throw error
    throw new Error(`已有打包任务，请等它结束后重试（${lock}）`)
  }
  try {
    const child = spawn(node, ['yunwork-shell/scripts/run.mjs', 'dist', '--env=prod'], {
      cwd: root, env: environment, stdio: 'inherit',
    })
    const interrupt = () => child.kill('SIGINT')
    const terminate = () => child.kill('SIGTERM')
    process.on('SIGINT', interrupt)
    process.on('SIGTERM', terminate)
    try {
      await new Promise((resolveBuild, rejectBuild) => {
        child.once('error', rejectBuild)
        child.once('exit', (code, signal) => {
          if (code === 0) resolveBuild()
          else rejectBuild(new Error(`打包失败，退出状态 ${signal ?? code}`))
        })
      })
    } finally {
      process.off('SIGINT', interrupt)
      process.off('SIGTERM', terminate)
    }

    const artifact = join(dist, 'mac-smoke', filename)
    const dmg = statSync(artifact, { throwIfNoEntry: false })
    if (!dmg?.isFile() || dmg.size === 0) throw new Error(`缺少有效的 DMG：${artifact}`)
    mkdirSync(outputDir, { recursive: true })
    renameSync(artifact, output)
    console.log(`打包完成：${output}`)
  } finally {
    rmdirSync(lock)
  }
}

try {
  await main()
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
