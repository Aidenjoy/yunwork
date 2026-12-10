/**
 * Window chrome invariants for the two main-slot panels.
 *
 * Both panels render inside AppFrame, which owns the native chrome clearance:
 * Windows pads every column by `--dsh-windows-titlebar-height`, macOS publishes
 * `--dsh-frame-top-clearance` for the hiddenInset traffic-light strip. These
 * tests pin the two things a stylesheet can silently lose — the top clearance on
 * the head row (plus the drag mark that makes that row the window's handle) and
 * the same clearance on every viewport-anchored overlay — because losing either
 * puts a button under the native ─ □ × buttons or under the traffic lights.
 */
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { EMPLOYEES_CSS } from '../src/client/employees/employees-styles.js'
import { HUB_STYLES } from '../src/client/hub/hub-styles.js'

interface Rule {
  readonly selector: string
  readonly body: string
}

/** Every flat `selector { body }` pair; at-rule wrappers yield their inner rules. */
function rules(css: string): Rule[] {
  const out: Rule[] = []
  const re = /([^{}]+)\{([^{}]*)\}/g
  let match: RegExpExecArray | null
  while ((match = re.exec(css)) !== null) {
    out.push({ selector: (match[1] ?? '').trim(), body: match[2] ?? '' })
  }
  return out
}

/** The rule whose selector and body both carry the given fragments. */
function find(css: string, selector: string, body: string): Rule | undefined {
  return rules(css).find((rule) => rule.selector.includes(selector) && rule.body.includes(body))
}

function source(relative: string): string {
  return readFileSync(new URL(`../src/client/${relative}`, import.meta.url), 'utf8')
}

describe('hub panel window chrome', () => {
  it('pads the head row by the macOS clearance instead of a safe-area guess', () => {
    const head = find(HUB_STYLES, "html[data-platform='darwin'] .yunHubHeader", 'padding-top')
    expect(head?.body).toContain('calc(16px + var(--dsh-frame-top-clearance, 48px))')
    expect(HUB_STYLES).not.toContain('env(safe-area-inset-top')
  })

  it('marks the head row as the window drag surface and opts its controls out', () => {
    const head = find(HUB_STYLES, "html[data-platform='darwin'] .yunHubHeader", 'padding-top')
    expect(head?.body).toContain('-webkit-app-region: drag')
    const controls = find(HUB_STYLES, '.yunHubHeaderActions,', '-webkit-app-region: no-drag')
    expect(controls?.selector).toContain('.yunHubDrawerMask')
    expect(source('hub/HubPanel.tsx')).toContain('<header className="yunHubHeader" data-window-drag>')
  })

  it('lifts the drawer and the connector dialog off each native chrome row', () => {
    expect(find(HUB_STYLES, '.yunHubDrawerMask,', 'padding-top: var(--yun-overlay-top, 0px)')).toBeDefined()
    expect(find(HUB_STYLES, 'html[data-windows-titlebar] .yunHubDrawerMask,', '--dsh-windows-titlebar-height, 40px')).toBeDefined()
    expect(find(HUB_STYLES, "html[data-platform='darwin'] .yunHubDrawerMask,", '--dsh-frame-top-clearance, 48px')).toBeDefined()
    const fullscreen = find(HUB_STYLES, 'html[data-fullscreen]', '--yun-overlay-top: 0px')
    expect(fullscreen?.selector).toContain('.yunConnectorModalMask')
  })

  it('keeps the dialog inset on top of the clearance and caps it inside the band', () => {
    expect(find(HUB_STYLES, '.yunConnectorModalMask', 'calc(24px + var(--yun-overlay-top, 0px))')).toBeDefined()
    expect(find(HUB_STYLES, '.yunConnectorModal', 'max-height: 100%')).toBeDefined()
  })
})

describe('employees panel window chrome', () => {
  it('grows the head row by the macOS clearance under border-box', () => {
    const bar = find(EMPLOYEES_CSS, "html[data-platform='darwin'] .emp-topbar", 'padding-top')
    expect(bar?.body).toContain('min-height: calc(44px + var(--dsh-frame-top-clearance, 48px))')
    expect(bar?.body).toContain('padding-top: var(--dsh-frame-top-clearance, 48px)')
    expect(bar?.body).toContain('-webkit-app-region: drag')
    expect(source('employees/EmployeesPanel.tsx')).toContain('<header className="emp-topbar" data-window-drag>')
  })

  it('opts the tabs, the quick switcher and the chat toolbar out of the drag', () => {
    const controls = find(EMPLOYEES_CSS, '.emp-topbar-tabs,', '-webkit-app-region: no-drag')
    expect(controls?.selector).toContain('.emp-topbar-right')
    expect(controls?.selector).toContain('.emp-row-actions')
  })

  it('offsets drawers, dialogs and the toast on both platforms', () => {
    expect(find(EMPLOYEES_CSS, '.emp-drawer-backdrop', 'padding-top: var(--yun-overlay-top, 0px)')).toBeDefined()
    expect(find(EMPLOYEES_CSS, '.emp-modal-backdrop,', 'calc(20px + var(--yun-overlay-top, 0px))')).toBeDefined()
    expect(find(EMPLOYEES_CSS, 'html[data-windows-titlebar] .emp-drawer-backdrop,', '--dsh-windows-titlebar-height, 40px')).toBeDefined()
    expect(find(EMPLOYEES_CSS, "html[data-platform='darwin'] .emp-drawer-backdrop,", '--dsh-frame-top-clearance, 48px')).toBeDefined()
    expect(find(EMPLOYEES_CSS, 'html[data-windows-titlebar] .emp-toast', 'calc(18px + var(--dsh-windows-titlebar-height, 40px))')).toBeDefined()
    expect(find(EMPLOYEES_CSS, "html[data-platform='darwin'] .emp-toast", 'calc(18px + var(--dsh-frame-top-clearance, 48px))')).toBeDefined()
    expect(find(EMPLOYEES_CSS, 'html[data-fullscreen] .emp-toast', 'top: 18px')).toBeDefined()
  })

  it('caps a tall dialog inside the band it cleared', () => {
    expect(find(EMPLOYEES_CSS, '.emp-modal,', 'calc(86vh - var(--yun-overlay-top, 0px))')).toBeDefined()
  })

  it('no longer relies on the Windows-only caption workaround', () => {
    expect(EMPLOYEES_CSS).not.toContain('Windows Titlebar Avoidance')
    expect(EMPLOYEES_CSS).not.toContain('[data-windows-titlebar] .emp-drawer-backdrop {')
  })

  it('keeps the folder picker dialog out of the 340px popup cap', () => {
    // The dialog renders as `emp-fsb emp-fsb-dialog`, so `.emp-fsb`'s 340px cap still
    // applies unless the dialog rule re-declares max-width — and it has to come later.
    expect(source('employees/DirectoryBrowser.tsx')).toContain("'emp-fsb emp-fsb-dialog'")

    const all = rules(EMPLOYEES_CSS)
    const popupIdx = all.findIndex(
      (rule) => rule.selector.includes('.emp-fsb') && rule.body.includes('max-width: min(340px'),
    )
    const dialogIdx = all.findIndex(
      (rule) => rule.selector.includes('.emp-fsb-dialog') && rule.body.includes('max-width: min(620px'),
    )
    expect(popupIdx).toBeGreaterThanOrEqual(0)
    expect(dialogIdx).toBeGreaterThan(popupIdx)
    expect(all[dialogIdx]?.body).toContain('max-width: min(620px, calc(100vw - 48px))')
  })
})
