export const EMPLOYEES_CSS = `
.emp-root {
  display: flex;
  height: 100%;
  width: 100%;
  overflow: hidden;
  background: var(--dsw-alias-bg-base);
  color: var(--dsw-alias-label-primary);
  font-size: 13px;
  line-height: 1.5;
  box-sizing: border-box;
}

.emp-root *,
.emp-root *::before,
.emp-root *::after {
  box-sizing: border-box;
}

/* ── Left Navigation (220px) ── */
.emp-nav {
  width: 220px;
  flex-shrink: 0;
  display: flex;
  flex-direction: column;
  background: var(--dsw-alias-bg-module-platform);
  border-right: 1px solid var(--dsw-alias-border-l1);
  padding: 16px 10px 12px;
  overflow-y: auto;
}

.emp-nav-brand {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 2px 8px 14px;
}

.emp-nav-brand-title {
  font-size: 15px;
  font-weight: 600;
  color: var(--dsw-alias-label-primary);
  letter-spacing: -0.01em;
}

.emp-nav-brand-badge {
  font-size: 11px;
  font-weight: 500;
  color: var(--dsw-alias-label-secondary);
  padding: 1px 6px;
  border-radius: 999px;
  background: var(--dsw-alias-bg-layer-2);
  border: 1px solid var(--dsw-alias-border-l1);
}

.emp-nav-group {
  margin-bottom: 14px;
}

.emp-nav-group-label {
  font-size: 11px;
  font-weight: 500;
  color: var(--dsw-alias-label-secondary);
  padding: 0 8px 6px;
  letter-spacing: 0.02em;
}

.emp-nav-item {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 7px 10px;
  border: none;
  border-radius: 8px;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  font-size: 13px;
  font-weight: 400;
  cursor: pointer;
  text-align: left;
  transition: background 140ms ease, color 140ms ease;
}

.emp-nav-item:hover {
  background: color-mix(in srgb, var(--dsw-alias-bg-layer-2) 70%, transparent);
  color: var(--dsw-alias-label-primary);
}

.emp-nav-item.active {
  background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-label-primary);
  font-weight: 500;
}

.emp-nav-item-left {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.emp-nav-item-text {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.emp-nav-badge {
  font-size: 11px;
  font-weight: 600;
  padding: 1px 6px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 16%, transparent);
  color: var(--dsw-alias-state-warn-primary);
  flex-shrink: 0;
}

.emp-nav-count {
  font-size: 11px;
  color: var(--dsw-alias-label-secondary);
  flex-shrink: 0;
}

.emp-nav-divider {
  height: 1px;
  background: var(--dsw-alias-border-l1);
  margin: 6px 8px 12px;
}

.emp-nav-quick-list {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.emp-nav-dot {
  width: 6px;
  height: 6px;
  border-radius: 999px;
  flex-shrink: 0;
  background: var(--dsw-alias-state-idle-primary);
}

.emp-nav-dot.online {
  background: var(--dsw-alias-state-success-primary);
}

.emp-nav-dot.busy {
  background: var(--dsw-alias-state-business-primary);
}

/* ── Main Content ── */
.emp-main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  background: var(--dsw-alias-bg-base);
}

.emp-scroll {
  flex: 1;
  overflow-y: auto;
  padding: 28px 32px 40px;
}

.emp-container {
  max-width: 1080px;
  margin: 0 auto;
  width: 100%;
}

/* ── Typography & Headers ── */
.emp-hero {
  margin-bottom: 20px;
}

.emp-hero-title {
  margin: 0;
  font-size: 26px;
  font-weight: 500;
  line-height: 1.3;
  letter-spacing: -0.015em;
  color: var(--dsw-alias-label-primary);
}

.emp-hero-sub {
  margin: 6px 0 0;
  font-size: 13px;
  color: var(--dsw-alias-label-secondary);
}

.emp-page-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 20px;
  flex-wrap: wrap;
}

.emp-page-title {
  margin: 0;
  font-size: 28px;
  font-weight: 600;
  line-height: 1.25;
  letter-spacing: -0.02em;
  color: var(--dsw-alias-label-primary);
}

.emp-page-sub {
  margin: 6px 0 0;
  font-size: 13px;
  color: var(--dsw-alias-label-secondary);
}

.emp-section-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin: 24px 0 12px;
}

.emp-section-title {
  margin: 0;
  font-size: 14px;
  font-weight: 600;
  color: var(--dsw-alias-label-primary);
  display: flex;
  align-items: center;
  gap: 8px;
}

.emp-breadcrumb {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  color: var(--dsw-alias-label-secondary);
  margin-bottom: 12px;
}

.emp-breadcrumb-link {
  border: none;
  background: transparent;
  padding: 0;
  color: var(--dsw-alias-label-secondary);
  cursor: pointer;
  font-size: 12px;
}

.emp-breadcrumb-link:hover {
  color: var(--dsw-alias-label-primary);
  text-decoration: underline;
}

/* ── 2px Underline Tabs ── */
.emp-tabs {
  display: flex;
  align-items: center;
  gap: 20px;
  border-bottom: 1px solid var(--dsw-alias-border-l1);
  margin-bottom: 20px;
  overflow-x: auto;
}

.emp-tab {
  position: relative;
  border: none;
  background: transparent;
  padding: 10px 2px;
  font-size: 13px;
  font-weight: 500;
  color: var(--dsw-alias-label-secondary);
  cursor: pointer;
  white-space: nowrap;
  transition: color 140ms ease;
}

.emp-tab:hover {
  color: var(--dsw-alias-label-primary);
}

.emp-tab.active {
  color: var(--dsw-alias-label-primary);
}

.emp-tab.active::after {
  content: '';
  position: absolute;
  left: 0;
  right: 0;
  bottom: -1px;
  height: 2px;
  background: var(--dsw-alias-label-primary);
  border-radius: 2px;
}

/* ── Cards & Surfaces (bg-layer-1 = 1 step above bg-base) ── */
.emp-card {
  background: var(--dsw-alias-bg-layer-1);
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 10px;
  padding: 16px;
}

.emp-card-subtle {
  background: color-mix(in srgb, var(--dsw-alias-bg-module-platform) 55%, var(--dsw-alias-bg-base));
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 8px;
  padding: 14px;
}

.emp-dispatch-card {
  background: var(--dsw-alias-bg-layer-1);
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 12px;
  padding: 14px 16px;
  margin-bottom: 20px;
}

.emp-dispatch-textarea {
  width: 100%;
  min-height: 68px;
  border: none;
  background: transparent;
  color: var(--dsw-alias-label-primary);
  font-size: 14px;
  line-height: 1.5;
  resize: vertical;
  outline: none;
  font-family: inherit;
}

.emp-dispatch-textarea::placeholder {
  color: var(--dsw-alias-label-secondary);
}

.emp-dispatch-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-top: 10px;
  padding-top: 10px;
  border-top: 1px solid var(--dsw-alias-border-l1);
  flex-wrap: wrap;
}

.emp-dispatch-controls {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

/* ── Grids ── */
.emp-grid-2 {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(320px, 1fr));
  gap: 14px;
}

.emp-grid-3 {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
  gap: 14px;
}

/* ── Inputs & Buttons ── */
.emp-input,
.emp-select,
.emp-textarea,
.yunEmpInput,
.yunEmpSelect,
.yunEmpTextarea {
  width: 100%;
  padding: 7px 10px;
  border-radius: 6px;
  border: 1px solid var(--dsw-alias-border-l2);
  background: var(--dsw-alias-bg-base);
  color: var(--dsw-alias-label-primary);
  font-size: 13px;
  font-family: inherit;
  outline: none;
  transition: border-color 140ms ease;
}

.emp-input::placeholder,
.emp-textarea::placeholder,
.yunEmpInput::placeholder,
.yunEmpTextarea::placeholder {
  color: var(--dsw-alias-label-secondary);
}

.emp-input:focus,
.emp-select:focus,
.emp-textarea:focus,
.yunEmpInput:focus,
.yunEmpSelect:focus,
.yunEmpTextarea:focus {
  border-color: var(--dsw-alias-brand-primary);
}

.emp-textarea,
.yunEmpTextarea {
  resize: vertical;
  min-height: 76px;
  line-height: 1.5;
}

.emp-select-compact {
  width: auto;
  min-width: 140px;
  padding: 5px 10px;
  border-radius: 6px;
  border: 1px solid var(--dsw-alias-border-l2);
  background: var(--dsw-alias-bg-base);
  color: var(--dsw-alias-label-primary);
  font-size: 12px;
}

.emp-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 6px 12px;
  border-radius: 6px;
  border: 1px solid var(--dsw-alias-border-l2);
  background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-label-primary);
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  white-space: nowrap;
  transition: background 140ms ease, border-color 140ms ease, opacity 140ms ease;
}

.emp-btn:hover:not(:disabled) {
  background: var(--dsw-alias-bg-layer-3);
  border-color: var(--dsw-alias-border-l4);
}

.emp-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.emp-btn-primary {
  background: var(--dsw-alias-brand-primary);
  color: var(--dsw-alias-label-primary-foreground);
  border-color: var(--dsw-alias-brand-primary);
}

.emp-btn-primary:hover:not(:disabled) {
  opacity: 0.88;
  background: var(--dsw-alias-brand-primary);
  border-color: var(--dsw-alias-brand-primary);
}

.emp-btn-danger {
  color: var(--dsw-alias-state-error-primary);
  border-color: color-mix(in srgb, var(--dsw-alias-state-error-primary) 35%, transparent);
}

.emp-btn-danger:hover:not(:disabled) {
  background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 12%, transparent);
}

.emp-btn-ghost {
  border-color: transparent;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
}

.emp-btn-ghost:hover:not(:disabled) {
  background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-label-primary);
}

.emp-btn-sm {
  padding: 4px 10px;
  font-size: 11px;
  border-radius: 6px;
}

/* ── Pills & Status Tags ── */
.emp-pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 500;
  background: color-mix(in srgb, var(--dsw-alias-bg-module-platform) 55%, var(--dsw-alias-bg-base));
  color: var(--dsw-alias-label-secondary);
  border: 1px solid var(--dsw-alias-border-l1);
}

.emp-pill-success {
  background: color-mix(in srgb, var(--dsw-alias-state-success-primary) 14%, transparent);
  color: var(--dsw-alias-state-success-primary);
  border-color: color-mix(in srgb, var(--dsw-alias-state-success-primary) 30%, transparent);
}

.emp-pill-running {
  background: color-mix(in srgb, var(--dsw-alias-state-business-primary) 14%, transparent);
  color: var(--dsw-alias-state-business-primary);
  border-color: color-mix(in srgb, var(--dsw-alias-state-business-primary) 30%, transparent);
}

.emp-pill-warn {
  background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 14%, transparent);
  color: var(--dsw-alias-state-warn-primary);
  border-color: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 30%, transparent);
}

.emp-pill-error {
  background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 14%, transparent);
  color: var(--dsw-alias-state-error-primary);
  border-color: color-mix(in srgb, var(--dsw-alias-state-error-primary) 30%, transparent);
}

/* ── Lists & Rows ── */
.emp-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.emp-row-card {
  background: var(--dsw-alias-bg-layer-1);
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 10px;
  padding: 12px 14px;
  transition: border-color 140ms ease;
}

.emp-row-card:hover {
  border-color: var(--dsw-alias-border-l2);
}

.emp-row-top {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.emp-row-meta {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  font-size: 12px;
  color: var(--dsw-alias-label-secondary);
  margin-top: 6px;
}

.emp-row-actions {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  flex-shrink: 0;
}

.emp-output-box {
  margin-top: 10px;
  padding: 10px 12px;
  border-radius: 8px;
  background: color-mix(in srgb, var(--dsw-alias-bg-module-platform) 55%, var(--dsw-alias-bg-base));
  border: 1px solid var(--dsw-alias-border-l1);
  font-size: 12px;
  line-height: 1.6;
  color: var(--dsw-alias-label-primary);
  white-space: pre-wrap;
  word-break: break-word;
  max-height: 280px;
  overflow-y: auto;
}

.emp-error-box {
  margin-top: 10px;
  padding: 10px 12px;
  border-radius: 8px;
  background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 10%, transparent);
  border: 1px solid color-mix(in srgb, var(--dsw-alias-state-error-primary) 28%, transparent);
  font-size: 12px;
  line-height: 1.6;
  color: var(--dsw-alias-state-error-primary);
  white-space: pre-wrap;
  word-break: break-word;
}

/* ── Empty State ── */
.emp-empty,
.yunEmpEmpty {
  padding: 32px 20px;
  text-align: center;
  border: 1px dashed var(--dsw-alias-border-l2);
  border-radius: 10px;
  color: var(--dsw-alias-label-secondary);
  font-size: 13px;
}

/* ── Modal & Drawer ── */
.emp-modal-backdrop,
.yunEmpOverlay {
  position: fixed;
  inset: 0;
  z-index: 9000;
  background: var(--dsw-alias-bg-mask-3);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px;
}

.emp-modal,
.yunEmpModal {
  width: 100%;
  max-width: 640px;
  max-height: 86vh;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  background: var(--dsw-alias-bg-layer-1);
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 8px;
  color: var(--dsw-alias-label-primary);
}

.emp-modal {
  overflow-y: auto;
  padding: 20px;
}

.emp-modal-header,
.yunEmpModalHead {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 14px 18px;
  border-bottom: 1px solid var(--dsw-alias-border-l1);
  flex-shrink: 0;
}

.emp-modal-header {
  padding: 0 0 12px;
  margin-bottom: 14px;
}

.emp-modal-title {
  margin: 0;
  font-size: 15px;
  font-weight: 600;
  color: var(--dsw-alias-label-primary);
}

.yunEmpModalBody {
  flex: 1;
  overflow-y: auto;
  padding: 16px 18px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.emp-modal-footer,
.yunEmpModalFoot {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
  padding: 12px 18px;
  border-top: 1px solid var(--dsw-alias-border-l1);
  flex-shrink: 0;
}

.emp-modal-footer {
  padding: 14px 0 0;
  margin-top: 16px;
}

.emp-form-field,
.yunEmpField {
  display: flex;
  flex-direction: column;
  gap: 5px;
  margin-bottom: 10px;
  font-size: 12px;
  color: var(--dsw-alias-label-secondary);
}

.emp-form-label {
  display: block;
  font-size: 12px;
  font-weight: 500;
  color: var(--dsw-alias-label-secondary);
  margin-bottom: 4px;
}

/* ── Global Toast ── */
.emp-toast {
  position: fixed;
  top: 18px;
  right: 24px;
  z-index: 9500;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 9px 14px;
  border-radius: 8px;
  background: var(--dsw-alias-bg-layer-1);
  border: 1px solid var(--dsw-alias-border-l2);
  color: var(--dsw-alias-label-primary);
  font-size: 12px;
  font-weight: 500;
}

.emp-toast.error {
  border-color: color-mix(in srgb, var(--dsw-alias-state-error-primary) 40%, transparent);
  color: var(--dsw-alias-state-error-primary);
}

.emp-toast.success {
  border-color: color-mix(in srgb, var(--dsw-alias-state-success-primary) 40%, transparent);
}

/* ── Shared Subcomponent Classes (.yunEmp*) ── */
.yunEmpGrid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(300px, 1fr));
  gap: 12px;
}

.yunEmpTwoCol {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: 12px;
}

.yunEmpSplit {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
  gap: 14px;
}

.yunEmpStatsGrid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
  gap: 10px;
  margin-bottom: 14px;
}

.yunEmpStatCard {
  background: var(--dsw-alias-bg-layer-1);
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 8px;
  padding: 12px 14px;
}

.yunEmpStatLabel {
  font-size: 12px;
  color: var(--dsw-alias-label-secondary);
}

.yunEmpStatValue {
  font-size: 20px;
  font-weight: 600;
  color: var(--dsw-alias-label-primary);
  margin-top: 4px;
}

.yunEmpCard,
.yunEmpTaskRow {
  background: var(--dsw-alias-bg-layer-1);
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 8px;
  padding: 14px 16px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.yunEmpCardHead {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.yunEmpCardTitle {
  margin: 0;
  font-size: 14px;
  font-weight: 600;
  color: var(--dsw-alias-label-primary);
}

.yunEmpCardSub {
  margin: 3px 0 0;
  font-size: 12px;
  color: var(--dsw-alias-label-secondary);
}

.yunEmpCardActions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.yunEmpTriggerCard {
  background: color-mix(in srgb, var(--dsw-alias-bg-module-platform) 55%, var(--dsw-alias-bg-base));
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 8px;
  padding: 10px 12px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.yunEmpCheckList {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.yunEmpCheckItem {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 5px 10px;
  border-radius: 6px;
  border: 1px solid var(--dsw-alias-border-l2);
  background: var(--dsw-alias-bg-base);
  color: var(--dsw-alias-label-primary);
  font-size: 12px;
  cursor: pointer;
}

.yunEmpCode {
  display: inline-block;
  padding: 2px 6px;
  border-radius: 4px;
  background: color-mix(in srgb, var(--dsw-alias-bg-module-platform) 55%, var(--dsw-alias-bg-base));
  border: 1px solid var(--dsw-alias-border-l1);
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 11px;
  color: var(--dsw-alias-label-primary);
  word-break: break-all;
}

.yunEmpNotice {
  padding: 10px 12px;
  border-radius: 8px;
  background: color-mix(in srgb, var(--dsw-alias-state-business-primary) 12%, transparent);
  border: 1px solid color-mix(in srgb, var(--dsw-alias-state-business-primary) 28%, transparent);
  color: var(--dsw-alias-label-primary);
  font-size: 12px;
  line-height: 1.5;
}

.yunEmpApprovalBox {
  padding: 10px 12px;
  border-radius: 8px;
  background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 12%, transparent);
  border: 1px solid color-mix(in srgb, var(--dsw-alias-state-warn-primary) 28%, transparent);
  color: var(--dsw-alias-label-primary);
  font-size: 12px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
}

.yunEmpFocusSection {
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin-bottom: 16px;
}

.yunEmpToolbarGroup {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.yunEmpTabBtn {
  padding: 5px 12px;
  border-radius: 6px;
  border: 1px solid var(--dsw-alias-border-l2);
  background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
}

.yunEmpTabBtn.active {
  background: var(--dsw-alias-brand-primary);
  border-color: var(--dsw-alias-brand-primary);
  color: var(--dsw-alias-label-primary-foreground);
}

.yunEmpFlowTrack {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.yunEmpFlowNode {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 10px;
  border-radius: 6px;
  background: color-mix(in srgb, var(--dsw-alias-bg-module-platform) 55%, var(--dsw-alias-bg-base));
  border: 1px solid var(--dsw-alias-border-l1);
  font-size: 12px;
  color: var(--dsw-alias-label-primary);
}

.yunEmpFlowIndex {
  font-size: 11px;
  font-weight: 600;
  color: var(--dsw-alias-label-secondary);
}

.yunEmpFlowArrow {
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
}

.yunEmpStepChain {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.yunEmpStepPill {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 3px 8px;
  border-radius: 999px;
  font-size: 11px;
  background: color-mix(in srgb, var(--dsw-alias-bg-module-platform) 55%, var(--dsw-alias-bg-base));
  border: 1px solid var(--dsw-alias-border-l1);
  color: var(--dsw-alias-label-secondary);
}

/* ── AutoTask Accordion & Segmented Control ── */
.emp-accordion {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-bottom: 12px;
}

.emp-accordion-item {
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 8px;
  background: var(--dsw-alias-bg-base);
  overflow: hidden;
}

.emp-accordion-head {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 10px 12px;
  border: none;
  background: transparent;
  color: var(--dsw-alias-label-primary);
  font-size: 13px;
  font-weight: 500;
  cursor: pointer;
  text-align: left;
}

.emp-accordion-head:hover {
  background: color-mix(in srgb, var(--dsw-alias-bg-layer-2) 60%, transparent);
}

.emp-accordion-title {
  display: inline-flex;
  align-items: center;
  gap: 8px;
}

.emp-accordion-summary {
  font-size: 12px;
  font-weight: 400;
  color: var(--dsw-alias-label-secondary);
}

.emp-accordion-body {
  padding: 10px 12px 12px;
  border-top: 1px solid var(--dsw-alias-border-l1);
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.emp-check-badge {
  width: 18px;
  height: 18px;
  border-radius: 999px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 11px;
  font-weight: 600;
  background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-label-secondary);
}

.emp-check-badge.done {
  background: color-mix(in srgb, var(--dsw-alias-state-success-primary) 18%, transparent);
  color: var(--dsw-alias-state-success-primary);
}

.emp-seg {
  display: inline-flex;
  padding: 3px;
  border-radius: 8px;
  background: var(--dsw-alias-bg-layer-1);
  border: 1px solid var(--dsw-alias-border-l1);
  gap: 4px;
  align-self: flex-start;
}

.emp-seg-btn {
  border: none;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
  font-weight: 500;
  padding: 5px 12px;
  border-radius: 6px;
  cursor: pointer;
}

.emp-seg-btn.active {
  background: var(--dsw-alias-brand-primary);
  color: var(--dsw-alias-label-primary-foreground);
}

/* ── Recruitment Market Avatar & Slide-Over Drawer ── */
.emp-avatar-badge {
  width: 38px;
  height: 38px;
  border-radius: 10px;
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 15px;
  font-weight: 600;
  background: color-mix(in srgb, var(--dsw-alias-brand-primary) 14%, transparent);
  color: var(--dsw-alias-label-primary);
  border: 1px solid var(--dsw-alias-border-l2);
}

.emp-cap-list {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.emp-step-card {
  padding: 9px 12px;
  border-radius: 8px;
  background: var(--dsw-alias-bg-base);
  border: 1px solid var(--dsw-alias-border-l1);
  font-size: 12px;
  line-height: 1.55;
  color: var(--dsw-alias-label-primary);
}

.emp-drawer-backdrop {
  position: fixed;
  inset: 0;
  z-index: 9000;
  background: var(--dsw-alias-bg-mask-3);
  display: flex;
  justify-content: flex-end;
}

.emp-drawer {
  width: 520px;
  max-width: 92vw;
  height: 100%;
  background: var(--dsw-alias-bg-layer-1);
  border-left: 1px solid var(--dsw-alias-border-l2);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  color: var(--dsw-alias-label-primary);
}

.emp-drawer-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  padding: 18px 20px;
  border-bottom: 1px solid var(--dsw-alias-border-l1);
  flex-shrink: 0;
}

.emp-drawer-body {
  flex: 1;
  overflow-y: auto;
  padding: 18px 20px;
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.emp-drawer-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 14px 20px;
  border-top: 1px solid var(--dsw-alias-border-l1);
  flex-shrink: 0;
}

/* ── Windows Titlebar Avoidance (A-2) ── */
[data-windows-titlebar] .emp-drawer-backdrop,
[data-windows-titlebar] .emp-modal-backdrop,
[data-windows-titlebar] .yunEmpOverlay {
  padding-top: var(--dsh-windows-titlebar-height);
}

/* ── Resources View (B-1) ── */
.emp-res-cards {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
  gap: 12px;
  margin-bottom: 20px;
}

.emp-res-card {
  background: var(--dsw-alias-bg-layer-1);
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 10px;
  padding: 14px 16px;
  text-align: left;
  cursor: pointer;
  transition: border-color 140ms ease, background 140ms ease;
}

.emp-res-card:hover {
  border-color: var(--dsw-alias-border-l2);
}

.emp-res-card.active {
  border-color: var(--dsw-alias-brand-primary);
  background: color-mix(in srgb, var(--dsw-alias-brand-primary) 6%, var(--dsw-alias-bg-layer-1));
}

.emp-res-card-label {
  font-size: 12px;
  color: var(--dsw-alias-label-secondary);
}

.emp-res-card-count {
  font-size: 22px;
  font-weight: 600;
  color: var(--dsw-alias-label-primary);
  margin-top: 4px;
}

/* ── Dual-Pane Team Editor (B-2) ── */
.emp-dual-pane {
  display: grid;
  grid-template-columns: 240px 1fr;
  gap: 14px;
  min-height: 300px;
}

.emp-dual-left,
.emp-dual-right {
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 8px;
  padding: 12px;
  background: var(--dsw-alias-bg-base);
  display: flex;
  flex-direction: column;
  gap: 8px;
  max-height: 380px;
  overflow-y: auto;
}

@media (max-width: 720px) {
  .emp-dual-pane {
    grid-template-columns: 1fr;
  }
}

.emp-res-card-hint {
  font-size: 11.5px;
  color: var(--dsw-alias-label-tertiary);
  margin-top: 2px;
}

/* ── Security & Permission Settings ── */
.emp-sec-root {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding-bottom: 12px;
}

.emp-sec-toolbar {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}

.emp-sec-toolbar-title {
  font-size: 14px;
  font-weight: 600;
  color: var(--dsw-alias-label-primary);
}

.emp-sec-toolbar-sub {
  font-size: 12px;
  color: var(--dsw-alias-label-secondary);
  margin-top: 4px;
  line-height: 1.65;
  max-width: 620px;
}

.emp-sec-cards {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 10px;
}

@media (max-width: 900px) {
  .emp-sec-cards {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

.emp-sec-card {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 11px 12px;
  border-radius: 10px;
  border: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-layer-1);
  cursor: pointer;
  text-align: left;
  font: inherit;
  color: inherit;
  transition: border-color 0.15s ease, background 0.15s ease;
}

.emp-sec-card:hover {
  border-color: var(--dsw-alias-border-l2);
  background: color-mix(in srgb, var(--dsw-alias-bg-layer-2) 60%, transparent);
}

.emp-sec-card.active {
  border-color: var(--dsw-alias-brand-primary);
  background: color-mix(in srgb, var(--dsw-alias-brand-primary) 8%, var(--dsw-alias-bg-layer-1));
}

.emp-sec-card-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.emp-sec-card-title {
  font-size: 12.5px;
  font-weight: 600;
  color: var(--dsw-alias-label-primary);
  min-width: 0;
}

.emp-sec-card-detail {
  font-size: 11.5px;
  color: var(--dsw-alias-label-secondary);
  line-height: 1.55;
}

.emp-sec-master {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 13px 14px;
  border-radius: 10px;
  border: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-layer-1);
}

.emp-sec-master-inline {
  margin-top: 14px;
}

.emp-sec-master-title {
  font-size: 13px;
  font-weight: 600;
  color: var(--dsw-alias-label-primary);
}

.emp-sec-master-sub {
  font-size: 11.5px;
  color: var(--dsw-alias-label-secondary);
  margin-top: 4px;
  line-height: 1.65;
  max-width: 620px;
}

.emp-sec-groups {
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin-top: 12px;
}

.emp-sec-group {
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 10px;
  overflow: hidden;
  background: var(--dsw-alias-bg-base);
}

.emp-sec-group-head {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 9px 12px;
  border: none;
  border-bottom: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-layer-1);
  cursor: pointer;
  text-align: left;
  font: inherit;
  color: inherit;
}

.emp-sec-group-head-static {
  cursor: default;
}

.emp-sec-group-title {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: 12.5px;
  font-weight: 600;
  color: var(--dsw-alias-label-primary);
  min-width: 0;
}

.emp-sec-group-count {
  font-size: 11px;
  font-weight: 400;
  color: var(--dsw-alias-label-secondary);
  padding: 1px 7px;
  border-radius: 999px;
  background: var(--dsw-alias-bg-layer-2);
  white-space: nowrap;
}

.emp-sec-group-hint {
  font-size: 10.5px;
  color: var(--dsw-alias-label-tertiary);
  font-family: var(--dsw-font-family-mono, ui-monospace, SFMono-Regular, Menlo, monospace);
  white-space: nowrap;
}

.emp-sec-rule {
  padding: 9px 12px;
  border-bottom: 1px solid var(--dsw-alias-border-l1);
}

.emp-sec-rule:last-child {
  border-bottom: none;
}

.emp-sec-rule-main {
  display: flex;
  align-items: center;
  gap: 8px;
  flex: 1;
  min-width: 0;
  padding: 0;
  border: none;
  background: transparent;
  cursor: pointer;
  text-align: left;
  font: inherit;
  color: inherit;
}

.emp-sec-rule-title {
  font-size: 12.5px;
  font-weight: 500;
  color: var(--dsw-alias-label-primary);
  white-space: nowrap;
}

.emp-sec-rule-id {
  font-size: 10.5px;
  color: var(--dsw-alias-label-tertiary);
  font-family: var(--dsw-font-family-mono, ui-monospace, SFMono-Regular, Menlo, monospace);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  min-width: 0;
}

.emp-sec-rule-actions {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  flex-shrink: 0;
}

.emp-sec-rule-state {
  font-size: 11.5px;
  color: var(--dsw-alias-label-secondary);
  white-space: nowrap;
}

.emp-sec-rule-detail {
  margin-top: 8px;
  padding: 9px 11px;
  border-radius: 8px;
  background: var(--dsw-alias-bg-layer-1);
  border: 1px solid var(--dsw-alias-border-l1);
  font-size: 11.5px;
  color: var(--dsw-alias-label-secondary);
  line-height: 1.7;
}

.emp-sec-rule-fix {
  margin-top: 6px;
  color: var(--dsw-alias-state-warn-primary);
}

.emp-sec-path-add {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 12px;
}

.emp-sec-path-add .emp-input {
  flex: 1;
}

.emp-sec-path-error {
  margin-top: 6px;
  font-size: 11.5px;
  color: var(--dsw-alias-state-error-primary);
}

.emp-sec-path-row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 10px;
  border-radius: 8px;
  border: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-layer-1);
}

.emp-sec-path-row .yunEmpCode {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.emp-sec-path-icon {
  font-size: 10.5px;
  color: var(--dsw-alias-label-secondary);
  padding: 1px 6px;
  border-radius: 4px;
  background: var(--dsw-alias-bg-layer-2);
  flex-shrink: 0;
}

.emp-sec-tool-toolbar {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  margin-bottom: 10px;
}

.emp-sec-tool-toolbar .emp-input {
  flex: 1;
  min-width: 180px;
}

.emp-sec-tool-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 9px 12px;
  border-bottom: 1px solid var(--dsw-alias-border-l1);
}

.emp-sec-tool-row:last-child {
  border-bottom: none;
}

.emp-sec-tool-main {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
  flex: 1;
}

.emp-sec-tool-name {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  font-size: 12.5px;
  font-weight: 500;
  color: var(--dsw-alias-label-primary);
}

.emp-sec-tool-desc {
  font-size: 11.5px;
  color: var(--dsw-alias-label-secondary);
  line-height: 1.6;
  overflow: hidden;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
}

.emp-sec-seg {
  display: inline-flex;
  gap: 2px;
  padding: 2px;
  border-radius: 7px;
  border: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-layer-1);
  flex-shrink: 0;
}

.emp-sec-seg-btn {
  border: none;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  font-size: 11.5px;
  font-weight: 500;
  padding: 4px 9px;
  border-radius: 5px;
  cursor: pointer;
  white-space: nowrap;
}

.emp-sec-seg-btn:hover {
  background: color-mix(in srgb, var(--dsw-alias-bg-layer-2) 70%, transparent);
}

.emp-sec-seg-btn.active {
  background: var(--dsw-alias-brand-primary);
  color: var(--dsw-alias-label-primary-foreground);
}

.emp-sec-seg-btn.danger.active {
  background: var(--dsw-alias-state-error-primary);
}

.emp-sec-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-top: 14px;
}

.emp-sec-list-item {
  font-size: 11.5px;
  color: var(--dsw-alias-label-secondary);
  line-height: 1.7;
  padding: 9px 12px;
  border-radius: 8px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-left: 3px solid var(--dsw-alias-brand-primary);
  background: var(--dsw-alias-bg-layer-1);
}

.emp-sec-bind-row {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  padding: 9px 12px;
  border-radius: 8px;
  border: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-layer-1);
  cursor: pointer;
  text-align: left;
  font: inherit;
  color: inherit;
}

.emp-sec-bind-row:hover {
  border-color: var(--dsw-alias-border-l2);
}

.emp-sec-bind-row.checked {
  border-color: var(--dsw-alias-brand-primary);
  background: color-mix(in srgb, var(--dsw-alias-brand-primary) 8%, var(--dsw-alias-bg-layer-1));
}

.emp-switch {
  position: relative;
  width: 38px;
  height: 22px;
  border-radius: 999px;
  border: 1px solid var(--dsw-alias-border-l2);
  background: var(--dsw-alias-bg-layer-3);
  cursor: pointer;
  padding: 0;
  flex-shrink: 0;
  transition: background 0.16s ease, border-color 0.16s ease;
}

.emp-switch.on {
  background: var(--dsw-alias-brand-primary);
  border-color: var(--dsw-alias-brand-primary);
}

.emp-switch[disabled] {
  opacity: 0.45;
  cursor: not-allowed;
}

.emp-switch-dot {
  position: absolute;
  top: 2px;
  left: 2px;
  width: 16px;
  height: 16px;
  border-radius: 999px;
  background: var(--dsw-alias-label-secondary);
  transition: transform 0.16s ease, background 0.16s ease;
}

.emp-switch.on .emp-switch-dot {
  transform: translateX(16px);
  background: var(--dsw-alias-label-primary-foreground);
}
`

const STYLE_ATTR = 'data-yunwork-employees-styles'

export function installEmployeesStyles(): () => void {
  if (typeof document === 'undefined') return () => {}
  const existing = document.querySelector(`style[${STYLE_ATTR}]`)
  if (existing) {
    if (existing.textContent !== EMPLOYEES_CSS) {
      existing.textContent = EMPLOYEES_CSS
    }
    return () => {
      existing.remove()
    }
  }
  const style = document.createElement('style')
  style.setAttribute(STYLE_ATTR, '1')
  style.textContent = EMPLOYEES_CSS
  document.head.appendChild(style)
  return () => {
    style.remove()
  }
}
