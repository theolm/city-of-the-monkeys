import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  describeFileLink,
  fetchRemoteImageAsDataUrl,
  isSafeToOpen,
  peekFileLink,
  readLocalImageAsDataUrl,
  resolveLocalPath
} from './local-file-service'

// Minimal 1x1 transparent PNG
const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64'
)

describe('local-file-service', () => {
  let rootDir: string

  beforeEach(() => {
    rootDir = mkdtempSync(join(tmpdir(), 'cotm-media-test-'))
    mkdirSync(join(rootDir, 'src'), { recursive: true })
    writeFileSync(
      join(rootDir, 'src/example.ts'),
      Array.from({ length: 20 }, (_, i) => `const line${i + 1} = ${i + 1}`).join('\n'),
      'utf-8'
    )
    writeFileSync(join(rootDir, 'shot.png'), TINY_PNG)
    writeFileSync(join(rootDir, 'data.bin'), Buffer.from([0x00, 0x01, 0x02, 0x00]))
  })

  afterEach(() => {
    rmSync(rootDir, { recursive: true, force: true })
  })

  it('resolves relative and file:// paths against baseDir', () => {
    const rel = resolveLocalPath('src/example.ts#L5-L8', rootDir)
    expect(rel).toEqual({
      absPath: join(rootDir, 'src/example.ts'),
      lineStart: 5,
      lineEnd: 8
    })
    expect(resolveLocalPath('src/example.ts')).toBeNull()
  })

  it('describes files inside the repo with relativePath', async () => {
    const info = await describeFileLink('src/example.ts#L3', rootDir)
    expect(info?.exists).toBe(true)
    expect(info?.relativePath).toBe('src/example.ts')
    expect(info?.isImage).toBe(false)
    expect(info?.lineStart).toBe(3)
  })

  it('reads local images as data URLs and rejects non-image extensions', async () => {
    const dataUrl = await readLocalImageAsDataUrl(join(rootDir, 'shot.png'))
    expect(dataUrl.startsWith('data:image/png;base64,')).toBe(true)

    await expect(readLocalImageAsDataUrl(join(rootDir, 'src/example.ts'))).rejects.toThrow(
      /Not a supported image type/
    )
  })

  it('fetches remote images and rejects non-image content types', async () => {
    const okFetch = async () => ({
      ok: true,
      status: 200,
      headers: {
        get: (name: string) => (name.toLowerCase() === 'content-type' ? 'image/png' : null)
      },
      arrayBuffer: async () =>
        TINY_PNG.buffer.slice(TINY_PNG.byteOffset, TINY_PNG.byteOffset + TINY_PNG.byteLength)
    })
    const url = await fetchRemoteImageAsDataUrl('https://example.com/a.png', okFetch)
    expect(url.startsWith('data:image/png;base64,')).toBe(true)

    const htmlFetch = async () => ({
      ok: true,
      status: 200,
      headers: {
        get: (name: string) => (name.toLowerCase() === 'content-type' ? 'text/html' : null)
      },
      arrayBuffer: async () => new ArrayBuffer(4)
    })
    await expect(
      fetchRemoteImageAsDataUrl('https://example.com/page', htmlFetch)
    ).rejects.toThrow(/did not return an image/)
  })

  it('peeks text excerpts around requested line ranges, images, directories, binaries, and missing files', async () => {
    const textPeek = await peekFileLink('src/example.ts#L10-L12', rootDir)
    expect(textPeek?.kind).toBe('text')
    expect(textPeek?.lines?.[0].number).toBe(7)
    expect(textPeek?.lines?.some((l) => l.number === 10 && l.text === 'const line10 = 10')).toBe(true)

    const imgPeek = await peekFileLink('shot.png', rootDir)
    expect(imgPeek?.kind).toBe('image')
    expect(imgPeek?.imageDataUrl?.startsWith('data:image/png;base64,')).toBe(true)

    const dirPeek = await peekFileLink('src', rootDir)
    expect(dirPeek?.kind).toBe('directory')
    expect(dirPeek?.entries).toContain('example.ts')

    const binPeek = await peekFileLink('data.bin', rootDir)
    expect(binPeek?.kind).toBe('binary')

    const missingPeek = await peekFileLink('does-not-exist.ts', rootDir)
    expect(missingPeek?.kind).toBe('missing')
  })

  it('guards against executing scripts, apps, or executable binaries on open', () => {
    expect(isSafeToOpen('/tmp/readme.md', false, 0o644)).toBe(true)
    expect(isSafeToOpen('/tmp/folder', true, 0o755)).toBe(true)
    expect(isSafeToOpen('/tmp/Evil.app', true, 0o755)).toBe(false)
    expect(isSafeToOpen('/tmp/install.sh', false, 0o644)).toBe(false)
    expect(isSafeToOpen('/tmp/script', false, 0o755)).toBe(false)
  })
})
