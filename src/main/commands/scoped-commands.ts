import { setTimeout as delay } from 'node:timers/promises'
import { toolActivity } from '../king/activity'
import type { ToolCallRecord } from '../../shared/types'
import { z } from 'zod'
import type { HarnessId } from '../../shared/types'
import type { KingMessage } from '../../shared/king'
import { validateDependencies } from '../king/dependencies'
import { prepareCatalog } from '../king/catalog'
import { catalogInput, proposal } from '../king/schema'
import type { ApplicationCommands } from './application'

const id = z.string().min(1).max(256)
const path = z.string().max(500)
const query = z.string().max(120).optional()
const empty = z.strictObject({})
type CommandEffect = 'read' | 'proposal' | 'confirmation'
function command<S extends z.ZodObject>(
  description: string,
  input: S,
  effect: CommandEffect,
  execute: (args: z.output<S>) => unknown
) {
  return { description, input, effect, execute: (args: unknown) => execute(input.parse(args)) }
}

export type PendingAction = {
  catalog?: KingMessage['catalog']
  propose?: z.infer<typeof proposal>[]
  control?: KingMessage['control']
}

// One capability set per turn. Scope and authority are never supplied by the model.
export function scopedCommands(
  app: ApplicationCommands,
  installed: HarnessId[],
  selection: string[],
  signal: AbortSignal,
  report?: (tool: ToolCallRecord) => void
) {
  const selected = new Set(selection)
  const templates = () => app.templates(installed)
  const agents = () =>
    app.agents().map(({ id, name, description, harnessId, model, permissionMode }) => ({
      id,
      name,
      description,
      harnessId,
      model,
      permissionMode
    }))
  let pending: PendingAction | undefined
  let remaining = 60_000
  let calls = 0
  let closed = false
  function active() {
    signal.throwIfAborted()
    if (closed) throw Error('Turn closed.')
  }
  function stage(action: PendingAction) {
    active()
    if (pending) throw Error('A confirmation is already pending for this turn.')
    pending = action
    return { status: 'awaiting_user_confirmation' }
  }
  function control(workflowId: string, action: 'stop' | 'retry') {
    const w = app.workflow(workflowId)
    if (!w || w.review || w.status !== (action === 'stop' ? 'running' : 'failed'))
      throw Error('Action unavailable. Open the workflow to check its state.')
    return stage({
      control: { workflowId, action, stage: w.currentStageIndex, updatedAt: w.updatedAt }
    })
  }
  async function inspect(projectId: string, file: string, filter?: string) {
    if (!selected.has(projectId)) throw Error('Select the project first.')
    if (remaining <= 0) throw Error('Inspection limit reached. Ask a narrower question.')
    // A short retry is safe only for a transient filesystem read. Scope errors,
    // proposals and control requests must never be replayed automatically.
    let content: string
    try {
      content = await app.inspect(selected, projectId, file, filter)
    } catch (error) {
      const code = (error as NodeJS.ErrnoException)?.code
      if (!code || !['EAGAIN', 'EBUSY', 'EMFILE', 'ENFILE', 'ETIMEDOUT'].includes(code))
        throw Error(
          'File unavailable or outside the selected project. Check the project and relative path.'
        )
      await delay(150, undefined, { signal })
      active()
      try {
        content = await app.inspect(selected, projectId, file, filter)
      } catch {
        throw Error('Read failed twice. Check the file and try again.')
      }
    }
    active()
    if (remaining <= 0) throw Error('Inspection limit reached.')
    const excerpt = content.slice(0, remaining)
    remaining -= excerpt.length
    return { projectId, path: file, content: excerpt }
  }
  const entries = {
    'projects.list': command('List project IDs, names and current selection.', empty, 'read', () =>
      app.projects().map(({ id, name }) => ({ id, name, selected: selected.has(id) }))
    ),
    'projects.inspect': command(
      'List files in a selected project. Optionally filter by filename.',
      z.strictObject({ projectId: id, query }),
      'read',
      (a) => inspect(a.projectId, '', a.query)
    ),
    'projects.read_file': command(
      'Read a bounded text excerpt by relative path. Optionally filter matching lines.',
      z.strictObject({ projectId: id, path: path.min(1), query }),
      'read',
      (a) => inspect(a.projectId, a.path, a.query)
    ),
    'templates.list': command(
      'List available workflow templates and their stage names.',
      empty,
      'read',
      () =>
        templates().map(({ id, name, description, stages, builtIn }) => ({
          builtIn,
          id,
          name,
          description,
          steps: stages.map((s) => s.name)
        }))
    ),
    'templates.get': command(
      'Inspect stage configuration for an existing template.',
      z.strictObject({ templateId: id }),
      'read',
      ({ templateId }) => {
        const t = templates().find((t) => t.id === templateId)
        if (!t) throw Error('Template not found.')
        return {
          id: t.id,
          name: t.name,
          description: t.description,
          stages: t.stages.map(
            ({ id, name, agentId, harnessId, model, permissionMode, gate, includeGitDiff }) => ({
              id,
              name,
              agentId,
              harnessId,
              model,
              permissionMode,
              gate,
              includeGitDiff
            })
          )
        }
      }
    ),
    'agents.list': command(
      'List agent IDs, names, CLIs, models and permission modes.',
      empty,
      'read',
      () =>
        agents().map(({ id, name, harnessId, model, permissionMode }) => ({
          id,
          name,
          harnessId,
          model,
          permissionMode
        }))
    ),
    'agents.get': command(
      'Get an agent description, harness, model and permission mode.',
      z.strictObject({ agentId: id }),
      'read',
      ({ agentId }) => {
        const a = agents().find((a) => a.id === agentId)
        if (!a) throw Error('Agent not found.')
        return a
      }
    ),
    'catalog.propose': command(
      'Propose agents and templates together. Use new:<key> IDs for creations or exact IDs for edits. Optional items prepare workflows after approval. Never writes or starts anything.',
      catalogInput,
      'proposal',
      (input) => stage({ catalog: prepareCatalog(app, installed, selected, input) })
    ),
    'workflows.list': command(
      'Check status and pending permissions across all projects.',
      empty,
      'read',
      () => app.progress()
    ),
    'workflows.get': command(
      'Get stage summaries for a workflow in a selected project.',
      z.strictObject({ workflowId: id }),
      'read',
      ({ workflowId }) => {
        const w = app.workflow(workflowId)
        if (!w || !selected.has(w.projectId))
          throw Error('Select the workflow project for details.')
        return w.stages.slice(-8).map((s) => ({
          name: s.name,
          status: s.status,
          output: s.outputSummary?.slice(0, 1000),
          error: s.error?.slice(0, 300),
          diff: s.diffSummary
        }))
      }
    ),
    'workflows.propose': command(
      'Prepare one editable proposal for all selected targets. Requires a separate user click to launch.',
      z.strictObject({ items: z.array(proposal.strict()).min(1).max(25) }),
      'proposal',
      ({ items }) => {
        if (new Set(items.map((i) => i.projectId)).size !== items.length)
          throw Error('Use one item per project.')
        for (const i of items) {
          if (!selected.has(i.projectId) || !app.projects().some((p) => p.id === i.projectId))
            throw Error('Select the project first.')
          if (!templates().some((t) => t.id === i.templateId && t.stages.length))
            throw Error('Choose an existing template.')
        }
        validateDependencies(items)
        return stage({ propose: items })
      }
    ),
    'workflows.request_stop': command(
      'Ask the user to confirm stopping a running workflow.',
      z.strictObject({ workflowId: id }),
      'confirmation',
      (a) => control(a.workflowId, 'stop')
    ),
    'workflows.request_retry': command(
      'Ask the user to confirm retrying the current failed stage.',
      z.strictObject({ workflowId: id }),
      'confirmation',
      (a) => control(a.workflowId, 'retry')
    )
  }
  const registry = new Map<string, (typeof entries)[keyof typeof entries]>(Object.entries(entries))
  return {
    list: () =>
      Array.from(registry, ([name, { description, input, effect }]) => ({
        name,
        description,
        input,
        effect
      })),
    async invoke(name: string, args: unknown) {
      active()
      if (++calls > 48) throw Error('Command limit reached.')
      const entry = registry.get(name)
      if (!entry) throw Error('Unknown command.')
      const input = entry.input.parse(args)
      const activity = toolActivity(app, name, input)
      report?.(activity.record)
      try {
        const result = await entry.execute(input)
        active()
        report?.(activity.finish(result))
        return result
      } catch (error) {
        active()
        const reason = error instanceof Error ? error.message : 'Command failed.'
        report?.(activity.finish(undefined, reason))
        throw error
      }
    },
    finish() {
      active()
      closed = true
      return pending
    }
  }
}
export type ScopedCommands = ReturnType<typeof scopedCommands>
