import { useEffect, useState } from 'react'
import { ImageOff, Loader2 } from 'lucide-react'
import { useMarkdownEnv } from './markdown-context'
import { useLightboxStore } from './lightbox-store'
import { errorMessage, loadChatImage } from './image-loader'

type MarkdownImageProps = {
  src?: string
  alt?: string
  title?: string
}

type ImageState =
  | { status: 'loading' }
  | { status: 'ready'; dataUrl: string; absPath?: string }
  | { status: 'error'; message: string }

/** Inline Markdown image (local path, `file://`, remote URL, or data URL) with lightbox. */
export function MarkdownImage({ src, alt, title }: MarkdownImageProps): React.JSX.Element {
  const { sessionId } = useMarkdownEnv()
  const openLightbox = useLightboxStore((s) => s.open)
  const [state, setState] = useState<ImageState>({ status: 'loading' })

  useEffect(() => {
    if (!src) {
      setState({ status: 'error', message: 'Missing image source' })
      return
    }
    let cancelled = false
    setState({ status: 'loading' })
    loadChatImage(sessionId, src)
      .then((img) => {
        if (!cancelled) setState({ status: 'ready', dataUrl: img.dataUrl, absPath: img.absPath })
      })
      .catch((err: unknown) => {
        if (!cancelled) setState({ status: 'error', message: errorMessage(err) })
      })
    return () => {
      cancelled = true
    }
  }, [sessionId, src])

  if (state.status === 'loading') {
    return (
      <span className="chat-image-placeholder">
        <Loader2 className="size-3.5 animate-spin" />
        <span className="truncate">{alt || 'Loading image…'}</span>
      </span>
    )
  }

  if (state.status === 'error') {
    return (
      <span className="chat-image-placeholder" title={`${src ?? ''}\n${state.message}`}>
        <ImageOff className="size-3.5 shrink-0" />
        <span className="truncate">
          {alt ? `${alt} — ` : ''}
          {state.message}
        </span>
      </span>
    )
  }

  return (
    <button
      type="button"
      className="chat-image-button"
      title={title || alt || 'Open image'}
      onClick={() => openLightbox({ src: state.dataUrl, alt, absPath: state.absPath })}
    >
      <img src={state.dataUrl} alt={alt ?? ''} className="chat-image" draggable={false} />
    </button>
  )
}
