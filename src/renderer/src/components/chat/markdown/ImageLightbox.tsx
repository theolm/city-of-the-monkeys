import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Check, Copy, FolderOpen, Minus, Plus, ScanSearch, X } from 'lucide-react'
import { cn } from '@/lib/cn'
import { useLightboxStore } from './lightbox-store'
import { errorMessage, rasterizeToPng } from './image-loader'

const MIN_ZOOM = 0.1
const MAX_ZOOM = 8
const ZOOM_STEP = 1.25

function clampZoom(value: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, value))
}

/** Fullscreen image viewer with zoom, pan, copy image, and reveal in Finder. */
export function ImageLightbox(): React.JSX.Element | null {
  const image = useLightboxStore((s) => s.image)
  const close = useLightboxStore((s) => s.close)
  const [zoom, setZoom] = useState(1)
  const [offset, setOffset] = useState({ x: 0, y: 0 })
  const [notice, setNotice] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null)
  const dragRef = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null)
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const reset = useCallback(() => {
    setZoom(1)
    setOffset({ x: 0, y: 0 })
  }, [])

  useEffect(() => {
    reset()
    setNotice(null)
  }, [image, reset])

  const flash = (kind: 'ok' | 'error', text: string): void => {
    setNotice({ kind, text })
    if (noticeTimer.current) clearTimeout(noticeTimer.current)
    noticeTimer.current = setTimeout(() => setNotice(null), 1800)
  }

  useEffect(() => {
    if (!image) return
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') close()
      else if (e.key === '+' || e.key === '=') setZoom((z) => clampZoom(z * ZOOM_STEP))
      else if (e.key === '-') setZoom((z) => clampZoom(z / ZOOM_STEP))
      else if (e.key === '0') reset()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [image, close, reset])

  if (!image) return null

  const handleWheel = (e: React.WheelEvent): void => {
    const factor = Math.exp(-e.deltaY * 0.0022)
    setZoom((z) => clampZoom(z * factor))
  }

  const handlePointerDown = (e: React.PointerEvent): void => {
    if (e.button !== 0) return
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
    dragRef.current = { x: e.clientX, y: e.clientY, ox: offset.x, oy: offset.y }
  }

  const handlePointerMove = (e: React.PointerEvent): void => {
    const drag = dragRef.current
    if (!drag) return
    setOffset({ x: drag.ox + e.clientX - drag.x, y: drag.oy + e.clientY - drag.y })
  }

  const handlePointerUp = (): void => {
    dragRef.current = null
  }

  const copyImage = async (): Promise<void> => {
    try {
      const png = await rasterizeToPng(image.src)
      await window.api.copyImageToClipboard(png)
      flash('ok', 'Image copied')
    } catch (err) {
      flash('error', errorMessage(err))
    }
  }

  const reveal = async (): Promise<void> => {
    if (!image.absPath) return
    try {
      await window.api.revealFileLink(null, image.absPath)
    } catch (err) {
      flash('error', errorMessage(err))
    }
  }

  const toolbarButton =
    'inline-flex size-8 items-center justify-center rounded-lg text-white/80 transition-colors hover:bg-white/12 hover:text-white'

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={image.alt || 'Image preview'}
      className="app-no-drag fixed inset-0 z-[100] flex flex-col bg-black/82 backdrop-blur-sm"
    >
      <div className="flex h-12 shrink-0 items-center justify-between gap-3 px-4 text-white">
        <div className="min-w-0 truncate text-xs text-white/75">
          {image.alt || image.absPath?.split('/').pop() || 'Image'}
        </div>
        <div className="flex items-center gap-0.5">
          <button type="button" title="Zoom out (-)" className={toolbarButton} onClick={() => setZoom((z) => clampZoom(z / ZOOM_STEP))}>
            <Minus className="size-4" />
          </button>
          <button
            type="button"
            title="Reset zoom (0)"
            className="min-w-14 rounded-lg px-2 py-1 font-mono text-2xs text-white/80 transition-colors hover:bg-white/12 hover:text-white"
            onClick={reset}
          >
            {Math.round(zoom * 100)}%
          </button>
          <button type="button" title="Zoom in (+)" className={toolbarButton} onClick={() => setZoom((z) => clampZoom(z * ZOOM_STEP))}>
            <Plus className="size-4" />
          </button>
          <button type="button" title="Fit to screen" className={toolbarButton} onClick={reset}>
            <ScanSearch className="size-4" />
          </button>
          <span className="mx-1.5 h-5 w-px bg-white/15" />
          <button type="button" title="Copy image" className={toolbarButton} onClick={() => void copyImage()}>
            {notice?.kind === 'ok' ? <Check className="size-4 text-emerald-300" /> : <Copy className="size-4" />}
          </button>
          {image.absPath && (
            <button type="button" title="Reveal in Finder" className={toolbarButton} onClick={() => void reveal()}>
              <FolderOpen className="size-4" />
            </button>
          )}
          <span className="mx-1.5 h-5 w-px bg-white/15" />
          <button type="button" title="Close (Esc)" className={toolbarButton} onClick={close}>
            <X className="size-4" />
          </button>
        </div>
      </div>

      <div
        className={cn(
          'relative flex min-h-0 flex-1 touch-none items-center justify-center overflow-hidden select-none',
          dragRef.current ? 'cursor-grabbing' : 'cursor-grab'
        )}
        onWheel={handleWheel}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onDoubleClick={() => (zoom === 1 ? setZoom(2) : reset())}
        onClick={(e) => {
          if (e.target === e.currentTarget && zoom === 1 && offset.x === 0 && offset.y === 0) close()
        }}
      >
        <img
          src={image.src}
          alt={image.alt ?? ''}
          draggable={false}
          className="max-h-[calc(100vh-7rem)] max-w-[calc(100vw-4rem)] rounded-md object-contain shadow-float"
          style={{
            transform: `translate(${offset.x}px, ${offset.y}px) scale(${zoom})`,
            transition: dragRef.current ? 'none' : 'transform 120ms var(--ease-out)',
            background: image.src.startsWith('data:image/svg') ? 'var(--background)' : undefined
          }}
        />
      </div>

      {notice && (
        <div className="pointer-events-none absolute bottom-6 left-1/2 -translate-x-1/2">
          <div
            className={cn(
              'rounded-full px-3 py-1.5 text-2xs font-medium shadow-float',
              notice.kind === 'ok' ? 'bg-white/90 text-black' : 'bg-destructive text-destructive-foreground'
            )}
          >
            {notice.text}
          </div>
        </div>
      )}
    </div>,
    document.body
  )
}
