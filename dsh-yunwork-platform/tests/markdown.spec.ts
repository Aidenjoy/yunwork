/**
 * Decision table for the assistant-message Markdown parser, plus the render-level
 * guarantee that closes the loop: a token tree of `text` nodes is only safe if the
 * view hands those strings to React as children and never assembles markup itself.
 */
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { parseInline, parseMarkdown } from '../src/client/employees/markdown.js'
import { MarkdownView } from '../src/client/employees/MarkdownView.js'

describe('assistant message markdown', () => {
  it('parses headings one to three levels deep and nothing deeper', () => {
    expect(parseMarkdown('# 结论')).toEqual([
      { kind: 'heading', level: 1, inlines: [{ kind: 'text', text: '结论' }] },
    ])
    expect(parseMarkdown('## 背景\n### 细节')).toEqual([
      { kind: 'heading', level: 2, inlines: [{ kind: 'text', text: '背景' }] },
      { kind: 'heading', level: 3, inlines: [{ kind: 'text', text: '细节' }] },
    ])
    expect(parseMarkdown('#### 四级')).toEqual([
      { kind: 'paragraph', inlines: [{ kind: 'text', text: '#### 四级' }] },
    ])
  })

  it('parses bullet and numbered lists, and splits a style change into two lists', () => {
    expect(parseMarkdown('- 一\n- 二')).toEqual([
      {
        kind: 'list',
        ordered: false,
        items: [[{ kind: 'text', text: '一' }], [{ kind: 'text', text: '二' }]],
      },
    ])
    expect(parseMarkdown('1. 甲\n2) 乙')).toEqual([
      {
        kind: 'list',
        ordered: true,
        items: [[{ kind: 'text', text: '甲' }], [{ kind: 'text', text: '乙' }]],
      },
    ])
    expect(parseMarkdown('- 甲\n1. 乙')).toEqual([
      { kind: 'list', ordered: false, items: [[{ kind: 'text', text: '甲' }]] },
      { kind: 'list', ordered: true, items: [[{ kind: 'text', text: '乙' }]] },
    ])
  })

  it('parses bold and inline code without swallowing the text between them', () => {
    expect(parseInline('**加粗** 与 `code`')).toEqual([
      { kind: 'strong', text: '加粗' },
      { kind: 'text', text: ' 与 ' },
      { kind: 'code', text: 'code' },
    ])
    expect(parseInline('没有标记')).toEqual([{ kind: 'text', text: '没有标记' }])
    expect(parseInline('')).toEqual([])
  })

  it('parses a fenced block with its language and keeps its lines verbatim', () => {
    expect(parseMarkdown('```ts\nconst a = 1\n  return a\n```')).toEqual([
      { kind: 'codeBlock', language: 'ts', code: 'const a = 1\n  return a' },
    ])
    expect(parseMarkdown('```\n无语言标签\n```')).toEqual([
      { kind: 'codeBlock', language: '', code: '无语言标签' },
    ])
  })

  it('separates paragraphs on a blank line and ignores whitespace-only input', () => {
    expect(parseMarkdown('第一段\n\n第二段')).toEqual([
      { kind: 'paragraph', inlines: [{ kind: 'text', text: '第一段' }] },
      { kind: 'paragraph', inlines: [{ kind: 'text', text: '第二段' }] },
    ])
    expect(parseMarkdown('')).toEqual([])
    expect(parseMarkdown('\n  \n')).toEqual([])
  })

  it('never turns markup-looking text into anything but a text token', () => {
    const blocks = parseMarkdown('<script>alert(1)</script>')
    expect(blocks).toEqual([
      {
        kind: 'paragraph',
        inlines: [{ kind: 'text', text: '<script>alert(1)</script>' }],
      },
    ])
    expect(parseInline('<img src=x onerror=alert(1)>')).toEqual([
      { kind: 'text', text: '<img src=x onerror=alert(1)>' },
    ])
  })

  it('renders markup-looking input as escaped text in the DOM, in every construct', () => {
    // The parser returns text tokens, but only the view decides whether those
    // strings reach the DOM as children (escaped) or as markup (executed). This
    // asserts the rendered HTML, so a future `dangerouslySetInnerHTML` anywhere in
    // the paragraph, list or code-block branch fails here even if the parser is
    // still clean.
    const payload = '<img src=x onerror=alert(1)>\n\n<script>alert(2)</script>'
    const paragraphHtml = renderToStaticMarkup(React.createElement(MarkdownView, { source: payload }))

    expect(paragraphHtml).not.toContain('<img')
    expect(paragraphHtml).not.toContain('<script')
    // The literal characters still appear — as escaped text, which is the point.
    expect(paragraphHtml).toContain('&lt;img src=x onerror=alert(1)&gt;')
    expect(paragraphHtml).toContain('&lt;script&gt;alert(2)&lt;/script&gt;')

    // Same payload inside a list item: the escape must hold on the inline branch too.
    const listHtml = renderToStaticMarkup(
      React.createElement(MarkdownView, { source: '- <img src=x onerror=alert(3)>' }),
    )
    expect(listHtml).not.toContain('<img')
    expect(listHtml).toContain('&lt;img src=x onerror=alert(3)&gt;')

    // A fenced block is the one place a reader would expect raw text; it must stay
    // text there as well — `<b>` never becomes an element.
    const codeHtml = renderToStaticMarkup(
      React.createElement(MarkdownView, { source: '```html\n<b>hi</b>\n```' }),
    )
    expect(codeHtml).not.toContain('<b>')
    expect(codeHtml).toContain('&lt;b&gt;hi&lt;/b&gt;')
  })
})
