import { memo, useEffect, useState } from 'react'
import { Code2, Loader2, Maximize2, Network } from 'lucide-react'
import { useAppStore } from '@/store/app-store'
import { cn } from '@/lib/cn'
import { CopyButton } from './CopyButton'
import { useBlockLive } from './markdown-context'
import { useLightboxStore } from './lightbox-store'

type MermaidApi = (typeof import('mermaid'))['default']

let mermaidPromise: Promise<MermaidApi> | null = null
let renderCounter = 0

function loadMermaid(): Promise<MermaidApi> {
  if (!mermaidPromise) {
    mermaidPromise = import('mermaid').then((mod) => mod.default)
  }
  return mermaidPromise
}

function readCssVar(name: string, fallback: string): string {
  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim()
  return value || fallback
}

/** Derives Mermaid theme variables from the active color scheme so diagrams match the app. */
function buildMermaidConfig(dark: boolean): Record<string, unknown> {
  const background = readCssVar('--background', dark ? '#15161d' : '#fafafc')
  const foreground = readCssVar('--foreground', dark ? '#e8e9f2' : '#1f2230')
  const card = readCssVar('--card', dark ? '#1c1d26' : '#f3f4f8')
  const float = readCssVar('--float', dark ? '#242633' : '#ffffff')
  const border = readCssVar('--border', dark ? '#2c2e3d' : '#e2e4ee')
  const primary = readCssVar('--primary', dark ? '#818cf8' : '#4f46e5')
  const muted = readCssVar('--muted-foreground', dark ? '#9699b0' : '#62667a')
  const fontFamily = readCssVar('--font-sans', 'system-ui, sans-serif')

  return {
    theme: 'base',
    darkMode: dark,
    securityLevel: 'strict',
    fontFamily,
    themeVariables: {
      darkMode: dark,
      fontFamily,
      background,
      mainBkg: card,
      primaryColor: card,
      primaryTextColor: foreground,
      primaryBorderColor: primary,
      secondaryColor: float,
      secondaryTextColor: foreground,
      secondaryBorderColor: border,
      tertiaryColor: background,
      tertiaryTextColor: foreground,
      tertiaryBorderColor: border,
      lineColor: muted,
      textColor: foreground,
      noteBkgColor: float,
      noteTextColor: foreground,
      noteBorderColor: border,
      actorBkg: card,
      actorBorder: primary,
      actorTextColor: foreground,
      signalColor: foreground,
      signalTextColor: foreground,
      labelBackground: background,
      edgeLabelBackground: background,
      clusterBkg: float,
      clusterBorder: border
    }
  }
}

function svgToDataUrl(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
}

type MermaidBlockProps = {
  code: string
}

/** Renders ```mermaid fences as SVG diagrams with a toggle to view the raw source. */
export const MermaidBlock = memo(function MermaidBlock({ code }: MermaidBlockProps): React.JSX.Element {
  const live = useBlockLive()
  const theme = useAppStore((s) => s.theme)
  const colorScheme = useAppStore((s) => s.colorScheme)
  const openLightbox = useLightboxStore((s) => s.open)
  const [view, setView] = useState<'diagram' | 'source'>('diagram')
  const [svg, setSvg] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [rendering, setRendering] = useState(false)

  useEffect(() => {
    // Wait until the fence is complete; half-streamed diagrams almost never parse.
    if (live) return
    let cancelled = false
    setRendering(true)
    setError(null)
    void loadMermaid()
      .then((mermaid) =>
        mermaid.render(`cotm-mermaid-${++renderCounter}`, code, {
          config: buildMermaidConfig(theme === 'dark')
        })
      )
      .then((result) => {
        if (!cancelled) setSvg(result.svg)
      })
      .catch((err: unknown) => {
        if (cancelled) return
        setSvg(null)
        setError(err instanceof Error ? err.message : String(err))
      })
      .finally(() => {
        if (!cancelled) setRendering(false)
      })
    return () => {
      cancelled = true
    }
  }, [code, live, theme, colorScheme])

  const showSource = view === 'source' || live || (!svg && !rendering)

  return (
    <div className="chat-code-block">
      <div className="chat-code-header">
        <span className="chat-code-lang inline-flex items-center gap-1.5">
          <Network className="size-3" />
          Mermaid
        </span>
        <div className="flex items-center gap-0.5">
          {!live && (
            <div className="mr-1 inline-flex rounded-md border border-border p-0.5">
              <button
                type="button"
                onClick={() => setView('diagram')}
                className={cn(
                  'inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-3xs font-medium transition-colors',
                  view === 'diagram'
                    ? 'bg-accent text-chat-foreground-strong'
                    : 'text-chat-foreground-faint hover:text-chat-foreground'
                )}
              >
                <Network className="size-3" />
                Diagram
              </button>
              <button
                type="button"
                onClick={() => setView('source')}
                className={cn(
                  'inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-3xs font-medium transition-colors',
                  view === 'source'
                    ? 'bg-accent text-chat-foreground-strong'
                    : 'text-chat-foreground-faint hover:text-chat-foreground'
                )}
              >
                <Code2 className="size-3" />
                Source
              </button>
            </div>
          )}
          {svg && view === 'diagram' && !live && (
            <button
              type="button"
              title="Open fullscreen"
              onClick={() => openLightbox({ src: svgToDataUrl(svg), alt: 'Mermaid diagram' })}
              className="inline-flex items-center rounded-md px-1.5 py-0.5 text-chat-foreground-faint transition-colors hover:bg-accent hover:text-chat-foreground"
            >
              <Maximize2 className="size-3" />
            </button>
          )}
          <CopyButton text={code} />
        </div>
      </div>

      {error && view === 'diagram' && !live && (
        <div className="border-b border-chat-code-border bg-destructive/8 px-3 py-1.5 text-3xs text-destructive">
          Could not render diagram: {error}
        </div>
      )}

      {showSource ? (
        <div className="chat-code-body">
          <pre className="shiki-plain">
            <code>{code}</code>
          </pre>
        </div>
      ) : rendering && !svg ? (
        <div className="flex items-center gap-2 px-3 py-6 text-xs text-chat-foreground-faint">
          <Loader2 className="size-3.5 animate-spin" />
          Rendering diagram…
        </div>
      ) : (
        <button
          type="button"
          title="Open fullscreen"
          onClick={() => svg && openLightbox({ src: svgToDataUrl(svg), alt: 'Mermaid diagram' })}
          className="chat-mermaid-canvas block w-full cursor-zoom-in"
          dangerouslySetInnerHTML={{ __html: svg ?? '' }}
        />
      )}
    </div>
  )
})
