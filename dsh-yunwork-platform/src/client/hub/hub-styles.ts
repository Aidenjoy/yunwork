const HUB_STYLES = `
.yunHubPage {
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100%;
  min-height: 0;
  background: var(--dsw-alias-bg-page, var(--dsw-alias-bg-l1, #fff));
  color: var(--dsw-alias-label-primary, #1f2329);
  -webkit-app-region: no-drag;
}

html[data-platform='darwin'] .yunHubPage {
  padding-top: max(12px, env(safe-area-inset-top, 0px));
}

.yunHubHeader {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 16px 24px 12px;
  border-bottom: 1px solid var(--dsw-alias-border-l1, rgba(0, 0, 0, 0.08));
}

.yunHubHeader h1 {
  margin: 0;
  font-size: 18px;
  font-weight: 600;
}

.yunHubHeader p {
  margin: 4px 0 0;
  font-size: 12px;
  color: var(--dsw-alias-label-secondary, #646a73);
}

.yunHubHeaderActions {
  display: flex;
  gap: 8px;
  align-items: center;
}

.yunHubToolbar {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 12px 24px;
  border-bottom: 1px solid var(--dsw-alias-border-l1, rgba(0, 0, 0, 0.08));
}

.yunHubTabsRow {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}

.yunHubTabs {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}

.yunHubSearchRow {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

.yunHubSearchInput {
  flex: 1;
  min-width: 200px;
  height: 34px;
  padding: 0 12px;
  border-radius: var(--dsw-radius-md, 8px);
  border: 1px solid var(--dsw-alias-border-l1, rgba(0, 0, 0, 0.12));
  background: var(--dsw-alias-bg-l2, #f7f8fa);
  color: inherit;
  font-size: 13px;
  outline: none;
}

.yunHubNotice {
  font-size: 12px;
  color: var(--dsw-alias-brand-primary, #2D97D3);
}

.yunHubBody {
  flex: 1;
  overflow-y: auto;
  padding: 16px 24px 24px;
}

.yunHubEmpty {
  text-align: center;
  padding: 48px 16px;
  color: var(--dsw-alias-label-secondary, #646a73);
}

.yunHubGrid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
  gap: 14px;
}

.yunHubCard {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 12px;
  padding: 14px;
  border-radius: var(--dsw-radius-lg, 12px);
  border: 1px solid var(--dsw-alias-border-l1, rgba(0, 0, 0, 0.08));
  background: var(--dsw-alias-bg-l2, rgba(0, 0, 0, 0.02));
  cursor: pointer;
  transition: border-color 0.15s ease, background 0.15s ease;
}

.yunHubCard:hover {
  border-color: var(--dsw-alias-brand-primary, #2D97D3);
  background: var(--dsw-alias-interactive-bg-hover, rgba(0, 0, 0, 0.03));
}

.yunHubCardHead {
  display: flex;
  align-items: flex-start;
  gap: 10px;
}

.yunHubIcon {
  width: 36px;
  height: 36px;
  border-radius: 10px;
  background: var(--dsw-alias-interactive-bg-hover, rgba(45, 151, 211, 0.12));
  color: var(--dsw-alias-brand-primary, #2D97D3);
  display: flex;
  align-items: center;
  justify-content: center;
  font-weight: 600;
  font-size: 15px;
  flex-shrink: 0;
  overflow: hidden;
}

.yunHubIcon img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.yunHubSummary {
  font-size: 12px;
  line-height: 1.5;
  color: var(--dsw-alias-label-secondary, #646a73);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  margin: 8px 0 0;
}

.yunHubCardFoot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.yunHubDrawerMask {
  position: fixed;
  inset: 0;
  z-index: 1000;
  background: var(--dsw-alias-bg-mask-1, rgba(0, 0, 0, 0.35));
  display: flex;
  justify-content: flex-end;
  -webkit-app-region: no-drag;
}

.yunHubDrawer {
  width: min(460px, 100vw);
  height: 100%;
  background: var(--dsw-alias-bg-l1, #fff);
  border-left: 1px solid var(--dsw-alias-border-l1, rgba(0, 0, 0, 0.1));
  display: flex;
  flex-direction: column;
  box-shadow: var(--dsw-elevation-panel, -8px 0 24px rgba(0, 0, 0, 0.16));
}

.yunHubDrawerHead {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  padding: 18px 20px 14px;
  border-bottom: 1px solid var(--dsw-alias-border-l1, rgba(0, 0, 0, 0.08));
}

.yunHubDrawerBody {
  flex: 1;
  overflow-y: auto;
  padding: 18px 20px;
}

.yunHubDrawerFoot {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  padding: 14px 20px;
  border-top: 1px solid var(--dsw-alias-border-l1, rgba(0, 0, 0, 0.08));
}

.yunHubPre {
  margin: 0;
  padding: 12px;
  border-radius: 8px;
  background: var(--dsw-alias-bg-l2, #f5f6f8);
  font-size: 12px;
  overflow-x: auto;
}

.yunHubDetailList {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.yunHubDetailCard {
  padding: 10px 12px;
  border-radius: 8px;
  border: 1px solid var(--dsw-alias-border-l1, rgba(0, 0, 0, 0.08));
  background: var(--dsw-alias-bg-l2, rgba(0, 0, 0, 0.02));
}

.yunHubDetailCardHead {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
}

.yunHubDetailUrlRow {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-top: 8px;
}

.yunHubDetailUrl {
  flex: 1;
  min-width: 0;
  font-size: 12px;
  word-break: break-all;
  color: var(--dsw-alias-label-secondary, #646a73);
}

.yunHubDetailMuted {
  margin-top: 6px;
  font-size: 12px;
  line-height: 1.5;
  color: var(--dsw-alias-label-secondary, #646a73);
}

.yunHubRawDetails {
  margin-top: 10px;
}

.yunHubRawDetails > summary {
  cursor: pointer;
  font-size: 12px;
  color: var(--dsw-alias-label-secondary, #646a73);
  margin-bottom: 6px;
}

.yunComposerDock {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.yunExpertChip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 24px;
  padding: 0 8px;
  border-radius: 999px;
  font-size: 12px;
  background: var(--dsw-alias-interactive-bg-hover, rgba(45, 151, 211, 0.12));
  color: var(--dsw-alias-label-primary, #1f2329);
}

.yunExpertChipClose {
  border: 0;
  background: transparent;
  color: inherit;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  padding: 0;
}

.yunPickerOverlay {
  width: 320px;
  max-height: 280px;
  display: flex;
  flex-direction: column;
  border-radius: var(--dsw-radius-lg, 12px);
  border: 1px solid var(--dsw-alias-border-l1, rgba(0, 0, 0, 0.1));
  background: var(--dsw-specific-menu, var(--dsw-alias-bg-l1, #fff));
  box-shadow: var(--dsw-elevation-panel, 0 8px 24px rgba(0, 0, 0, 0.16));
  overflow: hidden;
}

.yunPickerHead {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 12px;
  border-bottom: 1px solid var(--dsw-alias-border-l1, rgba(0, 0, 0, 0.08));
  font-size: 13px;
}

.yunPickerList {
  overflow-y: auto;
  padding: 6px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.yunPickerItem {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 8px 10px;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: inherit;
  font-size: 13px;
  cursor: pointer;
  text-align: left;
}

.yunPickerItem:hover {
  background: var(--dsw-alias-interactive-bg-hover, rgba(0, 0, 0, 0.05));
}

.yunPickerKind {
  font-size: 11px;
  color: var(--dsw-alias-label-secondary, #646a73);
}

.yunPickerEmpty {
  padding: 20px 14px;
  text-align: center;
  font-size: 12px;
  color: var(--dsw-alias-label-secondary, #646a73);
}
`

export function installHubStyles (): () => void {
  if (typeof document === 'undefined') return () => {}
  const id = 'yunwork-hub-styles'
  if (document.getElementById(id)) return () => {}
  const style = document.createElement('style')
  style.id = id
  style.textContent = HUB_STYLES
  document.head.appendChild(style)
  return () => { style.remove() }
}
