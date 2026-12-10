/**
 * A folder picker over the Host filesystem.
 *
 * One level at a time: the header jumps home, up one level, refreshes, or
 * navigates to a typed absolute path; the drive chips appear only when the Host
 * reports more than one root (so Windows shows `C:`… while macOS and Linux hide
 * the row entirely); the list shows enterable directories only — the route never
 * returns files, so nothing here filters by `isDirectory`.
 *
 * Every class in the markup is one of the twenty `.emp-fsb-*` rules that already
 * exist in `employees-styles.ts`; this component names them and adds no styling
 * of its own. Two placements are supported by the same markup:
 *
 * - `popover` (default) is anchored by the caller's `.emp-popover-wrap`, so it
 *   opens upward off the trigger that sits in a footer, exactly as `.emp-fsb`
 *   (`bottom: calc(100% + 8px)`) is drawn.
 * - `dialog` puts the same shell inside the existing `.emp-modal-backdrop` and
 *   makes it `position: static`, for the callers whose trigger sits in the
 *   middle of a scrolling form, where an upward popover would be clipped by that
 *   form's own overflow.
 *
 * No blocking browser dialog is used anywhere: creating a folder is an inline field
 * and its refusal (`exists`, `invalid-name`, `create-failed`) is a sentence.
 *
 * @module
 */
import React, { useCallback, useEffect, useId, useRef, useState } from 'react'
import type { FsBrowseEntry, FsBrowseListing } from '../../shared.js'
import { FsBrowseRequestError, browseEmployeeDirectories, createEmployeeDirectory } from './api.js'

/** How many directory rows one level may show; mirrors the Host's own bound. */
const ENTRY_LIMIT = 1000

/** A refusal as the picker shows it: the code decides wording, the message is shown as-is. */
interface BrowseFailure {
  readonly code: string
  readonly message: string
}

/** The one code that needs a sentence of our own on top of the Host's. */
const CREATE_FAILED_HINT = '（请检查该目录的写入权限）'

/**
 * Turn a thrown request failure into what the picker paints.
 *
 * The route's `message` is already a Chinese sentence meant to be shown
 * verbatim, so it is never rewritten; only the two codes that need an action
 * hint get one appended.
 * @param error - whatever the API helper threw.
 * @param fallback - sentence to use when the error carries none.
 * @returns the machine code and the sentence to show.
 */
function describeFailure(error: unknown, fallback = '读取文件夹失败，请重试'): BrowseFailure {
  if (error instanceof FsBrowseRequestError) {
    const message = error.message.trim() === '' ? fallback : error.message.trim()
    return { code: error.code, message }
  }
  const message = error instanceof Error && error.message.trim() !== '' ? error.message.trim() : fallback
  return { code: 'unknown-error', message }
}

/**
 * Whether the typed text can only be meant as a path rather than a name filter.
 * @param value - the search field's current text.
 * @returns true for POSIX absolute, drive-qualified and UNC forms.
 */
function looksAbsolute(value: string): boolean {
  return /^(?:[A-Za-z]:[\\/]|\\\\|\/)/.test(value.trim())
}

/**
 * Whether the typed text looks like a path at all: it carries a separator
 * (`/` or `\`) anywhere, or it starts with a drive letter and colon (`C:`).
 *
 * This is the loose sibling of {@link looksAbsolute}. It still filters the list —
 * a half-typed `C:` is not a location yet — but it is enough to make Enter a
 * jump attempt, because the Host then answers with its own sentence ("必须是绝对
 * 路径：C:"), which is more useful than a key that silently does nothing. The
 * same predicate decides whether the empty state may offer that hint: text
 * without any separator is a name filter, and promising a jump there would be a
 * lie.
 * @param value - the search field's current text.
 * @returns true when the text reads as a path rather than a name fragment.
 */
function looksLikePath(value: string): boolean {
  const trimmed = value.trim()
  if (trimmed === '') return false
  return /[\\/]/.test(trimmed) || /^[A-Za-z]:/.test(trimmed)
}

