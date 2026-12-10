/**
 * A deliberately small Markdown parser for assistant messages.
 *
 * Scope is exactly what the employee chat streams today: `#`~`###` headings,
 * bullet and numbered lists, `**bold**`, `` `inline code` `` and ``` fenced
 * code blocks. Anything else stays literal text, so an unknown construct shows
 * up as the characters the model actually wrote instead of vanishing.
 *
 * The parser never builds an HTML string. It returns a token tree that the view
 * renders as React children, so raw model output can never reach the DOM as
 * markup — React escapes every text node it is handed. That is the same
 * guarantee as "escape first, then parse", but held by construction rather than
 * by remembering to call an escape function on every branch. There is no
 * `dangerouslySetInnerHTML` anywhere in this path.
 *
 * The module is pure (no React, no DOM, no imports), so the decision table is
 * testable without a renderer.
 *
 * @module
 */

/** One run inside a block: plain text, bold text, or inline code. */
export type MarkdownInline =
  | { readonly kind: 'text'; readonly text: string }
  | { readonly kind: 'strong'; readonly text: string }
  | { readonly kind: 'code'; readonly text: string }

/** One block of the message body. */
export type MarkdownBlock =
  | {
      readonly kind: 'heading'
      readonly level: 1 | 2 | 3
      readonly inlines: readonly MarkdownInline[]
    }
  | { readonly kind: 'paragraph'; readonly inlines: readonly MarkdownInline[] }
  | {
      readonly kind: 'list'
      readonly ordered: boolean
      readonly items: readonly (readonly MarkdownInline[])[]
    }
  | { readonly kind: 'codeBlock'; readonly language: string; readonly code: string }

/** Inline emphasis or a code span; everything between two matches is text. */
const INLINE_PATTERN = /(`[^`\n]+`|\*\*[^*\n]+\*\*)/g

/** `# Heading` through `### Heading`. */
const HEADING_PATTERN = /^(#{1,3})\s+(.*)$/

/** `- item`, `* item`, `+ item`. */
const UNORDERED_PATTERN = /^[-*+]\s+(.*)$/

/** `1. item` and `1) item`. */
const ORDERED_PATTERN = /^\d+[.)]\s+(.*)$/

/** A fence opener/closer, optionally carrying a language tag. */
const FENCE = '```'

/**
 * Split one line into text, bold and code runs.
 * @param source - the raw line.
 * @returns the runs in source order; an empty line yields no runs.
 */
export function parseInline(source: string): readonly MarkdownInline[] {
  const tokens: MarkdownInline[] = []
  if (source === '') return tokens
  let cursor = 0
  let match: RegExpExecArray | null
  INLINE_PATTERN.lastIndex = 0
  while ((match = INLINE_PATTERN.exec(source)) !== null) {
    const raw = match[0]
    const start = match.index
    if (start > cursor) tokens.push({ kind: 'text', text: source.slice(cursor, start) })
    if (raw.startsWith('`')) {
      tokens.push({ kind: 'code', text: raw.slice(1, -1) })
    } else {
      tokens.push({ kind: 'strong', text: raw.slice(2, -2) })
    }
    cursor = start + raw.length
  }
  if (cursor < source.length) tokens.push({ kind: 'text', text: source.slice(cursor) })
  return tokens
}

/** A list being collected, with the marker style it started with. */
interface OpenList {
  readonly ordered: boolean
  readonly items: string[]
}

/**
 * Parse a whole message body into blocks.
 * @param source - the message text exactly as the Host streamed it.
 * @returns the blocks in source order; blank input yields no blocks.
 */
export function parseMarkdown(source: string): readonly MarkdownBlock[] {
  const blocks: MarkdownBlock[] = []
  const lines = source.replace(/\r\n?/g, '\n').split('\n')
  let paragraph: string[] = []
  let list: OpenList | null = null

  const flushParagraph = (): void => {
    if (paragraph.length === 0) return
    blocks.push({ kind: 'paragraph', inlines: parseInline(paragraph.join(' ').trim()) })
    paragraph = []
  }

  const flushList = (): void => {
    if (list === null) return
    const open = list
    blocks.push({
      kind: 'list',
      ordered: open.ordered,
      items: open.items.map((item) => parseInline(item)),
    })
    list = null
  }

  const flushAll = (): void => {
    flushParagraph()
    flushList()
  }

  let index = 0
  while (index < lines.length) {
    const line = lines[index] ?? ''
    const trimmed = line.trim()

    if (trimmed.startsWith(FENCE)) {
      flushAll()
      const language = trimmed.slice(FENCE.length).trim()
      const body: string[] = []
      index += 1
      while (index < lines.length) {
        const inner = lines[index] ?? ''
        if (inner.trim().startsWith(FENCE)) {
          index += 1
          break
        }
        body.push(inner)
        index += 1
      }
      blocks.push({ kind: 'codeBlock', language, code: body.join('\n') })
      continue
    }

    if (trimmed === '') {
      flushAll()
      index += 1
      continue
    }

    const heading = HEADING_PATTERN.exec(trimmed)
    if (heading !== null) {
      flushAll()
      const marks = (heading[1] ?? '#').length
      blocks.push({
        kind: 'heading',
        level: marks >= 3 ? 3 : marks === 2 ? 2 : 1,
        inlines: parseInline((heading[2] ?? '').trim()),
      })
      index += 1
      continue
    }

    const unordered = UNORDERED_PATTERN.exec(trimmed)
    const ordered = ORDERED_PATTERN.exec(trimmed)
    if (unordered !== null || ordered !== null) {
      flushParagraph()
      const markerIsOrdered = ordered !== null
      if (list !== null && list.ordered !== markerIsOrdered) flushList()
      const open: OpenList = list ?? { ordered: markerIsOrdered, items: [] }
      open.items.push(((unordered ?? ordered)?.[1] ?? '').trim())
      list = open
      index += 1
      continue
    }

    flushList()
    paragraph.push(trimmed)
    index += 1
  }

  flushAll()
  return blocks
}
