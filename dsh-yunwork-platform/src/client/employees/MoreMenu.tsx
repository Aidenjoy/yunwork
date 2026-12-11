import React, { useCallback, useEffect, useRef, useState } from 'react'

export interface MoreMenuItem {
  readonly id: string
  readonly label: string
  /** Draws the row in the error tone; use for destructive actions such as 删除. */
  readonly danger?: boolean
}

export interface MoreMenuProps {
  readonly items: readonly MoreMenuItem[]
  readonly onSelect: (id: string) => void
  readonly ariaLabel: string
}

/**
 * The "⋯" overflow menu a card footer uses to keep secondary actions out of the button row.
 * Same floating-panel language as {@link SelectMenu}, with fixed coordinates so a scrolling
 * list cannot clip it.
 *
 * @param props.items - the actions to offer, top to bottom.
 * @param props.onSelect - receives the id of the clicked action.
 * @param props.ariaLabel - accessible name of the trigger.
 * @returns the trigger and, while open, its action panel.
 */
export function MoreMenu({ items, onSelect, ariaLabel }: MoreMenuProps) {
  const [open, setOpen] = useState(false)
  const [box, setBox] = useState<{ readonly left: number; readonly top: number; readonly width: number } | null>(null)
  const triggerRef = useRef<HTMLButtonElement | null>(null)
  const menuRef = useRef<HTMLDivElement | null>(null)

  const close = useCallback(() => {
    setOpen(false)
    setBox(null)
  }, [])

  const openMenu = () => {
    const trigger = triggerRef.current
    if (!trigger) return
    const rect = trigger.getBoundingClientRect()
    const width = 148
    const estimated = items.length * 30 + 8
    const left = Math.max(8, Math.min(rect.right - width, window.innerWidth - width - 8))
    const below = rect.bottom + 6
    const top = below + estimated > window.innerHeight - 8 ? Math.max(8, rect.top - estimated - 6) : below
    setBox({ left, top, width })
    setOpen(true)
  }

  useEffect(() => {
    if (!open) return
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node
      if (menuRef.current?.contains(target) || triggerRef.current?.contains(target)) return
      close()
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close()
    }
    const onViewportChange = () => close()
    document.addEventListener('pointerdown', onPointerDown, true)
    document.addEventListener('keydown', onKeyDown, true)
    window.addEventListener('resize', onViewportChange)
    window.addEventListener('scroll', onViewportChange, true)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true)
      document.removeEventListener('keydown', onKeyDown, true)
      window.removeEventListener('resize', onViewportChange)
      window.removeEventListener('scroll', onViewportChange, true)
    }
  }, [open, close])

  return (
    <div className="emp-more">
      <button
        ref={triggerRef}
        type="button"
        className={`emp-btn emp-btn-sm emp-more-trigger ${open ? 'open' : ''}`}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={ariaLabel}
        title={ariaLabel}
        onClick={() => (open ? close() : openMenu())}
      >
        <svg width="14" height="14" viewBox="0 0 14 14" fill="currentColor" aria-hidden="true">
          <circle cx="3" cy="7" r="1.2" />
          <circle cx="7" cy="7" r="1.2" />
          <circle cx="11" cy="7" r="1.2" />
        </svg>
      </button>
      {open && box && (
        <div
          ref={menuRef}
          className="emp-more-menu"
          role="menu"
          aria-label={ariaLabel}
          style={{ left: box.left, top: box.top, width: box.width }}
        >
          {items.map((item) => (
            <button
              key={item.id}
              type="button"
              role="menuitem"
              className={`emp-more-item ${item.danger ? 'danger' : ''}`}
              onClick={() => {
                close()
                onSelect(item.id)
              }}
            >
              {item.label}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
