import { useState } from 'react'
import { ArrowUp, ArrowDown, Plus, Trash2 } from 'lucide-react'
import type { CatalogDraft, CatalogPlan, KingCommand } from '@shared/king'
import type { HarnessId, PermissionMode, WorkflowStageDraft } from '@shared/types'
import { useAppStore } from '@/store/app-store'
import { field, primary, secondary } from './KingSettingsPanel'

function Input({
  label,
  value,
  change,
  options,
  large,
  placeholder
}: {
  label: string
  value: string
  change: (v: string) => void
  options?: [string, string][]
  large?: boolean
  placeholder?: string
}) {
  const props = {
    className: field + ' mt-1 w-full min-w-0',
    value,
    placeholder,
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
      change(e.target.value)
  }
  return (
    <label className="block min-w-0">
      {label}
      {options ? (
        <select {...props}>
          {options.map(([id, name]) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>
      ) : large ? (
        <textarea {...props} rows={3} />
      ) : (
        <input {...props} />
      )}
    </label>
  )
}

function Difference({
  before,
  after
}: {
  before: Record<string, unknown>
  after: Record<string, unknown>
}) {
  const rows = Object.keys(after).filter(
    (k) => k !== 'id' && (before[k] ?? '') !== (after[k] ?? '')
  )
  if (!rows.length) return null
  return (
    <div className="space-y-1 rounded-lg bg-muted/50 p-2 break-words">
      {rows.map((k) => (
        <div key={k}>
          <span className="mr-2 font-medium">
            {k.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase())}
          </span>
          <del className="whitespace-pre-wrap text-muted-foreground">
            {String(before[k] ?? 'Default')}
          </del>{' '}
          → <span className="whitespace-pre-wrap">{String(after[k] ?? 'Default')}</span>
        </div>
      ))}
    </div>
  )
}

function Execution({
  value,
  change
}: {
  value: { harnessId: HarnessId; permissionMode: PermissionMode; model?: string }
  change: (
    patch: Partial<Pick<WorkflowStageDraft, 'model' | 'harnessId' | 'permissionMode'>>
  ) => void
}) {
  const harnesses = useAppStore((s) => s.harnesses)
  return (
    <div className="grid grid-cols-3 gap-2">
      <Input
        label="CLI"
        value={value.harnessId}
        change={(id) => change({ harnessId: id as HarnessId, model: '' })}
        options={harnesses.map((h) => [h.id, h.label + (h.installed ? '' : ' · unavailable')])}
      />
      <Input
        label="Model"
        placeholder="Default"
        value={value.model ?? ''}
        change={(model) => change({ model })}
      />
      <Input
        label="Permissions"
        value={value.permissionMode}
        options={[
          ['ask', 'Ask'],
          ['auto', 'Auto-approve']
        ]}
        change={(id) => change({ permissionMode: id as PermissionMode })}
      />
      {value.permissionMode === 'auto' && (
        <p className="col-span-full text-destructive">
          Tools can run without prompting for permission.
        </p>
      )}
    </div>
  )
}

export function CatalogProposal({
  plan,
  index,
  run
}: {
  plan: CatalogPlan
  index: number
  run: (cmd: KingCommand) => void
}) {
  const agents = useAppStore((s) => s.agents)
  const templates = useAppStore((s) => s.workflowTemplates)
  const projects = useAppStore((s) => s.projects)
  const busy = useAppStore((s) => s.king?.busy)
  const [draft, set] = useState<CatalogDraft>({ agents: plan.agents, templates: plan.templates })
  const available = [
    ...draft.agents,
    ...agents.filter((a) => !draft.agents.some((x) => x.id === a.id))
  ]
  return (
    <fieldset
      disabled={busy}
      className="mt-3 space-y-4 rounded-2xl border border-border bg-card p-4 text-xs"
    >
      <h3 className="font-semibold">Review configuration changes</h3>
      {draft.agents.map((a, i) => {
        const prev = agents.find((x) => x.id === a.id)
        const update = (patch: Partial<typeof a>) =>
          set({ ...draft, agents: draft.agents.map((x, k) => (k === i ? { ...x, ...patch } : x)) })
        return (
          <section key={a.id} className="space-y-2 border-t border-border pt-3">
            <h4 className="font-semibold">{prev ? 'Edit agent · ' + prev.name : 'New agent'}</h4>
            <div className="grid grid-cols-2 gap-2">
              <Input label="Name" value={a.name} change={(name) => update({ name })} />
              <Input
                label="Description"
                value={a.description}
                change={(description) => update({ description })}
              />
            </div>
            <Execution value={a} change={update} />
            <Input
              label="System prompt"
              large
              value={a.systemPrompt}
              change={(systemPrompt) => update({ systemPrompt })}
            />
            {prev && (
              <>
                <Difference before={prev} after={a} />
                <p className="text-muted-foreground">
                  Existing skills and MCP settings stay attached. Changes affect future turns using
                  this agent.
                </p>
              </>
            )}
          </section>
        )
      })}
      {draft.templates.map((t, i) => {
        const prev = templates.find((x) => x.id === t.id)
        const update = (patch: Partial<typeof t>) =>
          set({
            ...draft,
            templates: draft.templates.map((x, k) => (k === i ? { ...x, ...patch } : x))
          })
        const stages = t.stages
        return (
          <section key={t.id} className="space-y-2 border-t border-border pt-3">
            <h4 className="font-semibold">
              {prev
                ? (prev.builtIn ? 'Create custom copy · ' : 'Edit template · ') + prev.name
                : 'New template'}
            </h4>
            <div className="grid grid-cols-2 gap-2">
              <Input label="Template name" value={t.name} change={(name) => update({ name })} />
              <Input
                label="Description"
                value={t.description}
                change={(description) => update({ description })}
              />
            </div>
            {prev && (
              <Difference
                before={{ ...prev, order: prev.stages.map((s) => s.name).join(' → ') }}
                after={{
                  name: t.name,
                  description: t.description,
                  order: stages.map((s) => s.name).join(' → ')
                }}
              />
            )}
            {prev?.stages
              .filter((old) => !stages.some((s) => s.id === old.id))
              .map((old) => (
                <p className="text-destructive" key={old.id}>
                  Remove stage · {old.name}
                </p>
              ))}
            {stages.map((s, j) => {
              const old = prev?.stages.find((x) => x.id === s.id)
              const patch = (p: Partial<WorkflowStageDraft>) =>
                update({ stages: stages.map((x, k) => (j === k ? { ...x, ...p } : x)) })
              const move = (to: number) => {
                const next = [...stages]
                next.splice(j, 1)
                next.splice(to, 0, s)
                update({ stages: next })
              }
              const agent = available.find((a) => a.id === s.agentId)
              return (
                <div key={s.id} className="space-y-2 rounded-xl border border-border p-3">
                  <div className="flex items-center gap-2">
                    <strong className="mr-auto">
                      {old ? 'Stage' : 'New stage'} {j + 1}
                    </strong>
                    <button
                      className="disabled:opacity-30"
                      aria-label="Move stage up"
                      disabled={!j}
                      onClick={() => move(j - 1)}
                    >
                      <ArrowUp size={15} />
                    </button>
                    <button
                      className="disabled:opacity-30"
                      aria-label="Move stage down"
                      disabled={j === stages.length - 1}
                      onClick={() => move(j + 1)}
                    >
                      <ArrowDown size={15} />
                    </button>
                    <button
                      className="disabled:opacity-30"
                      aria-label="Remove stage"
                      disabled={stages.length === 1}
                      onClick={() => update({ stages: stages.filter((x) => x !== s) })}
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <Input label="Stage name" value={s.name} change={(name) => patch({ name })} />
                    <Input
                      label="Agent"
                      value={s.agentId ?? ''}
                      options={[
                        ['', 'Use CLI directly'],
                        ...available.map((a) => [a.id, a.name] as [string, string])
                      ]}
                      change={(id) => patch({ agentId: id || undefined, model: '' })}
                    />
                  </div>
                  {agent ? (
                    <>
                      <p>
                        {agent.harnessId} ·{' '}
                        {agent.permissionMode === 'auto'
                          ? 'Auto-approve tools'
                          : 'Ask for permission'}
                      </p>
                      <Input
                        label="Model override"
                        value={s.model ?? ''}
                        placeholder={agent.model || 'Agent default'}
                        change={(model) => patch({ model })}
                      />
                    </>
                  ) : (
                    <Execution value={s} change={patch} />
                  )}
                  <Input
                    label="Instruction"
                    large
                    value={s.instruction}
                    change={(instruction) => patch({ instruction })}
                  />
                  <div className="flex items-end gap-4">
                    {j < stages.length - 1 && (
                      <Input
                        label="Advance"
                        value={s.gate}
                        options={[
                          ['human', 'After approval'],
                          ['auto', 'Automatically']
                        ]}
                        change={(v) => patch({ gate: v as WorkflowStageDraft['gate'] })}
                      />
                    )}
                    <label>
                      <input
                        type="checkbox"
                        checked={s.includeGitDiff}
                        onChange={(e) => patch({ includeGitDiff: e.target.checked })}
                      />{' '}
                      Include Git diff
                    </label>
                  </div>
                  {old && (
                    <Difference
                      before={old}
                      after={{
                        ...s,
                        harnessId: agent?.harnessId ?? s.harnessId,
                        permissionMode: agent?.permissionMode ?? s.permissionMode
                      }}
                    />
                  )}
                </div>
              )
            })}
            <button
              className={secondary + ' flex items-center gap-1'}
              disabled={stages.length >= 20}
              onClick={() =>
                update({
                  stages: [
                    ...stages,
                    {
                      id: crypto.randomUUID(),
                      name: 'New stage',
                      instruction: '',
                      harnessId: stages[0].harnessId,
                      permissionMode: 'ask',
                      gate: 'human',
                      includeGitDiff: false
                    }
                  ]
                })
              }
            >
              <Plus size={14} /> Add stage
            </button>
          </section>
        )
      })}
      {plan.items.map((item) => (
        <p key={item.projectId}>
          Prepare for {projects.find((p) => p.id === item.projectId)?.name} · {item.title}
        </p>
      ))}
      <p className="text-muted-foreground">
        Applying saves configuration. Workflows require a separate Start confirmation.
      </p>
      <div className="flex justify-end gap-2">
        <button className={secondary} onClick={() => run({ type: 'discard', index })}>
          Discard
        </button>
        <button className={primary} onClick={() => run({ type: 'apply_catalog', index, draft })}>
          Apply changes
        </button>
      </div>
    </fieldset>
  )
}
