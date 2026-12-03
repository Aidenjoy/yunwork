const HUB_STYLES = `
button.yunHubLauncher {
  flex: none;
  box-sizing: border-box;
  width: calc(100% + 4px);
  height: 42px;
  margin: 4px -2px;
  padding: 0 10px 0 8px;
  gap: 8px;
  justify-content: flex-start;
  overflow: hidden;
  border-radius: 12px;
  white-space: nowrap;
}

button.yunHubLauncher[data-wide='true'] {
  justify-content: flex-start;
}

button.yunHubLauncher[data-wide='false'] {
  width: 36px;
  height: 36px;
  margin: 8px 0 10px;
  justify-content: center;
  gap: 0;
  padding: 0;
  border-radius: 50%;
}

.yunHubOverlay {
  position: fixed;
  inset: 0;
  z-index: 1000;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  pointer-events: auto;
  -webkit-app-region: no-drag;
}

html[data-platform='darwin'] .yunHubOverlay {
  padding: max(44px, env(safe-area-inset-top, 0px)) 24px 24px;
}

.yunHubMask {
  position: absolute;
  inset: 0;
  border: 0;
  background: var(--dsw-alias-bg-mask-1, rgba(0, 0, 0, 0.45));
  backdrop-filter: var(--dsw-mask-blur, blur(6px));
  -webkit-app-region: no-drag;
}

.yunHubPanel {
  position: relative;
  z-index: 1;
  display: flex;
  flex-direction: column;
  width: min(920px, 100%);
  height: min(720px, calc(100vh - 80px));
  max-height: calc(100vh - 80px);
  min-width: 0;
  min-height: 0;
  overflow: hidden;
  border: 1px solid var(--dsw-alias-border-inverted, rgba(255, 255, 255, 0.12));
  border-radius: 20px;
  background: var(--dsw-alias-bg-layer-2, #fff);
  color: var(--dsw-alias-label-primary, #111);
  box-shadow: var(--dsw-shadow-lv3, 0 20px 48px rgba(0, 0, 0, 0.24));
  -webkit-app-region: no-drag;
}

.yunHubHeader {
  flex: none;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 18px 20px 14px 24px;
  border-bottom: 1px solid var(--dsw-alias-border-l1, rgba(128, 128, 128, 0.16));
  -webkit-app-region: no-drag;
}

.yunHubHeader button {
  -webkit-app-region: no-drag;
}

.yunHubHeader h1 {
  margin: 0;
  font-size: 16px;
  font-weight: 600;
}

.yunHubHeader p {
  margin: 3px 0 0;
  font-size: 12px;
  color: var(--dsw-alias-label-secondary, #666);
}

.yunHubToolbar {
  flex: none;
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 12px 24px;
  border-bottom: 1px solid var(--dsw-alias-border-l1, rgba(128, 128, 128, 0.12));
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
  align-items: center;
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
  min-width: 180px;
  height: 32px;
  padding: 0 12px;
  border-radius: 8px;
  border: 1px solid var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.25));
  background: var(--dsw-alias-bg-base, transparent);
  color: inherit;
  font-size: 13px;
}

.yunHubBody {
  flex: 1;
  min-height: 0;
  overflow: auto;
  padding: 18px 24px 24px;
}

.yunHubGrid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(250px, 1fr));
  gap: 14px;
}

.yunHubCard {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 12px;
  padding: 14px;
  border-radius: 14px;
  border: 1px solid var(--dsw-alias-border-l1, rgba(128, 128, 128, 0.18));
  background: var(--dsw-alias-bg-layer-1, rgba(128, 128, 128, 0.04));
  cursor: pointer;
  transition: border-color 140ms ease, transform 140ms ease;
}

.yunHubCard:hover {
  border-color: var(--dsw-alias-brand-primary, #2D97D3);
}

.yunHubCardHead {
  display: flex;
  align-items: flex-start;
  gap: 10px;
}

.yunHubIcon {
  flex: none;
  width: 36px;
  height: 36px;
  border-radius: 10px;
  display: grid;
  place-items: center;
  font-size: 14px;
  font-weight: 600;
  background: rgba(45, 151, 211, 0.14);
  color: #2D97D3;
  overflow: hidden;
}

.yunHubIcon img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.yunHubSummary {
  margin: 6px 0 0;
  font-size: 12px;
  line-height: 1.5;
  color: var(--dsw-alias-label-secondary, #666);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.yunHubCardFoot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.yunHubDetailBackdrop {
  position: fixed;
  inset: 0;
  z-index: 1010;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  background: rgba(0, 0, 0, 0.45);
  -webkit-app-region: no-drag;
}

.yunHubDetailPanel {
  width: min(560px, 100%);
  max-height: calc(100vh - 96px);
  overflow: auto;
  border-radius: 16px;
  padding: 20px;
  background: var(--dsw-alias-bg-layer-2, #fff);
  border: 1px solid var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.2));
  box-shadow: 0 20px 48px rgba(0, 0, 0, 0.28);
}
`

export function installHubStyles (): () => void {
  if (typeof document === 'undefined') return () => {}
  const style = document.createElement('style')
  style.dataset.plugin = 'dsh-yunwork-platform/hub'
  style.textContent = HUB_STYLES
  document.head.append(style)
  return () => style.remove()
}
