import { createHash, randomUUID } from 'node:crypto'
import type { z } from 'zod'
import type { CatalogDraft, CatalogPlan } from '../../shared/king'
import type { HarnessId, AgentProfile, WorkflowTemplate } from '../../shared/types'
import type { ApplicationCommands } from '../commands/application'
import type { catalogInput } from './schema'
import { validateDependencies } from './dependencies'

function unique(items: { id: string }[]) {
  if (new Set(items.map((i) => i.id)).size !== items.length)
    throw Error('Use each resource ID only once.')
}

function existing<T extends { id: string }>(list: T[], id: string) {
  const current = list.find((i) => i.id === id)
  if (/^new:[a-zA-Z0-9_-]+$/.test(id) && !current) return undefined
  if (!current || id.startsWith('new:'))
    throw Error('Use an existing ID or new:<key> for a new resource.')
  return current
}

function fingerprint(app: ApplicationCommands, installed: HarnessId[]) {
  return createHash('sha256')
    .update(JSON.stringify([app.agents(), app.templates(installed)]))
    .digest('hex')
}

export function prepareCatalog(
  app: ApplicationCommands,
  installed: HarnessId[],
  selected: ReadonlySet<string>,
  input: z.infer<typeof catalogInput>
): CatalogPlan {
  const currentAgents = app.agents()
  const currentTemplates = app.templates(installed)
  const baseline = fingerprint(app, installed)
  if (!input.agents?.length && !input.templates?.length)
    throw Error('Include an agent or template change.')
  const agents = (input.agents ?? []).map((a) => {
    const prev = existing(currentAgents, a.id)
    const name = a.name ?? prev?.name
    const harnessId = a.harnessId ?? prev?.harnessId ?? installed[0]
    const systemPrompt = a.systemPrompt ?? prev?.systemPrompt ?? ''
    if (!name || !harnessId || (!prev && !systemPrompt.trim()))
      throw Error('New agents need a name, CLI and system prompt.')
    return {
      id: a.id,
      name,
      description: a.description ?? prev?.description ?? '',
      systemPrompt,
      harnessId,
      model: a.model ?? (prev?.harnessId === harnessId ? prev.model : undefined),
      permissionMode: a.permissionMode ?? prev?.permissionMode ?? ('ask' as const)
    }
  })
  unique(agents)
  const templates = (input.templates ?? []).map((t) => {
    const prev = existing(currentTemplates, t.id)
    const name = t.name ?? prev?.name
    const steps = t.stages ?? prev?.stages
    if (!name || !steps?.length) throw Error('New templates need a name and stages.')
    const stages = steps.map((s) => {
      const old = s.id ? prev?.stages.find((stage) => stage.id === s.id) : undefined
      if (s.id && !old) throw Error('Use a known stage ID or omit it for a new stage.')
      const agentId = s.agentId ?? old?.agentId
      const agent = agentId
        ? [...agents, ...currentAgents].find((a) => a.id === agentId)
        : undefined
      if (agentId && !agent) throw Error('Unknown stage agent.')
      const harnessId = agent?.harnessId ?? s.harnessId ?? old?.harnessId ?? installed[0]
      const instruction = s.instruction ?? old?.instruction
      const stageName = s.name ?? old?.name
      if (!stageName || !harnessId || instruction === undefined)
        throw Error('Each new stage needs a name, CLI and instruction.')
      return {
        id: s.id ?? randomUUID(),
        name: stageName,
        agentId,
        harnessId,
        model:
          s.model ??
          (old?.agentId === agentId && old?.harnessId === harnessId ? old.model : undefined),
        permissionMode:
          agent?.permissionMode ?? s.permissionMode ?? old?.permissionMode ?? ('ask' as const),
        instruction,
        gate: s.gate ?? old?.gate ?? ('human' as const),
        includeGitDiff: s.includeGitDiff ?? old?.includeGitDiff ?? false
      }
    })
    unique(stages)
    return { id: t.id, name, description: t.description ?? prev?.description ?? '', stages }
  })
  unique(templates)
  const items = input.items ?? []
  unique(items.map((i) => ({ id: i.projectId })))
  validateDependencies(items)
  for (const item of items) {
    if (!selected.has(item.projectId) || !app.projects().some((p) => p.id === item.projectId))
      throw Error('Select the project first.')
    if (![...templates, ...currentTemplates].some((t) => t.id === item.templateId))
      throw Error('Unknown workflow template.')
  }
  return { agents, templates, items, baseline }
}

export function resolveCatalog(
  app: ApplicationCommands,
  installed: HarnessId[],
  selected: ReadonlySet<string>,
  plan: CatalogPlan,
  draft: CatalogDraft
) {
  if (plan.items.some((i) => !selected.has(i.projectId)))
    throw Error('Select the target projects before applying.')
  if (fingerprint(app, installed) !== plan.baseline)
    throw Error('The catalog changed. Request a fresh proposal.')
  for (const key of ['agents', 'templates'] as const) {
    if (
      plan[key].length !== draft[key].length ||
      plan[key].some((v, i) => v.id !== draft[key][i].id)
    )
      throw Error('Resource targets changed.')
  }
  const now = Date.now()
  const agents: AgentProfile[] = draft.agents.map((a) => {
    const prev = existing(app.agents(), a.id)
    if (!prev && !a.systemPrompt.trim()) throw Error('Enter a system prompt.')
    return {
      skillIds: [],
      mcpServerIds: [],
      createdAt: now,
      ...prev,
      ...a,
      id: prev?.id ?? 'agent-' + randomUUID(),
      model: a.model || undefined,
      updatedAt: now
    }
  })
  const templates: WorkflowTemplate[] = draft.templates.map((t) => {
    const prev = existing(app.templates(installed), t.id)
    unique(t.stages)
    return {
      ...t,
      id: prev && !prev.builtIn ? prev.id : 'tpl-' + randomUUID(),
      builtIn: false,
      stages: t.stages.map((s) => {
        const index = draft.agents.findIndex((a) => a.id === s.agentId)
        const agent = index >= 0 ? agents[index] : app.agents().find((a) => a.id === s.agentId)
        if (s.agentId && !agent) throw Error('Unknown stage agent.')
        return {
          ...s,
          model: s.model || undefined,
          agentId: agent?.id,
          harnessId: agent?.harnessId ?? s.harnessId,
          permissionMode: agent?.permissionMode ?? s.permissionMode
        }
      })
    }
  })
  const items = plan.items.map((i) => {
    const index = draft.templates.findIndex((t) => t.id === i.templateId)
    return { ...i, templateId: templates[index]?.id ?? i.templateId }
  })
  return { agents, templates, items }
}
