import { useEffect, useRef, useState } from 'react'
import {
  ArrowUp,
  AtSign,
  Check,
  ChevronDown,
  Crown,
  Loader2,
  PanelLeft,
  Settings,
  Square,
  X
} from 'lucide-react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { useAppStore } from '@/store/app-store'
import type { KingCommand, KingState } from '@shared/king'
import { KingActivity } from './KingActivity'
import { CatalogProposal } from './CatalogProposal'
import { Proposal, RunRow } from './Proposal'
import { primary, secondary } from './KingSettingsPanel'

export function KingView() {
  const king = useAppStore((s) => s.king)
  return king ? (
    <Conversation king={king} />
  ) : (
    <div className="m-auto">
      <Loader2 className="size-5 animate-spin text-muted-foreground" />
    </div>
  )
}

function Conversation({ king }: { king: KingState }) {
  const projects = useAppStore((s) => s.projects)
  const workflows = useAppStore((s) => s.workflows)
  const harnesses = useAppStore((s) => s.harnesses)
  const collapsed = useAppStore((s) => s.sidebarCollapsed)
  const toggle = useAppStore((s) => s.toggleSidebar)
  const view = useAppStore((s) => s.setActiveView)
  const add = useAppStore((s) => s.pickAndAddProject)
  const [draft, setDraft] = useState('')
  const [error, setError] = useState('')
  const [picker, setPicker] = useState(false)
  const [position, setPosition] = useState(0)
  const [choice, setChoice] = useState(0)
  const [clear, setClear] = useState(false)
  const [showSummary, setShowSummary] = useState(false)
  const [history, setHistory] = useState(false)
  const input = useRef<HTMLTextAreaElement>(null)
  const follow = useRef(true)
  const scroll = useRef<HTMLDivElement>(null)
  const empty = !king.messages.length
  const harness = harnesses.find(
    (h) => h.installed && (!king.settings.harness || h.id === king.settings.harness)
  )
  const active = workflows.filter(
    (w) =>
      ['running', 'waiting_approval', 'failed'].includes(w.status) ||
      (w.status === 'draft' && w.dependencies?.length)
  )
  const mention = draft.slice(0, position).match(/(?:^|\s)@([^\s@]*)$/)
  const matches = projects.filter((p) =>
    p.name.toLowerCase().includes(mention?.[1].toLowerCase() ?? '')
  )
  const open = !king.busy && (picker || !!mention)
  useEffect(() => {
    if (scroll.current)
      scroll.current.scrollTop = history || empty ? 0 : scroll.current.scrollHeight
  }, [king.messages.length, history, empty])
  useEffect(() => {
    const el = scroll.current
    if (!history && el && follow.current && (king.preview || king.liveTools))
      el.scrollTop = el.scrollHeight
  }, [king.preview, king.liveTools, history])
  const run = (cmd: KingCommand) => {
    setError('')
    void window.api.kingCommand(king.revision, cmd).catch((e) => {
      setError(String(e.message ?? e))
      if (cmd.type === 'send') setDraft((value) => value || cmd.text)
    })
  }
  const select = (id: string) => {
    const ids = king.selected
    run({ type: 'select', ids: ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id] })
  }
  const choose = (id: string) => {
    if (mention) {
      if (!king.selected.includes(id)) select(id)
      const start = position - mention[1].length - 1
      const name = projects.find((p) => p.id === id)?.name ?? ''
      const end = start + name.length + 1
      setDraft(draft.slice(0, start) + name + ' ' + draft.slice(position))
      setPosition(end)
      requestAnimationFrame(() => {
        input.current?.focus()
        input.current?.setSelectionRange(end, end)
      })
    } else select(id)
    setPicker(false)
    setChoice(0)
  }
  const send = () => {
    if (king.busy || !draft.trim() || !harness) return
    if (mention) {
      if (matches[choice]) choose(matches[choice].id)
      else setError('Choose a matching project or press Escape to keep plain text.')
      return
    }
    run({ type: 'send', text: draft })
    setDraft('')
    setPosition(0)
    setPicker(false)
    setHistory(false)
  }
  const composer = (
    <div className="mx-auto w-full max-w-[720px]">
      {error && (
        <div role="alert" className="mb-2 break-words text-xs text-destructive">
          {error}
        </div>
      )}
      {!harness && (
        <p className="mb-3 text-center text-xs text-muted-foreground">
          Install and sign in to a local CLI, then{' '}
          <button className="underline" onClick={() => view('settings')}>
            check Settings
          </button>
          .
        </p>
      )}
      <div className="relative rounded-2xl border border-border bg-card p-3 shadow-sm focus-within:border-primary/60">
        {open && (
          <div className="absolute bottom-full left-0 z-20 mb-2 max-h-52 w-full overflow-auto rounded-xl border border-border bg-popover p-1.5 text-xs shadow-lg">
            {matches.map((p, k) => (
              <button
                key={p.id}
                disabled={king.busy}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => choose(p.id)}
                className={
                  'flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left hover:bg-accent ' +
                  (k === choice ? 'bg-accent' : '')
                }
              >
                <Check
                  className={'size-3 shrink-0 ' + (king.selected.includes(p.id) ? '' : 'invisible')}
                />
                <b>{p.name}</b>
                <span className="truncate text-muted-foreground">{p.path}</span>
              </button>
            ))}
            {!matches.length && <p className="p-2 text-muted-foreground">No matching projects</p>}
            <button
              className="px-3 py-2 text-primary"
              onClick={() => {
                setPicker(false)
                void add()
              }}
            >
              + Add project
            </button>
          </div>
        )}
        {king.selected.length > 0 && (
          <div className="mb-2 flex max-h-20 flex-wrap gap-1 overflow-auto">
            {king.selected.map((id) => {
              const project = projects.find((p) => p.id === id)
              return (
                <button
                  key={id}
                  title={project?.path}
                  disabled={king.busy}
                  onClick={() => select(id)}
                  className="flex items-center gap-1 rounded-md bg-primary/10 px-2 py-1 text-xs text-primary"
                >
                  @{project?.name}
                  <X className="size-3" />
                </button>
              )
            })}
          </div>
        )}
        <textarea
          aria-label="Message King of the Monkeys"
          ref={input}
          value={draft}
          rows={empty ? 3 : 2}
          maxLength={32000}
          placeholder="Describe a feature, ask a question or mention a project with @…"
          className="block max-h-40 w-full resize-none bg-transparent px-1 py-1 text-sm outline-none placeholder:text-muted-foreground"
          onChange={(e) => {
            setDraft(e.target.value)
            setChoice(0)
            setPosition(e.target.selectionStart)
            setPicker(false)
          }}
          onSelect={(e) => setPosition(e.currentTarget.selectionStart)}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return
            if (e.key === 'Escape') {
              setPicker(false)
              setPosition(0)
            }
            if (open && matches.length && ['ArrowDown', 'ArrowUp'].includes(e.key)) {
              e.preventDefault()
              setChoice(
                (choice + (e.key === 'ArrowDown' ? 1 : -1) + matches.length) % matches.length
              )
            }
            if (open && matches[choice] && ['Enter', 'Tab'].includes(e.key)) {
              e.preventDefault()
              choose(matches[choice].id)
              return
            }
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault()
              send()
            }
          }}
        />
        <div className="mt-2 flex items-center gap-2 text-xs">
          <button
            disabled={king.busy}
            onClick={() => {
              setPicker(!picker)
              setChoice(0)
            }}
            className="flex items-center gap-1.5 rounded-lg border border-border px-2.5 py-1.5 hover:bg-accent"
          >
            <AtSign className="size-3.5" />
            Projects
            <ChevronDown className="size-3" />
          </button>
          <button
            className="truncate text-muted-foreground hover:text-foreground"
            onClick={() => view('settings')}
          >
            {harness?.label} {king.settings.model}
          </button>
          <button
            aria-label={king.busy ? 'Stop reply' : 'Send message'}
            className={primary + ' ml-auto !p-2'}
            disabled={king.busy ? king.messages.at(-1)?.role !== 'user' : !draft.trim() || !harness}
            onClick={() => (king.busy ? run({ type: 'cancel' }) : send())}
          >
            {king.busy ? <Square className="size-4" /> : <ArrowUp className="size-4" />}
          </button>
        </div>
      </div>
    </div>
  )
  const list = (
    <div className="mx-auto w-full max-w-[720px] space-y-2 pb-5">
      <h2 className="mb-3 flex justify-between text-xs font-semibold">
        {history ? 'All workflows' : 'Active workflows'}
        <span className="text-muted-foreground">{history ? workflows.length : active.length}</span>
      </h2>
      {(history ? workflows : active).map((w) => (
        <RunRow key={w.id} id={w.id} />
      ))}
      {!(history ? workflows : active).length && (
        <p className="text-xs text-muted-foreground">No workflows to show.</p>
      )}
    </div>
  )
  return (
    <main className="flex h-full min-w-0 flex-1 flex-col bg-background text-foreground">
      <header
        className={
          'app-drag-region flex h-12 shrink-0 items-center gap-3 border-b border-border px-5 text-xs ' +
          (collapsed ? 'pl-[124px]' : '')
        }
      >
        {collapsed && (
          <button className="app-no-drag" aria-label="Show sidebar" onClick={toggle}>
            <PanelLeft className="size-4" />
          </button>
        )}
        <Crown className="size-4 text-primary" />
        <strong>King of the Monkeys</strong>
        <div className="app-no-drag ml-auto flex items-center gap-4 text-muted-foreground">
          <button onClick={() => setHistory(!history)}>
            {history ? 'Conversation' : 'Workflows · ' + active.length}
          </button>
          {king.summary && (
            <button onClick={() => setShowSummary(!showSummary)} aria-expanded={showSummary}>
              Context · {king.summary.count} condensed
            </button>
          )}
          <button onClick={() => setClear(!clear)}>Clear context</button>
          <button title="Settings" onClick={() => view('settings')}>
            <Settings className="size-4" />
          </button>
        </div>
      </header>
      {king.summary && showSummary && (
        <aside className="max-h-48 overflow-auto border-b border-border bg-muted/40 px-6 py-4 text-xs">
          <h2 className="mb-1 font-semibold">Earlier conversation</h2>
          <p className="mb-3 text-muted-foreground">
            Selected excerpts from {king.summary.count} older messages supplement the recent
            conversation. Full history stays on this device.
          </p>
          <p className="whitespace-pre-wrap break-words">{king.summary.excerpts}</p>
        </aside>
      )}
      {clear && (
        <div className="flex items-center gap-2 border-b border-border px-5 py-3 text-xs">
          <span className="mr-auto">
            Earlier messages can reference deselected projects. Clear conversation and selection?
            Workflows will keep running.
          </span>
          <button className={secondary} onClick={() => setClear(false)}>
            Cancel
          </button>
          <button
            className={primary}
            onClick={() => {
              run({ type: 'clear' })
              setClear(false)
              setShowSummary(false)
              setDraft('')
              setPicker(false)
            }}
          >
            Clear
          </button>
        </div>
      )}
      {history && error && (
        <p role="alert" className="px-5 text-xs text-destructive">
          {error}
        </p>
      )}
      <div
        ref={scroll}
        onScroll={(e) => {
          const el = e.currentTarget
          follow.current = el.scrollHeight - el.scrollTop - el.clientHeight < 100
        }}
        className="scrollbar-sleek min-h-0 flex-1 overflow-auto px-6"
      >
        {history ? (
          <div className="pt-8">{list}</div>
        ) : empty ? (
          <div className="mx-auto max-w-[720px] pt-[12vh]">
            <div className="mb-7 text-center">
              <Crown strokeWidth={1.5} className="mx-auto mb-4 size-10 text-primary" />
              <h1 className="text-2xl font-semibold tracking-tight">King of the Monkeys</h1>
              <p className="mt-2 text-sm text-muted-foreground">What shall we build today?</p>
            </div>
            {composer}
            <div className="mt-4 mb-9 flex flex-wrap justify-center gap-2">
              {['Plan a feature', 'Check progress', 'Investigate a bug', 'Explore projects'].map(
                (label) => (
                  <button
                    key={label}
                    className={secondary}
                    onClick={() => {
                      if (label === 'Check progress') setHistory(true)
                      else {
                        setDraft(label + ' ')
                        input.current?.focus()
                      }
                    }}
                  >
                    {label}
                  </button>
                )
              )}
            </div>
            {!projects.length ? (
              <div className="text-center">
                <button className={primary} onClick={() => void add()}>
                  Add your first project
                </button>
              </div>
            ) : (
              active.length > 0 && list
            )}
          </div>
        ) : (
          <div className="mx-auto max-w-[720px] space-y-6 py-6 text-sm">
            {king.messages.map((m, index) => {
              const previous = king.messages[index - 1]
              const retry =
                m.failed &&
                index === king.messages.length - 1 &&
                previous?.role === 'user' &&
                JSON.stringify(previous.targetIds) === JSON.stringify(king.selected)
              const target = workflows.find((w) => w.id === m.control?.workflowId)
              return m.role === 'user' ? (
                <div
                  key={index}
                  className="ml-auto w-fit max-w-[85%] rounded-2xl bg-muted px-4 py-2.5 whitespace-pre-wrap break-words"
                >
                  {!!m.targets?.length && (
                    <div className="mb-1 text-xs text-muted-foreground">
                      {m.targets.map((n) => '@' + n).join(' · ')}
                    </div>
                  )}
                  {m.text}
                </div>
              ) : (
                <article key={index} className="min-w-0 break-words">
                  <div className="mb-2 flex items-center gap-2 text-xs font-medium text-muted-foreground">
                    <Crown className="size-4 text-primary" /> King of the Monkeys
                  </div>
                  <KingActivity tools={m.tools} />
                  {m.failed ? (
                    <div
                      role="alert"
                      className="space-y-2 rounded-xl border border-border bg-card p-3 text-xs"
                    >
                      <p className="font-medium">Reply interrupted</p>
                      <p className="whitespace-pre-wrap text-muted-foreground">{m.text}</p>
                      {retry && (
                        <button
                          className={secondary}
                          disabled={king.busy || !harness}
                          onClick={() => run({ type: 'retry_reply' })}
                        >
                          Retry message
                        </button>
                      )}
                    </div>
                  ) : (
                    <div className="chat-prose">
                      <ReactMarkdown
                        remarkPlugins={[remarkGfm]}
                        disallowedElements={['img', 'a']}
                        unwrapDisallowed
                      >
                        {m.text}
                      </ReactMarkdown>
                    </div>
                  )}
                  {m.catalog && (
                    <CatalogProposal
                      key={m.catalog.baseline + index}
                      plan={m.catalog}
                      index={index}
                      run={run}
                    />
                  )}
                  {m.applied && (
                    <p className="mt-2 text-xs text-status-success">
                      Saved · {m.applied.join(' · ')}
                    </p>
                  )}
                  {m.items?.length ? (
                    <Proposal
                      key={JSON.stringify(m.items)}
                      items={m.items}
                      index={index}
                      run={run}
                    />
                  ) : null}
                  {target && m.control && (
                    <div className="mt-3 space-y-2 rounded-xl border border-border bg-card p-4 text-xs">
                      <p>
                        {projects.find((p) => p.id === target.projectId)?.name} · {target.title} ·{' '}
                        {target.stages[m.control.stage]?.name}
                      </p>
                      <p>
                        {m.control.action === 'stop' ? 'Stop this stage?' : 'Retry this stage?'}{' '}
                        Existing file edits will remain.
                      </p>
                      <button className={secondary} onClick={() => run({ type: 'discard', index })}>
                        Dismiss
                      </button>{' '}
                      <button
                        disabled={king.busy || target.updatedAt !== m.control.updatedAt}
                        className={primary}
                        onClick={() => run({ type: 'confirm', index })}
                      >
                        Confirm {m.control.action}
                      </button>
                    </div>
                  )}
                </article>
              )
            })}
            <KingActivity tools={king.liveTools} live />
            {king.preview && <p className="whitespace-pre-wrap">{king.preview}</p>}
            {king.busy && (
              <p className="flex items-center gap-2 text-xs text-muted-foreground">
                <Loader2 className="size-4 animate-spin" />
                {king.liveTools?.some((t) => t.status === 'running')
                  ? 'Checking workspace…'
                  : king.messages.at(-1)?.role === 'assistant'
                    ? 'Starting workflows…'
                    : 'Preparing reply…'}
              </p>
            )}
          </div>
        )}
      </div>
      {!empty && !history && <footer className="px-6 pt-2 pb-5">{composer}</footer>}
    </main>
  )
}
