import { describe, expect, it } from 'vitest'
import { splitMarkdownBlocks } from './split-blocks'
import { remarkCallouts } from './remark-callouts'
import { chatUrlTransform } from './url-transform'
import { quoteMarkdown } from './quote'

describe('splitMarkdownBlocks', () => {
  it('splits independent paragraphs while keeping fenced code blocks intact', () => {
    const md = [
      'First paragraph.',
      '',
      '```ts',
      'const a = 1',
      '',
      'const b = 2',
      '```',
      '',
      'Trailing paragraph.'
    ].join('\n')

    expect(splitMarkdownBlocks(md)).toEqual([
      'First paragraph.',
      '```ts\nconst a = 1\n\nconst b = 2\n```',
      'Trailing paragraph.'
    ])
  })

  it('keeps loose lists and indented continuations in a single block', () => {
    const md = ['- item 1', '', '  continuation', '', '- item 2', '', 'After list.'].join('\n')
    expect(splitMarkdownBlocks(md)).toEqual([
      '- item 1\n\n  continuation\n\n- item 2',
      'After list.'
    ])
  })

  it('keeps documents with reference link definitions whole', () => {
    const md = 'See [docs][1].\n\n[1]: https://example.com'
    expect(splitMarkdownBlocks(md)).toEqual([md])
  })
})

describe('remarkCallouts', () => {
  it('annotates GitHub-style alert blockquotes and strips the marker', () => {
    const tree = {
      type: 'root',
      children: [
        {
          type: 'blockquote',
          children: [
            {
              type: 'paragraph',
              children: [{ type: 'text', value: '[!WARNING]\nWatch out!' }]
            }
          ]
        },
        {
          type: 'blockquote',
          children: [
            {
              type: 'paragraph',
              children: [{ type: 'text', value: 'Regular quote' }]
            }
          ]
        }
      ]
    }

    remarkCallouts()(tree)

    expect((tree.children[0] as { data?: { hProperties?: Record<string, unknown> } }).data?.hProperties).toEqual({
      'data-callout': 'warning'
    })
    expect(tree.children[0].children[0].children[0].value).toBe('Watch out!')
    expect((tree.children[1] as { data?: unknown }).data).toBeUndefined()
  })
})

describe('chatUrlTransform', () => {
  it('allows safe schemes, file links, local paths, and data:image for src only', () => {
    expect(chatUrlTransform('https://example.com', 'href')).toBe('https://example.com')
    expect(chatUrlTransform('file:///tmp/a.ts#L5', 'href')).toBe('file:///tmp/a.ts#L5')
    expect(chatUrlTransform('src/app.ts:10', 'href')).toBe('src/app.ts:10')
    expect(chatUrlTransform('data:image/png;base64,AAAA', 'src')).toBe('data:image/png;base64,AAAA')
    expect(chatUrlTransform('data:image/png;base64,AAAA', 'href')).toBe('')
    expect(chatUrlTransform('javascript:alert(1)', 'href')).toBe('')
    expect(chatUrlTransform('data:text/html;base64,PHNjcmlwdD4=', 'src')).toBe('')
  })
})

describe('quoteMarkdown', () => {
  it('prefixes every line with blockquote syntax', () => {
    expect(quoteMarkdown('Line 1\n\nLine 2\n')).toBe('> Line 1\n>\n> Line 2\n\n')
    expect(quoteMarkdown('   ')).toBe('')
  })
})
