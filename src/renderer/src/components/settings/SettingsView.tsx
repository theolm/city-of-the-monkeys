import { KingSettingsPanel } from '../king/KingSettingsPanel'
import { ReviewSettings } from './ReviewSettings'
import { useState } from 'react'
import {
  Check,
  Monitor,
  Moon,
  Palette,
  PanelLeft,
  RefreshCw,
  Sun,
  Terminal,
  Type
} from 'lucide-react'
import { COLOR_SCHEMES, type ChatFontSize, type ThemeMode } from '@/lib/themes'
import { useAppStore } from '@/store/app-store'
import { cn } from '@/lib/cn'

const APPEARANCE_OPTIONS: Array<{
  mode: ThemeMode
  label: string
  description: string
  icon: typeof Monitor
}> = [
  { mode: 'system', label: 'System', description: 'Match macOS appearance', icon: Monitor },
  { mode: 'light', label: 'Light', description: 'Soft daylight paper', icon: Sun },
  { mode: 'dark', label: 'Dark', description: 'Layered low-glare dark', icon: Moon }
]

const FONT_SIZE_OPTIONS: Array<{
  id: ChatFontSize
  label: string
  description: string
  sample: string
}> = [
  { id: 'compact', label: 'Compact', description: '12.5px · denser reading', sample: 'Aa' },
  { id: 'default', label: 'Default', description: '13.5px · balanced editorial', sample: 'Aa' },
  { id: 'comfortable', label: 'Comfortable', description: '15px · relaxed legibility', sample: 'Aa' }
]

