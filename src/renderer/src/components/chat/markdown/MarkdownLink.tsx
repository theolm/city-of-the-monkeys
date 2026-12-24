import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  ExternalLink,
  FileCode2,
  FileDiff,
  FileWarning,
  Folder,
  FolderOpen,
  Image as ImageIcon,
  Loader2
} from 'lucide-react'
import type { FilePeek } from '@shared/types'
import {
  formatLineRange,
  isExternalHref,
  isImagePath,
  parseFileHref
} from '@shared/file-links'
import { useAppStore } from '@/store/app-store'
import { cn } from '@/lib/cn'
import { useMarkdownEnv } from './markdown-context'
import { useLightboxStore } from './lightbox-store'

const PEEK_OPEN_DELAY_MS = 260
const PEEK_CLOSE_DELAY_MS = 160
const PEEK_CACHE_LIMIT = 80
const PEEK_WIDTH_PX = 360

const peekCache = new Map<string, Promise<FilePeek | null>>()

function loadPeek(sessionId: string | null, href: string): Promise<FilePeek | null> {
  const key = `${sessionId ?? ''}\u0000${href}`
  const existing = peekCache.get(key)
  if (existing) return existing
  const pending = window.api.peekFileLink(sessionId, href)
  peekCache.set(key, pending)
  pending.catch(() => peekCache.delete(key))
  if (peekCache.size > PEEK_CACHE_LIMIT) {
    const oldest = peekCache.keys().next().value
    if (oldest !== undefined) peekCache.delete(oldest)
  }
  return pending
}

