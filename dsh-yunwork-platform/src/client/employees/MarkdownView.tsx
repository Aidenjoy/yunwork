/**
 * Renders one assistant message body as formatted text.
 *
 * Every node here is a React element built from the token tree that
 * `markdown.ts` returns; no HTML string is ever assembled and
 * `dangerouslySetInnerHTML` is not used, so model output cannot become markup.
 * Code blocks get a language label and their own copy control, because a
 * command that has to be re-selected by hand is the one thing readers of a
 * chat transcript do constantly.
 *
 * @module
 */
import React, { useMemo } from 'react'
import { parseMarkdown, type MarkdownBlock, type MarkdownInline } from './markdown.js'
import { useCopyFeedback } from './useCopyFeedback.js'

/**
 * Render inline runs. Text runs fall through to React, which escapes them.
 * @param inlines - runs parsed from one block.
 * @returns renderable nodes.
 */
function renderInline(inlines: readonly MarkdownInline[]): React.ReactNode[] {
  return inlines.map((token, index) => {
    if (token.kind === 'strong') {
      return (
        <strong key={index} className="emp-md-strong">
          {token.text}
        </strong>
      )
    }
    if (token.kind === 'code') {
      return (
        <code key={index} className="emp-md-inline-code">
          {token.text}
        </code>
      )
    }
    return <React.Fragment key={index}>{token.text}</React.Fragment>
  })
}

/** Props of {@link MarkdownView}. */
export interface MarkdownViewProps {
  /** The message body as the Host stored it. */
  readonly source: string
}

/**
 * Render a message body as light Markdown.
 * @param props - see {@link MarkdownViewProps}.
 */
export function MarkdownView({ source }: MarkdownViewProps) {
  const blocks = useMemo(() => parseMarkdown(source), [source])
  const { copiedKey, copy } = useCopyFeedback()

  if (blocks.length === 0) return null

  return (
    <div className="emp-md">
      {blocks.map((block: MarkdownBlock, index: number) => {
        if (block.kind === 'heading') {
          const Tag = (`h${Math.min(block.level + 2, 5)}`) as 'h3' | 'h4' | 'h5'
          return (
            <Tag key={index} className={`emp-md-heading emp-md-h${block.level}`}>
              {renderInline(block.inlines)}
            </Tag>
          )
        }
        if (block.kind === 'list') {
          const items = block.items.map((item, itemIndex) => (
            <li key={itemIndex} className="emp-md-li">
              {renderInline(item)}
            </li>
          ))
          return block.ordered ? (
            <ol key={index} className="emp-md-list">
              {items}
            </ol>
          ) : (
            <ul key={index} className="emp-md-list">
              {items}
            </ul>
          )
        }
        if (block.kind === 'codeBlock') {
          const copyKey = `code-${index}`
          return (
            <div key={index} className="emp-md-code-block">
              <div className="emp-md-code-head">
                <span className="emp-md-code-lang">{block.language === '' ? '代码' : block.language}</span>
                <button
                  type="button"
                  className="emp-md-code-copy"
                  onClick={() => copy(copyKey, block.code)}
                >
                  {copiedKey === copyKey ? '已复制' : '复制'}
                </button>
              </div>
              <pre className="emp-md-pre">
                <code>{block.code}</code>
              </pre>
            </div>
          )
        }
        return (
          <p key={index} className="emp-md-p">
            {renderInline(block.inlines)}
          </p>
        )
      })}
    </div>
  )
}