export function SettingsView(): React.JSX.Element {
  const theme = useAppStore((s) => s.theme)
  const themeMode = useAppStore((s) => s.themeMode)
  const colorScheme = useAppStore((s) => s.colorScheme)
  const chatFontSize = useAppStore((s) => s.chatFontSize)
  const harnesses = useAppStore((s) => s.harnesses)
  const sidebarCollapsed = useAppStore((s) => s.sidebarCollapsed)

  const setThemeMode = useAppStore((s) => s.setThemeMode)
  const setColorScheme = useAppStore((s) => s.setColorScheme)
  const setChatFontSize = useAppStore((s) => s.setChatFontSize)
  const refreshHarnesses = useAppStore((s) => s.refreshHarnesses)
  const toggleSidebar = useAppStore((s) => s.toggleSidebar)

  const [refreshing, setRefreshing] = useState(false)

  const handleRefreshHarnesses = async (): Promise<void> => {
    setRefreshing(true)
    try {
      await refreshHarnesses()
    } finally {
      setRefreshing(false)
    }
  }

  return (
    <main className="flex h-full flex-1 flex-col overflow-hidden bg-background">
      {/* Unified 48px top toolbar */}
      <header
        className={cn(
          'app-drag-region flex h-12 shrink-0 items-center justify-between border-b border-border px-5',
          sidebarCollapsed && 'pl-[124px]'
        )}
      >
        <div className="flex items-center gap-2">
          {sidebarCollapsed && (
            <button
              type="button"
              onClick={toggleSidebar}
              title="Show sidebar"
              className="app-no-drag inline-flex size-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            >
              <PanelLeft className="size-4" />
            </button>
          )}
          <span className="text-xs font-medium text-foreground">Settings</span>
        </div>
      </header>

      {/* Scrollable editorial settings content */}
      <div className="scrollbar-sleek flex-1 overflow-y-auto px-8 py-7">
        <div className="mx-auto max-w-2xl space-y-9">
          {/* Page heading */}
          <div>
            <h1 className="text-xl font-semibold tracking-tight text-foreground">Settings</h1>
            <p className="mt-1 text-xs text-muted-foreground">
              Customize appearance, color scheme, and local AI CLI harnesses.
            </p>
          </div>

          <KingSettingsPanel />
          <ReviewSettings />

          {/* Appearance mode (System / Light / Dark) */}
          <section className="space-y-3">
            <div>
              <h2 className="text-sm font-semibold text-foreground">Appearance</h2>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Choose how City of the Monkeys adapts to Light and Dark mode.
              </p>
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              {APPEARANCE_OPTIONS.map((opt) => {
                const Icon = opt.icon
                const active = themeMode === opt.mode
                return (
                  <button
                    key={opt.mode}
                    type="button"
                    onClick={() => setThemeMode(opt.mode)}
                    className={cn(
                      'flex flex-col items-start gap-1.5 rounded-xl border p-3.5 text-left transition-all',
                      active
                        ? 'border-primary bg-primary-soft/60 ring-1 ring-primary'
                        : 'border-border bg-card/60 hover:bg-accent/70'
                    )}
                  >
                    <div className="flex w-full items-center justify-between">
                      <span
                        className={cn(
                          'inline-flex size-7 items-center justify-center rounded-lg',
                          active
                            ? 'bg-primary text-primary-foreground'
                            : 'bg-background text-muted-foreground border border-border'
                        )}
                      >
                        <Icon className="size-3.5" />
                      </span>
                      {active && <Check className="size-3.5 text-primary" />}
                    </div>
                    <div className="mt-1">
                      <div className="text-xs font-semibold text-foreground">{opt.label}</div>
                      <div className="text-2xs text-muted-foreground">{opt.description}</div>
                    </div>
                  </button>
                )
              })}
            </div>
          </section>

          {/* Color Scheme gallery */}
          <section className="space-y-3 border-t border-border pt-7">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="inline-flex items-center gap-1.5 text-sm font-semibold text-foreground">
                  <Palette className="size-4 text-primary" />
                  Color Scheme
                </h2>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Switch palettes instantaneously across both Light and Dark modes.
                </p>
              </div>
              <span className="rounded-full border border-border bg-card px-2.5 py-0.5 text-2xs text-muted-foreground">
                Previewing {theme === 'dark' ? 'Dark' : 'Light'}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {COLOR_SCHEMES.map((scheme) => {
                const active = colorScheme === scheme.id
                const palette = theme === 'dark' ? scheme.preview.dark : scheme.preview.light

                return (
                  <button
                    key={scheme.id}
                    type="button"
                    onClick={() => setColorScheme(scheme.id)}
                    className={cn(
                      'group flex flex-col overflow-hidden rounded-xl border text-left transition-all',
                      active
                        ? 'border-primary ring-1 ring-primary shadow-soft'
                        : 'border-border bg-card/50 hover:border-input hover:bg-card'
                    )}
                  >
                    {/* Mini app window preview */}
                    <div
                      className="flex h-16 w-full border-b"
                      style={{
                        backgroundColor: palette.canvas,
                        borderColor: 'rgba(128, 128, 128, 0.16)'
                      }}
                    >
                      <div
                        className="flex w-1/3 flex-col gap-1.5 p-2"
                        style={{
                          backgroundColor: palette.sidebar,
                          borderRight: '1px solid rgba(128, 128, 128, 0.16)'
                        }}
                      >
                        <div className="flex gap-1">
                          <span className="size-1.5 rounded-full bg-red-400/80" />
                          <span className="size-1.5 rounded-full bg-amber-400/80" />
                          <span className="size-1.5 rounded-full bg-emerald-400/80" />
                        </div>
                        <span
                          className="h-1.5 w-3/4 rounded-full opacity-35"
                          style={{ backgroundColor: palette.ink }}
                        />
                        <span
                          className="h-1.5 w-1/2 rounded-full opacity-20"
                          style={{ backgroundColor: palette.ink }}
                        />
                      </div>
                      <div className="flex flex-1 flex-col justify-between p-2.5">
                        <div className="space-y-1">
                          <div
                            className="h-2 w-2/3 rounded-full opacity-80"
                            style={{ backgroundColor: palette.ink }}
                          />
                          <div
                            className="h-1.5 w-1/2 rounded-full opacity-25"
                            style={{ backgroundColor: palette.ink }}
                          />
                        </div>
                        <div className="flex items-center justify-between">
                          <span
                            className="h-2 w-8 rounded-full"
                            style={{ backgroundColor: palette.accent }}
                          />
                          <span className="flex gap-1">
                            <span
                              className="size-2 rounded-full border border-black/15"
                              style={{ backgroundColor: scheme.preview.light.canvas }}
                            />
                            <span
                              className="size-2 rounded-full border border-white/15"
                              style={{ backgroundColor: scheme.preview.dark.canvas }}
                            />
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Label & metadata */}
                    <div className="flex flex-1 flex-col justify-between p-3">
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="truncate text-xs font-semibold text-foreground">
                          {scheme.name}
                        </span>
                        {active ? (
                          <span className="inline-flex size-4 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground">
                            <Check className="size-2.5" />
                          </span>
                        ) : scheme.isDefault ? (
                          <span className="rounded bg-muted px-1.5 py-0.5 text-3xs font-medium text-muted-foreground">
                            Default
                          </span>
                        ) : null}
                      </div>
                      <p className="mt-1 line-clamp-2 text-2xs leading-relaxed text-muted-foreground">
                        {scheme.description}
                      </p>
                    </div>
                  </button>
                )
              })}
            </div>
          </section>

          {/* Chat Typography */}
          <section className="space-y-3 border-t border-border pt-7">
            <div>
              <h2 className="inline-flex items-center gap-1.5 text-sm font-semibold text-foreground">
                <Type className="size-4 text-primary" />
                Chat Font Size
              </h2>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Adjust prose readability inside chat transcripts and workflow stages.
              </p>
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              {FONT_SIZE_OPTIONS.map((opt) => {
                const active = chatFontSize === opt.id
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setChatFontSize(opt.id)}
                    className={cn(
                      'flex flex-col items-start gap-1 rounded-xl border p-3 text-left transition-all',
                      active
                        ? 'border-primary bg-primary-soft/60 ring-1 ring-primary'
                        : 'border-border bg-card/60 hover:bg-accent/70'
                    )}
                  >
                    <div className="flex w-full items-center justify-between">
                      <span
                        className={cn(
                          'font-semibold text-foreground',
                          opt.id === 'compact'
                            ? 'text-xs'
                            : opt.id === 'comfortable'
                              ? 'text-base'
                              : 'text-sm'
                        )}
                      >
                        {opt.sample}
                      </span>
                      {active && <Check className="size-3.5 text-primary" />}
                    </div>
                    <div className="text-xs font-semibold text-foreground">{opt.label}</div>
                    <div className="text-2xs text-muted-foreground">{opt.description}</div>
                  </button>
                )
              })}
            </div>
          </section>

          {/* Local Harnesses */}
          <section className="space-y-3 border-t border-border pt-7 pb-6">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="inline-flex items-center gap-1.5 text-sm font-semibold text-foreground">
                  <Terminal className="size-4 text-primary" />
                  Local CLI Harnesses
                </h2>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Detected agent binaries on your PATH. Authentication stays managed by each CLI.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handleRefreshHarnesses()}
                disabled={refreshing}
                className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-accent disabled:opacity-60"
              >
                <RefreshCw className={cn('size-3.5', refreshing && 'animate-spin')} />
                Rescan
              </button>
            </div>

            <div className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card/50">
              {harnesses.map((h) => (
                <div key={h.id} className="flex items-center justify-between gap-4 px-4 py-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span
                        className={cn(
                          'size-2 shrink-0 rounded-full',
                          h.installed ? 'bg-status-success' : 'bg-muted-foreground/35'
                        )}
                      />
                      <span className="text-xs font-semibold text-foreground">{h.label}</span>
                      {h.version && (
                        <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-3xs text-muted-foreground">
                          {h.version}
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 truncate pl-4 font-mono text-2xs text-muted-foreground">
                      {h.installed
                        ? h.executablePath
                        : `Binary "${h.binaryName}" not found in PATH`}
                    </p>
                  </div>
                  <span
                    className={cn(
                      'shrink-0 rounded-full px-2.5 py-0.5 text-2xs font-medium',
                      h.installed
                        ? 'bg-status-success/12 text-status-success'
                        : 'bg-muted text-muted-foreground'
                    )}
                  >
                    {h.installed ? 'Ready' : 'Not installed'}
                  </span>
                </div>
              ))}
            </div>
          </section>
        </div>
      </div>
    </main>
  )
}
