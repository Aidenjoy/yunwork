export const EMPLOYEES_CSS = `
.emp-root {
  display: flex;
  flex-direction: column;
  height: 100%;
  width: 100%;
  overflow: hidden;
  background: var(--dsw-alias-bg-base);
  color: var(--dsw-alias-label-primary);
  font-size: 13px;
  line-height: 1.5;
  box-sizing: border-box;
}

/* ── Top Horizontal Navigation (54px) ── */
.emp-topbar {
  height: 54px;
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 0 20px;
  background: var(--dsw-alias-bg-layer-1);
  /* 10% of label-primary resolves to a 10%-black hairline on the light theme
     and inverts to a 10% white one on the dark theme — the separator weight
     QoderWake uses (its border-tertiary is a 10% black). The old border-l1
     (4% black) was 2.5x fainter, which is what made the top bar, the section
     rules and the drawer heads blend into their surroundings. */
  border-bottom: 1px solid color-mix(in srgb, var(--dsw-alias-label-primary) 10%, transparent);
}

/* macOS hiddenInset titlebar: the traffic lights and the shell.leading controls
   are painted inside the page's own top edge. AppFrame publishes their height on
   the root as --dsh-frame-top-clearance (48px in both sidebar states), and the
   head row takes that inset — so the tabs and the quick switcher start below the
   lights, never under them. Windows needs nothing here: the frame already pads
   every column by --dsh-windows-titlebar-height, and the head row is what
   carries the window drag (data-window-drag in the markup). */
html[data-platform='darwin'] .emp-topbar {
  /* The panel sets border-box on every descendant, so the inset has to grow the
     row instead of eating its 44px content height: min-height carries the two
     together and the tab strip keeps its full row. */
  min-height: calc(44px + var(--dsh-frame-top-clearance, 48px));
  padding-top: var(--dsh-frame-top-clearance, 48px);
  /* Declared as well as marked: the mark gives the shell this row's drag
     geometry, and the declaration keeps it draggable on its own. */
  -webkit-app-region: drag;
}

/* The clickable chrome opts out of that drag: base.css already subtracts
   buttons/inputs inside a marked row, so these wrappers only pin the boxes that
   hold them — and keep the tab strip scrollable instead of draggable. */
.emp-topbar-tabs,
.emp-topbar-right,
.emp-ws-chat-head,
.emp-row-actions {
  -webkit-app-region: no-drag;
}

.emp-topbar-left {
  display: flex;
  align-items: center;
  gap: 20px;
  min-width: 0;
}

.emp-topbar-brand {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
  font-weight: 600;
  color: var(--dsw-alias-label-primary);
  white-space: nowrap;
}

.emp-topbar-tabs {
  display: flex;
  align-items: center;
  gap: 6px;
  overflow-x: auto;
}

/* QoderWake's nav item, 1:1: a 28px square-cornered 13px row rather than the
   36px pill this used to be. 28px is also what the macOS strip can afford —
   44px of content height = 8px + 28px + 8px — so the tabs never push the row
   past the clearance formula pinned by window-chrome.spec.ts. */
.emp-topbar-tab {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 28px;
  padding: 0 10px;
  border: 1px solid transparent;
  border-radius: 4px;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  font-size: 13px;
  font-weight: 500;
  cursor: pointer;
  white-space: nowrap;
  transition: background var(--ds-transition-duration) var(--ds-ease-in-out),
    color var(--ds-transition-duration) var(--ds-ease-in-out);
}

.emp-topbar-tab:hover {
  color: var(--dsw-alias-label-primary);
  background: var(--dsw-alias-interactive-bg-hover);
}

/* One flat fill and a heavier word, instead of the old two-layer brand wash
   (12% tint + 28% outline) that read like a focused, disabled select box.
   9% of label-primary lands near QoderWake's nav-item fill in the light theme
   and inverts to a 9% white lift in the dark theme. */
.emp-topbar-tab.active {
  color: var(--dsw-alias-label-primary);
  background: color-mix(in srgb, var(--dsw-alias-label-primary) 9%, transparent);
  border-color: transparent;
  font-weight: 600;
}

.emp-topbar-right {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}

.emp-topbar-emp-wrap {
  position: relative;
  display: inline-flex;
  align-items: center;
}

.emp-topbar-emp-btn {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 5px 12px;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, var(--dsw-alias-label-primary) 10%, transparent);
  background: var(--dsw-alias-bg-base);
  color: var(--dsw-alias-label-primary);
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
}

.emp-topbar-emp-select {
  position: absolute;
  inset: 0;
  opacity: 0;
  cursor: pointer;
  width: 100%;
  height: 100%;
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
  border-right: 1px solid color-mix(in srgb, var(--dsw-alias-label-primary) 10%, transparent);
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
  transition: background var(--ds-transition-duration) var(--ds-ease-in-out), color var(--ds-transition-duration) var(--ds-ease-in-out);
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
  background: color-mix(in srgb, var(--dsw-alias-label-primary) 10%, transparent);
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
  border-bottom: 1px solid color-mix(in srgb, var(--dsw-alias-label-primary) 10%, transparent);
  margin-bottom: 20px;
  overflow-x: auto;
  overflow-y: hidden;
  scrollbar-width: none;
}

.emp-tabs::-webkit-scrollbar {
  display: none;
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
  transition: color var(--ds-transition-duration) var(--ds-ease-in-out);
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
  font-family: inherit;
}

.emp-dispatch-textarea:focus-visible {
  outline: 2px solid var(--dsw-focus-ring-color);
  outline-offset: 2px;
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
  border-top: 1px solid color-mix(in srgb, var(--dsw-alias-label-primary) 10%, transparent);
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
  transition: border-color var(--ds-transition-duration) var(--ds-ease-in-out);
}

.emp-input:focus-visible,
.emp-textarea:focus-visible,
.yunEmpInput:focus-visible,
.yunEmpTextarea:focus-visible {
  outline: 2px solid var(--dsw-focus-ring-color);
  outline-offset: 1px;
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

/* 28px / 4px: the two button families (default and primary, plus the segmented
   tab buttons below) now share one control height and one corner so a row of
   mixed actions lines up. Icon-only buttons keep their own square sizing and
   are deliberately not touched. */
.emp-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  height: 28px;
  padding: 0 12px;
  border-radius: 4px;
  border: 1px solid var(--dsw-alias-border-l2);
  background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-label-primary);
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  white-space: nowrap;
  transition: background var(--ds-transition-duration) var(--ds-ease-in-out), border-color var(--ds-transition-duration) var(--ds-ease-in-out), opacity var(--ds-transition-duration) var(--ds-ease-in-out);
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
  height: 24px;
  padding: 0 10px;
  font-size: 11px;
  border-radius: 4px;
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
  transition: border-color var(--ds-transition-duration) var(--ds-ease-in-out);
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
  border-radius: var(--dsw-radius-md, 12px);
  color: var(--dsw-alias-label-primary);
  /* A dialog has to cast a shadow the eye can find. --dsw-elevation-panel is a
     3%/2% whisper on purpose (it belongs to in-flow cards), so the two floating
     layers are derived from the mask token instead: 22% of 48% black lands on
     10.6% and 13% lands on 6.2% — QoderWake's dialog keyline pair, and it stays
     black-based in the dark theme where label-primary would invert. */
  box-shadow: 0 12px 32px color-mix(in srgb, var(--dsw-alias-bg-mask-3) 22%, transparent),
    0 2px 6px color-mix(in srgb, var(--dsw-alias-bg-mask-3) 13%, transparent);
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
  border-bottom: 1px solid color-mix(in srgb, var(--dsw-alias-label-primary) 10%, transparent);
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
  border-top: 1px solid color-mix(in srgb, var(--dsw-alias-label-primary) 10%, transparent);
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
/* The toast floats with no backdrop under it, so without a shadow it read as a
   piece of body copy stuck to the corner. 62%/46% of the 48% mask token is
   ~30%/22% black — QoderWake's two-layer message shadow. */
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
  box-shadow: 0 6px 16px color-mix(in srgb, var(--dsw-alias-bg-mask-3) 62%, transparent),
    0 3px 6px color-mix(in srgb, var(--dsw-alias-bg-mask-3) 46%, transparent);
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
  height: 28px;
  padding: 0 12px;
  border-radius: 4px;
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
  border-top: 1px solid color-mix(in srgb, var(--dsw-alias-label-primary) 10%, transparent);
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
  border-radius: 4px;
  cursor: pointer;
}

.emp-seg-btn.active {
  /* Mixing the ink (not the brand fill) with transparent is what flips: it darkens on the light
   * track and lifts on the dark one, so the selected pill never becomes a solid black block. */
  background: color-mix(in srgb, var(--dsw-alias-label-primary) 10%, transparent);
  color: var(--dsw-alias-label-primary);
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--dsw-alias-label-primary) 18%, transparent);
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
  /* Same two derived layers as .emp-modal: a right-hand drawer needs its own
     edge shadow to separate from the dimmed page behind it. */
  box-shadow: 0 12px 32px color-mix(in srgb, var(--dsw-alias-bg-mask-3) 22%, transparent),
    0 2px 6px color-mix(in srgb, var(--dsw-alias-bg-mask-3) 13%, transparent);
}

.emp-drawer-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  padding: 18px 20px;
  border-bottom: 1px solid color-mix(in srgb, var(--dsw-alias-label-primary) 10%, transparent);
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
  border-top: 1px solid color-mix(in srgb, var(--dsw-alias-label-primary) 10%, transparent);
  flex-shrink: 0;
}

/* ── Window chrome safe area for fixed overlays ────────────────────────────
   Drawers, modals and the toast are viewport-anchored, so they do not inherit
   the frame's caption padding the way in-flow content does. Each one subtracts
   the native chrome itself: the Windows caption (─ □ ×) comes from
   --dsh-windows-titlebar-height, the macOS top strip from
   --dsh-frame-top-clearance. Both are published by the shell; the web build
   publishes neither, so the fallbacks keep the old flush geometry there. */
.emp-drawer-backdrop {
  box-sizing: border-box;
  padding-top: var(--yun-overlay-top, 0px);
}

.emp-modal-backdrop,
.yunEmpOverlay {
  box-sizing: border-box;
  padding-top: calc(20px + var(--yun-overlay-top, 0px));
}

html[data-windows-titlebar] .emp-drawer-backdrop,
html[data-windows-titlebar] .emp-modal-backdrop,
html[data-windows-titlebar] .yunEmpOverlay {
  --yun-overlay-top: var(--dsh-windows-titlebar-height, 40px);
}

html[data-platform='darwin'] .emp-drawer-backdrop,
html[data-platform='darwin'] .emp-modal-backdrop,
html[data-platform='darwin'] .yunEmpOverlay {
  --yun-overlay-top: var(--dsh-frame-top-clearance, 48px);
}

/* A modal capped at 86vh would poke back into the band it just cleared, so its
   own cap comes down by the same inset (the variable inherits from the mask). */
.emp-modal,
.yunEmpModal {
  max-height: calc(86vh - var(--yun-overlay-top, 0px));
}

/* The toast is the one floating surface with no backdrop: offset it by the same
   chrome so its corner never sits on the caption buttons or the traffic lights. */
html[data-windows-titlebar] .emp-toast {
  top: calc(18px + var(--dsh-windows-titlebar-height, 40px));
}

html[data-platform='darwin'] .emp-toast {
  top: calc(18px + var(--dsh-frame-top-clearance, 48px));
}

/* Fullscreen hides both native chrome rows (preload mirrors the state onto
   html[data-fullscreen]), so the reserved band goes back to zero. */
html[data-fullscreen] :is(.emp-drawer-backdrop, .emp-modal-backdrop, .yunEmpOverlay) {
  --yun-overlay-top: 0px;
}

html[data-fullscreen] .emp-toast {
  top: 18px;
}

/* The update dialog belongs to entries.tsx / styles.ts, but it is the same
   bundle and all three stylesheets ride the same document head, so its inset is
   published from here instead of leaving a second copy of the block behind.
   Without it the fixed inset:0 backdrop paints over the Windows caption
   buttons and over the macOS traffic lights — the leftover of the previous
   round, where only the drawers and the connector dialog were lifted. */
html[data-windows-titlebar] .yw-updateBackdrop {
  --yun-overlay-top: var(--dsh-windows-titlebar-height, 40px);
  padding-top: calc(24px + var(--yun-overlay-top, 0px));
}

html[data-platform='darwin'] .yw-updateBackdrop {
  --yun-overlay-top: var(--dsh-frame-top-clearance, 48px);
  padding-top: calc(24px + var(--yun-overlay-top, 0px));
}

html[data-fullscreen] .yw-updateBackdrop {
  --yun-overlay-top: 0px;
  padding-top: 24px;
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
  transition: border-color var(--ds-transition-duration) var(--ds-ease-in-out), background var(--ds-transition-duration) var(--ds-ease-in-out);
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
  transition: border-color var(--ds-transition-duration) var(--ds-ease-in-out), background var(--ds-transition-duration) var(--ds-ease-in-out);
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
  border-bottom: 1px solid color-mix(in srgb, var(--dsw-alias-label-primary) 10%, transparent);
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
  border-radius: 4px;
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
  transition: background var(--ds-transition-duration) var(--ds-ease-in-out), border-color var(--ds-transition-duration) var(--ds-ease-in-out);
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
  transition: transform var(--ds-transition-duration) var(--ds-ease-in-out), background var(--ds-transition-duration) var(--ds-ease-in-out);
}

.emp-switch.on .emp-switch-dot {
  transform: translateX(16px);
  background: var(--dsw-alias-label-primary-foreground);
}
/* ── Role Avatars, Watermarks & Semantic Icon Badges ── */
.emp-role-avatar {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: 999px;
  flex-shrink: 0;
  overflow: hidden;
  padding: 2px;
}

.emp-role-avatar-sm {
  width: 24px;
  height: 24px;
}

.emp-role-avatar-md {
  width: 44px;
  height: 44px;
}

.emp-role-avatar-lg {
  width: 56px;
  height: 56px;
}

.emp-role-watermark {
  position: absolute;
  right: 12px;
  top: 4px;
  opacity: 0.14;
  color: var(--dsw-alias-label-secondary);
  pointer-events: none;
}

.emp-icon-badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: 8px;
  flex-shrink: 0;
}

.emp-icon-badge-sm {
  width: 28px;
  height: 28px;
}

.emp-icon-badge-md {
  width: 36px;
  height: 36px;
}

/* ── Recruitment Market 3-Column Vertical Cards ── */
.emp-market-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
  gap: 16px;
}

.emp-market-hero-card {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
  gap: 10px;
  min-height: 236px;
  padding: 24px 18px;
  border-radius: 12px;
  background: color-mix(in srgb, var(--dsw-alias-brand-primary) 6%, var(--dsw-alias-bg-layer-1));
  border: 1px dashed var(--dsw-alias-border-l2);
  cursor: pointer;
  transition: border-color var(--ds-transition-duration) var(--ds-ease-in-out), background var(--ds-transition-duration) var(--ds-ease-in-out);
}

.emp-market-hero-card:hover {
  border-color: var(--dsw-alias-brand-primary);
  background: color-mix(in srgb, var(--dsw-alias-brand-primary) 10%, var(--dsw-alias-bg-layer-1));
}

.emp-market-hero-card:focus-visible {
  border-color: var(--dsw-alias-brand-primary);
  background: color-mix(in srgb, var(--dsw-alias-brand-primary) 10%, var(--dsw-alias-bg-layer-1));
  outline: 2px solid var(--dsw-focus-ring-color);
  outline-offset: 2px;
}

.emp-market-hero-badge {
  position: absolute;
  top: 12px;
  right: 12px;
}

.emp-market-hero-title {
  font-size: 16px;
  font-weight: 600;
  color: var(--dsw-alias-label-primary);
}

.emp-market-hero-desc {
  font-size: 12px;
  line-height: 1.55;
  color: var(--dsw-alias-label-secondary);
  max-width: 220px;
}

.emp-market-card {
  position: relative;
  display: flex;
  flex-direction: column;
  min-height: 236px;
  border-radius: 12px;
  background: var(--dsw-alias-bg-layer-1);
  border: 1px solid var(--dsw-alias-border-l1);
  overflow: hidden;
  cursor: pointer;
  transition: border-color var(--ds-transition-duration) var(--ds-ease-in-out);
}

.emp-market-card:hover,
.emp-market-card:focus-within {
  border-color: var(--dsw-alias-border-l2);
}

.emp-market-banner {
  position: relative;
  height: 68px;
  background: color-mix(in srgb, var(--dsw-alias-bg-module-platform) 65%, var(--dsw-alias-bg-base));
  border-bottom: 1px solid var(--dsw-alias-border-l1);
  flex-shrink: 0;
}

.emp-market-avatar-wrap {
  position: absolute;
  left: 16px;
  bottom: -24px;
  border-radius: 999px;
  border: 2px solid var(--dsw-alias-bg-layer-1);
  background: var(--dsw-alias-bg-layer-1);
  display: inline-flex;
}

.emp-market-body {
  padding: 32px 16px 10px;
  flex: 1;
}

.emp-market-title {
  font-size: 15px;
  font-weight: 600;
  color: var(--dsw-alias-label-primary);
}

.emp-market-summary {
  margin-top: 6px;
  font-size: 12px;
  line-height: 1.55;
  color: var(--dsw-alias-label-secondary);
  display: -webkit-box;
  -webkit-line-clamp: 3;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.emp-market-foot {
  position: relative;
  padding: 8px 16px 14px;
}

.emp-market-hover-bar {
  position: absolute;
  inset: 0;
  padding: 8px 16px 12px;
  background: var(--dsw-alias-bg-layer-1);
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
  opacity: 0;
  pointer-events: none;
  transition: opacity var(--ds-transition-duration) var(--ds-ease-in-out);
}

.emp-market-card:hover .emp-market-hover-bar,
.emp-market-card:focus-within .emp-market-hover-bar {
  opacity: 1;
  pointer-events: auto;
}
.emp-role-avatar-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  border-radius: 999px;
  display: block;
}

/* ── 3-Column Independent Employee Workspace ── */
.emp-ws-shell {
  display: flex;
  height: 100%;
  min-height: 560px;
  margin: -28px -32px -40px;
  overflow: hidden;
}

.emp-ws-sidebar {
  width: 240px;
  flex-shrink: 0;
  border-right: 1px solid color-mix(in srgb, var(--dsw-alias-label-primary) 10%, transparent);
  background: var(--dsw-alias-bg-module-platform);
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 14px 10px;
  overflow: hidden;
}

.emp-ws-sidebar-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.emp-ws-task-list {
  flex: 1;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.emp-ws-task-item {
  width: 100%;
  text-align: left;
  border: 1px solid transparent;
  border-radius: 8px;
  background: transparent;
  padding: 8px 10px;
  cursor: pointer;
  color: var(--dsw-alias-label-primary);
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.emp-ws-task-item:hover {
  background: color-mix(in srgb, var(--dsw-alias-bg-layer-2) 70%, transparent);
}

.emp-ws-task-item.active {
  background: var(--dsw-alias-bg-layer-1);
  border-color: var(--dsw-alias-border-l2);
}

.emp-ws-task-title {
  font-size: 12px;
  font-weight: 500;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.emp-ws-task-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 11px;
  color: var(--dsw-alias-label-secondary);
}

.emp-ws-chat {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  background: var(--dsw-alias-bg-base);
  overflow: hidden;
}

.emp-ws-chat-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 12px 20px;
  border-bottom: 1px solid color-mix(in srgb, var(--dsw-alias-label-primary) 10%, transparent);
  flex-shrink: 0;
}

.emp-ws-chat-body {
  flex: 1;
  overflow-y: auto;
  padding: 20px 24px;
}

.emp-ws-welcome {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
  min-height: 100%;
  padding: 24px 12px;
}

.emp-ws-starter-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
  gap: 10px;
  width: 100%;
  max-width: 720px;
  margin-top: 20px;
}

.emp-ws-starter-card {
  text-align: left;
  padding: 12px 14px;
  border-radius: 10px;
  border: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-label-primary);
  font-size: 12px;
  line-height: 1.5;
  cursor: pointer;
}

.emp-ws-starter-card:hover {
  border-color: var(--dsw-alias-brand-primary);
}

.emp-ws-messages {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.emp-ws-msg {
  display: flex;
  align-items: flex-start;
  gap: 10px;
}

.emp-ws-msg.user {
  justify-content: flex-end;
}

.emp-ws-bubble {
  max-width: 78%;
  padding: 10px 14px;
  border-radius: 10px;
  background: var(--dsw-alias-bg-layer-1);
  border: 1px solid var(--dsw-alias-border-l1);
  font-size: 13px;
}

.emp-ws-msg.user .emp-ws-bubble {
  background: color-mix(in srgb, var(--dsw-alias-brand-primary) 12%, var(--dsw-alias-bg-layer-1));
  border-color: color-mix(in srgb, var(--dsw-alias-brand-primary) 26%, transparent);
}

.emp-ws-chat-composer {
  padding: 12px 16px;
  margin: 0 20px 16px;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 12px;
  background: var(--dsw-alias-bg-layer-1);
  flex-shrink: 0;
}

.emp-question-card {
  padding: 14px 16px;
  border-radius: 10px;
  background: var(--dsw-alias-bg-layer-1);
  border: 1px solid var(--dsw-alias-brand-primary);
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.emp-pill-btn {
  cursor: pointer;
}

.emp-pill-btn:hover {
  border-color: var(--dsw-alias-border-l4);
  color: var(--dsw-alias-label-primary);
}

.emp-popover-wrap {
  position: relative;
  display: inline-flex;
}

.emp-popover {
  position: absolute;
  bottom: calc(100% + 8px);
  left: 0;
  z-index: 200;
  min-width: 220px;
  max-height: 280px;
  overflow-y: auto;
  padding: 10px;
  border-radius: 10px;
  background: var(--dsw-alias-bg-layer-1);
  border: 1px solid var(--dsw-alias-border-l2);
  display: flex;
  flex-direction: column;
  gap: 4px;
  box-shadow: 0 6px 16px color-mix(in srgb, var(--dsw-alias-bg-mask-3) 55%, transparent),
    0 2px 6px color-mix(in srgb, var(--dsw-alias-bg-mask-3) 40%, transparent);
}

.emp-popover-title {
  font-size: 11px;
  font-weight: 600;
  color: var(--dsw-alias-label-secondary);
  padding: 2px 4px;
}

.emp-popover-item {
  width: 100%;
  text-align: left;
  padding: 6px 8px;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: var(--dsw-alias-label-primary);
  font-size: 12px;
  cursor: pointer;
}

.emp-popover-item:hover {
  background: var(--dsw-alias-bg-layer-2);
}

.emp-popover-check {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 4px 6px;
  border-radius: 6px;
  font-size: 12px;
  color: var(--dsw-alias-label-primary);
  cursor: pointer;
}

.emp-popover-check:hover {
  background: var(--dsw-alias-bg-layer-2);
}

.emp-send-circle {
  width: 30px;
  height: 30px;
  border-radius: 999px;
  border: none;
  background: var(--dsw-alias-brand-primary);
  color: var(--dsw-alias-label-primary-foreground);
  font-size: 15px;
  font-weight: 700;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
}

.emp-send-circle:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

/* ── Folder browser (cwd picker) ────────────────────────────────────────────
   Class contract for the directory picker that reads
   GET /api/yunwork/employees/fs-browse and POST .../fs-browse/mkdir. Same
   geometry as the rest of the panel — 28px rows, 4px corners, 13px labels,
   10% hairlines, 12px shell — so the picker does not look like a foreign
   widget. Markup lives in the client components; nothing here is stateful. */
.emp-fsb {
  position: absolute;
  bottom: calc(100% + 8px);
  left: 0;
  z-index: 220;
  width: 340px;
  max-width: min(340px, calc(100vw - 48px));
  max-height: 340px;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  border-radius: var(--dsw-radius-md, 12px);
  border: 1px solid var(--dsw-alias-border-l2);
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-label-primary);
  box-shadow: 0 12px 32px color-mix(in srgb, var(--dsw-alias-bg-mask-3) 22%, transparent),
    0 2px 6px color-mix(in srgb, var(--dsw-alias-bg-mask-3) 13%, transparent);
}

.emp-fsb-head {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 8px 10px;
  border-bottom: 1px solid color-mix(in srgb, var(--dsw-alias-label-primary) 10%, transparent);
  flex-shrink: 0;
}

.emp-fsb-crumbs {
  display: flex;
  align-items: center;
  gap: 1px;
  flex-wrap: wrap;
  font-size: 12px;
  line-height: 20px;
  color: var(--dsw-alias-label-secondary);
}

.emp-fsb-crumb {
  max-width: 120px;
  height: 20px;
  padding: 0 5px;
  border: 0;
  border-radius: 4px;
  background: transparent;
  color: inherit;
  font-size: 12px;
  line-height: 20px;
  cursor: pointer;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  transition: background var(--ds-transition-duration) var(--ds-ease-in-out);
}

.emp-fsb-crumb:hover {
  background: var(--dsw-alias-interactive-bg-hover);
  color: var(--dsw-alias-label-primary);
}

.emp-fsb-crumb.is-current {
  color: var(--dsw-alias-label-primary);
  font-weight: 600;
}

/* The separator is drawn between crumbs only, so the first one never carries a
   leading slash. */
.emp-fsb-crumb + .emp-fsb-crumb::before {
  content: '/';
  margin-right: 5px;
  color: var(--dsw-alias-label-tertiary);
}

.emp-fsb-tools {
  display: flex;
  align-items: center;
  gap: 6px;
}

.emp-fsb-search {
  flex: 1;
  min-width: 0;
  height: 28px;
  padding: 0 8px;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 4px;
  background: var(--dsw-specific-input-major, var(--dsw-alias-bg-layer-2));
  color: var(--dsw-alias-label-primary);
  font-size: 12px;
}

.emp-fsb-search::placeholder {
  color: var(--dsw-alias-label-tertiary);
}

.emp-fsb-search:focus {
  border-color: var(--dsw-alias-brand-primary, var(--dsw-alias-border-l3));
}

/* A refused path marks the field it was typed into and nothing else; the
   message itself is the .emp-fsb-error row under the toolbar. Pairs with the
   aria-invalid the markup sets, so the visual and the announcement agree. */
.emp-fsb-search.is-error {
  border-color: var(--dsw-alias-state-error-primary);
}

/* Both picker fields used to carry 'outline: none', which left a Tab user with
   no focus indicator at all — strictly worse than an indicator clipped at the
   panel edge. The ring reads the harness token rather than a literal colour so
   it keeps following the app-wide input-modality rule in ui-theme focus.css. */
.emp-fsb-search:focus-visible,
.emp-fsb-mkdir input:focus-visible {
  outline: 2px solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary));
  outline-offset: 1px;
}

.emp-fsb-hosts {
  display: flex;
  align-items: center;
  gap: 4px;
  flex-wrap: wrap;
}

.emp-fsb-host {
  height: 22px;
  padding: 0 8px;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 4px;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  font-size: 11.5px;
  cursor: pointer;
  transition: background var(--ds-transition-duration) var(--ds-ease-in-out);
}

.emp-fsb-host:hover {
  background: var(--dsw-alias-interactive-bg-hover);
  color: var(--dsw-alias-label-primary);
}

.emp-fsb-list {
  flex: 1;
  min-height: 120px;
  overflow-y: auto;
  padding: 4px;
  display: flex;
  flex-direction: column;
  gap: 1px;
}

/* The list is the keyboard focus holder (rows are tabIndex -1 and reached via
   aria-activedescendant), so it needs a ring that survives the panel. The
   harness ring is drawn outside the border box, and .emp-fsb clips at its own
   edge — pulling the ring inward keeps all four sides visible. */
.emp-fsb-list:focus-visible {
  outline-offset: -1px;
}

.emp-fsb-row {
  width: 100%;
  height: 28px;
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 0 8px;
  border: 0;
  border-radius: 4px;
  background: transparent;
  color: var(--dsw-alias-label-primary);
  font-size: 13px;
  text-align: left;
  cursor: pointer;
  transition: background var(--ds-transition-duration) var(--ds-ease-in-out);
}

.emp-fsb-row:hover,
.emp-fsb-row.is-active {
  background: var(--dsw-alias-interactive-bg-hover);
}

.emp-fsb-row-name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.emp-fsb-row-tag {
  flex-shrink: 0;
  font-size: 11px;
  color: var(--dsw-alias-label-tertiary);
}

.emp-fsb-empty,
.emp-fsb-loading {
  padding: 24px 12px;
  text-align: center;
  font-size: 12px;
  color: var(--dsw-alias-label-secondary);
}

/* One row: the host sentence plus its retry button. The flex wrap is load
   bearing, not cosmetic — a long host error and the button together exceed the
   panel width, and without wrapping they would spill past .emp-fsb and be
   clipped by its overflow: hidden. */
.emp-fsb-error {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  padding: 6px 10px;
  font-size: 11.5px;
  line-height: 1.5;
  color: var(--dsw-alias-state-error-primary);
}

.emp-fsb-foot {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 8px 10px;
  border-top: 1px solid color-mix(in srgb, var(--dsw-alias-label-primary) 10%, transparent);
  flex-shrink: 0;
}

.emp-fsb-path {
  flex: 1;
  min-width: 0;
  font-size: 11.5px;
  color: var(--dsw-alias-label-secondary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.emp-fsb-actions {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
}

/* New-folder row: the name field plus 创建/取消, sized to the same 24px as the
   small buttons so it can sit inside the footer without growing it. */
.emp-fsb-mkdir {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 6px 10px;
  border-top: 1px solid color-mix(in srgb, var(--dsw-alias-label-primary) 10%, transparent);
  flex-shrink: 0;
}

.emp-fsb-mkdir input {
  flex: 1;
  min-width: 0;
  height: 24px;
  padding: 0 8px;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 4px;
  background: var(--dsw-specific-input-major, var(--dsw-alias-bg-layer-2));
  color: var(--dsw-alias-label-primary);
  font-size: 12px;
}

/* 409 exists: the same border the dialog uses for a blocking field error, so
   "换个名字" reads as a field problem, not as a failed request. */
.emp-fsb-mkdir.is-error input {
  border-color: var(--dsw-alias-state-error-primary);
}

.emp-fsb-truncated {
  padding: 4px 10px 8px;
  font-size: 11px;
  color: var(--dsw-alias-label-tertiary);
}

/* ── Markdown body of an assistant message ──────────────────────────────────
   Only the constructs the parser emits: headings three levels deep, paragraphs,
   both list styles, one inline-code chip and the fenced block. Everything is
   pulled tight, because a bubble is already a box inside a box. */
.emp-md {
  display: flex;
  flex-direction: column;
  gap: 8px;
  font-size: 13px;
  line-height: 1.65;
  word-break: break-word;
}

.emp-md-p {
  margin: 0;
}

.emp-md-heading {
  margin: 2px 0 0;
  font-weight: 600;
  line-height: 1.4;
  color: var(--dsw-alias-label-primary);
}

.emp-md-h1 {
  font-size: 15px;
}

.emp-md-h2 {
  font-size: 14px;
}

.emp-md-h3 {
  font-size: 13px;
}

.emp-md-list {
  margin: 0;
  padding-left: 18px;
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.emp-md-li {
  margin: 0;
}

.emp-md-strong {
  font-weight: 600;
}

.emp-md-inline-code {
  padding: 1px 5px;
  border-radius: 4px;
  background: color-mix(in srgb, var(--dsw-alias-label-primary) 8%, transparent);
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 12px;
}

.emp-md-code-block {
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 8px;
  overflow: hidden;
  background: var(--dsw-alias-bg-layer-2);
}

.emp-md-code-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 3px 8px;
  border-bottom: 1px solid color-mix(in srgb, var(--dsw-alias-label-primary) 10%, transparent);
}

.emp-md-code-lang {
  font-size: 11px;
  color: var(--dsw-alias-label-secondary);
}

.emp-md-code-copy {
  border: 0;
  border-radius: 4px;
  padding: 1px 6px;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  font-size: 11px;
  cursor: pointer;
  transition: background var(--ds-transition-duration) var(--ds-ease-in-out);
}

.emp-md-code-copy:hover {
  background: var(--dsw-alias-interactive-bg-hover);
  color: var(--dsw-alias-label-primary);
}

.emp-md-pre {
  margin: 0;
  padding: 10px 12px;
  overflow-x: auto;
  font-size: 12px;
  line-height: 1.55;
}

.emp-md-pre code {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
}

/* ── Message footer: copy, retry, duration, time ─────────────────────────── */
.emp-ws-user-text {
  white-space: pre-wrap;
  word-break: break-word;
  line-height: 1.6;
}

.emp-msg-actions {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  margin-top: 6px;
  font-size: 11px;
  color: var(--dsw-alias-label-secondary);
}

.emp-msg-action {
  border: 0;
  border-radius: 4px;
  padding: 1px 5px;
  background: transparent;
  color: inherit;
  font-size: 11px;
  cursor: pointer;
  transition: background var(--ds-transition-duration) var(--ds-ease-in-out);
}

.emp-msg-action:hover {
  background: var(--dsw-alias-interactive-bg-hover);
  color: var(--dsw-alias-label-primary);
}

.emp-msg-duration {
  color: var(--dsw-alias-label-secondary);
}

.emp-msg-time {
  margin-left: auto;
}

/* ── Model picker ─────────────────────────────────────────────────────────── */
.emp-model {
  position: relative;
}

.emp-model-trigger {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 28px;
  max-width: 220px;
  padding: 0 10px;
  border-radius: 4px;
  border: 1px solid var(--dsw-alias-border-l2);
  background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-label-primary);
  font-size: 12px;
  cursor: pointer;
  transition: background var(--ds-transition-duration) var(--ds-ease-in-out);
}

.emp-model-trigger:hover:not(:disabled) {
  background: var(--dsw-alias-bg-layer-3);
}

.emp-model-trigger:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.emp-model-trigger-label {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.emp-model-provider {
  flex-shrink: 0;
  font-size: 10.5px;
  color: var(--dsw-alias-label-secondary);
}

.emp-model-caret {
  flex-shrink: 0;
  font-size: 9px;
  color: var(--dsw-alias-label-secondary);
}

.emp-model-panel {
  position: absolute;
  right: 0;
  bottom: calc(100% + 6px);
  z-index: 240;
  width: 280px;
  max-height: 300px;
  overflow-y: auto;
  padding: 4px;
  display: flex;
  flex-direction: column;
  gap: 2px;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: var(--dsw-radius-md, 12px);
  background: var(--dsw-alias-bg-layer-1);
  box-shadow: 0 12px 32px color-mix(in srgb, var(--dsw-alias-bg-mask-3) 22%, transparent),
    0 2px 6px color-mix(in srgb, var(--dsw-alias-bg-mask-3) 13%, transparent);
}

.emp-model-search {
  height: 26px;
  padding: 0 8px;
  margin-bottom: 4px;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 4px;
  background: var(--dsw-specific-input-major, var(--dsw-alias-bg-layer-2));
  color: var(--dsw-alias-label-primary);
  font-size: 12px;
}

.emp-model-search:focus {
  border-color: var(--dsw-alias-brand-primary);
}

.emp-model-group {
  display: flex;
  flex-direction: column;
  gap: 1px;
}

.emp-model-group-head {
  padding: 4px 8px 2px;
  font-size: 10.5px;
  color: var(--dsw-alias-label-secondary);
}

.emp-model-item {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  height: 28px;
  padding: 0 8px;
  border: 0;
  border-radius: 4px;
  background: transparent;
  color: var(--dsw-alias-label-primary);
  font-size: 12px;
  text-align: left;
  cursor: pointer;
}

.emp-model-item.is-active {
  background: var(--dsw-alias-interactive-bg-hover);
}

.emp-model-item.is-picked {
  font-weight: 600;
}

.emp-model-item-label {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.emp-model-item-id {
  flex-shrink: 0;
  font-size: 10.5px;
  color: var(--dsw-alias-label-secondary);
}

.emp-model-hint {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 10px;
  font-size: 12px;
  line-height: 1.5;
  color: var(--dsw-alias-label-secondary);
}

.emp-model-hint-row {
  display: flex;
  align-items: center;
  gap: 6px;
}

/* ── Composer & welcome additions ────────────────────────────────────────── */
/* A disabled control may not surface its own tooltip, so the reason is carried
   by a wrapper the pointer can still reach. */
.emp-tip-wrap {
  display: inline-flex;
}

.emp-send-circle-stop {
  background: var(--dsw-alias-state-error-primary);
  font-size: 11px;
}

.emp-ws-search {
  width: 100%;
  height: 26px;
  padding: 0 8px;
  border-radius: 4px;
  border: 1px solid var(--dsw-alias-border-l2);
  background: var(--dsw-alias-bg-base);
  color: var(--dsw-alias-label-primary);
  font-size: 12px;
  flex-shrink: 0;
}

.emp-ws-search:focus {
  border-color: var(--dsw-alias-brand-primary);
}

/* Same defect class as the picker fields: both search boxes suppressed the
   outline without painting a replacement, so a Tab user had no way to see
   where focus was. Removing the suppression lets the harness rule apply; this
   declaration only adds the offset the two boxes need to stay off their
   neighbours' edges. */
.emp-model-search:focus-visible,
.emp-ws-search:focus-visible {
  outline: 2px solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary));
  outline-offset: 1px;
}

.emp-role-avatar-xl {
  width: 72px;
  height: 72px;
}

.emp-ws-welcome-title {
  margin: 14px 0 6px;
  font-size: 18px;
  font-weight: 600;
  color: var(--dsw-alias-label-primary);
}

.emp-ws-welcome-sub {
  margin: 0;
  max-width: 460px;
  font-size: 13px;
  line-height: 1.6;
  color: var(--dsw-alias-label-secondary);
}

/* ── Inline approval card ────────────────────────────────────────────────────
   The shared .yunEmpApprovalBox is a one-line row; this card carries four
   stacked lines (verdict, reason, rule, remediation), so it stacks. */
.emp-approval-card {
  flex-direction: column;
  align-items: stretch;
  gap: 8px;
}

.emp-approval-head {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  font-size: 13px;
}

.emp-approval-summary {
  font-size: 12.5px;
  line-height: 1.6;
  color: var(--dsw-alias-label-primary);
}

.emp-approval-rule,
.emp-approval-fix {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  font-size: 12px;
  line-height: 1.6;
  color: var(--dsw-alias-label-secondary);
}

.emp-approval-label {
  flex-shrink: 0;
  font-weight: 600;
  color: var(--dsw-alias-label-primary);
}

.emp-approval-fix {
  padding: 6px 8px;
  border-radius: 6px;
  background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 10%, transparent);
  color: var(--dsw-alias-label-primary);
}
/* ── Visual Refinement: Composer, Lightweight Pills & Wide Directory Dialog ── */
.emp-ws-chat-composer {
  border-radius: 16px;
  padding: 14px 16px 12px;
}

.emp-ws-chat-composer .emp-dispatch-textarea {
  resize: none;
}

.emp-composer-pill {
  height: 30px;
  padding: 0 10px;
  border-radius: 8px;
  border: none;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
  font-weight: 500;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  cursor: pointer;
  white-space: nowrap;
  transition: background 140ms ease, color 140ms ease;
}

.emp-composer-pill:hover:not(:disabled),
.emp-composer-pill[aria-expanded='true'] {
  background: color-mix(in srgb, var(--dsw-alias-bg-layer-2) 75%, transparent);
  color: var(--dsw-alias-label-primary);
}

.emp-composer-pill:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.emp-model-trigger {
  height: 30px;
  padding: 0 10px;
  border-radius: 8px;
  border: none;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
  font-weight: 500;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  cursor: pointer;
}

.emp-model-trigger:hover:not(:disabled),
.emp-model-trigger[aria-expanded='true'] {
  background: color-mix(in srgb, var(--dsw-alias-bg-layer-2) 75%, transparent);
  color: var(--dsw-alias-label-primary);
}

.emp-send-circle {
  width: 32px;
  height: 32px;
}

.emp-fsb-dialog {
  width: min(620px, calc(100vw - 48px));
  max-width: min(620px, calc(100vw - 48px));
  height: min(540px, calc(100vh - 96px));
  border-radius: 16px;
  padding: 20px 24px;
}

.emp-fsb-row {
  min-height: 36px;
  padding: 0 12px;
}

.emp-fsb-symlink {
  font-size: 11px;
  opacity: 0.55;
}
/* ==================== Batch 2: ResourcesView & RecruitmentMarket 1:1 ==================== */
.emp-res-seg-nav {
  display: flex;
  align-items: stretch;
  gap: 6px;
  padding: 4px;
  border-radius: 10px;
  background: var(--dsw-alias-bg-module-platform);
  border: 1px solid var(--dsw-alias-border-l1);
  margin-bottom: 16px;
  overflow-x: auto;
}

.emp-res-seg-item {
  flex: 1 1 0;
  min-width: 112px;
  height: 82px;
  padding: 10px 12px;
  border-radius: 8px;
  border: 1px solid transparent;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  justify-content: space-between;
  cursor: pointer;
  text-align: left;
  transition: background 0.15s ease, border-color 0.15s ease, color 0.15s ease;
}

.emp-res-seg-item:hover {
  color: var(--dsw-alias-label-primary);
  background: color-mix(in srgb, var(--dsw-alias-bg-base) 55%, transparent);
}

.emp-res-seg-item.active {
  background: var(--dsw-alias-bg-base);
  border-color: color-mix(in srgb, var(--dsw-alias-label-primary) 12%, transparent);
  color: var(--dsw-alias-label-primary);
}

.emp-res-seg-item:focus-visible {
  outline: 2px solid var(--dsw-focus-ring-color);
  outline-offset: 2px;
}

.emp-res-seg-label {
  font-size: 13px;
  font-weight: 500;
  line-height: 18px;
}

.emp-res-seg-count {
  font-size: 12px;
  line-height: 16px;
  font-variant-numeric: tabular-nums;
  color: var(--dsw-alias-label-caption);
}

.emp-res-split {
  display: grid;
  grid-template-columns: 200px minmax(0, 1fr);
  gap: 16px;
  align-items: start;
}

.emp-res-sidebar {
  width: 200px;
  flex-shrink: 0;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 8px;
  border-radius: 8px;
  background: var(--dsw-alias-bg-module-platform);
  border: 1px solid var(--dsw-alias-border-l1);
}

.emp-res-cat-row {
  height: 28px;
  padding: 0 10px;
  border-radius: 6px;
  border: none;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  font-size: 12.5px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  cursor: pointer;
  text-align: left;
}

.emp-res-cat-row:hover {
  background: var(--dsw-alias-bg-overlay);
  color: var(--dsw-alias-label-primary);
}

.emp-res-cat-row.active {
  background: var(--dsw-alias-bg-base);
  color: var(--dsw-alias-label-primary);
  font-weight: 500;
}

.emp-res-cat-count {
  font-size: 11.5px;
  font-variant-numeric: tabular-nums;
  color: var(--dsw-alias-label-caption);
}

.emp-res-main {
  min-width: 0;
}

.emp-res-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(288px, 1fr));
  gap: 12px;
}

.emp-empty-4part {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
  padding: 40px 24px;
  border-radius: 10px;
  border: 1px dashed var(--dsw-alias-border-l2);
  color: var(--dsw-alias-label-secondary);
  gap: 8px;
}

.emp-empty-4part-title {
  font-size: 16px;
  font-weight: 500;
  color: var(--dsw-alias-label-primary);
}

.emp-empty-4part-desc {
  font-size: 12px;
  line-height: 18px;
  max-width: 360px;
  margin-bottom: 6px;
}

.emp-market-breadcrumb {
  font-size: 12px;
  color: var(--dsw-alias-label-caption);
  margin-bottom: 4px;
}

.emp-market-filter-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  margin-bottom: 16px;
}

.emp-market-search {
  width: 240px;
  max-width: 100%;
}

.emp-drawer-mode-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}

.emp-drawer-mode-label {
  font-size: 11.5px;
  color: var(--dsw-alias-label-caption);
  margin-bottom: 4px;
}

.emp-drawer-mode-val {
  font-size: 12.5px;
  line-height: 1.5;
  color: var(--dsw-alias-label-primary);
}

.emp-drawer-tool-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
}

.emp-drawer-tool-card {
  min-height: 40px;
  padding: 8px 10px;
  border-radius: 6px;
  border: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-module-platform);
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 2px;
}

.emp-drawer-tool-title {
  font-size: 12.5px;
  font-weight: 500;
  color: var(--dsw-alias-label-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.emp-drawer-tool-status {
  font-size: 11px;
  color: var(--dsw-alias-label-secondary);
}

.emp-drawer-redlines {
  padding: 10px 12px;
  border-radius: 8px;
  border: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-module-platform);
}
/* ==================== Batch 3: Board Lanes, Table, TaskDetail, CronField ==================== */
.emp-seg-switch {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 2px;
  border-radius: 8px;
  background: var(--dsw-alias-bg-module-platform);
  border: 1px solid var(--dsw-alias-border-l1);
}

.emp-seg-switch-btn {
  padding: 4px 10px;
  border-radius: 6px;
  border: none;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
}

.emp-seg-switch-btn.active {
  background: var(--dsw-alias-bg-base);
  color: var(--dsw-alias-label-primary);
}

.emp-seg-switch-btn:focus-visible {
  outline: 2px solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary));
  outline-offset: 1px;
}

.emp-board-stats {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 10px;
}

.emp-board-stat-card {
  padding: 12px 14px;
  border-radius: 8px;
  background: var(--dsw-alias-bg-module-platform);
  border: 1px solid var(--dsw-alias-border-l1);
}

.emp-board-stat-label {
  font-size: 12px;
  color: var(--dsw-alias-label-secondary);
  margin-bottom: 4px;
}

.emp-board-stat-val {
  font-size: 20px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  color: var(--dsw-alias-label-primary);
}

.emp-board-filters {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  margin-bottom: 12px;
}

.emp-board-search {
  flex: 1 1 200px;
  min-width: 180px;
}

.emp-board-select {
  width: auto;
  min-width: 112px;
}

.emp-board-lanes {
  display: grid;
  grid-template-columns: repeat(5, minmax(210px, 1fr));
  gap: 10px;
  overflow-x: auto;
  padding-bottom: 6px;
}

.emp-board-lane {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 10px;
  border-radius: 8px;
  background: var(--dsw-alias-bg-module-platform);
  border: 1px solid var(--dsw-alias-border-l1);
  min-height: 220px;
}

.emp-board-lane.dragging {
  border-color: var(--dsw-alias-brand-primary);
}

.emp-board-lane-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  cursor: grab;
  user-select: none;
}

.emp-board-lane-title {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12.5px;
  font-weight: 600;
  color: var(--dsw-alias-label-primary);
}

.emp-board-lane-count {
  font-size: 11.5px;
  font-variant-numeric: tabular-nums;
  color: var(--dsw-alias-label-caption);
}

.emp-board-lane-body {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.emp-board-lane-empty {
  font-size: 12px;
  color: var(--dsw-alias-label-caption);
  text-align: center;
  padding: 20px 8px;
}

.emp-board-card {
  width: 100%;
  text-align: left;
  padding: 10px;
  border-radius: 6px;
  background: var(--dsw-alias-bg-base);
  border: 1px solid var(--dsw-alias-border-l1);
  color: var(--dsw-alias-label-primary);
  cursor: pointer;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.emp-board-card:hover {
  border-color: var(--dsw-alias-border-l2);
}

.emp-board-card:focus-visible {
  outline: 2px solid var(--dsw-focus-ring-color);
  outline-offset: 1px;
}

.emp-board-card-title {
  font-size: 12.5px;
  font-weight: 500;
  line-height: 1.4;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.emp-board-card-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  font-size: 11px;
  color: var(--dsw-alias-label-secondary);
}

.emp-board-table-wrap {
  width: 100%;
  overflow-x: auto;
  border-radius: 8px;
  border: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-base);
}

.emp-board-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 12.5px;
}

.emp-board-table th,
.emp-board-table td {
  padding: 10px 12px;
  text-align: left;
  border-bottom: 1px solid var(--dsw-alias-border-l1);
}

.emp-board-table th {
  font-weight: 500;
  color: var(--dsw-alias-label-secondary);
  background: var(--dsw-alias-bg-module-platform);
}

.emp-board-table-row {
  cursor: pointer;
}

.emp-board-table-row:hover {
  background: var(--dsw-alias-bg-overlay);
}

.emp-board-table-title {
  max-width: 320px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.emp-board-pagination {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-top: 12px;
}

.emp-board-page-info {
  font-size: 12px;
  color: var(--dsw-alias-label-secondary);
}

.emp-detail-section {
  margin-top: 18px;
}

.emp-detail-section-title {
  font-size: 14px;
  font-weight: 600;
  margin: 0 0 8px 0;
  color: var(--dsw-alias-label-primary);
}

.emp-detail-kv-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
  gap: 10px;
}

.emp-cron-field {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.emp-cron-presets {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}

.emp-cron-preview {
  font-size: 11.5px;
  color: var(--dsw-alias-label-secondary);
}

.emp-code-block {
  margin: 0;
  padding: 10px;
  border-radius: 6px;
  background: var(--dsw-alias-bg-base);
  border: 1px solid var(--dsw-alias-border-l1);
  font-size: 12px;
  overflow-x: auto;
  white-space: pre-wrap;
  word-break: break-all;
}

/* ==================== Batch 4: Memory Diff & Profile ==================== */
.emp-mem-diff-split {
  display: grid;
  grid-template-columns: 200px minmax(0, 1fr);
  gap: 12px;
  align-items: start;
}

.emp-mem-ver-list {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 6px;
  border-radius: 8px;
  background: var(--dsw-alias-bg-module-platform);
  border: 1px solid var(--dsw-alias-border-l1);
}

.emp-mem-diff-pane {
  min-width: 0;
}

.emp-mem-diff-lines {
  border-radius: 8px;
  border: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-base);
  overflow: hidden;
  font-size: 12px;
  line-height: 1.5;
}

.emp-mem-diff-line {
  display: flex;
  gap: 8px;
  padding: 2px 10px;
  white-space: pre-wrap;
  word-break: break-word;
}

.emp-mem-diff-line.add {
  background: color-mix(in srgb, var(--dsw-alias-state-success-primary) 14%, transparent);
}

.emp-mem-diff-line.del {
  background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 14%, transparent);
}

.emp-mem-diff-prefix {
  width: 12px;
  flex-shrink: 0;
  color: var(--dsw-alias-label-caption);
  user-select: none;
}

/* ── Board attention: the lane dot, the "需我处理" chip and the card badge ── */
.emp-status-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  flex-shrink: 0;
  background: var(--dsw-alias-state-idle-primary);
}

.emp-status-dot.warn {
  background: var(--dsw-alias-state-warn-primary);
}

.emp-status-dot.running {
  background: var(--dsw-alias-state-business-primary);
}

.emp-status-dot.success {
  background: var(--dsw-alias-state-success-primary);
}

.emp-status-dot.idle {
  background: var(--dsw-alias-state-idle-primary);
}

.emp-status-dot.error {
  background: var(--dsw-alias-state-error-primary);
}

.emp-pill-info {
  background: color-mix(in srgb, var(--dsw-alias-state-business-primary) 14%, transparent);
  color: var(--dsw-alias-state-business-primary);
  border-color: color-mix(in srgb, var(--dsw-alias-state-business-primary) 30%, transparent);
}

.emp-board-attention-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 30px;
  padding: 0 12px;
  border-radius: 999px;
  border: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-base);
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
  cursor: pointer;
  transition:
    background var(--ds-transition-duration) var(--ds-ease-in-out),
    border-color var(--ds-transition-duration) var(--ds-ease-in-out),
    color var(--ds-transition-duration) var(--ds-ease-in-out);
}

.emp-board-attention-chip:hover {
  border-color: var(--dsw-alias-border-l2);
  color: var(--dsw-alias-label-primary);
}

.emp-board-attention-chip:focus-visible {
  outline: 2px solid var(--dsw-focus-ring-color);
  outline-offset: 1px;
}

.emp-board-attention-chip.active {
  background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 14%, transparent);
  border-color: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 32%, transparent);
  color: var(--dsw-alias-state-warn-primary);
}

.emp-board-attention-count {
  min-width: 16px;
  padding: 0 5px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 20%, transparent);
  color: var(--dsw-alias-state-warn-primary);
  font-size: 11px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  text-align: center;
}

.emp-board-card-badges {
  display: flex;
  align-items: center;
  gap: 4px;
  flex-wrap: wrap;
}

/* ── Task detail attention card ── */
.emp-attention-card {
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin-bottom: 16px;
  padding: 14px 16px;
  border-radius: 10px;
  border: 1px solid color-mix(in srgb, var(--dsw-alias-state-warn-primary) 32%, transparent);
  background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 8%, var(--dsw-alias-bg-layer-1));
}

.emp-attention-row {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.emp-attention-row + .emp-attention-row {
  padding-top: 10px;
  border-top: 1px solid var(--dsw-alias-border-l1);
}

.emp-attention-head {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.emp-attention-title {
  font-size: 13px;
  font-weight: 600;
  color: var(--dsw-alias-label-primary);
}

.emp-attention-body {
  font-size: 12.5px;
  line-height: 1.6;
  color: var(--dsw-alias-label-secondary);
  word-break: break-word;
}

.emp-attention-meta {
  font-size: 11.5px;
  color: var(--dsw-alias-label-caption);
}

.emp-attention-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  margin-top: 2px;
}

/* ── Employee memory proposal badge ── */
.emp-memory-badge,
.emp-tab-badge {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, var(--dsw-alias-state-warn-primary) 30%, transparent);
  background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 14%, transparent);
  color: var(--dsw-alias-state-warn-primary);
  font-size: 11px;
  font-weight: 500;
  line-height: 1;
}

.emp-memory-badge {
  padding: 3px 8px;
  cursor: pointer;
}

.emp-memory-badge:focus-visible {
  outline: 2px solid var(--dsw-focus-ring-color);
  outline-offset: 1px;
}

.emp-memory-badge-count,
.emp-tab-badge {
  min-width: 15px;
  padding: 0 4px;
  font-variant-numeric: tabular-nums;
  font-weight: 600;
  text-align: center;
}

.emp-tab-badge {
  margin-left: 6px;
  padding: 1px 5px;
  font-size: 10.5px;
}

/* ==================== QoderWake polish: workbench, teams, resources ==================== */

/*
 * The three workspace pages carry a five-lane board and multi-column catalogues, so they get a
 * wider column than the reading-width default. One rule keeps them on the same measure.
 */
.emp-container.emp-workbench,
.emp-container.emp-teams-page,
.emp-container.emp-res-page {
  max-width: 1280px;
}


/* ── Workbench: the page owns the viewport height, the board owns the rest ── */
.emp-scroll-locked {
  overflow: hidden;
  padding-bottom: 16px;
}

.emp-workbench {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
  overflow: hidden;
}

.emp-hero-compact {
  margin-bottom: 10px;
}

.emp-hero-compact .emp-hero-title {
  font-size: 20px;
  letter-spacing: -0.01em;
}

.emp-hero-compact .emp-hero-sub {
  margin-top: 2px;
  font-size: 12.5px;
}

.emp-dispatch-card {
  margin-bottom: 10px;
  padding: 10px 12px;
  border-radius: 12px;
  border: 1px solid var(--dsw-alias-border-l1);
  box-shadow: 0 2px 8px color-mix(in srgb, var(--dsw-alias-bg-mask-3) 12%, transparent);
  transition: border-color var(--ds-transition-duration) var(--ds-ease-in-out), box-shadow var(--ds-transition-duration) var(--ds-ease-in-out);
}

.emp-dispatch-card:focus-within {
  border-color: color-mix(in srgb, var(--dsw-alias-brand-primary) 55%, var(--dsw-alias-border-l1));
  box-shadow: 0 0 0 3px
    color-mix(in srgb, var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary)) 30%, transparent);
}

.emp-dispatch-textarea {
  min-height: 54px;
  resize: none;
}

.emp-dispatch-empty {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  font-size: 13px;
  color: var(--dsw-alias-label-secondary);
}

.emp-dispatch-picker {
  flex: 0 1 auto;
  min-width: 0;
}

.emp-send-btn {
  height: 30px;
  padding: 0 14px;
  border-radius: 999px;
  font-size: 12.5px;
}

/* ── Compact KPI row: one line, clickable, mirrors the status filter ── */
.emp-kpi-row {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 8px;
  margin-bottom: 10px;
}

.emp-kpi {
  display: flex;
  align-items: center;
  gap: 8px;
  height: 58px;
  padding: 0 12px;
  border-radius: 10px;
  border: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
  text-align: left;
  cursor: pointer;
  transition:
    border-color var(--ds-transition-duration) var(--ds-ease-in-out),
    background var(--ds-transition-duration) var(--ds-ease-in-out),
    box-shadow var(--ds-transition-duration) var(--ds-ease-in-out);
}

.emp-kpi:hover {
  border-color: var(--dsw-alias-border-l3);
  background: var(--dsw-alias-bg-layer-2);
}

.emp-kpi:focus-visible {
  outline: 2px solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary));
  outline-offset: 1px;
}

.emp-kpi.active {
  border-color: color-mix(in srgb, var(--dsw-alias-brand-primary) 48%, transparent);
  background: color-mix(in srgb, var(--dsw-alias-brand-primary) 8%, var(--dsw-alias-bg-layer-1));
  color: var(--dsw-alias-label-primary);
  box-shadow: 0 2px 8px color-mix(in srgb, var(--dsw-alias-brand-primary) 12%, transparent);
}

.emp-kpi-label {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.emp-kpi-val {
  margin-left: auto;
  font-size: 18px;
  font-weight: 600;
  line-height: 1;
  color: var(--dsw-alias-label-primary);
  font-variant-numeric: tabular-nums;
}

/* ── Board head + the region that fills the remaining height ── */
.emp-board-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 8px;
}

.emp-board-head-title {
  display: flex;
  align-items: baseline;
  gap: 8px;
  min-width: 0;
}

.emp-board-head-hint {
  font-size: 11.5px;
  color: var(--dsw-alias-label-tertiary);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.emp-board-filters {
  flex: 0 0 auto;
  margin-bottom: 8px;
  flex-wrap: nowrap;
  overflow-x: auto;
  overflow-y: visible;
  padding-bottom: 2px;
  scrollbar-width: none;
}

.emp-board-filters::-webkit-scrollbar {
  display: none;
}

.emp-board-search {
  flex: 1 1 220px;
  height: 28px;
  min-width: 160px;
}

.emp-board-dd {
  flex: 0 0 auto;
}

.emp-board-attention-chip {
  height: 28px;
  flex-shrink: 0;
}

.emp-board-region {
  flex: 1 1 auto;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.emp-board-lanes {
  flex: 1 1 auto;
  min-height: 0;
  height: 100%;
  grid-template-columns: repeat(5, minmax(196px, 1fr));
  padding-bottom: 2px;
  align-items: stretch;
}

.emp-board-lane {
  min-height: 0;
  padding: 8px;
  gap: 6px;
  border-radius: 10px;
  overflow: hidden;
}

.emp-board-lane-head {
  padding: 0 2px 6px;
  gap: 6px;
  flex-shrink: 0;
  border-bottom: 1px solid color-mix(in srgb, var(--dsw-alias-label-primary) 8%, transparent);
}

.emp-board-lane-title {
  min-width: 0;
  overflow: hidden;
}

.emp-board-lane-title span:last-child {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.emp-board-lane-count {
  flex-shrink: 0;
  min-width: 20px;
  padding: 0 6px;
  line-height: 18px;
  text-align: center;
  border-radius: 999px;
  background: color-mix(in srgb, var(--dsw-alias-label-primary) 6%, transparent);
  color: var(--dsw-alias-label-secondary);
  font-size: 11px;
  font-variant-numeric: tabular-nums;
}

.emp-board-lane-body {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  overflow-x: hidden;
  padding-right: 4px;
  scrollbar-width: thin;
  scrollbar-color: color-mix(in srgb, var(--dsw-alias-label-primary) 18%, transparent) transparent;
}

.emp-board-lane-body::-webkit-scrollbar {
  width: 6px;
}

.emp-board-lane-body::-webkit-scrollbar-thumb {
  border-radius: 3px;
  background: color-mix(in srgb, var(--dsw-alias-label-primary) 18%, transparent);
}

.emp-board-lane-body::-webkit-scrollbar-track {
  background: transparent;
}

.emp-lane-more {
  width: 100%;
  margin-top: 2px;
  padding: 6px 8px;
  border-radius: 8px;
  border: 1px dashed var(--dsw-alias-border-l2);
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  font-size: 11.5px;
  cursor: pointer;
}

.emp-lane-more:hover {
  border-color: var(--dsw-alias-border-l4);
  color: var(--dsw-alias-label-primary);
}

/* ── Board card: a light surface with a hover lift and an owner footer ── */
.emp-board-card {
  padding: 9px 10px;
  gap: 7px;
  border-radius: 10px;
  border: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-layer-1);
  box-shadow: 0 1px 2px color-mix(in srgb, var(--dsw-alias-bg-mask-3) 10%, transparent);
  transition:
    border-color var(--ds-transition-duration) var(--ds-ease-in-out),
    box-shadow var(--ds-transition-duration) var(--ds-ease-in-out),
    transform var(--ds-transition-duration) var(--ds-ease-in-out);
}

.emp-board-card:hover {
  border-color: var(--dsw-alias-border-l3);
  box-shadow: 0 6px 16px color-mix(in srgb, var(--dsw-alias-bg-mask-3) 26%, transparent);
  transform: translateY(-1px);
}

.emp-board-card-title {
  font-size: 12.5px;
  font-weight: 500;
  line-height: 1.45;
}

.emp-board-card-meta {
  align-items: center;
  gap: 8px;
  font-size: 11px;
}

.emp-board-card-role {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.emp-board-card-assignee {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  max-width: 104px;
}

.emp-board-card-time {
  margin-left: auto;
  flex-shrink: 0;
  color: var(--dsw-alias-label-tertiary);
  font-variant-numeric: tabular-nums;
}

.emp-board-card .emp-role-avatar-sm,
.emp-dd-trigger .emp-role-avatar-sm,
.emp-dd-item .emp-role-avatar-sm {
  width: 18px;
  height: 18px;
  padding: 1px;
}

.emp-board-table-pane {
  flex: 1 1 auto;
  min-height: 0;
  display: flex;
  flex-direction: column;
}

.emp-board-table-pane .emp-board-table-wrap {
  flex: 1 1 auto;
  min-height: 0;
  overflow: auto;
}

/* ── Custom dropdown (replaces every native select) ── */
.emp-dd {
  position: relative;
  display: inline-flex;
  min-width: 0;
  max-width: 100%;
}

.emp-dd-trigger {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 28px;
  padding: 0 8px 0 10px;
  min-width: 0;
  border-radius: 8px;
  border: 1px solid var(--dsw-alias-border-l2);
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-label-primary);
  font-size: 12px;
  font-family: inherit;
  cursor: pointer;
  transition:
    border-color var(--ds-transition-duration) var(--ds-ease-in-out),
    background var(--ds-transition-duration) var(--ds-ease-in-out);
}

.emp-dd-trigger-md {
  height: 30px;
  font-size: 12.5px;
  padding: 0 10px;
}

.emp-dd-trigger:hover {
  border-color: var(--dsw-alias-border-l4);
  background: var(--dsw-alias-bg-layer-2);
}

.emp-dd-trigger.open,
.emp-dd-trigger:focus-visible {
  outline: none;
  border-color: var(--dsw-alias-brand-primary);
  box-shadow: 0 0 0 3px
    color-mix(in srgb, var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary)) 26%, transparent);
}

.emp-dd-value {
  min-width: 0;
  max-width: 190px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.emp-dd-placeholder {
  color: var(--dsw-alias-label-tertiary);
}

.emp-dd-chevron {
  flex-shrink: 0;
  color: var(--dsw-alias-label-caption);
  transition: transform var(--ds-transition-duration) var(--ds-ease-in-out);
}

.emp-dd-chevron.open {
  transform: rotate(180deg);
}

.emp-dd-menu {
  position: fixed;
  z-index: 9200;
  max-height: 292px;
  overflow-y: auto;
  padding: 4px;
  border-radius: 10px;
  border: 1px solid var(--dsw-alias-border-l2);
  background: var(--dsw-alias-bg-layer-1);
  box-shadow: 0 12px 28px color-mix(in srgb, var(--dsw-alias-bg-mask-3) 30%, transparent);
}

.emp-dd-menu:focus {
  outline: none;
}

.emp-dd-item {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 6px 8px;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: var(--dsw-alias-label-primary);
  font-size: 12.5px;
  font-family: inherit;
  text-align: left;
  cursor: pointer;
}

.emp-dd-item.active {
  background: var(--dsw-alias-interactive-bg-hover);
}

.emp-dd-item.selected {
  color: var(--dsw-alias-brand-primary);
  font-weight: 500;
}

.emp-dd-item-text {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
  flex: 1 1 auto;
}

.emp-dd-item-label,
.emp-dd-item-hint {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.emp-dd-item-hint {
  font-size: 11px;
  color: var(--dsw-alias-label-tertiary);
  font-weight: 400;
}

.emp-dd-check {
  flex-shrink: 0;
  color: var(--dsw-alias-brand-primary);
}

.emp-dd-empty {
  padding: 8px 10px;
  font-size: 12px;
  color: var(--dsw-alias-label-secondary);
}

/* ── Overflow "⋯" menu on a card footer ── */
.emp-more {
  position: relative;
  display: inline-flex;
}

.emp-more-trigger {
  width: 26px;
  padding: 0;
  color: var(--dsw-alias-label-secondary);
}

.emp-more-trigger.open {
  border-color: var(--dsw-alias-border-l4);
  color: var(--dsw-alias-label-primary);
}

.emp-more-menu {
  position: fixed;
  z-index: 9200;
  display: flex;
  flex-direction: column;
  padding: 4px;
  border-radius: 10px;
  border: 1px solid var(--dsw-alias-border-l2);
  background: var(--dsw-alias-bg-layer-1);
  box-shadow: 0 12px 28px color-mix(in srgb, var(--dsw-alias-bg-mask-3) 30%, transparent);
}

.emp-more-item {
  padding: 6px 10px;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: var(--dsw-alias-label-primary);
  font-size: 12.5px;
  font-family: inherit;
  text-align: left;
  cursor: pointer;
}

.emp-more-item:hover {
  background: var(--dsw-alias-interactive-bg-hover);
}

.emp-more-item.danger {
  color: var(--dsw-alias-state-error-primary);
}

.emp-more-item.danger:hover {
  background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 12%, transparent);
}

/* ── Teams: page header, card footer alignment, collapsed run records ── */
.emp-teams-page {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.emp-teams-hero {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
}

.emp-teams-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.emp-team-card {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-height: 100%;
}

.emp-team-card .emp-team-flow {
  flex: 1 1 auto;
  min-width: 0;
}

/* Team blurbs run long (an English SOP summary is often five lines); three lines keep the cards
 * on one baseline and the full text still lives in the SOP editor. */
.emp-team-card .yunEmpCardSub {
  display: -webkit-box;
  -webkit-line-clamp: 3;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

/* A long role or employee name wraps inside its node instead of pushing the node off the card. */
.emp-team-card .emp-team-flow .yunEmpFlowNode {
  max-width: 100%;
}

.emp-team-card .emp-team-flow .yunEmpFlowNode > div {
  min-width: 0;
  overflow-wrap: anywhere;
}

.emp-team-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  row-gap: 8px;
  margin-top: auto;
  padding-top: 10px;
  border-top: 1px solid color-mix(in srgb, var(--dsw-alias-label-primary) 8%, transparent);
}

/* Buttons keep their label on one line; the row wraps before a caption ever splits. */
.emp-team-actions > * {
  flex: 0 0 auto;
}

.emp-team-actions > button {
  white-space: nowrap;
}

.emp-team-actions-primary {
  margin-right: auto;
}

.emp-run-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.emp-run {
  border-radius: 10px;
  border: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-layer-1);
  overflow: hidden;
  transition: border-color var(--ds-transition-duration) var(--ds-ease-in-out);
}

.emp-run:hover {
  border-color: var(--dsw-alias-border-l2);
}

.emp-run-head {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  padding: 10px 12px;
  border: none;
  background: transparent;
  color: var(--dsw-alias-label-primary);
  font-family: inherit;
  text-align: left;
  cursor: pointer;
}

.emp-run-head-main {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
  flex: 1 1 auto;
}

.emp-run-title {
  font-size: 12.5px;
  font-weight: 500;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.emp-run-goal {
  font-size: 11.5px;
  color: var(--dsw-alias-label-secondary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.emp-run-meta {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
  font-size: 11px;
  color: var(--dsw-alias-label-tertiary);
  font-variant-numeric: tabular-nums;
}

.emp-run-toggle {
  flex-shrink: 0;
  color: var(--dsw-alias-label-caption);
  transition: transform var(--ds-transition-duration) var(--ds-ease-in-out);
}

.emp-run-toggle.open {
  transform: rotate(180deg);
}

.emp-run-body {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 0 12px 12px;
  border-top: 1px solid color-mix(in srgb, var(--dsw-alias-label-primary) 8%, transparent);
  margin-top: 0;
  padding-top: 10px;
}

.emp-run-confirm {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.emp-run-md {
  max-height: 360px;
  overflow-y: auto;
  padding-right: 4px;
  scrollbar-width: thin;
  border-radius: 8px;
  background: color-mix(in srgb, var(--dsw-alias-bg-module-platform) 45%, var(--dsw-alias-bg-base));
  border: 1px solid var(--dsw-alias-border-l1);
  padding: 10px 12px;
}

.emp-run-more {
  align-self: center;
  margin-top: 2px;
}

/* ── Resources: compact category rail, upgraded search, quieter cards ── */
.emp-res-seg-nav {
  padding: 4px;
  gap: 4px;
  margin-bottom: 12px;
}

.emp-res-seg-item {
  height: 58px;
  min-width: 104px;
  padding: 0 12px;
  flex-direction: row;
  align-items: center;
  justify-content: flex-start;
  gap: 8px;
  border-radius: 8px;
}

.emp-res-seg-label {
  font-size: 12.5px;
  font-weight: 500;
  white-space: nowrap;
}

.emp-res-seg-count {
  margin-left: auto;
  font-size: 11.5px;
}

.emp-res-search {
  display: flex;
  align-items: center;
  gap: 8px;
  flex: 1 1 auto;
  min-width: 0;
}

.emp-res-search-box {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex: 1 1 260px;
  min-width: 180px;
  height: 30px;
  padding: 0 10px;
  border-radius: 8px;
  border: 1px solid var(--dsw-alias-border-l2);
  background: var(--dsw-alias-bg-base);
  transition: border-color var(--ds-transition-duration) var(--ds-ease-in-out);
}

.emp-res-search-box:focus-within {
  border-color: var(--dsw-alias-brand-primary);
  box-shadow: 0 0 0 3px
    color-mix(in srgb, var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary)) 24%, transparent);
}

.emp-res-search-icon {
  flex-shrink: 0;
  color: var(--dsw-alias-label-caption);
}

.emp-res-search-input {
  flex: 1 1 auto;
  min-width: 0;
  border: none;
  background: transparent;
  color: var(--dsw-alias-label-primary);
  font-size: 12.5px;
  font-family: inherit;
  height: 100%;
}

.emp-res-search-input:focus-visible {
  outline: none;
}

.emp-res-search-input::placeholder {
  color: var(--dsw-alias-label-caption);
}

.emp-res-pager {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  margin-top: 14px;
  font-size: 11.5px;
  color: var(--dsw-alias-label-tertiary);
  font-variant-numeric: tabular-nums;
}

.emp-res-card {
  display: flex;
  gap: 10px;
  padding: 12px;
  border-radius: 10px;
  border: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-layer-1);
  transition:
    border-color var(--ds-transition-duration) var(--ds-ease-in-out),
    box-shadow var(--ds-transition-duration) var(--ds-ease-in-out);
}

.emp-res-card:hover {
  border-color: var(--dsw-alias-border-l3);
  box-shadow: 0 6px 16px color-mix(in srgb, var(--dsw-alias-bg-mask-3) 20%, transparent);
}

.emp-res-card-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  flex-shrink: 0;
  border-radius: 9px;
  background: color-mix(in srgb, var(--dsw-alias-bg-module-platform) 70%, var(--dsw-alias-bg-base));
  border: 1px solid var(--dsw-alias-border-l1);
  color: var(--dsw-alias-label-secondary);
  font-size: 13px;
  font-weight: 600;
}

.emp-res-card-main {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
  flex: 1 1 auto;
}

.emp-res-card-head {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.emp-res-card-title {
  font-size: 13px;
  font-weight: 500;
  color: var(--dsw-alias-label-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.emp-res-card-desc {
  font-size: 11.5px;
  line-height: 1.5;
  color: var(--dsw-alias-label-secondary);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.emp-res-card-foot {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 4px;
  flex-wrap: wrap;
}

.emp-res-card-actions {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
  align-self: flex-start;
}

.emp-res-install {
  border-color: color-mix(in srgb, var(--dsw-alias-brand-primary) 34%, var(--dsw-alias-border-l2));
  background: color-mix(in srgb, var(--dsw-alias-brand-primary) 8%, transparent);
  color: var(--dsw-alias-brand-primary);
}

.emp-res-install:hover:not(:disabled) {
  background: color-mix(in srgb, var(--dsw-alias-brand-primary) 16%, transparent);
  border-color: var(--dsw-alias-brand-primary);
}

.emp-res-sidebar {
  position: sticky;
  top: 12px;
  align-self: start;
}

.emp-res-split {
  align-items: start;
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
