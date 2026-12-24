import { useEffect, useState } from 'react'
import { FileCode2, Image as ImageIcon, X } from 'lucide-react'
import type { ComposerAttachment } from '@shared/types'
import { useLightboxStore } from '@/components/chat/markdown/lightbox-store'
import { loadChatImage } from '@/components/chat/markdown/image-loader'

function AttachmentChip({
  sessionId,
  attachment,
  onRemove
}: {
  sessionId: string
  attachment: ComposerAttachment
  onRemove: () => void
}): React.JSX.Element {
  const openLightbox = useLightboxStore((s) => s.open)
  const [previewUrl, setPreviewUrl] = useState<string | undefined>(attachment.previewDataUrl)

  useEffect(() => {
    if (!attachment.isImage || previewUrl) return
    let cancelled = false
    void loadChatImage(sessionId, attachment.absPath)
      .then((res) => {
        if (!cancelled) setPreviewUrl(res.dataUrl)
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [attachment.absPath, attachment.isImage, previewUrl, sessionId])

  const handlePreview = (): void => {
    if (attachment.isImage && previewUrl) {
      openLightbox({ src: previewUrl, alt: attachment.name, absPath: attachment.absPath })
      return
    }
    void window.api.openFileLink(sessionId, attachment.absPath).catch(() => undefined)
  }

  return (
    <div className="group/chip relative inline-flex max-w-[220px] items-center gap-1.5 rounded-lg border border-border bg-card/85 p-1 pr-2 text-2xs text-foreground shadow-xs">
      <button
        type="button"
        onClick={handlePreview}
        title={attachment.relativePath || attachment.absPath}
        className="flex min-w-0 items-center gap-1.5 text-left"
      >
        {attachment.isImage ? (
          previewUrl ? (
            <img
              src={previewUrl}
              alt={attachment.name}
              className="size-7 shrink-0 rounded object-cover"
            />
          ) : (
            <span className="flex size-7 shrink-0 items-center justify-center rounded bg-muted text-muted-foreground">
              <ImageIcon className="size-3.5" />
            </span>
          )
        ) : (
          <span className="flex size-6 shrink-0 items-center justify-center rounded bg-muted text-muted-foreground">
            <FileCode2 className="size-3.5" />
          </span>
        )}
        <span className="truncate font-mono text-3xs text-foreground/90">
          {attachment.relativePath || attachment.name}
        </span>
      </button>

      <button
        type="button"
        onClick={onRemove}
        title="Remove attachment"
        className="inline-flex size-4 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
      >
        <X className="size-3" />
      </button>
    </div>
  )
}

type AttachmentStripProps = {
  sessionId: string
  attachments: ComposerAttachment[]
  onRemove: (attachmentId: string) => void
}

export function AttachmentStrip({
  sessionId,
  attachments,
  onRemove
}: AttachmentStripProps): React.JSX.Element | null {
  if (attachments.length === 0) return null

  return (
    <div className="flex flex-wrap items-center gap-1.5 px-3 pt-2.5">
      {attachments.map((att) => (
        <AttachmentChip
          key={att.id}
          sessionId={sessionId}
          attachment={att}
          onRemove={() => onRemove(att.id)}
        />
      ))}
    </div>
  )
}
