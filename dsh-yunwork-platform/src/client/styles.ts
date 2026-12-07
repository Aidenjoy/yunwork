/**
 * Injects uwork-aligned account menu & header styles into document.head during the plugin's lifetime.
 */
import type { Context } from '@deepseek-ai/cordis'

const STYLE_ID = 'yunwork-account-styles'

const CSS_TEXT = `
.yw-anchor { width: 100%; }
.yw-trigger {
  user-select: none;
  display: flex;
  align-items: center;
  width: 100%;
  height: 44px;
  gap: 8px;
  padding: 6px calc(var(--dsh-sidebar-row-padding, 12px) - var(--dsh-sidebar-paint-inset, 3px));
  border: 0;
  border-inline: var(--dsh-sidebar-paint-inset, 3px) solid transparent;
  box-sizing: border-box;
  border-radius: var(--dsw-radius-md, 8px);
  background: transparent;
  background-clip: padding-box;
  color: var(--dsw-alias-label-primary, inherit);
  font: inherit;
  font-size: 14px;
  cursor: pointer;
}
.yw-trigger[data-signed-out='false']:not([data-collapsed='true']) {
  padding: 6px;
  border-inline: 0;
  background-clip: border-box;
}
.yw-trigger[data-signed-out='true']:not([data-collapsed='true']) {
  height: 32px;
  line-height: 20px;
}
.yw-trigger[data-collapsed='true'] {
  width: 36px;
  height: 36px;
  justify-content: center;
  gap: 0;
  padding: 0;
  border-inline: 0;
  background-clip: border-box;
}
.yw-trigger[aria-expanded='true'],
.yw-trigger:hover {
  background-color: var(--dsw-alias-interactive-bg-hover, rgba(0, 0, 0, 0.05));
}
.yw-avatar {
  display: flex;
  align-items: center;
  justify-content: center;
  flex: none;
  width: 24px;
  height: 24px;
  border-radius: 50%;
  background: var(--dsw-alias-bg-skeleton, rgba(0, 0, 0, 0.06));
  color: var(--dsw-alias-label-tertiary, #888);
}
.yw-label {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.yw-signedOutMenu[role='menu'] {
  min-width: 124px;
  max-width: 280px;
  padding: 4px;
}
.yw-signedInMenu[role='menu'] {
  width: 304px;
  max-width: calc(100vw - 24px);
  padding: 6px;
}
.yw-headerRoot {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 2px;
}
.yw-profileCard,
.yw-balanceCard {
  padding: 10px 12px;
  border: 0.5px solid var(--dsw-alias-border-l2, rgba(0, 0, 0, 0.1));
  border-radius: var(--dsw-radius-md, 8px);
  background: var(--dsw-alias-card-tile-fill, var(--dsw-alias-bg-base, #fff));
}
.yw-profileCard {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.yw-identity {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
  flex: 1;
}
.yw-avatarLg {
  flex: none;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  border-radius: 50%;
  overflow: hidden;
  background: var(--dsw-alias-bg-skeleton, rgba(0, 0, 0, 0.06));
  color: var(--dsw-alias-label-tertiary, #888);
}
.yw-identityCopy {
  display: flex;
  flex-direction: column;
  min-width: 0;
}
.yw-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 13px;
  font-weight: 500;
  line-height: 18px;
  color: var(--dsw-alias-label-primary, inherit);
}
.yw-handle {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 11px;
  line-height: 15px;
  color: var(--dsw-alias-label-tertiary, #888);
}
.yw-iconActions {
  display: flex;
  align-items: center;
  gap: 2px;
  flex: none;
}
.yw-iconButton {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  padding: 0;
  border: 0;
  border-radius: var(--dsw-radius-sm, 6px);
  background: transparent;
  color: var(--dsw-alias-label-tertiary, #888);
  cursor: pointer;
}
.yw-iconButton:hover:not(:disabled) {
  background: var(--dsw-alias-interactive-bg-hover, rgba(0, 0, 0, 0.05));
  color: var(--dsw-alias-label-primary, inherit);
}
.yw-balanceCard {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.yw-metrics {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}
.yw-metric {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}
.yw-metricLabel {
  font-size: 11px;
  line-height: 16px;
  color: var(--dsw-alias-label-tertiary, #888);
}
.yw-metricValue {
  font-size: 16px;
  font-weight: 510;
  line-height: 22px;
  color: var(--dsw-alias-label-primary, inherit);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.yw-metricSub {
  font-size: 11px;
  line-height: 15px;
  color: var(--dsw-alias-label-tertiary, #888);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.yw-ctaRow {
  display: flex;
  gap: 8px;
}
.yw-ctaButton {
  flex: 1;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  box-sizing: border-box;
  height: 32px;
  padding: 0 12px;
  border: 0.5px solid var(--dsw-alias-border-l3, rgba(0, 0, 0, 0.14));
  border-radius: var(--dsw-radius-sm, 6px);
  background: transparent;
  color: var(--dsw-alias-label-primary, inherit);
  font-size: 12px;
  font-weight: 500;
  line-height: 18px;
  cursor: pointer;
  white-space: nowrap;
}
.yw-ctaButton:hover {
  background: var(--dsw-alias-interactive-bg-hover, rgba(0, 0, 0, 0.05));
}
.yw-ctaPrimary {
  border-color: transparent;
  background: var(--dsw-alias-button-primary-fill, #111);
  color: var(--dsw-alias-label-primary-foreground, #fff);
}
.yw-ctaPrimary:hover {
  background: var(--dsw-alias-button-primary-hover, #2a2a2a);
}
.yw-menuDivider {
  height: 1px;
  margin: 4px -6px;
  background: var(--dsw-alias-border-l2, rgba(0, 0, 0, 0.08));
}
.yw-menuList {
  display: grid;
  gap: 2px;
}
.yw-menuItem {
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  min-height: 36px;
  padding: 6px 10px;
  border: 0;
  border-radius: var(--dsw-radius-md, 8px);
  background: transparent;
  color: var(--dsw-alias-label-primary, inherit);
  font: inherit;
  font-size: 14px;
  line-height: 22px;
  cursor: pointer;
}
.yw-menuItem:hover:not(:disabled) {
  background: var(--dsw-alias-interactive-bg-hover, rgba(0, 0, 0, 0.05));
}
.yw-menuItemLeading {
  display: inline-flex;
  align-items: center;
  gap: 8px;
}
`

