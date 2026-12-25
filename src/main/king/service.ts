import { createHash, randomUUID } from 'node:crypto'
import { realpathSync } from 'node:fs'
import type { KingDraft, KingItem, KingMessage, KingState } from '../../shared/king'
import type { HarnessId, HarnessStatus } from '../../shared/types'
import type { LocalStore } from '../storage/store'
import type { ApplicationCommands } from '../commands/application'
import { scopedCommands } from '../commands/scoped-commands'
import { slugifyBranchName } from '../projects/worktree-service'
import { kingCommand } from './schema'
import { compactHistory } from './context'
import { endActivity } from './activity'
import { validateDependencies } from './dependencies'
import { resolveCatalog } from './catalog'
import { converse } from './chat'

export class KingService {
  readonly state: KingState
  private turn?: AbortController
  private launching = false
  private installed: HarnessId[] = []

  constructor(
    private store: LocalStore,
    private app: ApplicationCommands,
    private emit: (state: KingState) => void,
    private chat = converse
  ) {
    this.state = store.readKing()
    delete this.state.preview
    delete this.state.liveTools
    if (this.state.busy && this.state.messages.at(-1)?.role === 'user') {
      this.state.messages.push({
        role: 'assistant',
        text: 'Reply interrupted. Please send your question again.',
        failed: true
      })
    }
    this.state.busy = false
    this.state.selected = this.state.selected.filter((id) => store.getProject(id))
    for (const m of this.state.messages) {
      delete m.control
      for (const item of m.items ?? [])
        if (item.launching) {
          item.workflowId = store.listWorkflows().find((w) => w.kingItemId === item.id)?.id
          if (!item.workflowId)
            item.error =
              'Launch interrupted. Inspect your checkout and discard this proposal before replanning.'
          else item.launching = false
        }
    }
  }

  private save(): void {
    this.state.revision++
    this.store.saveKing(this.state)
    this.emit(this.state)
  }

  shutdown(): void {
    this.turn?.abort()
  }

  removeProject(id: string): void {
    if (this.launching) throw Error('Wait for workflow creation to finish.')
    this.turn?.abort()
    this.turn = undefined
    if (this.state.busy)
      this.state.messages.push({
        role: 'assistant',
        text: 'Project list changed. Reply stopped.',
        failed: true,
        tools: endActivity(this.state.liveTools)
      })
    delete this.state.liveTools
    delete this.state.preview
    this.state.busy = false
    this.state.selected = this.state.selected.filter((p) => p !== id)
    for (const m of this.state.messages)
      m.items = m.items?.filter((i) => i.projectId !== id || i.workflowId)
    this.save()
  }

  private resolve(draft: KingDraft, catalog?: ReturnType<typeof resolveCatalog>) {
    const project = this.store.getProject(draft.projectId)
    if (!project || !this.state.selected.includes(project.id))
      throw Error('Select the target project first.')
    const template = [...(catalog?.templates ?? []), ...this.app.templates(this.installed)].find(
      (t) => t.id === draft.templateId
    )
    if (!template?.stages.length) throw Error('Choose an existing template with stages.')
    const agents = template.stages.map((s) =>
      s.agentId
        ? (catalog?.agents.find((a) => a.id === s.agentId) ?? this.store.getAgent(s.agentId))
        : undefined
    )
    const fingerprint = createHash('sha256')
      .update(JSON.stringify([realpathSync(project.path), project.isGitRepo, template, agents]))
      .digest('hex')
    return { project, template, agents, fingerprint }
  }

  private item(
    draft: KingDraft,
    previous?: KingItem,
    catalog?: ReturnType<typeof resolveCatalog>
  ): KingItem {
    const { project, fingerprint } = this.resolve(draft, catalog)
    return {
      ...draft,
      id: previous?.id ?? randomUUID(),
      fingerprint,
      worktree: project.isGitRepo && draft.worktree
    }
  }

