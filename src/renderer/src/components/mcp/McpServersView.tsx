import { useEffect, useState } from 'react'
import { Check, Download, PanelLeft, Plus, RefreshCw, Save, Server, Trash2 } from 'lucide-react'
import type { DiscoveredMcpServer, McpServerConfig, McpServerTransport } from '@shared/types'
import { useAppStore } from '@/store/app-store'
import { cn } from '@/lib/cn'

function createEmptyServer(): McpServerConfig {
  return {
    id: '',
    name: '',
    transport: 'stdio',
    command: '',
    args: [],
    env: {},
    url: '',
    headers: {},
    enabled: true
  }
}

function recordToLines(rec: Record<string, string> | undefined): string {
  if (!rec) return ''
  return Object.entries(rec)
    .map(([k, v]) => `${k}=${v}`)
    .join('\n')
}

function linesToRecord(raw: string): Record<string, string> {
  const out: Record<string, string> = {}
  for (const line of raw.split('\n')) {
    const idx = line.indexOf('=')
    if (idx <= 0) continue
    const key = line.slice(0, idx).trim()
    const val = line.slice(idx + 1).trim()
    if (key) out[key] = val
  }
  return out
}

export function McpServersView(): React.JSX.Element {
  const mcpServers = useAppStore((s) => s.mcpServers)
  const saveMcpServer = useAppStore((s) => s.saveMcpServer)
  const deleteMcpServer = useAppStore((s) => s.deleteMcpServer)
  const sidebarCollapsed = useAppStore((s) => s.sidebarCollapsed)
  const toggleSidebar = useAppStore((s) => s.toggleSidebar)

  const [selectedId, setSelectedId] = useState<string | null>(mcpServers[0]?.id ?? null)
  const [draft, setDraft] = useState<McpServerConfig>(() =>
    mcpServers[0] ? { ...mcpServers[0] } : createEmptyServer()
  )
  const [argsText, setArgsText] = useState(() => (mcpServers[0]?.args ?? []).join(' '))
  const [kvText, setKvText] = useState(() =>
    mcpServers[0]
      ? recordToLines(
          mcpServers[0].transport === 'http' ? mcpServers[0].headers : mcpServers[0].env
        )
      : ''
  )
  const [savedNotice, setSavedNotice] = useState(false)
  const [nativeServers, setNativeServers] = useState<DiscoveredMcpServer[]>([])
  const [scanningNative, setScanningNative] = useState(false)

  const scanNative = async (): Promise<void> => {
    setScanningNative(true)
    try {
      const found = await window.api.discoverNativeMcpServers()
      setNativeServers(found)
    } finally {
      setScanningNative(false)
    }
  }

  useEffect(() => {
    void scanNative()
  }, [])

  const handleImportNative = async (srv: DiscoveredMcpServer): Promise<void> => {
    const saved = await saveMcpServer({
      id: '',
      name: srv.name,
      transport: srv.transport,
      command: srv.command,
      args: srv.args,
      env: srv.env,
      url: srv.url,
      headers: srv.headers,
      enabled: true
    })
    selectServer(saved)
  }

  const selectServer = (srv: McpServerConfig): void => {
    setSelectedId(srv.id)
    setDraft({ ...srv })
    setArgsText((srv.args ?? []).join(' '))
    setKvText(recordToLines(srv.transport === 'http' ? srv.headers : srv.env))
    setSavedNotice(false)
  }

  const handleNew = (): void => {
    setSelectedId(null)
    setDraft(createEmptyServer())
    setArgsText('')
    setKvText('')
    setSavedNotice(false)
  }

  const handleSave = async (): Promise<void> => {
    if (!draft.name.trim()) return
    const payload: McpServerConfig = {
      ...draft,
      name: draft.name.trim(),
      command: draft.transport === 'stdio' ? draft.command?.trim() : undefined,
      args:
        draft.transport === 'stdio'
          ? argsText
              .split(/\s+/)
              .map((s) => s.trim())
              .filter(Boolean)
          : undefined,
      env: draft.transport === 'stdio' ? linesToRecord(kvText) : undefined,
      url: draft.transport === 'http' ? draft.url?.trim() : undefined,
      headers: draft.transport === 'http' ? linesToRecord(kvText) : undefined
    }
    const saved = await saveMcpServer(payload)
    setSelectedId(saved.id)
    setDraft({ ...saved })
    setSavedNotice(true)
    setTimeout(() => setSavedNotice(false), 2000)
  }

  const handleDelete = async (): Promise<void> => {
    if (!draft.id) return
    await deleteMcpServer(draft.id)
    const remaining = mcpServers.filter((s) => s.id !== draft.id)
    if (remaining[0]) {
      selectServer(remaining[0])
    } else {
      handleNew()
    }
  }

  const isValid =
    draft.name.trim().length > 0 &&
    (draft.transport === 'stdio'
      ? Boolean(draft.command?.trim())
      : Boolean(draft.url?.trim()))

  return (
    <main className="flex h-full flex-1 flex-col overflow-hidden bg-background">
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
          <Server className="size-3.5 text-muted-foreground" />
          <span className="text-xs font-semibold text-foreground">MCP Servers</span>
          <span className="rounded-full border border-border bg-card px-1.5 py-0.25 font-mono text-3xs text-muted-foreground">
            {mcpServers.length}
          </span>
        </div>
        <button
          type="button"
          onClick={handleNew}
          className="app-no-drag inline-flex items-center gap-1 rounded-md bg-primary px-2.5 py-1 text-xs font-medium text-primary-foreground transition-opacity hover:opacity-90"
        >
          <Plus className="size-3.5" />
          <span>New MCP Server</span>
        </button>
      </header>

      <div className="flex min-h-0 flex-1">
        {/* Left list */}
        <div className="scrollbar-sleek flex w-64 shrink-0 flex-col overflow-y-auto border-r border-border bg-card/40 p-2">
          <div className="mb-1.5 px-1 text-3xs font-semibold uppercase tracking-wider text-muted-foreground">
            App Library
          </div>
          {mcpServers.length === 0 ? (
            <div className="p-3 text-center text-2xs text-muted-foreground">
              No MCP servers in library yet. Add one or import from your local CLIs below.
            </div>
          ) : (
            <div className="space-y-1">
              {mcpServers.map((srv) => (
                <button
                  key={srv.id}
                  type="button"
                  onClick={() => selectServer(srv)}
                  className={cn(
                    'flex w-full flex-col rounded-lg border px-2.5 py-2 text-left transition-colors',
                    srv.id === selectedId
                      ? 'border-ring bg-accent text-foreground'
                      : 'border-transparent text-muted-foreground hover:bg-accent/50 hover:text-foreground'
                  )}
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="truncate text-xs font-medium text-foreground">
                      {srv.name}
                    </span>
                    <span className="rounded border border-border px-1 font-mono text-3xs text-muted-foreground">
                      {srv.transport}
                    </span>
                  </div>
                  <span className="mt-0.5 truncate font-mono text-3xs text-muted-foreground">
                    {srv.transport === 'http' ? srv.url : srv.command}
                  </span>
                </button>
              ))}
            </div>
          )}

          {/* Native CLI discovered MCPs */}
          <div className="mt-4 border-t border-border pt-3">
            <div className="mb-1.5 flex items-center justify-between px-1">
              <span className="text-3xs font-semibold uppercase tracking-wider text-muted-foreground">
                Detected in CLIs ({nativeServers.length})
              </span>
              <button
                type="button"
                onClick={() => void scanNative()}
                title="Rescan local CLI MCP configs"
                className="rounded p-0.5 text-muted-foreground hover:bg-accent hover:text-foreground"
              >
                <RefreshCw className={cn('size-3', scanningNative && 'animate-spin')} />
              </button>
            </div>
            {nativeServers.length === 0 ? (
              <p className="px-1 text-3xs text-muted-foreground">
                No native MCP configs found in Antigravity, Claude, Codex, or .mcp.json.
              </p>
            ) : (
              <div className="space-y-1">
                {nativeServers.map((srv) => {
                  const alreadyImported = mcpServers.some((m) => m.name === srv.name)
                  return (
                    <div
                      key={`${srv.source}:${srv.name}`}
                      className="flex items-center justify-between gap-1.5 rounded-lg border border-border/70 bg-background/40 px-2 py-1.5"
                    >
                      <div className="min-w-0">
                        <div className="truncate text-2xs font-medium text-foreground">
                          {srv.name}
                        </div>
                        <div className="font-mono text-3xs text-muted-foreground">
                          {srv.source} · {srv.transport}
                        </div>
                      </div>
                      {alreadyImported ? (
                        <span className="shrink-0 text-3xs text-status-success">Imported</span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => void handleImportNative(srv)}
                          className="inline-flex shrink-0 items-center gap-1 rounded border border-border bg-background px-1.5 py-0.5 text-3xs text-foreground hover:bg-accent"
                        >
                          <Download className="size-2.5" />
                          <span>Import</span>
                        </button>
                      )}
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        </div>

        {/* Right editor */}
        <div className="scrollbar-sleek flex-1 overflow-y-auto px-6 py-5">
          <div className="mx-auto max-w-2xl space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-sm font-semibold text-foreground">
                  {draft.id ? `Edit MCP Server: ${draft.name}` : 'Add MCP Server'}
                </h2>
                <p className="text-2xs text-muted-foreground">
                  Configure stdio or HTTP MCP tools once and attach them to any Agent.
                </p>
              </div>
              {draft.id && (
                <button
                  type="button"
                  onClick={() => void handleDelete()}
                  className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 text-xs text-muted-foreground hover:border-destructive/40 hover:text-destructive"
                >
                  <Trash2 className="size-3" />
                  <span>Delete</span>
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-foreground">Name</label>
                <input
                  type="text"
                  value={draft.name}
                  onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                  placeholder="e.g. playwright, context7, postgres"
                  className="w-full rounded-lg border border-input bg-background px-3 py-1.5 text-xs text-foreground placeholder:text-muted-foreground focus:border-ring focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-foreground">
                  Transport
                </label>
                <select
                  value={draft.transport}
                  onChange={(e) =>
                    setDraft({ ...draft, transport: e.target.value as McpServerTransport })
                  }
                  className="w-full rounded-lg border border-input bg-background px-2.5 py-1.5 text-xs text-foreground focus:border-ring focus:outline-none"
                >
                  <option value="stdio">stdio (local command)</option>
                  <option value="http">HTTP / SSE endpoint</option>
                </select>
              </div>
            </div>

            {draft.transport === 'stdio' ? (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-foreground">
                    Command
                  </label>
                  <input
                    type="text"
                    value={draft.command ?? ''}
                    onChange={(e) => setDraft({ ...draft, command: e.target.value })}
                    placeholder="e.g. npx"
                    className="w-full rounded-lg border border-input bg-background px-3 py-1.5 font-mono text-2xs text-foreground placeholder:font-sans placeholder:text-muted-foreground focus:border-ring focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-foreground">
                    Arguments (space-separated)
                  </label>
                  <input
                    type="text"
                    value={argsText}
                    onChange={(e) => setArgsText(e.target.value)}
                    placeholder="e.g. -y @playwright/mcp@latest"
                    className="w-full rounded-lg border border-input bg-background px-3 py-1.5 font-mono text-2xs text-foreground placeholder:font-sans placeholder:text-muted-foreground focus:border-ring focus:outline-none"
                  />
                </div>
              </div>
            ) : (
              <div>
                <label className="mb-1 block text-xs font-medium text-foreground">
                  Server URL
                </label>
                <input
                  type="text"
                  value={draft.url ?? ''}
                  onChange={(e) => setDraft({ ...draft, url: e.target.value })}
                  placeholder="https://mcp.example.com/sse"
                  className="w-full rounded-lg border border-input bg-background px-3 py-1.5 font-mono text-2xs text-foreground placeholder:font-sans placeholder:text-muted-foreground focus:border-ring focus:outline-none"
                />
              </div>
            )}

            <div>
              <label className="mb-1 block text-xs font-medium text-foreground">
                {draft.transport === 'http'
                  ? 'Headers (KEY=VALUE per line, optional)'
                  : 'Environment Variables (KEY=VALUE per line, optional)'}
              </label>
              <textarea
                rows={4}
                value={kvText}
                onChange={(e) => setKvText(e.target.value)}
                placeholder={
                  draft.transport === 'http'
                    ? 'Authorization=Bearer ...'
                    : 'API_KEY=...'
                }
                className="w-full resize-y rounded-lg border border-input bg-background px-3 py-2 font-mono text-2xs text-foreground placeholder:font-sans placeholder:text-muted-foreground focus:border-ring focus:outline-none"
              />
            </div>

            <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-foreground">
              <input
                type="checkbox"
                checked={draft.enabled}
                onChange={(e) => setDraft({ ...draft, enabled: e.target.checked })}
                className="rounded border-input"
              />
              <span>Enabled</span>
            </label>

            <div className="flex items-center justify-end gap-2 pt-1">
              {savedNotice && (
                <span className="inline-flex items-center gap-1 text-xs text-status-success">
                  <Check className="size-3.5" />
                  Saved
                </span>
              )}
              <button
                type="button"
                disabled={!isValid}
                onClick={() => void handleSave()}
                className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3.5 py-1.5 text-xs font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-40"
              >
                <Save className="size-3.5" />
                <span>Save Server</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </main>
  )
}
