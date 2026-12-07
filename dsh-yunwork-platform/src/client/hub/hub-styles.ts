const HUB_STYLES = `
.yunHubPage {
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100%;
  min-height: 0;
  background: var(--dsw-alias-bg-base, var(--dsw-alias-bg-layer-1));
  color: var(--dsw-alias-label-primary);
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
  border-bottom: 1px solid var(--dsw-alias-border-l2);
}

.yunHubHeader h1 {
  margin: 0;
  font-size: 18px;
  font-weight: 600;
  color: var(--dsw-alias-label-primary);
}

.yunHubHeader p {
  margin: 4px 0 0;
  font-size: 12px;
  color: var(--dsw-alias-label-secondary);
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
  border-bottom: 1px solid var(--dsw-alias-border-l2);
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
  border: 1px solid var(--dsw-alias-border-l2);
  background: var(--dsw-specific-input-major, var(--dsw-alias-bg-layer-2));
  color: var(--dsw-alias-label-primary);
  font-size: 13px;
  outline: none;
}

.yunHubSearchInput::placeholder {
  color: var(--dsw-alias-label-tertiary);
}

.yunHubNotice {
  font-size: 12px;
  color: var(--dsw-alias-state-business-primary);
}

.yunHubBody {
  flex: 1;
  overflow-y: auto;
  padding: 16px 24px 24px;
}

.yunHubEmpty {
  text-align: center;
  padding: 48px 16px;
  color: var(--dsw-alias-label-secondary);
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
  border: 1px solid var(--dsw-alias-border-l2);
  background: var(--dsw-alias-card-fill, var(--dsw-alias-bg-layer-2));
  color: var(--dsw-alias-label-primary);
  cursor: pointer;
  transition: border-color 0.15s ease, background 0.15s ease;
}

.yunHubCard:hover {
  border-color: var(--dsw-alias-border-selected);
  background: var(--dsw-alias-card-fill-hover, var(--dsw-alias-interactive-bg-hover));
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
  background: var(--dsw-alias-state-business-tertiary);
  color: var(--dsw-alias-state-business-primary);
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
  color: var(--dsw-alias-label-secondary);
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
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-label-primary);
  border-left: 1px solid var(--dsw-alias-border-l2);
  display: flex;
  flex-direction: column;
  box-shadow: var(--dsw-elevation-panel);
}

.yunHubDrawerHead {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  padding: 18px 20px 14px;
  border-bottom: 1px solid var(--dsw-alias-border-l2);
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
  border-top: 1px solid var(--dsw-alias-border-l2);
}

.yunHubPre {
  margin: 0;
  padding: 12px;
  border-radius: 8px;
  border: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-markdown-code-block);
  color: var(--dsw-alias-label-primary);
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
  border: 1px solid var(--dsw-alias-border-l2);
  background: var(--dsw-alias-card-fill, var(--dsw-alias-bg-layer-2));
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
  color: var(--dsw-alias-label-secondary);
}

.yunHubDetailMuted {
  margin-top: 6px;
  font-size: 12px;
  line-height: 1.5;
  color: var(--dsw-alias-label-secondary);
}

.yunHubRawDetails {
  margin-top: 10px;
}

.yunHubRawDetails > summary {
  cursor: pointer;
  font-size: 12px;
  color: var(--dsw-alias-label-secondary);
  margin-bottom: 6px;
}

.yunConnectorStatusConnected {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 500;
  background: var(--dsw-alias-state-success-tertiary);
  color: var(--dsw-alias-state-success-primary);
}

.yunConnectorDot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--dsw-alias-state-success-primary);
}

.yunConnectorStatusExpired {
  display: inline-flex;
  align-items: center;
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 500;
  background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 12%, transparent);
  color: var(--dsw-alias-state-error-primary);
}

.yunConnectorModalMask {
  position: fixed;
  inset: 0;
  z-index: 1250;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  background: var(--dsw-alias-bg-mask-1);
  backdrop-filter: blur(4px);
  pointer-events: auto;
  -webkit-app-region: no-drag;
}

.yunConnectorModal {
  width: 100%;
  max-width: 440px;
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 18px 0 20px;
  border-radius: var(--dsw-radius-lg, 14px);
  border: 1px solid var(--dsw-alias-border-l2);
  background: var(--dsw-alias-bg-layer-2, var(--dsw-alias-bg-layer-1));
  color: var(--dsw-alias-label-primary);
  box-shadow: var(--dsw-elevation-panel);
  pointer-events: auto;
  -webkit-app-region: no-drag;
}

.yunConnectorModalHead {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  padding: 0 20px;
}

.yunConnectorModalBody {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 0 20px;
}

.yunConnectorAuthBlock,
.yunConnectorQrBlock {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
  text-align: center;
  padding: 8px 0;
}

.yunConnectorAuthBtns {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
  justify-content: center;
}

.yunConnectorForm {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.yunConnectorField {
  display: flex;
  flex-direction: column;
  gap: 6px;
  font-size: 12px;
}

.yunConnectorField input {
  height: 34px;
  padding: 0 10px;
  border-radius: 8px;
  border: 1px solid var(--dsw-alias-border-l2);
  background: var(--dsw-specific-input-major, var(--dsw-alias-bg-layer-2));
  color: var(--dsw-alias-label-primary);
  font-size: 13px;
  outline: none;
}

.yunConnectorField input::placeholder {
  color: var(--dsw-alias-label-tertiary);
}

.yunQrFallback {
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 8px;
  border: 1px dashed var(--dsw-alias-border-l3);
  font-size: 12px;
  color: var(--dsw-alias-label-secondary);
}

.yunComposerDock {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.yunExpertBtnLabel {
  display: inline-block;
  max-width: 140px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  vertical-align: bottom;
}

.yunExpertChip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 24px;
  padding: 0 8px;
  border-radius: 999px;
  font-size: 12px;
  background: var(--dsw-alias-interactive-bg-hover);
  color: var(--dsw-alias-label-primary);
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

.yunCascadePortal {
  position: fixed;
  z-index: 9999;
  isolation: isolate;
  display: flex;
  align-items: flex-end;
  gap: 8px;
  max-width: calc(100vw - 24px);
  pointer-events: none;
  -webkit-app-region: no-drag;
}

.yunCascadeLeftCard {
  pointer-events: auto;
  width: 136px;
  flex-shrink: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 6px;
  border-radius: var(--dsw-radius-lg, 12px);
  border: 1px solid var(--dsw-alias-border-l2);
  background: var(--dsw-alias-bg-layer-2, var(--dsw-alias-bg-layer-1));
  color: var(--dsw-alias-label-primary);
  box-shadow: var(--dsw-elevation-panel);
}

.yunCascadeRightCard {
  pointer-events: auto;
  width: 324px;
  max-width: calc(100vw - 172px);
  max-height: min(420px, calc(100vh - 160px));
  display: flex;
  flex-direction: column;
  border-radius: var(--dsw-radius-lg, 12px);
  border: 1px solid var(--dsw-alias-border-l2);
  background: var(--dsw-alias-bg-layer-2, var(--dsw-alias-bg-layer-1));
  color: var(--dsw-alias-label-primary);
  box-shadow: var(--dsw-elevation-panel);
  overflow: hidden;
}

.yunCascadeNavItem {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  width: 100%;
  padding: 8px 10px;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: var(--dsw-alias-label-primary);
  font-size: 13px;
  cursor: pointer;
  text-align: left;
  transition: background 0.12s ease;
}

.yunCascadeNavItem:hover,
.yunCascadeNavItem.is-active {
  background: var(--dsw-alias-interactive-bg-hover);
  font-weight: 600;
}

.yunCascadeNavLabel {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.yunCascadeNavArrow {
  font-size: 12px;
  color: var(--dsw-alias-label-secondary);
}

.yunCascadeRight {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  background: var(--dsw-alias-bg-layer-2, var(--dsw-alias-bg-layer-1));
}

.yunCascadeSearch {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 8px 10px;
  border-bottom: 1px solid var(--dsw-alias-border-l2);
}

.yunCascadeSearchInput {
  flex: 1;
  min-width: 0;
  height: 28px;
  padding: 0 8px;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 6px;
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-label-primary);
  font-size: 12px;
  outline: none;
}

.yunCascadeSearchInput:focus {
  border-color: var(--dsw-alias-brand-primary, var(--dsw-alias-border-l3));
}

.yunCascadeList {
  flex: 1;
  overflow-y: auto;
  padding: 6px;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.yunCascadeSectionLabel {
  padding: 6px 8px 3px;
  font-size: 11px;
  font-weight: 600;
  color: var(--dsw-alias-label-secondary);
}

.yunCascadeRow {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 7px 8px;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: var(--dsw-alias-label-primary);
  cursor: pointer;
  text-align: left;
}

.yunCascadeRow:hover,
.yunCascadeRow.is-selected {
  background: var(--dsw-alias-interactive-bg-hover);
}

.yunCascadeIcon {
  width: 24px;
  height: 24px;
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: 6px;
  background: var(--dsw-alias-bg-layer-1);
  border: 1px solid var(--dsw-alias-border-l2);
  font-size: 12px;
  overflow: hidden;
}

.yunCascadeIcon img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.yunCascadeText {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 1px;
}

.yunCascadeTitle {
  font-size: 13px;
  font-weight: 500;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.yunCascadeDesc {
  font-size: 11px;
  color: var(--dsw-alias-label-secondary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.yunCascadeCheck {
  flex-shrink: 0;
  font-size: 12px;
  font-weight: 600;
  color: var(--dsw-alias-brand-primary, var(--dsw-alias-label-primary));
}

.yunCascadeFooter {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  padding: 6px 10px;
  border-top: 1px solid var(--dsw-alias-border-l2);
  background: var(--dsw-alias-bg-layer-1);
}

.yunCascadeFooterBtn {
  border: 0;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
  cursor: pointer;
  padding: 3px 6px;
  border-radius: 6px;
}

.yunCascadeFooterBtn:hover {
  background: var(--dsw-alias-interactive-bg-hover);
  color: var(--dsw-alias-label-primary);
}

.yunPickerEmpty {
  padding: 20px 14px;
  text-align: center;
  font-size: 12px;
  color: var(--dsw-alias-label-secondary);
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