  private async send(text: string, harnesses: HarnessStatus[], retry = false): Promise<void> {
    const state = this.state
    const harness = harnesses.find(
      (h) => h.installed && (!state.settings.harness || h.id === state.settings.harness)
    )
    if (!harness) throw Error('Install a CLI or choose an available harness in Settings.')
    const turn = new AbortController()
    this.turn = turn
    if (retry) state.messages.pop()
    else
      state.messages.push({
        role: 'user',
        text,
        targetIds: [...state.selected],
        targets: state.selected.map((id) => this.store.getProject(id)!.name)
      })
    state.summary = compactHistory(state.messages)
    state.busy = true
    this.save()
    try {
      const commands = scopedCommands(
        this.app,
        this.installed,
        state.selected,
        turn.signal,
        (tool) => {
          if (turn.signal.aborted || this.turn !== turn) return
          const tools = state.liveTools ?? []
          state.liveTools = tools.some((t) => t.id === tool.id)
            ? tools.map((t) => (t.id === tool.id ? tool : t))
            : [...tools, tool]
          this.emit({ ...state })
        }
      )
      const reply = await this.chat(
        state,
        harness,
        this.app.projects(),
        commands,
        turn.signal,
        (preview) => {
          if (!turn.signal.aborted && this.turn === turn) {
            state.preview = preview
            this.emit({ ...state })
          }
        }
      )
      if (turn.signal.aborted) return
      const message: KingMessage = {
        role: 'assistant',
        text: reply.text,
        tools: endActivity(state.liveTools)
      }
      if (reply.catalog) message.catalog = reply.catalog
      if (reply.propose) {
        const drafts = reply.propose
        if (new Set(drafts.map((d) => d.projectId)).size !== drafts.length)
          throw Error('Only one workflow per project is allowed in a proposal.')
        validateDependencies(drafts)
        const prior = state.messages
          .slice()
          .reverse()
          .find((m) => m.items?.some((i) => !i.workflowId && !i.launching))
        message.items = drafts.map((d) => {
          const prev = prior?.items?.find(
            (i) => i.projectId === d.projectId && !i.workflowId && !i.launching
          )
          return this.item({
            ...d,
            included: prev?.included ?? true,
            worktree: prev?.worktree ?? true,
            branch: prev?.branch ?? slugifyBranchName('wf/' + d.title)
          })
        })
        if (prior)
          prior.items = prior.items?.filter(
            (i) => i.workflowId || i.launching || !drafts.some((d) => d.projectId === i.projectId)
          )
      }
      if (reply.control) {
        const w = this.store.getWorkflow(reply.control.workflowId)
        if (
          !w ||
          w.review ||
          w.updatedAt !== reply.control.updatedAt ||
          w.currentStageIndex !== reply.control.stage ||
          w.status !== (reply.control.action === 'stop' ? 'running' : 'failed')
        )
          throw Error('Open the workflow to check available actions.')
        message.control = { ...reply.control, updatedAt: w.updatedAt, stage: w.currentStageIndex }
      }
      state.messages.push(message)
    } catch (error) {
      if (!turn.signal.aborted)
        state.messages.push({
          role: 'assistant',
          failed: true,
          tools: endActivity(state.liveTools),
          text: error instanceof Error ? error.message : String(error)
        })
    } finally {
      if (this.turn === turn) {
        this.turn = undefined
        delete state.liveTools
        delete state.preview
        state.busy = false
        this.save()
      }
    }
  }

  async execute(revision: number, input: unknown, harnesses: HarnessStatus[]): Promise<void> {
    const cmd = kingCommand.parse(input)
    const s = this.state
    if (revision !== s.revision) throw Error('This view changed. Review it again.')
    if (this.launching) throw Error('Workflow creation in progress.')
    this.installed = harnesses.filter((h) => h.installed).map((h) => h.id)
    if (cmd.type === 'cancel' || cmd.type === 'clear') {
      this.turn?.abort()
      this.turn = undefined
      s.busy = false
      if (cmd.type === 'cancel' && s.messages.at(-1)?.role === 'user')
        s.messages.push({
          role: 'assistant',
          text: 'Reply stopped.',
          tools: endActivity(s.liveTools)
        })
      delete s.liveTools
      delete s.preview
      if (cmd.type === 'clear') {
        delete s.summary
        s.messages = []
        s.selected = []
      }
    } else if (s.busy) throw Error('Wait for the reply or cancel it first.')
    else if (cmd.type === 'select') {
      if (cmd.ids.some((id) => !this.store.getProject(id))) throw Error('Project unavailable.')
      s.selected = [...new Set(cmd.ids)]
    } else if (cmd.type === 'settings') s.settings = cmd.settings
    else if (cmd.type === 'retry_reply') {
      const previous = s.messages.at(-2)
      if (
        !s.messages.at(-1)?.failed ||
        previous?.role !== 'user' ||
        JSON.stringify(previous.targetIds) !== JSON.stringify(s.selected)
      )
        throw Error('Review the current project selection before sending another message.')
      return this.send(previous.text, harnesses, true)
    } else if (cmd.type === 'send') return this.send(cmd.text, harnesses)
    else if ('index' in cmd) {
      const m = s.messages[cmd.index]
      if (!m || m.role !== 'assistant') throw Error('Message unavailable.')
      if (cmd.type === 'discard') {
        m.items = m.items?.filter((i) => i.workflowId)
        delete m.control
        delete m.catalog
      } else if (cmd.type === 'apply_catalog') {
        if (!m.catalog) throw Error('No pending catalog proposal.')
        const catalog = resolveCatalog(
          this.app,
          this.installed,
          new Set(s.selected),
          m.catalog,
          cmd.draft
        )
        const { agents, templates, items } = catalog
        const prepared = items.map((i) =>
          this.item(
            { ...i, included: true, worktree: true, branch: slugifyBranchName('wf/' + i.title) },
            undefined,
            catalog
          )
        )
        this.store.saveCatalog(agents, templates)
        delete m.catalog
        m.applied = [...agents, ...templates].map((a) => a.name)
        if (prepared.length) m.items = prepared
      } else if (cmd.type === 'confirm') {
        const c = m.control
        const w = c && this.store.getWorkflow(c.workflowId)
        if (
          !c ||
          !w ||
          w.updatedAt !== c.updatedAt ||
          w.currentStageIndex !== c.stage ||
          w.status !== (c.action === 'stop' ? 'running' : 'failed')
        )
          throw Error('Workflow changed. Request a new confirmation.')
        delete m.control
        this.save()
        if (c.action === 'stop') await this.app.stop(w.id)
        else await this.app.retry(w.id, c.stage)
        return
      } else {
        const pending = m.items?.filter((i) => !i.workflowId && !i.launching)
        if (!pending?.length) throw Error('No pending proposal.')
        if (cmd.type === 'edit') {
          if (cmd.items.length !== pending.length) throw Error('Proposal changed.')
          const replacements = cmd.items.map((draft, k) => {
            const prev = pending[k]
            if (draft.projectId !== prev.projectId) throw Error('Project changed.')
            if (!draft.included && !s.selected.includes(prev.projectId))
              return { ...prev, included: false }
            if (draft.templateId !== prev.templateId)
              draft.rationale = 'Template selected manually.'
            return this.item(draft, prev)
          })
          validateDependencies([
            ...replacements.filter((i) => i.included),
            ...m.items!.filter((i) => i.workflowId)
          ])
          m.items = m.items?.map((i) => replacements.find((r) => r.id === i.id) ?? i)
        } else if (cmd.type === 'start')
          return this.launch(
            pending.filter((i) => i.included),
            m.items!
          )
      }
    }
    this.save()
  }

