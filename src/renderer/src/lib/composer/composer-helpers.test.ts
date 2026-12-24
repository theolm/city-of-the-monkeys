import { describe, expect, it } from 'vitest'
import {
  buildPromptWithAttachments,
  extractFileMentions,
  findActiveMention,
  fuzzyMatchFiles,
  insertMention
} from './composer-helpers'

describe('composer-helpers', () => {
  it('detects active @file mentions at the cursor and ignores email addresses', () => {
    expect(findActiveMention('Check @src/app', 14)).toEqual({
      start: 6,
      end: 14,
      query: 'src/app'
    })
    expect(findActiveMention('@', 1)).toEqual({ start: 0, end: 1, query: '' })
    expect(findActiveMention('email user@example.com', 22)).toBeNull()
    expect(findActiveMention('Check @foo bar', 14)).toBeNull()
  })

  it('inserts a mention and advances cursor past the trailing space', () => {
    const res = insertMention('Review @comp please', { start: 7, end: 12 }, 'src/ChatComposer.tsx')
    expect(res.text).toBe('Review @src/ChatComposer.tsx please')
    expect(res.cursor).toBe('Review @src/ChatComposer.tsx'.length)

    const atEnd = insertMention('Review @comp', { start: 7, end: 12 }, 'src/ChatComposer.tsx')
    expect(atEnd.text).toBe('Review @src/ChatComposer.tsx ')
    expect(atEnd.cursor).toBe(atEnd.text.length)
  })

  it('extracts deduplicated file mentions from draft text', () => {
    expect(
      extractFileMentions('Compare @src/a.ts with @src/b.ts and @src/a.ts (not user@test.com)')
    ).toEqual(['src/a.ts', 'src/b.ts'])
  })

  it('ranks fuzzy file matches prioritizing basename matches', () => {
    const files = [
      'src/renderer/src/components/chat/ChatComposer.tsx',
      'src/renderer/src/components/chat/ChatView.tsx',
      'src/main/ipc-handlers.ts',
      'README.md'
    ]
    const matches = fuzzyMatchFiles(files, 'chco')
    expect(matches[0]).toBe('src/renderer/src/components/chat/ChatComposer.tsx')
    expect(fuzzyMatchFiles(files, 'readme')[0]).toBe('README.md')
  })

  it('formats prompts with image and file attachments cleanly', () => {
    const prompt = buildPromptWithAttachments('Please inspect this bug', [
      {
        id: '1',
        name: 'shot.png',
        absPath: '/tmp/shot.png',
        isImage: true
      },
      {
        id: '2',
        name: 'index.ts',
        absPath: '/repo/src/index.ts',
        relativePath: 'src/index.ts',
        isImage: false
      }
    ])

    expect(prompt).toContain('Please inspect this bug')
    expect(prompt).toContain('- [Image] /tmp/shot.png')
    expect(prompt).toContain('- [File] src/index.ts (/repo/src/index.ts)')
  })
})