/** The label a breadcrumb shows: the root crumb is labelled by its bare root. */
function crumbLabel(crumb: { readonly name: string; readonly path: string }, index: number): string {
  if (index > 0) return crumb.name
  const trimmed = crumb.path.replace(/[\\/]+$/, '')
  return trimmed === '' ? '/' : trimmed
}

/** Placement of the picker, see the module note. */
export type DirectoryBrowserVariant = 'popover' | 'dialog'

/** Props of {@link DirectoryBrowser}. */
export interface DirectoryBrowserProps {
  /** Whether the picker is on screen; closed renders nothing at all. */
  readonly open: boolean
  /** Absolute directory to start from; absent means the Host account's home. */
  readonly initialPath?: string
  /** Accessible name of the picker. */
  readonly title?: string
  /** `popover` opens off a `.emp-popover-wrap` ancestor; `dialog` centres itself. */
  readonly variant?: DirectoryBrowserVariant
  /** Called with the chosen absolute directory, right before {@link onClose}. */
  readonly onPick: (path: string) => void
  /** Called when the picker should go away (取消, Esc, click outside). */
  readonly onClose: () => void
}

/**
 * Render the folder picker.
 * @param props - see {@link DirectoryBrowserProps}.
 */
export function DirectoryBrowser({
  open,
  initialPath,
  title = '选择工作目录',
  variant = 'popover',
  onPick,
  onClose,
}: DirectoryBrowserProps) {
  const [listing, setListing] = useState<FsBrowseListing | null>(null)
  const [loading, setLoading] = useState(false)
  const [failure, setFailure] = useState<BrowseFailure | null>(null)
  const [query, setQuery] = useState('')
  const [includeHidden, setIncludeHidden] = useState(false)
  const [activeIndex, setActiveIndex] = useState(-1)
  const [mkdirOpen, setMkdirOpen] = useState(false)
  const [mkdirName, setMkdirName] = useState('')
  const [mkdirFailure, setMkdirFailure] = useState<BrowseFailure | null>(null)
  const [mkdirBusy, setMkdirBusy] = useState(false)

  const listRef = useRef<HTMLDivElement | null>(null)
  const searchRef = useRef<HTMLInputElement | null>(null)
  const mkdirRef = useRef<HTMLInputElement | null>(null)
  const listId = useId()

  /**
   * Read one level. A refusal keeps the previous level on screen, so a typo in
   * the path field never costs the reader their place.
   */
  const load = useCallback(async (target: string | undefined, hidden: boolean) => {
    setLoading(true)
    setFailure(null)
    setMkdirFailure(null)
    try {
      const res = await browseEmployeeDirectories({
        ...(target !== undefined && target.trim() !== '' ? { path: target.trim() } : {}),
        ...(hidden ? { includeHidden: true } : {}),
        limit: ENTRY_LIMIT,
      })
      setListing(res)
      setQuery('')
      setActiveIndex(res.entries.length > 0 ? 0 : -1)
    } catch (error) {
      setFailure(describeFailure(error))
      setQuery('')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    if (!open) return
    setIncludeHidden(false)
    setListing(null)
    setFailure(null)
    setMkdirFailure(null)
    setQuery('')
    setActiveIndex(-1)
    setMkdirOpen(false)
    setMkdirName('')
    void load(initialPath, false)
  }, [open, initialPath, load])

  useEffect(() => {
    if (variant !== 'popover' || !open) return
    const onDocumentMouseDown = (event: MouseEvent) => {
      const target = event.target
      if (!(target instanceof Element)) return
      // The trigger lives in the same anchor, so its own click re-opens rather
      // than racing this handler.
      if (target.closest('.emp-popover-wrap') !== null) return
      onClose()
    }
    document.addEventListener('mousedown', onDocumentMouseDown)
    return () => document.removeEventListener('mousedown', onDocumentMouseDown)
  }, [open, variant, onClose])

  useEffect(() => {
    if (listing === null) return
    listRef.current?.focus()
  }, [listing?.path])

  if (!open) return null

  const currentPath = listing?.path ?? ''
  const entries = listing?.entries ?? []
  const roots = listing?.roots ?? []
  const crumbs = listing?.crumbs ?? []
  const filterNeedle = looksAbsolute(query) ? '' : query.trim().toLowerCase()
  /** The refused path belongs to the field it was typed into. */
  const pathRefused = failure?.code === 'invalid-path' || failure?.code === 'not-a-directory'
  /** Zero rows with path-looking text: Enter is the way out, so say so. */
  const pathHint = looksLikePath(query)
  const visibleEntries =
    filterNeedle === ''
      ? entries
      : entries.filter((entry) => entry.name.toLowerCase().includes(filterNeedle))

  const enter = (entry: FsBrowseEntry) => {
    void load(entry.path, includeHidden)
  }

  const goUp = () => {
    const parent = crumbs.length >= 2 ? crumbs[crumbs.length - 2] : undefined
    if (parent === undefined) return
    void load(parent.path, includeHidden)
  }

  const goHome = () => {
    if (listing === null) return
    void load(listing.home, includeHidden)
  }

  const refresh = () => {
    void load(currentPath === '' ? undefined : currentPath, includeHidden)
  }

  const toggleHidden = () => {
    const next = !includeHidden
    setIncludeHidden(next)
    void load(currentPath === '' ? undefined : currentPath, next)
  }

  const submitSearch = () => {
    const typed = query.trim()
    if (typed === '') return
    if (looksAbsolute(typed) || looksLikePath(typed)) {
      void load(typed, includeHidden)
      return
    }
    // A name fragment that narrowed the list to one row is that row's intent.
    if (visibleEntries.length === 1) {
      const only = visibleEntries[0]
      if (only !== undefined) enter(only)
    }
  }

  const submitMkdir = async () => {
    if (listing === null) return
    const name = mkdirName.trim()
    if (name === '') {
      setMkdirFailure({ code: 'invalid-name', message: '请输入文件夹名称' })
      mkdirRef.current?.focus()
      return
    }
    setMkdirBusy(true)
    setMkdirFailure(null)
    try {
      const created = await createEmployeeDirectory({ path: listing.path, name })
      setMkdirOpen(false)
      setMkdirName('')
      // The route answers the realpath it made, and it is almost always the
      // directory the reader wants to hand back, so land inside it.
      await load(created.trim() === '' ? listing.path : created, includeHidden)
    } catch (error) {
      const described = describeFailure(error, '创建文件夹失败')
      setMkdirFailure({
        code: described.code,
        message: described.code === 'create-failed' ? `${described.message}${CREATE_FAILED_HINT}` : described.message,
      })
      mkdirRef.current?.focus()
    } finally {
      setMkdirBusy(false)
    }
  }

  const onShellKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      // Two stages, and only two: with a filter typed, the first Escape clears it
      // and keeps the picker open; with an empty field it closes. `preventDefault`
      // plus `stopPropagation` are what keep an ancestor's or window-level Escape
      // handler (ConfirmModal listens on `window` in the bubble phase) from also
      // acting on the same key — any future modal-level handler should start with
      // `if (event.defaultPrevented) return`.
      if (query.trim() !== '') {
        setQuery('')
        setActiveIndex(0)
        searchRef.current?.focus()
        return
      }
      onClose()
      return
    }
    const target = event.target
    const editing =
      target instanceof HTMLElement && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')
    if (editing) return
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setActiveIndex((prev) => (visibleEntries.length === 0 ? -1 : (prev + 1) % visibleEntries.length))
      return
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault()
      setActiveIndex((prev) =>
        visibleEntries.length === 0 ? -1 : (prev - 1 + visibleEntries.length) % visibleEntries.length,
      )
      return
    }
    if (event.key === 'Enter') {
      const entry = visibleEntries[activeIndex]
      if (entry === undefined) return
      event.preventDefault()
      enter(entry)
      return
    }
    if (event.key === 'Backspace') {
      event.preventDefault()
      goUp()
    }
  }

  const shownFailure = failure ?? mkdirFailure

  const shell = (
    <div
      className={variant === 'dialog' ? 'emp-fsb emp-fsb-dialog' : 'emp-fsb'}
      role="dialog"
      aria-label={title}
      {...(variant === 'dialog'
        ? {
            // The backdrop centres it; a static box needs no anchor offsets.
            style: { position: 'static' as const, maxHeight: 'calc(86vh - var(--yun-overlay-top, 0px))' },
          }
        : {})}
      onKeyDown={onShellKeyDown}
    >
      <div className="emp-fsb-head">
        <div className="emp-fsb-crumbs">
          {crumbs.map((crumb, index) => (
            <button
              key={crumb.path}
              type="button"
              className={`emp-fsb-crumb ${index === crumbs.length - 1 ? 'is-current' : ''}`}
              title={crumb.path}
              onClick={() => void load(crumb.path, includeHidden)}
            >
              {crumbLabel(crumb, index)}
            </button>
          ))}
        </div>
        <div className="emp-fsb-tools">
          <button
            type="button"
            className="emp-btn emp-btn-sm"
            title="Host 账号的主目录"
            disabled={listing === null || loading}
            onClick={goHome}
          >
            主目录
          </button>
          <button
            type="button"
            className="emp-btn emp-btn-sm"
            title="上一级（Backspace）"
            disabled={crumbs.length < 2 || loading}
            onClick={goUp}
          >
            上一级
          </button>
          <button
            type="button"
            className="emp-btn emp-btn-sm"
            title="重新读取当前文件夹"
            disabled={loading}
            onClick={refresh}
          >
            刷新
          </button>
          <input
            ref={searchRef}
            className={`emp-fsb-search ${pathRefused ? 'is-error' : ''}`}
            type="text"
            aria-label="筛选文件夹，或输入绝对路径后回车跳转"
            aria-invalid={pathRefused ? true : undefined}
            /* Short on purpose: 130px of usable width (see the static box math)
               fits about eight characters, and a clipped tail would hide the one
               hint that says this field also takes a path. The full sentence
               lives in the tooltip, which the label already restates. */
            placeholder="筛选或输入路径"
            title="输入绝对路径后回车跳转"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value)
              setActiveIndex(0)
            }}
            onKeyDown={(event) => {
              if (event.key !== 'Enter') return
              event.preventDefault()
              submitSearch()
            }}
          />
        </div>
        {roots.length > 1 && (
          <div className="emp-fsb-hosts">
            {roots.map((root) => (
              <button
                key={root.path}
                type="button"
                className="emp-fsb-host"
                title={root.path}
                onClick={() => void load(root.path, includeHidden)}
              >
                {root.name}
              </button>
            ))}
          </div>
        )}
      </div>

      {shownFailure !== null && (
        <div className="emp-fsb-error" role="alert">
          {shownFailure.message}
          <button
            type="button"
            className="emp-btn emp-btn-sm"
            onClick={() => (mkdirFailure !== null ? void submitMkdir() : refresh())}
          >
            重试
          </button>
        </div>
      )}

      <div
        ref={listRef}
        className="emp-fsb-list"
        role="listbox"
        aria-label="文件夹列表"
        id={listId}
        tabIndex={0}
        aria-activedescendant={
          activeIndex >= 0 && visibleEntries[activeIndex] !== undefined
            ? `${listId}-row-${activeIndex}`
            : undefined
        }
      >
        {loading && (
          <div className="emp-fsb-loading">正在读取文件夹…</div>
        )}

        {!loading && visibleEntries.length === 0 && (
          <div className="emp-fsb-empty">
            {filterNeedle === ''
              ? includeHidden
                ? '该文件夹下没有可进入的子文件夹'
                : '该文件夹下没有可进入的子文件夹（隐藏目录已折叠）'
              : `没有匹配「${query.trim()}」的文件夹`}
            {/* A half-typed path (`C:`, `/ho`) matches no name, so the honest
                next step is to say Enter will try it as a location. */}
            {pathHint && <div>按回车尝试跳转到该路径</div>}
          </div>
        )}

        {visibleEntries.map((entry, index) => (
          <button
            key={entry.path}
            id={`${listId}-row-${index}`}
            type="button"
            role="option"
            aria-selected={index === activeIndex}
            // The list container owns the keyboard; a row that could also take
            // focus would fire its own Enter on top of the container's.
            tabIndex={-1}
            className={`emp-fsb-row ${index === activeIndex ? 'is-active' : ''}`}
            title={entry.path}
            onMouseEnter={() => setActiveIndex(index)}
            onClick={() => setActiveIndex(index)}
            onDoubleClick={() => enter(entry)}
          >
            <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
              <path d="M1.5 4.2c0-.6.5-1.1 1.1-1.1h3l1.3 1.6h6.4c.6 0 1.1.5 1.1 1.1v6.1c0 .6-.5 1.1-1.1 1.1H2.6c-.6 0-1.1-.5-1.1-1.1z" />
            </svg>
            <span className="emp-fsb-row-name">{entry.name}</span>
            {entry.isSymlink && <span className="emp-fsb-row-tag">链接</span>}
          </button>
        ))}
      </div>

      {listing?.truncated === true && (
        <div className="emp-fsb-truncated">仅显示前 {ENTRY_LIMIT} 个文件夹</div>
      )}

      {mkdirOpen && (
        <div className={`emp-fsb-mkdir ${mkdirFailure !== null ? 'is-error' : ''}`}>
          <input
            ref={mkdirRef}
            autoFocus
            aria-label="新文件夹名称"
            placeholder="新文件夹名称，回车创建"
            value={mkdirName}
            disabled={mkdirBusy}
            onChange={(event) => {
              setMkdirName(event.target.value)
              setMkdirFailure(null)
            }}
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                event.preventDefault()
                event.stopPropagation()
                setMkdirOpen(false)
                setMkdirName('')
                setMkdirFailure(null)
                return
              }
              if (event.key !== 'Enter') return
              event.preventDefault()
              void submitMkdir()
            }}
          />
          <button
            type="button"
            className="emp-btn emp-btn-sm emp-btn-primary"
            disabled={mkdirBusy}
            onClick={() => void submitMkdir()}
          >
            {mkdirBusy ? '创建中' : '创建'}
          </button>
          <button
            type="button"
            className="emp-btn emp-btn-sm"
            disabled={mkdirBusy}
            onClick={() => {
              setMkdirOpen(false)
              setMkdirName('')
              setMkdirFailure(null)
            }}
          >
            取消
          </button>
        </div>
      )}

      <div className="emp-fsb-foot">
        <button
          type="button"
          role="switch"
          aria-checked={includeHidden}
          aria-label="显示隐藏目录"
          className={`emp-switch ${includeHidden ? 'on' : ''}`}
          onClick={toggleHidden}
        >
          <span className="emp-switch-dot" />
        </button>
        <button
          type="button"
          className="emp-btn emp-btn-sm"
          title="在当前文件夹里新建子文件夹"
          disabled={listing === null || mkdirOpen}
          onClick={() => {
            setMkdirName('')
            setMkdirFailure(null)
            setMkdirOpen(true)
          }}
        >
          新建
        </button>
        <div className="emp-fsb-path" title={currentPath}>
          {currentPath === '' ? '未选择目录' : currentPath}
        </div>
        <div className="emp-fsb-actions">
          <button type="button" className="emp-btn emp-btn-sm" onClick={onClose}>
            取消
          </button>
          <button
            type="button"
            className="emp-btn emp-btn-sm emp-btn-primary"
            title={currentPath}
            disabled={currentPath === ''}
            onClick={() => {
              if (currentPath === '') return
              onPick(currentPath)
              onClose()
            }}
          >
            选择当前文件夹
          </button>
        </div>
      </div>
    </div>
  )

  if (variant === 'dialog') {
    return (
      <div
        className="emp-modal-backdrop"
        role="presentation"
        onMouseDown={(event) => {
          if (event.target === event.currentTarget) onClose()
        }}
      >
        {shell}
      </div>
    )
  }
  return shell
}
