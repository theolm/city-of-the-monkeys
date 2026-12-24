import { useState } from 'react'
import { PanelLeft, RefreshCw, Settings, Trash2 } from 'lucide-react'
import { reviewUrl } from '@shared/reviews'
import type { Project, WorkflowRun } from '@shared/types'
import { useAppStore } from '@/store/app-store'

export function pendingReviews(project: Project, workflows: WorkflowRun[]) {
  return (
    project.reviewRequests?.filter(
      (pr) =>
        !workflows.some(
          (w) =>
            w.projectId === project.id &&
            w.review?.repo === pr.repo &&
            w.review.number === pr.number &&
            w.review.requestId === pr.requestId &&
            w.status !== 'failed'
        )
    ) ?? []
  )
}

const button =
  'inline-flex items-center gap-1.5 rounded-md border border-border px-2.5 py-1.5 hover:bg-accent disabled:opacity-50'

export function ReviewsView({ project }: { project: Project }): React.JSX.Element {
  const workflows = useAppStore((s) => s.workflows).filter((w) => w.projectId === project.id)
  const select = useAppStore((s) => s.selectWorkflow)
  const remove = useAppStore((s) => s.deleteWorkflow)
  const settings = useAppStore((s) => s.setActiveView)
  const collapsed = useAppStore((s) => s.sidebarCollapsed)
  const toggle = useAppStore((s) => s.toggleSidebar)
  const [reference, setReference] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const pending = pendingReviews(project, workflows)
  const history = new Map<string, WorkflowRun[]>()
  for (const workflow of workflows) {
    if (!workflow.review) continue
    const url = reviewUrl(workflow.review)
    const rounds = history.get(url) ?? []
    rounds.push(workflow)
    history.set(url, rounds)
  }
  async function run(action: () => Promise<void>): Promise<void> {
    setBusy(true)
    setError('')
    try {
      await action()
    } catch (err) {
      setError(String(err))
    } finally {
      setBusy(false)
    }
  }
  function start(value: string): void {
    void run(async () => {
      const id = await window.api.startReview(project.id, value)
      if (id) await select(id)
    })
  }
  return (
    <main className="flex min-w-0 flex-1 flex-col bg-background text-xs text-foreground">
      <header
        className={
          'app-drag-region flex h-12 shrink-0 items-center gap-3 border-b border-border px-5 ' +
          (collapsed ? 'pl-[124px]' : '')
        }
      >
        {collapsed && (
          <button className="app-no-drag" onClick={toggle} title="Show sidebar">
            <PanelLeft size={16} />
          </button>
        )}
        <span className="truncate">{project.name} / Review requests</span>
        <button className={'app-no-drag ml-auto ' + button} onClick={() => settings('settings')}>
          <Settings size={13} />
          Settings
        </button>
      </header>
      <div className="flex-1 overflow-y-auto p-8">
        <div className="mx-auto max-w-3xl space-y-6">
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault()
              start(reference)
            }}
          >
            <input
              required
              aria-label="Pull request"
              placeholder="GitHub pull request URL or number"
              className="min-w-0 flex-1 rounded-md border border-border bg-card px-3"
              value={reference}
              onChange={(e) => setReference(e.target.value)}
            />
            <button
              disabled={busy}
              className="rounded-md bg-primary px-3 py-2 text-primary-foreground disabled:opacity-50"
            >
              Review PR
            </button>
          </form>
          <div className="flex items-center gap-3">
            <h1 className="text-base font-semibold">Review requests</h1>
            <span className="text-muted-foreground">
              {project.reviewSettings?.watch ? 'Watching' : 'Manual'}{' '}
              {project.reviewedAt && '· Checked ' + new Date(project.reviewedAt).toLocaleString()}
            </span>
            <button
              className={button + ' ml-auto'}
              disabled={busy}
              onClick={() => void run(() => window.api.checkReviews(project.id))}
            >
              <RefreshCw size={12} className={busy ? 'animate-spin' : ''} />
              Check now
            </button>
          </div>
          {(error || project.reviewError) && (
            <p role="alert" className="whitespace-pre-wrap break-words text-destructive">
              {error || project.reviewError}
            </p>
          )}
          {!pending.length && (
            <p className="text-muted-foreground">
              {project.reviewedAt
                ? 'No pending requests.'
                : 'Check GitHub or enable automatic checks in Settings.'}
            </p>
          )}
          {pending.map((pr) => (
            <div key={pr.number} className="flex items-center gap-3 border-t border-border pt-3">
              <a
                className="flex-1 hover:underline"
                target="_blank"
                rel="noreferrer"
                href={reviewUrl(pr)}
              >
                #{pr.number} {pr.title} · @{pr.author}
              </a>
              <button className={button} disabled={busy} onClick={() => start(reviewUrl(pr))}>
                Start review
              </button>
            </div>
          ))}
          {history.size > 0 && <h2 className="pt-3 text-base font-semibold">Review history</h2>}
          {[...history].map(([url, rounds]) => {
            rounds.sort((a, b) => b.review!.round - a.review!.round)
            const pr = rounds[0].review!
            return (
              <section key={url} className="space-y-2 border-t border-border pt-4">
                <div className="flex items-center gap-3">
                  <a
                    className="flex-1 font-medium hover:underline"
                    target="_blank"
                    rel="noreferrer"
                    href={url}
                  >
                    #{pr.number} {pr.title}
                  </a>
                  <button disabled={busy} className={button} onClick={() => start(url)}>
                    New round
                  </button>
                </div>
                {rounds.map((w) => (
                  <div key={w.id} className="flex items-center gap-2">
                    <button
                      className="flex-1 rounded-md py-2 text-left text-muted-foreground hover:text-primary"
                      onClick={() => void select(w.id)}
                    >
                      Round {w.review!.round} · {w.review!.head.slice(0, 8)} ·{' '}
                      {w.status.replace('_', ' ')} {w.reviewOutdated && '· Outdated'}
                    </button>
                    <button
                      disabled={busy}
                      title="Delete round"
                      onClick={() => {
                        if (window.confirm('Delete this round and its worktree?'))
                          void run(() => remove(w.id))
                      }}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                ))}
              </section>
            )
          })}
        </div>
      </div>
    </main>
  )
}
