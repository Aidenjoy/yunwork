/**
 * The model switcher for the employee composer.
 *
 * A native `<select>` cannot carry the three states this control has to
 * express — reading the list, an empty catalogue, a failed request — nor a
 * search field once the account has more models than a glance can hold. It is
 * therefore a button plus a listbox: the trigger always shows the current
 * model (with the provider group the Host reported), and the panel shows the
 * states, the search field past four entries, and a retry wherever a request
 * failed.
 *
 * Zero dependencies: plain elements, the panel's own CSS classes, and keyboard
 * handling that mirrors the native control (Esc closes, ↑↓ move, Enter picks,
 * a click outside closes).
 *
 * @module
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { EmployeeModelOption } from '../../shared.js'

/** How many models the account may have before the search field appears. */
export const SEARCH_THRESHOLD = 4

/** What the picker knows about the last read of the model list. */
export type ModelPickerStatus = 'loading' | 'ready' | 'error'

/** Props of {@link ModelPicker}. */
export interface ModelPickerProps {
  /** The models the Host reported, in catalogue order. */
  readonly models: readonly EmployeeModelOption[]
  /** Id of the model a send would use right now. */
  readonly value: string
  /** State of the last read of the list. */
  readonly status: ModelPickerStatus
  /** Server sentence to show when `status` is `error`. */
  readonly errorMessage?: string
  /** Whether the trigger refuses interaction (a send is in flight). */
  readonly disabled?: boolean
  /** Called with the id of the picked model. */
  readonly onChange: (modelId: string) => void
  /** Re-read the list; used by the error and empty states. */
  readonly onRetry: () => void
  /** Open the place where models are configured; omitted hides the button. */
  readonly onConfigure?: () => void
}

/** One provider and the models it groups. */
interface ModelGroup {
  readonly provider: string
  readonly models: readonly EmployeeModelOption[]
}

/**
 * Group models by their provider, keeping catalogue order inside each group.
 * @param models - the (already filtered) models.
 * @returns groups in first-seen order.
 */
function groupByProvider(models: readonly EmployeeModelOption[]): readonly ModelGroup[] {
  const buckets = new Map<string, EmployeeModelOption[]>()
  for (const model of models) {
    const provider = model.provider.trim() === '' ? '默认' : model.provider
    const bucket = buckets.get(provider)
    if (bucket === undefined) {
      buckets.set(provider, [model])
      continue
    }
    bucket.push(model)
  }
  return Array.from(buckets.entries()).map(([provider, grouped]) => ({
    provider,
    models: grouped,
  }))
}

/**
 * Render the model switcher.
 * @param props - see {@link ModelPickerProps}.
 */
