import { useState } from 'react'
import { GitPullRequest } from 'lucide-react'
import { defaultReviewSettings } from '@shared/reviews'
import type { Project } from '@shared/types'
import { useAppStore } from '@/store/app-store'

const field =
  'mt-1.5 block w-full rounded-md border border-border bg-card px-2.5 py-2 text-xs text-foreground focus:border-primary'

export function ReviewSettings(): React.JSX.Element {
  const projects = useAppStore((s) => s.projects).filter((p) => p.isGitRepo)
  const selected = useAppStore((s) => s.reviewProjectId)
  const [id, setId] = useState(selected)
  const project = projects.find((p) => p.id === id) ?? projects[0]
  return (
    <section className="space-y-4 border-t border-border pt-7 text-xs">
      <h2 className="flex items-center gap-2 text-sm font-semibold">
        <GitPullRequest className="size-4 text-primary" /> Pull request reviews
      </h2>
      {project ? (
        <>
          <label className="block">
            Repository
            <select className={field} value={project.id} onChange={(e) => setId(e.target.value)}>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} · {p.path}
                </option>
              ))}
            </select>
          </label>
          <ReviewForm key={project.id} project={project} />
        </>
      ) : (
        <p>Add a Git repository to configure reviews.</p>
      )}
    </section>
  )
}

function ReviewForm({ project }: { project: Project }): React.JSX.Element {
  const agents = useAppStore((s) => s.agents)
  const templates = useAppStore((s) => s.workflowTemplates)
  const [draft, setDraft] = useState(project.reviewSettings ?? defaultReviewSettings)
  const [notice, setNotice] = useState('')
  const selected = templates.find((t) => t.id === draft.templateId)
  const missing =
    (draft.templateId && !selected) ||
    (draft.agentId && !agents.some((a) => a.id === draft.agentId))
  function change(values: Partial<typeof draft>): void {
    setDraft({ ...draft, ...values })
    setNotice('')
  }
  return (
    <form
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault()
        try {
          await window.api.saveReviewSettings(project.id, draft)
          setNotice('Saved')
        } catch (error) {
          setNotice(String(error))
        }
      }}
    >
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          checked={draft.watch}
          onChange={(e) => change({ watch: e.target.checked })}
        />
        Check GitHub for direct review requests every two minutes while the app runs
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label>
          Workflow
          <select
            className={field}
            value={draft.templateId}
            onChange={(e) => change({ templateId: e.target.value })}
          >
            <option value="">Single review</option>
            {templates.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          First stage agent
          <select
            className={field}
            value={draft.agentId}
            onChange={(e) => change({ agentId: e.target.value })}
          >
            <option value="">Use stage defaults</option>
            {agents.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name} · {a.harnessId}
              </option>
            ))}
          </select>
        </label>
      </div>
      {missing && (
        <p className="text-destructive">Select a replacement for the removed workflow or agent.</p>
      )}
      {selected && (
        <p className="text-muted-foreground">
          All stage instructions apply · {selected.stages.map((s) => s.name).join(' → ')}
        </p>
      )}
      <label className="block">
        Initial review prompt
        <textarea
          required
          rows={5}
          className={field}
          value={draft.prompt}
          onChange={(e) => change({ prompt: e.target.value })}
        />
        <span className="font-mono text-2xs text-muted-foreground">
          {'{repo} {number} {title} {author} {url} {base} {head} {round}'}
        </span>
      </label>
      <label className="block">
        Setup script (optional)
        <textarea
          rows={3}
          className={field + ' font-mono'}
          value={draft.script}
          onChange={(e) => change({ script: e.target.value })}
        />
        <span className="text-muted-foreground">
          Runs with /bin/sh after confirmation in each new worktree. Available variables include
          PR_URL, PR_NUMBER, PR_HEAD and PR_BASE.
        </span>
      </label>
      <div className="flex items-center gap-3">
        <button
          disabled={Boolean(missing)}
          className="rounded-md bg-primary px-3 py-2 text-primary-foreground disabled:opacity-50"
        >
          Save review settings
        </button>
        <span role="status">{notice}</span>
        <button
          type="button"
          className="ml-auto text-primary"
          onClick={() => change(defaultReviewSettings)}
        >
          Reset defaults
        </button>
      </div>
      {project.reviewError && <p className="break-words text-destructive">{project.reviewError}</p>}
    </form>
  )
}
