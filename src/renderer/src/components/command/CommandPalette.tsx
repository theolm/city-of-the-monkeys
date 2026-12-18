import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Bot,
  FileDiff,
  FolderPlus,
  Layers,
  LayoutTemplate,
  MessageSquare,
  Moon,
  Palette,
  RefreshCw,
  Search,
  Server,
  Settings,
  Sun
} from 'lucide-react'
import { COLOR_SCHEMES } from '@/lib/themes'
import { useAppStore } from '@/store/app-store'
import { cn } from '@/lib/cn'

type CommandItem = {
  id: string
  group: string
  label: string
  hint?: string
  icon: React.ReactNode
  run: () => void
}

export function CommandPalette(): React.JSX.Element | null {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [selectedIdx, setSelectedIdx] = useState(0)
  const inputRef = useRef<HTMLInputElement | null>(null)

  const projects = useAppStore((s) => s.projects)
  const workflows = useAppStore((s) => s.workflows)
  const sessions = useAppStore((s) => s.sessions)
  const theme = useAppStore((s) => s.theme)
  const colorScheme = useAppStore((s) => s.colorScheme)

  const pickAndAddProject = useAppStore((s) => s.pickAndAddProject)
  const openWorkflowModal = useAppStore((s) => s.openWorkflowModal)
  const selectWorkflow = useAppStore((s) => s.selectWorkflow)
  const selectSession = useAppStore((s) => s.selectSession)
  const toggleChangesPanel = useAppStore((s) => s.toggleChangesPanel)
  const toggleTheme = useAppStore((s) => s.toggleTheme)
  const setColorScheme = useAppStore((s) => s.setColorScheme)
  const refreshHarnesses = useAppStore((s) => s.refreshHarnesses)
  const setActiveView = useAppStore((s) => s.setActiveView)

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent): void => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setOpen((prev) => !prev)
      } else if (e.key === 'Escape') {
        setOpen(false)
      }
    }
    const onCustomOpen = (): void => setOpen(true)

    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('cotm:open-command-palette', onCustomOpen)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('cotm:open-command-palette', onCustomOpen)
    }
  }, [])

  useEffect(() => {
    if (open) {
      setQuery('')
      setSelectedIdx(0)
      setTimeout(() => inputRef.current?.focus(), 0)
    }
  }, [open])

  const items = useMemo<CommandItem[]>(() => {
    const list: CommandItem[] = [
      {
        id: 'action-open-agents',
        group: 'Library',
        label: 'Manage Agents',
        icon: <Bot className="size-3.5" />,
        run: () => setActiveView('agents')
      },
      {
        id: 'action-open-mcps',
        group: 'Library',
        label: 'Manage MCP Servers',
        icon: <Server className="size-3.5" />,
        run: () => setActiveView('mcps')
      },
      {
        id: 'action-open-templates',
        group: 'Library',
        label: 'Manage Workflow Templates',
        icon: <LayoutTemplate className="size-3.5" />,
        run: () => setActiveView('templates')
      },
      {
        id: 'action-open-settings',
        group: 'Preferences',
        label: 'Open Settings & Appearance',
        icon: <Settings className="size-3.5" />,
        run: () => setActiveView('settings')
      },
      {
        id: 'action-add-repo',
        group: 'Ações',
        label: 'Adicionar repositório local',
        icon: <FolderPlus className="size-3.5" />,
        run: () => void pickAndAddProject()
      },
      {
        id: 'action-toggle-diff',
        group: 'Ações',
        label: 'Alternar painel de Diff Git',
        icon: <FileDiff className="size-3.5" />,
        run: () => toggleChangesPanel()
      },
      {
        id: 'action-toggle-theme',
        group: 'Ações',
        label: theme === 'dark' ? 'Mudar para tema claro' : 'Mudar para tema escuro',
        icon: theme === 'dark' ? <Sun className="size-3.5" /> : <Moon className="size-3.5" />,
        run: () => toggleTheme()
      },
      {
        id: 'action-refresh-harnesses',
        group: 'Ações',
        label: 'Reescanear harnesses locais (agy, claude, codex)',
        icon: <RefreshCw className="size-3.5" />,
        run: () => void refreshHarnesses()
      }
    ]

    for (const scheme of COLOR_SCHEMES) {
      list.push({
        id: `scheme-${scheme.id}`,
        group: 'Color Scheme',
        label: `Color Scheme: ${scheme.name}`,
        hint: scheme.id === colorScheme ? 'Active' : undefined,
        icon: <Palette className="size-3.5" />,
        run: () => setColorScheme(scheme.id)
      })
    }

    for (const p of projects) {
      list.push({
        id: `action-new-wf-${p.id}`,
        group: 'Novo Workflow',
        label: `Novo Workflow em ${p.name}`,
        hint: p.gitBranch,
        icon: <Layers className="size-3.5" />,
        run: () => openWorkflowModal(p.id)
      })
    }

    for (const wf of workflows) {
      const proj = projects.find((p) => p.id === wf.projectId)
      list.push({
        id: `wf-${wf.id}`,
        group: 'Workflows',
        label: wf.title,
        hint: proj?.name,
        icon: <Layers className="size-3.5" />,
        run: () => void selectWorkflow(wf.id)
      })
    }

    for (const s of sessions.filter((sess) => !sess.workflowId)) {
      const proj = projects.find((p) => p.id === s.projectId)
      list.push({
        id: `sess-${s.id}`,
        group: 'Chats',
        label: s.title,
        hint: proj?.name,
        icon: <MessageSquare className="size-3.5" />,
        run: () => void selectSession(s.id)
      })
    }

    return list
  }, [
    projects,
    workflows,
    sessions,
    theme,
    colorScheme,
    pickAndAddProject,
    openWorkflowModal,
    selectWorkflow,
    selectSession,
    toggleChangesPanel,
    toggleTheme,
    setColorScheme,
    refreshHarnesses,
    setActiveView
  ])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return items
    return items.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.group.toLowerCase().includes(q) ||
        (item.hint && item.hint.toLowerCase().includes(q))
    )
  }, [items, query])

  if (!open) return null

  const execute = (item: CommandItem | undefined): void => {
    if (!item) return
    setOpen(false)
    item.run()
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>): void => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setSelectedIdx((i) => Math.min(i + 1, Math.max(0, filtered.length - 1)))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setSelectedIdx((i) => Math.max(i - 1, 0))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      execute(filtered[selectedIdx])
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/55 pt-[15vh] backdrop-blur-[2px]"
      onClick={() => setOpen(false)}
    >
      <div
        className="w-full max-w-lg overflow-hidden rounded-xl border border-border bg-popover shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2 border-b border-border px-3.5 py-2.5">
          <Search className="size-4 shrink-0 text-muted-foreground" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              setSelectedIdx(0)
            }}
            onKeyDown={handleKeyDown}
            placeholder="Buscar workflows, chats ou ações..."
            className="w-full bg-transparent text-sm text-popover-foreground placeholder:text-muted-foreground focus:outline-none"
          />
          <span className="rounded border border-border px-1.5 py-0.5 font-mono text-3xs text-muted-foreground">
            ESC
          </span>
        </div>

        <div className="scrollbar-sleek max-h-80 overflow-y-auto p-1.5">
          {filtered.length === 0 ? (
            <div className="py-8 text-center text-xs text-muted-foreground">
              Nenhum resultado encontrado.
            </div>
          ) : (
            filtered.map((item, idx) => (
              <button
                key={item.id}
                type="button"
                onClick={() => execute(item)}
                onMouseEnter={() => setSelectedIdx(idx)}
                className={cn(
                  'flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs transition-colors',
                  idx === selectedIdx
                    ? 'bg-accent text-accent-foreground'
                    : 'text-popover-foreground hover:bg-accent/50'
                )}
              >
                <span className="text-muted-foreground">{item.icon}</span>
                <span className="min-w-0 flex-1 truncate">{item.label}</span>
                {item.hint && (
                  <span className="shrink-0 font-mono text-3xs text-muted-foreground">
                    {item.hint}
                  </span>
                )}
                <span className="shrink-0 rounded border border-border px-1.5 py-0.25 text-3xs text-muted-foreground">
                  {item.group}
                </span>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  )
}
