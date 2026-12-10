/**
 * Clipboard write plus the "已复制" acknowledgement that follows it.
 *
 * Both the message action bar and the code-block header need the same two
 * seconds of feedback, and the same two-step write (async Clipboard API where
 * the surface allows it, the selection trick otherwise), so it lives here once.
 *
 * @module
 */
import { useCallback, useEffect, useRef, useState } from 'react'

/** How long an acknowledgement stays on screen, in milliseconds. */
const DEFAULT_RESET_MS = 2000

/**
 * Copy one string to the clipboard.
 * @param text - the text to place on the clipboard; empty text is a no-op.
 * @returns whether a copy path actually succeeded.
 */
export async function copyText(text: string): Promise<boolean> {
  if (text === '') return false
  try {
    const clipboard = typeof navigator === 'undefined' ? undefined : navigator.clipboard
    if (clipboard !== undefined && typeof clipboard.writeText === 'function') {
      await clipboard.writeText(text)
      return true
    }
  } catch {
    // A denied or unavailable Clipboard API falls through to the legacy path.
  }
  if (typeof document === 'undefined') return false
  try {
    const area = document.createElement('textarea')
    area.value = text
    area.setAttribute('readonly', 'true')
    area.style.position = 'fixed'
    area.style.top = '-1000px'
    area.style.opacity = '0'
    document.body.appendChild(area)
    area.select()
    const ok = document.execCommand('copy')
    document.body.removeChild(area)
    return ok
  } catch {
    return false
  }
}

/** What a caller needs to paint the acknowledgement on the right control. */
export interface CopyFeedback {
  /** Key of the control that just copied, or null when nothing is acknowledged. */
  readonly copiedKey: string | null
  /** Copy `text` and acknowledge `key` for {@link DEFAULT_RESET_MS}. */
  readonly copy: (key: string, text: string) => void
}

/**
 * Hold the "已复制" state for one key at a time.
 * @param resetMs - how long the acknowledgement stays, in milliseconds.
 * @returns the acknowledged key and the copy trigger.
 */
export function useCopyFeedback(resetMs: number = DEFAULT_RESET_MS): CopyFeedback {
  const [copiedKey, setCopiedKey] = useState<string | null>(null)
  const timer = useRef<number | null>(null)

  useEffect(() => () => {
    if (timer.current !== null) window.clearTimeout(timer.current)
    timer.current = null
  }, [])

  const copy = useCallback(
    (key: string, text: string) => {
      void copyText(text).then((ok) => {
        if (!ok) return
        setCopiedKey(key)
        if (timer.current !== null) window.clearTimeout(timer.current)
        timer.current = window.setTimeout(() => {
          setCopiedKey(null)
          timer.current = null
        }, resetMs)
      })
    },
    [resetMs],
  )

  return { copiedKey, copy }
}
