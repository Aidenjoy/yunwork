import { Button } from '@deepseek-ai/dsh-client-ui-primitives'
import type { DesktopCommand, DesktopState } from '../desktop-contract.ts'
import { manualUpdate, manualUpdateHint, releaseNotesUrl, updateAction, updateLabel } from '../update-state.ts'
import { UPSTREAM_BRAND } from '../brand-defaults.ts'

export function NextUpdateSettings({ state, language, run }: { state: DesktopState; language: string; run(command: DesktopCommand): void }) {
  const update = state.updates
  if (!update) return null
  const t = (zh: string, en: string) => language.startsWith('zh') ? zh : en
  // Linux and portable Windows copies have no in-app installer; their download action opens the release page instead.
  const manual = manualUpdate(update, state.platform)
  const action = updateAction(update)
  const branded = Boolean(state.brand && state.brand.productName !== UPSTREAM_BRAND.productName)
  const hideManualDownload = branded && manual && action === 'download-update' && !update.downloadUrl
  const isMac = typeof document !== 'undefined' && document.documentElement.dataset.platform === 'darwin'
  return <section className="dshDesktopSettingsGroup" data-next-updates>
    <h3>{t('应用更新', 'App updates')}</h3>
    <p className="dshDesktopSettingsHint">{state.brand?.productName ?? UPSTREAM_BRAND.productName} · {state.version}</p>
    {state.brand?.upstreamVersion !== undefined && (
      <p className="dshDesktopSettingsHint">{t('内核版本：', 'Kernel version: ')}{state.brand.upstreamVersion}</p>
    )}
    <p role={update.phase === 'error' ? 'alert' : 'status'}>{updateLabel(update, language)}</p>
    {update.notes && (update.phase === 'available' || update.phase === 'ready') && <p className="dshDesktopSettingsHint">{update.notes}</p>}
    {update.phase === 'ready' && <p className="dshDesktopSettingsHint">{t('安装时会重启应用并中断正在运行的任务，Profile 和会话会保留。', 'Installation restarts the app and interrupts running tasks. Profiles and sessions are retained.')}</p>}
    {update.phase === 'downloading' && <progress style={{ width: '100%' }} aria-label={t('更新下载进度', 'Update download progress')} max={update.total ?? 1} value={update.total ? update.received ?? 0 : undefined} />}
    {manual
      ? <p className="dshDesktopSettingsHint">{manualUpdateHint(language, update.portable)}</p>
      : isMac && action === 'install-update'
        ? <p className="dshDesktopSettingsHint">{t('打开 DMG 后请将应用拖入「应用程序」文件夹完成替换。', 'Drag the app into Applications after the DMG opens.')}</p>
        : !update.installable && <p className="dshDesktopSettingsHint">{t('应用内安装更新需要使用 macOS 或 Windows 安装版。', 'Install a packaged macOS or Windows build to use in-app updates.')}</p>}
    <div className="dshDesktopSettingsDialogActions">
      {!branded && (
        <a className="dshDesktopSettingsButton" href={releaseNotesUrl(update.version ?? state.version)} target="_blank" rel="noopener noreferrer">{t('更新公告', 'Release notes')}</a>
      )}
      {!hideManualDownload && (
        <Button variant="outline" size="sm" className="dshDesktopSettingsButton" disabled={state.busy || !action || action !== 'check-updates' && !update.installable && !manual} onClick={() => { if (action) run({ type: action }) }}>
          {action === 'install-update' ? (isMac ? t('打开安装包并退出', 'Open installer and quit') : t('安装并重启', 'Install and restart')) : action === 'download-update' ? manual ? t('前往下载', 'Open download page') : t('下载更新', 'Download update') : t('检查更新', 'Check for updates')}
        </Button>
      )}
    </div>
  </section>
}
