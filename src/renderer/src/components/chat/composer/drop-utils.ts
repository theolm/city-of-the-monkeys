import type { ComposerAttachment } from '@shared/types'

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : ''
      const comma = result.indexOf(',')
      resolve(comma >= 0 ? result.slice(comma + 1) : result)
    }
    reader.onerror = () => reject(reader.error ?? new Error('Failed to read clipboard image'))
    reader.readAsDataURL(file)
  })
}

/**
 * Extracts dropped local files or pasted images from a `DataTransfer` and converts them
 * into `ComposerAttachment` objects via the main process.
 */
export async function attachmentsFromDataTransfer(
  sessionId: string | null,
  dataTransfer: DataTransfer
): Promise<ComposerAttachment[]> {
  const results: ComposerAttachment[] = []
  const files = Array.from(dataTransfer.files)

  for (const file of files) {
    let localPath = ''
    try {
      localPath = window.api.getPathForFile(file)
    } catch {
      localPath = ''
    }

    if (localPath) {
      const inspected = await window.api
        .inspectComposerAttachment(sessionId, localPath)
        .catch(() => null)
      if (inspected) {
        results.push(inspected)
        continue
      }
    }

    // Clipboard screenshots / in-memory images have no local path yet
    if (file.type.startsWith('image/')) {
      const base64 = await fileToBase64(file)
      if (base64) {
        const saved = await window.api.saveClipboardImage(sessionId, base64, file.type)
        results.push(saved)
      }
    }
  }

  return results
}
