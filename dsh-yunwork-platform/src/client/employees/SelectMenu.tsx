import React, { useCallback, useEffect, useRef, useState } from 'react'
import { RoleAvatar, type RoleKey } from './RoleAvatar.js'

/** One row in a {@link SelectMenu}: the option list carries everything the trigger has to show. */
export interface SelectMenuOption {
  readonly value: string
  readonly label: string
  /** Secondary line, e.g. the role title of an employee. */
  readonly hint?: string
  /** Present for employee options so the row can carry the same avatar the board cards do. */
  readonly avatarRoleKey?: RoleKey
  readonly avatarName?: string
}

interface MenuBox {
  readonly left: number
  readonly width: number
  readonly top?: number
  readonly bottom?: number
}

export interface SelectMenuProps {
  readonly value: string
  readonly options: readonly SelectMenuOption[]
  readonly onChange: (value: string) => void
  readonly ariaLabel: string
  readonly className?: string
  readonly size?: 'sm' | 'md'
  readonly placeholder?: string
}

const MENU_MIN_WIDTH = 180
const MENU_FLIP_THRESHOLD = 220

function ChevronIcon({ open }: { readonly open: boolean }) {
  return (
    <svg
      className={`emp-dd-chevron ${open ? 'open' : ''}`}
      width="12"
      height="12"
      viewBox="0 0 12 12"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M3 4.5 6 7.5 9 4.5" />
    </svg>
  )
}

function CheckIcon() {
  return (
    <svg
      className="emp-dd-check"
      width="12"
      height="12"
      viewBox="0 0 12 12"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M2.5 6.5 5 9l4.5-6" />
    </svg>
  )
}

/**
 * A lightweight dropdown that replaces a native `<select>`: rounded trigger, a floating panel
 * with a selection check, and no OS chrome — so the toolbar keeps the product's own typography.
 *
 * @param props.value - the currently selected option value.
 * @param props.options - the rows to offer, in display order.
 * @param props.onChange - receives the picked value.
 * @param props.ariaLabel - accessible name of the trigger.
 * @returns the trigger and, while open, a fixed-position panel.
 */
export function SelectMenu({
  value,
  options,
  onChange,
  ariaLabel,
  className,
  size = 'sm',
  placeholder,
}: SelectMenuProps) {
  const [open, setOpen] = useState(false)
  const [box, setBox] = useState<MenuBox | null>(null)
  const [activeIndex, setActiveIndex] = useState(0)
  const triggerRef = useRef<HTMLButtonElement | null>(null)
  const menuRef = useRef<HTMLDivElement | null>(null)
  const selectedIndex = options.findIndex((option) => option.value === value)
  const selected = selectedIndex >= 0 ? options[selectedIndex] : undefined

  const close = useCallback((restoreFocus = false) => {
    setOpen(false)
    setBox(null)
    if (restoreFocus) triggerRef.current?.focus()
  }, [])

  const openMenu = useCallback(() => {
    const trigger = triggerRef.current
    if (!trigger) return
    const rect = trigger.getBoundingClientRect()
    const width = Math.max(rect.width, MENU_MIN_WIDTH)
    const left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8))
    const spaceBelow = window.innerHeight - rect.bottom
    const openUpward = spaceBelow < MENU_FLIP_THRESHOLD && rect.top > spaceBelow
    setBox(
      openUpward
        ? { left, width, bottom: window.innerHeight - rect.top + 6 }
        : { left, width, top: rect.bottom + 6 },
    )
    setActiveIndex(selectedIndex >= 0 ? selectedIndex : 0)
    setOpen(true)
  }, [selectedIndex])

  useEffect(() => {
    if (!open) return
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node
      if (menuRef.current?.contains(target)) return
      if (triggerRef.current?.contains(target)) return
      close()
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation()
        close(true)
      }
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

  useEffect(() => {
    if (open) menuRef.current?.focus()
  }, [open])

  const pick = (option: SelectMenuOption) => {
    onChange(option.value)
    close(true)
  }

  const move = (delta: number) => {
    if (options.length === 0) return
    setActiveIndex((prev) => (prev + delta + options.length) % options.length)
  }

  const handleMenuKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      move(1)
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      move(-1)
    } else if (event.key === 'Home') {
      event.preventDefault()
      setActiveIndex(0)
    } else if (event.key === 'End') {
      event.preventDefault()
      setActiveIndex(Math.max(0, options.length - 1))
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      const option = options[activeIndex]
      if (option) pick(option)
    } else if (event.key === 'Tab') {
      close()
    }
  }

  const triggerLabel = selected?.label ?? placeholder ?? '请选择'

  return (
    <div className={`emp-dd ${className ?? ''}`}>
      <button
        ref={triggerRef}
        type="button"
        className={`emp-dd-trigger emp-dd-trigger-${size} ${open ? 'open' : ''}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel}
        onClick={() => (open ? close(true) : openMenu())}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault()
            if (!open) openMenu()
            else move(event.key === 'ArrowDown' ? 1 : -1)
          }
        }}
      >
        {selected?.avatarRoleKey && (
          <RoleAvatar
            roleKey={selected.avatarRoleKey}
            name={selected.avatarName ?? selected.label}
            size="sm"
          />
        )}
        <span className={`emp-dd-value ${selected ? '' : 'emp-dd-placeholder'}`}>{triggerLabel}</span>
        <ChevronIcon open={open} />
      </button>

      {open && box && (
        <div
          ref={menuRef}
          className="emp-dd-menu"
          role="listbox"
          aria-label={ariaLabel}
          tabIndex={-1}
          style={{
            left: box.left,
            width: box.width,
            ...(box.top !== undefined ? { top: box.top } : {}),
            ...(box.bottom !== undefined ? { bottom: box.bottom } : {}),
          }}
          onKeyDown={handleMenuKeyDown}
        >
          {options.length === 0 ? (
            <div className="emp-dd-empty">暂无可选项</div>
          ) : (
            options.map((option, index) => (
              <button
                key={option.value}
                type="button"
                role="option"
                aria-selected={option.value === value}
                className={[
                  'emp-dd-item',
                  option.value === value ? 'selected' : '',
                  index === activeIndex ? 'active' : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
                onMouseEnter={() => setActiveIndex(index)}
                onClick={() => pick(option)}
              >
                {option.avatarRoleKey && (
                  <RoleAvatar
                    roleKey={option.avatarRoleKey}
                    name={option.avatarName ?? option.label}
                    size="sm"
                  />
                )}
                <span className="emp-dd-item-text">
                  <span className="emp-dd-item-label">{option.label}</span>
                  {/* A hint that echoes the label adds a second identical line, so it is dropped. */}
                  {option.hint && option.hint !== option.label && (
                    <span className="emp-dd-item-hint">{option.hint}</span>
                  )}
                </span>
                {option.value === value && <CheckIcon />}
              </button>
            ))
          )}
        </div>
      )}
    </div>
  )
}
