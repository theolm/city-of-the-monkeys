import { useCallback, useRef, useState } from 'react'
import { Paperclip } from 'lucide-react'
import { useAppStore } from '@/store/app-store'
import { attachmentsFromDataTransfer } from './drop-utils'

type ChatDropZoneProps = {
  sessionId: string
  children: React.ReactNode
  className?: string
}

/**
 * Wraps the chat/stage pane so dragging local files or images anywhere onto it
 * displays a subtle drop overlay and attaches them to the active session's draft.
 */
export function ChatDropZone({
  sessionId,
  children,
  className
}: ChatDropZoneProps): React.JSX.Element {
  const addDraftAttachments = useAppStore((s) => s.addDraftAttachments)
  const dragDepthRef = useRef(0)
  const [dragging, setDragging] = useState(false)

  const hasFiles = (e: React.DragEvent): boolean =>
    Array.from(e.dataTransfer.types).includes('Files')

  const handleDragEnter = useCallback((e: React.DragEvent) => {
    if (!hasFiles(e)) return
    e.preventDefault()
    dragDepthRef.current += 1
    setDragging(true)
  }, [])

  const handleDragOver = useCallback((e: React.DragEvent) => {
    if (!hasFiles(e)) return
    e.preventDefault()
    e.dataTransfer.dropEffect = 'copy'
  }, [])

  const handleDragLeave = useCallback((e: React.DragEvent) => {
    if (!hasFiles(e)) return
    e.preventDefault()
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1)
    if (dragDepthRef.current === 0) setDragging(false)
  }, [])

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      if (!hasFiles(e)) return
      e.preventDefault()
      dragDepthRef.current = 0
      setDragging(false)
      void attachmentsFromDataTransfer(sessionId, e.dataTransfer).then((items) => {
        if (items.length > 0) addDraftAttachments(sessionId, items)
      })
    },
    [addDraftAttachments, sessionId]
  )

  return (
    <main
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className={className}
    >
      {children}
      {dragging && (
        <div className="pointer-events-none absolute inset-3 z-50 flex flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-primary bg-background/85 backdrop-blur-xs">
          <div className="flex size-10 items-center justify-center rounded-xl bg-primary-soft text-primary">
            <Paperclip className="size-5" />
          </div>
          <p className="text-xs font-medium text-foreground">
            Drop files or images to attach to this chat
          </p>
        </div>
      )}
    </main>
  )
}
