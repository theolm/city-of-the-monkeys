import { describe, expect, it } from 'vitest'
import {
  formatLineRange,
  hasUrlScheme,
  isExternalHref,
  isImagePath,
  parseFileHref
} from './file-links'

describe('file-links', () => {
  it('parses file:// URLs with line ranges and percent encoding', () => {
    expect(parseFileHref('file:///Users/dev/my%20app/src/index.ts#L10-L25')).toEqual({
      path: '/Users/dev/my app/src/index.ts',
      lineStart: 10,
      lineEnd: 25
    })
    expect(parseFileHref('file://localhost/tmp/test.ts#L4')).toEqual({
      path: '/tmp/test.ts',
      lineStart: 4
    })
  })

  it('parses repository-relative and absolute paths with :line suffixes', () => {
    expect(parseFileHref('src/main/index.ts#L12-20')).toEqual({
      path: 'src/main/index.ts',
      lineStart: 12,
      lineEnd: 20
    })
    expect(parseFileHref('README.md:42')).toEqual({
      path: 'README.md',
      lineStart: 42
    })
    expect(parseFileHref('src/app.ts:15-30')).toEqual({
      path: 'src/app.ts',
      lineStart: 15,
      lineEnd: 30
    })
    expect(parseFileHref('~/notes/todo.md')).toEqual({
      path: '~/notes/todo.md'
    })
  })

  it('ignores remote URLs, javascript URLs, and pure hash anchors', () => {
    expect(parseFileHref('https://example.com/foo.ts#L10')).toBeNull()
    expect(parseFileHref('http://localhost:3000')).toBeNull()
    expect(parseFileHref('mailto:test@example.com')).toBeNull()
    expect(parseFileHref('javascript:alert(1)')).toBeNull()
    expect(parseFileHref('#heading-1')).toBeNull()
    expect(parseFileHref('')).toBeNull()
  })

  it('distinguishes URL schemes from filename:line patterns', () => {
    expect(hasUrlScheme('https://example.com')).toBe(true)
    expect(hasUrlScheme('file:///tmp/a.ts')).toBe(true)
    expect(hasUrlScheme('index.ts:14')).toBe(false)
    expect(isExternalHref('https://example.com')).toBe(true)
    expect(isExternalHref('mailto:a@b.com')).toBe(true)
    expect(isExternalHref('file:///tmp/a.ts')).toBe(false)
  })

  it('detects image paths and formats line ranges', () => {
    expect(isImagePath('/tmp/screenshot.PNG')).toBe(true)
    expect(isImagePath('assets/diagram.svg')).toBe(true)
    expect(isImagePath('src/index.ts')).toBe(false)
    expect(formatLineRange(10, 20)).toBe('L10-L20')
    expect(formatLineRange(10, 10)).toBe('L10')
    expect(formatLineRange(undefined)).toBe('')
  })
})
