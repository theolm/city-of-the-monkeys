import { pathToFileURL } from 'node:url'
import { basename } from 'node:path'
import { readFile, stat } from 'node:fs/promises'
import { getImageMimeType } from '../media/local-file-service'
import { sumUsage } from '../../shared/usage'
import type { HarnessTurnCallbacks } from './types'

// Retain the path in the prompt for binary files and attachments outside inline limits.
export async function loadAttachments(
  paths: string[] = [],
  imagesEnabled = true,
  documentsEnabled = true
) {
  const documents = []
  let textBudget = 64 * 1024
  const images = []
  let remaining = 15 * 1024 * 1024
  for (const path of paths) {
    const mimeType = getImageMimeType(path)
    if (!mimeType && documentsEnabled && textBudget > 0) {
      const info = await stat(path)
      if (!info.isFile() || info.size > textBudget) continue
      const bytes = await readFile(path)
      if (bytes.includes(0)) continue
      const text = bytes.toString('utf8')
      if (text.includes('\uFFFD')) continue
      documents.push({ uri: pathToFileURL(path).href, name: basename(path), text })
      textBudget -= bytes.length
      continue
    }
    if (!imagesEnabled) continue
    if (
      mimeType !== 'image/png' &&
      mimeType !== 'image/jpeg' &&
      mimeType !== 'image/gif' &&
      mimeType !== 'image/webp'
    )
      continue
    const info = await stat(path)
    if (!info.isFile() || info.size > Math.min(remaining, 5 * 1024 * 1024)) continue
    const data = await readFile(path, 'base64')
    remaining -= info.size
    images.push({ mimeType, data } as const)
  }
  return { images, documents }
}

export function reportUsage(
  callbacks: HarnessTurnCallbacks,
  raw?: Record<string, unknown>,
  cost?: unknown
): void {
  const number = (value: unknown) => (typeof value === 'number' ? value : undefined)
  const usage = sumUsage([
    {
      inputTokens: number(raw?.inputTokens ?? raw?.input_tokens),
      outputTokens: number(raw?.outputTokens ?? raw?.output_tokens),
      cachedTokens: number(raw?.cachedInputTokens ?? raw?.cache_read_input_tokens),
      cacheWriteTokens: number(raw?.cacheWriteTokens ?? raw?.cache_creation_input_tokens),
      costUsd: number(cost ?? raw?.costUsd)
    }
  ])
  if (usage) callbacks.onEvent({ type: 'usage', usage })
}