export function installYunworkStyles (ctx: Context): void {
  ctx.effect(() => {
    if (typeof document === 'undefined') return () => {}
    let style = document.getElementById(STYLE_ID) as HTMLStyleElement | null
    if (style === null) {
      style = document.createElement('style')
      style.id = STYLE_ID
      document.head.appendChild(style)
    }
    style.textContent = CSS_TEXT + `
.yw-trigger { position: relative; }
.yw-updateDot { position: absolute; top: 6px; right: 6px; width: 7px; height: 7px; border-radius: 50%; background: var(--dsw-alias-state-error-primary); pointer-events: none; }
.yw-updateBadge { font-size: 11px; line-height: 16px; padding: 1px 6px; border-radius: 999px; background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 12%, transparent); color: var(--dsw-alias-state-error-primary); font-weight: 500; white-space: nowrap; }
.yw-menuVersion { font-size: 12px; color: var(--dsw-alias-label-secondary); font-variant-numeric: tabular-nums; white-space: nowrap; }
.yw-updateBackdrop { position: fixed; inset: 0; z-index: 1200; display: flex; align-items: center; justify-content: center; padding: 24px; background: var(--dsw-alias-bg-mask-3); backdrop-filter: blur(4px); pointer-events: auto; -webkit-app-region: no-drag; }
.yw-updateModal { width: 100%; max-width: 420px; display: flex; flex-direction: column; gap: 14px; padding: 20px; border-radius: var(--dsw-radius-lg, 14px); border: 1.5px solid var(--dsw-alias-state-business-primary); background: var(--dsw-alias-bg-layer-2, var(--dsw-alias-bg-layer-1)); color: var(--dsw-alias-label-primary); box-shadow: var(--dsw-elevation-panel); pointer-events: auto; -webkit-app-region: no-drag; }
.yw-updateModalHeader { display: flex; align-items: center; gap: 12px; }
.yw-updateIcon { width: 40px; height: 40px; border-radius: 10px; display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0; background: var(--dsw-alias-state-business-primary); color: var(--dsw-alias-label-on-color); }
.yw-updateTitle { margin: 0; font-size: 17px; font-weight: 600; line-height: 24px; color: var(--dsw-alias-label-primary); }
.yw-updateVersionBadge { display: inline-flex; align-items: center; margin-top: 4px; padding: 2px 8px; border-radius: 999px; font-size: 12px; font-weight: 500; background: var(--dsw-alias-state-business-tertiary); color: var(--dsw-alias-state-business-primary); }
.yw-updateNotes { max-height: 120px; overflow-y: auto; padding: 10px 12px; border-radius: 8px; background: var(--dsw-alias-card-fill); font-size: 13px; line-height: 1.55; white-space: pre-wrap; color: var(--dsw-alias-label-secondary); }
.yw-updateProgressWrap { display: flex; flex-direction: column; gap: 6px; font-size: 12px; color: var(--dsw-alias-label-secondary); }
.yw-updateProgressTrack { width: 100%; height: 6px; border-radius: 999px; background: var(--dsw-alias-border-l2); overflow: hidden; }
.yw-updateProgressBar { height: 100%; border-radius: 999px; background: var(--dsw-alias-state-business-primary); transition: width 0.2s ease; }
.yw-updateProgressBarIndeterminate { width: 45%; animation: yw-indeterminate 1.2s ease-in-out infinite; }
@keyframes yw-indeterminate { 0% { transform: translateX(-100%); } 100% { transform: translateX(260%); } }
.yw-updateErrorBox { padding: 10px 12px; border-radius: 8px; border: 1px solid color-mix(in srgb, var(--dsw-alias-state-error-primary) 35%, transparent); background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 10%, transparent); font-size: 12px; line-height: 1.5; color: var(--dsw-alias-state-error-primary); }
.yw-updateActions { display: flex; align-items: center; justify-content: flex-end; gap: 10px; -webkit-app-region: no-drag; }
.yw-updatePrimaryBtn { border: 0; border-radius: 8px; padding: 8px 16px; font-size: 13px; font-weight: 600; cursor: pointer; background: var(--dsw-alias-button-primary-fill); color: var(--dsw-alias-label-primary-foreground); -webkit-app-region: no-drag; }
.yw-updatePrimaryBtn:hover:not(:disabled) { background: var(--dsw-alias-button-primary-hover); }
.yw-updatePrimaryBtn:disabled { opacity: 0.6; cursor: default; }
.yw-updateSecondaryBtn { border: 1px solid var(--dsw-alias-border-l3); border-radius: 8px; padding: 8px 14px; font-size: 13px; font-weight: 500; cursor: pointer; background: transparent; color: var(--dsw-alias-label-secondary); -webkit-app-region: no-drag; }
.yw-updateSecondaryBtn:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover); }
.yw-updatePill { position: fixed; right: 20px; bottom: 20px; z-index: 1200; display: inline-flex; align-items: center; gap: 8px; padding: 8px 14px; border: 0; border-radius: 999px; background: var(--dsw-alias-button-primary-fill); color: var(--dsw-alias-label-primary-foreground); box-shadow: var(--dsw-elevation-panel); font-size: 13px; font-weight: 500; cursor: pointer; pointer-events: auto; -webkit-app-region: no-drag; }
.yw-updatePill:hover { background: var(--dsw-alias-button-primary-hover); }
.yw-updatePillDot { width: 8px; height: 8px; border-radius: 50%; background: var(--dsw-alias-state-error-primary); flex-shrink: 0; }
`
    return () => {
      style?.remove()
    }
  }, 'yunwork: account styles')
}