  private async launch(items: KingItem[], all: KingItem[]): Promise<void> {
    if (!items.length) throw Error('Include at least one project.')
    validateDependencies([...items, ...all.filter((i) => i.workflowId)])
    for (const item of items) {
      if (item.dependencies?.some((edge) => !this.state.selected.includes(edge.projectId))) {
        throw Error('Select all required projects before starting.')
      }
    }
    const paths = new Set<string>()
    const jobs = items.map((i) => {
      const { project, template, agents, fingerprint } = this.resolve(i)
      if (this.store.listWorkflows().some((w) => w.kingItemId === i.id))
        throw Error('Already launched.')
      if (fingerprint !== i.fingerprint)
        throw Error('Project or template changed. Edit and save the proposal again.')
      if (
        template.stages.some(
          (s, k) =>
            (s.agentId && !agents[k]) ||
            !this.installed.includes(agents[k]?.harnessId ?? s.harnessId)
        )
      )
        throw Error('An agent or CLI is missing. Check the template.')
      if (
        i.worktree &&
        (!project.isGitRepo || !i.branch || slugifyBranchName(i.branch) !== i.branch)
      )
        throw Error('Use a valid lowercase worktree branch.')
      const path = realpathSync(project.path)
      if (
        !i.worktree &&
        (paths.has(path) ||
          this.store
            .listSessions()
            .some((s) => s.projectId === project.id && !s.workingDir && s.isRunning) ||
          this.store
            .listWorkflows()
            .some(
              (w) =>
                !w.worktreePath &&
                ['running', 'waiting_approval'].includes(w.status) &&
                this.store.getProject(w.projectId)?.path === project.path
            ))
      )
        throw Error('Checkout in use. Choose a worktree or finish the existing workflow.')
      if (!i.worktree) paths.add(path)
      return { i, template }
    })
    this.launching = true
    this.state.busy = true
    for (const i of items) {
      i.launching = true
      delete i.error
    }
    try {
      this.save()
      const started = new Map<string, Promise<void>>()
      const launchOne = (i: KingItem): Promise<void> => {
        if (i.workflowId) return Promise.resolve()
        const existing = started.get(i.id)
        if (existing) return existing
        const job = (async () => {
          try {
            const { template } = jobs.find((j) => j.i === i)!
            const dependencies = await Promise.all(
              (i.dependencies ?? []).map(async (edge) => {
                const source = all.find((x) => x.projectId === edge.projectId)!
                await launchOne(source)
                if (!source.workflowId || !this.store.getWorkflow(source.workflowId))
                  throw Error('Required workflow unavailable. Check the parent workflow.')
                return {
                  workflowId: source.workflowId,
                  title: this.store.getProject(source.projectId)!.name + ' · ' + source.title,
                  shareResult: edge.shareResult
                }
              })
            )
            const w = await this.app.create(
              {
                projectId: i.projectId,
                templateId: i.templateId,
                title: i.title,
                goal: i.goal,
                stages: template.stages,
                useWorktree: i.worktree,
                worktreeBranch: i.branch
              },
              i.id,
              dependencies.length ? dependencies : undefined
            )
            i.workflowId = w.id
            i.launching = false
            this.save()
            if (!dependencies.length)
              void this.app.run(w.id, 0).catch((error) => {
                i.error = String(error)
                this.save()
              })
          } catch (error) {
            i.launching = false
            i.error = String(error)
          }
        })()
        started.set(i.id, job)
        return job
      }
      await Promise.all(items.map(launchOne))
    } finally {
      this.launching = false
      this.state.busy = false
      this.save()
    }
  }
}