export function ModelPicker({
  models,
  value,
  status,
  errorMessage,
  disabled = false,
  onChange,
  onRetry,
  onConfigure,
}: ModelPickerProps) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [activeIndex, setActiveIndex] = useState(0)
  const rootRef = useRef<HTMLDivElement | null>(null)
  const searchRef = useRef<HTMLInputElement | null>(null)

  const selected = models.find((model) => model.id === value) ?? models[0]
  const searchable = models.length > SEARCH_THRESHOLD

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase()
    if (needle === '') return models
    return models.filter((model) => {
      const hay = `${model.label} ${model.id} ${model.provider}`.toLowerCase()
      return hay.includes(needle)
    })
  }, [models, query])

  const groups = useMemo(() => groupByProvider(filtered), [filtered])
  const flat = useMemo(() => groups.flatMap((group) => [...group.models]), [groups])

  const close = useCallback(() => {
    setOpen(false)
    setQuery('')
    setActiveIndex(0)
  }, [])

  useEffect(() => {
    if (!open) return
    const onDocumentMouseDown = (event: MouseEvent) => {
      const root = rootRef.current
      if (root !== null && event.target instanceof Node && root.contains(event.target)) return
      close()
    }
    document.addEventListener('mousedown', onDocumentMouseDown)
    return () => document.removeEventListener('mousedown', onDocumentMouseDown)
  }, [open, close])

  useEffect(() => {
    if (!open) return
    if (searchable) {
      searchRef.current?.focus()
      return
    }
    const current = models.findIndex((model) => model.id === value)
    setActiveIndex(current >= 0 ? current : 0)
  }, [open, searchable, models, value])

  const pick = (model: EmployeeModelOption) => {
    onChange(model.id)
    close()
  }

  const onPanelKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      close()
      return
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setActiveIndex((prev) => (flat.length === 0 ? 0 : (prev + 1) % flat.length))
      return
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault()
      setActiveIndex((prev) => (flat.length === 0 ? 0 : (prev - 1 + flat.length) % flat.length))
      return
    }
    if (event.key === 'Enter') {
      const target = flat[activeIndex]
      if (target === undefined) return
      event.preventDefault()
      pick(target)
    }
  }

  const triggerLabel =
    selected !== undefined
      ? selected.label
      : status === 'loading'
        ? '加载模型中…'
        : status === 'error'
          // A failed read is not an empty catalogue: the Host still answers with
          // the account default, so the trigger says what happened, not "none".
          ? '模型列表加载失败'
          : '暂无可用模型'
  const triggerTitle =
    selected !== undefined
      ? `当前模型：${selected.label}（${selected.provider}）。切换后仅对之后发送的任务生效。`
      : status === 'loading'
        ? '正在读取账号可用模型…'
        : status === 'error'
          ? '模型列表读取失败，点击重试'
          : '账号暂无可用模型'

  let flatCursor = -1

  return (
    <div className="emp-model" ref={rootRef}>
      <button
        type="button"
        className="emp-model-trigger"
        title={triggerTitle}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label="选择模型"
        disabled={disabled}
        onClick={() => {
          if (open) {
            close()
            return
          }
          setQuery('')
          setOpen(true)
        }}
      >
        <span className="emp-model-trigger-label">{triggerLabel}</span>
        <span className="emp-model-caret" aria-hidden="true">
          ▾
        </span>
      </button>

      {open && (
        <div
          className="emp-model-panel"
          role="listbox"
          aria-label="可用模型"
          tabIndex={-1}
          onKeyDown={onPanelKeyDown}
        >
          {searchable && (
            <input
              ref={searchRef}
              className="emp-model-search"
              placeholder="搜索模型…"
              aria-label="搜索模型"
              value={query}
              onChange={(event) => {
                setQuery(event.target.value)
                setActiveIndex(0)
              }}
            />
          )}

          {status === 'loading' && (
            <div className="emp-model-hint">正在加载模型列表…</div>
          )}

          {status === 'error' && (
            <div className="emp-model-hint">
              <div>模型列表加载失败{errorMessage ? `：${errorMessage}` : ''}</div>
              <button type="button" className="emp-btn emp-btn-sm" onClick={onRetry}>
                重试
              </button>
            </div>
          )}

          {status === 'ready' && filtered.length === 0 && (
            <div className="emp-model-hint">
              <div>{models.length === 0 ? '暂无可用模型' : '没有匹配的模型'}</div>
              <div className="emp-model-hint-row">
                <button type="button" className="emp-btn emp-btn-sm" onClick={onRetry}>
                  重新同步
                </button>
                {onConfigure !== undefined && (
                  <button type="button" className="emp-btn emp-btn-sm" onClick={onConfigure}>
                    去配置
                  </button>
                )}
              </div>
            </div>
          )}

          {filtered.length > 0 &&
            groups.map((group) => (
              <div key={group.provider} className="emp-model-group">
                {groups.length > 1 && (
                  <div className="emp-model-group-head">{group.provider}</div>
                )}
                {group.models.map((model) => {
                  flatCursor += 1
                  const isActive = flatCursor === activeIndex
                  return (
                    <button
                      key={model.id}
                      type="button"
                      role="option"
                      aria-selected={model.id === selected?.id}
                      className={`emp-model-item ${isActive ? 'is-active' : ''} ${
                        model.id === selected?.id ? 'is-picked' : ''
                      }`}
                      onMouseEnter={() => setActiveIndex(flatCursor)}
                      onClick={() => pick(model)}
                    >
                      <span className="emp-model-item-label">{model.label}</span>
                      {model.id !== model.label && (
                        <span className="emp-model-item-id">{model.id}</span>
                      )}
                    </button>
                  )
                })}
              </div>
            ))}
        </div>
      )}
    </div>
  )
}