function formatBytes(bytes: number | undefined): string {
  if (bytes === undefined) return ''
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

type PopoverPos = {
  left: number
  top: number
  placement: 'above' | 'below'
}

type MarkdownLinkProps = {
  href?: string
  title?: string
  children?: React.ReactNode
}

export function MarkdownLink({ href, title, children }: MarkdownLinkProps): React.JSX.Element {
  const { sessionId } = useMarkdownEnv()
  const openChangesForFile = useAppStore((s) => s.openChangesForFile)
  const openLightbox = useLightboxStore((s) => s.open)

  const linkRef = useRef<HTMLAnchorElement | null>(null)
  const openTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const [popoverOpen, setPopoverOpen] = useState(false)
  const [pos, setPos] = useState<PopoverPos | null>(null)
  const [peek, setPeek] = useState<FilePeek | null | undefined>(undefined)

  const parsed = href && !isExternalHref(href) ? parseFileHref(href) : null

  const clearTimers = useCallback(() => {
    if (openTimerRef.current) {
      clearTimeout(openTimerRef.current)
      openTimerRef.current = null
    }
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current)
      closeTimerRef.current = null
    }
  }, [])

  useEffect(() => clearTimers, [clearTimers])

  const computePosition = useCallback((): PopoverPos | null => {
    const rect = linkRef.current?.getBoundingClientRect()
    if (!rect) return null
    const margin = 10
    const left = Math.max(
      margin,
      Math.min(window.innerWidth - PEEK_WIDTH_PX - margin, rect.left)
    )
    const spaceBelow = window.innerHeight - rect.bottom
    const placement: 'above' | 'below' = spaceBelow < 240 && rect.top > spaceBelow ? 'above' : 'below'
    const top = placement === 'below' ? rect.bottom + 6 : rect.top - 6
    return { left, top, placement }
  }, [])

  const scheduleOpen = useCallback(() => {
    if (!href || !parsed) return
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current)
      closeTimerRef.current = null
    }
    if (popoverOpen) return
    openTimerRef.current = setTimeout(() => {
      openTimerRef.current = null
      const nextPos = computePosition()
      if (!nextPos) return
      setPos(nextPos)
      setPopoverOpen(true)
      void loadPeek(sessionId, href)
        .then((result) => setPeek(result))
        .catch(() => setPeek(null))
    }, PEEK_OPEN_DELAY_MS)
  }, [computePosition, href, parsed, popoverOpen, sessionId])

  const scheduleClose = useCallback(() => {
    if (openTimerRef.current) {
      clearTimeout(openTimerRef.current)
      openTimerRef.current = null
    }
    closeTimerRef.current = setTimeout(() => {
      closeTimerRef.current = null
      setPopoverOpen(false)
    }, PEEK_CLOSE_DELAY_MS)
  }, [])

  if (!href) {
    return <span>{children}</span>
  }

  // Pure in-page anchors or external links
  if (!parsed) {
    const external = isExternalHref(href)
    return (
      <a
        href={href}
        title={title}
        target={external ? '_blank' : undefined}
        rel={external ? 'noreferrer noopener' : undefined}
      >
        {children}
      </a>
    )
  }

  const handleClick = (e: React.MouseEvent<HTMLAnchorElement>): void => {
    e.preventDefault()
    setPopoverOpen(false)
    if (e.altKey) {
      void window.api.revealFileLink(sessionId, href).catch(() => undefined)
      return
    }
    if (peek?.kind === 'image' && peek.imageDataUrl) {
      openLightbox({ src: peek.imageDataUrl, alt: peek.relativePath ?? peek.absPath, absPath: peek.absPath })
      return
    }
    void window.api.openFileLink(sessionId, href).catch(() => undefined)
  }

  const lineRange = formatLineRange(
    peek?.lineStart ?? parsed.lineStart,
    peek?.lineEnd ?? parsed.lineEnd
  )
  const displayPath = peek?.relativePath ?? parsed.path
  const isImg = peek?.isImage ?? isImagePath(parsed.path)

  return (
    <>
      <a
        ref={linkRef}
        href={href}
        title={title ?? `${parsed.path}${lineRange ? `#${lineRange}` : ''} (Click to open, Option+Click to reveal in Finder)`}
        onClick={handleClick}
        onMouseEnter={scheduleOpen}
        onMouseLeave={scheduleClose}
        className="chat-file-link"
      >
        {isImg ? (
          <ImageIcon className="chat-file-link-icon size-3 shrink-0" />
        ) : (
          <FileCode2 className="chat-file-link-icon size-3 shrink-0" />
        )}
        <span>{children}</span>
      </a>

      {popoverOpen &&
        pos &&
        createPortal(
          <div
            role="tooltip"
            onMouseEnter={() => {
              if (closeTimerRef.current) {
                clearTimeout(closeTimerRef.current)
                closeTimerRef.current = null
              }
            }}
            onMouseLeave={scheduleClose}
            style={{
              left: pos.left,
              top: pos.top,
              width: PEEK_WIDTH_PX,
              transform: pos.placement === 'above' ? 'translateY(-100%)' : undefined
            }}
            className="app-no-drag fixed z-[90] overflow-hidden rounded-lg border border-border bg-popover text-popover-foreground shadow-float"
          >
            {/* Header */}
            <div className="flex items-center justify-between gap-2 border-b border-border bg-card/70 px-2.5 py-1.5">
              <div className="flex min-w-0 items-center gap-1.5">
                {peek?.isDirectory ? (
                  <Folder className="size-3.5 shrink-0 text-muted-foreground" />
                ) : isImg ? (
                  <ImageIcon className="size-3.5 shrink-0 text-muted-foreground" />
                ) : (
                  <FileCode2 className="size-3.5 shrink-0 text-muted-foreground" />
                )}
                <span className="truncate font-mono text-3xs font-medium text-foreground" title={peek?.absPath ?? parsed.path}>
                  {displayPath}
                </span>
                {lineRange && (
                  <span className="shrink-0 rounded bg-primary-soft px-1 py-0.25 font-mono text-3xs text-primary">
                    {lineRange}
                  </span>
                )}
              </div>

              <div className="flex shrink-0 items-center gap-0.5">
                {peek?.relativePath && !peek.isDirectory && (
                  <button
                    type="button"
                    title="View in Diff panel"
                    onClick={() => {
                      setPopoverOpen(false)
                      openChangesForFile(peek.relativePath!)
                    }}
                    className="inline-flex size-6 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                  >
                    <FileDiff className="size-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  title="Reveal in Finder"
                  onClick={() => {
                    setPopoverOpen(false)
                    void window.api.revealFileLink(sessionId, href).catch(() => undefined)
                  }}
                  className="inline-flex size-6 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                >
                  <FolderOpen className="size-3.5" />
                </button>
                <button
                  type="button"
                  title="Open file"
                  onClick={() => {
                    setPopoverOpen(false)
                    void window.api.openFileLink(sessionId, href).catch(() => undefined)
                  }}
                  className="inline-flex size-6 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                >
                  <ExternalLink className="size-3.5" />
                </button>
              </div>
            </div>

            {/* Body */}
            <div className="max-h-56 overflow-auto p-2 text-2xs">
              {peek === undefined ? (
                <div className="flex items-center gap-1.5 py-2 text-muted-foreground">
                  <Loader2 className="size-3 animate-spin" />
                  <span>Loading preview…</span>
                </div>
              ) : !peek || peek.kind === 'missing' ? (
                <div className="flex items-center gap-1.5 py-1 text-muted-foreground">
                  <FileWarning className="size-3.5 shrink-0" />
                  <span>File not found on disk</span>
                </div>
              ) : peek.kind === 'image' ? (
                <div className="space-y-1.5">
                  {peek.imageDataUrl ? (
                    <button
                      type="button"
                      onClick={() => {
                        setPopoverOpen(false)
                        openLightbox({
                          src: peek.imageDataUrl!,
                          alt: peek.relativePath ?? peek.absPath,
                          absPath: peek.absPath
                        })
                      }}
                      className="block w-full cursor-zoom-in overflow-hidden rounded border border-border bg-background/60"
                    >
                      <img
                        src={peek.imageDataUrl}
                        alt={displayPath}
                        className="mx-auto max-h-44 max-w-full object-contain"
                      />
                    </button>
                  ) : (
                    <div className="text-muted-foreground">Image preview unavailable</div>
                  )}
                  {peek.size !== undefined && (
                    <div className="text-3xs text-muted-foreground">{formatBytes(peek.size)}</div>
                  )}
                </div>
              ) : peek.kind === 'directory' ? (
                <div className="space-y-0.5 font-mono text-3xs text-muted-foreground">
                  {peek.entries && peek.entries.length > 0 ? (
                    peek.entries.map((entry) => (
                      <div key={entry} className="truncate">
                        {entry}
                      </div>
                    ))
                  ) : (
                    <div>Empty directory</div>
                  )}
                  {peek.truncated && <div className="pt-0.5 opacity-70">…</div>}
                </div>
              ) : peek.kind === 'binary' ? (
                <div className="text-muted-foreground">
                  Binary file {peek.size !== undefined ? `(${formatBytes(peek.size)})` : ''}
                </div>
              ) : (
                <div className="font-mono text-[11px] leading-[16px]">
                  {(peek.lines ?? []).map((line) => {
                    const highlighted =
                      peek.lineStart !== undefined &&
                      line.number >= peek.lineStart &&
                      line.number <= (peek.lineEnd ?? peek.lineStart)
                    return (
                      <div
                        key={line.number}
                        className={cn(
                          'flex gap-2 px-1',
                          highlighted && 'rounded bg-primary-soft text-foreground'
                        )}
                      >
                        <span className="w-7 shrink-0 select-none text-right text-muted-foreground/60">
                          {line.number}
                        </span>
                        <span className="whitespace-pre text-foreground/90">{line.text || ' '}</span>
                      </div>
                    )
                  })}
                  {peek.truncated && (
                    <div className="px-1 pt-1 text-3xs text-muted-foreground">…</div>
                  )}
                </div>
              )}
            </div>
          </div>,
          document.body
        )}
    </>
  )
}
