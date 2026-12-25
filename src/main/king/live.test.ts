import { expect, it, vi } from 'vitest'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { LocalStore } from '../storage/store'
import { SessionManager } from '../harnesses/session-manager'
import { WorkflowRunner } from '../workflows/workflow-runner'
import { ApplicationCommands } from '../commands/application'
import { KingService } from './service'
import type { HarnessId } from '../../shared/types'

// Opt in only. This uses the local CLI subscription and sends synthetic projects.
const harness = process.env.COTM_LIVE_HARNESS as HarnessId | undefined
it.runIf(Boolean(harness))(
  'reads two Git projects, proposes a feature and runs both approved changes in isolated worktrees',
  async () => {
    const root = mkdtempSync(join(tmpdir(), 'king-live-'))
    const store = new LocalStore(join(root, 'data'))
    const sessions = new SessionManager(store, () => {})
    const runner = new WorkflowRunner(store, sessions, () => {}, join(root, 'trees'))
    const king = new KingService(store, new ApplicationCommands(store, runner), () => {})
    try {
      const harnesses = await sessions.getHarnesses()
      const cli = harnesses.find((h) => h.id === harness && h.installed)
      if (!cli) throw Error('Install the selected CLI before running this test.')
      const model = process.env.COTM_LIVE_MODEL || ''
      for (const id of ['api', 'web']) {
        const path = join(root, id)
        mkdirSync(path)
        const git = (...args: string[]) => execFileSync('git', args, { cwd: path })
        git('init', '-q')
        writeFileSync(
          join(path, 'README.md'),
          id === 'api'
            ? 'Public feature flags for the API.'
            : 'User interface feature flags for the browser.'
        )
        writeFileSync(join(path, 'flags.json'), '{"coupons":false}\n')
        git('add', '.')
        git(
          '-c',
          'user.name=Fixture',
          '-c',
          'user.email=fixture@example.invalid',
          'commit',
          '-qm',
          'Fixture'
        )
        store.upsertProject({ id, path, name: id, isGitRepo: true, createdAt: 1, updatedAt: 1 })
      }
      store.saveWorkflowTemplate({
        id: 'toggle',
        name: 'Toggle feature',
        description: 'Enable a single JSON flag.',
        stages: [
          {
            id: 'toggle',
            name: 'Enable',
            harnessId: cli.id,
            model,
            permissionMode: 'ask',
            gate: 'human',
            includeGitDiff: false,
            instruction:
              'In this temporary fixture change only flags.json to {"coupons":true} using the built-in file editor. Do not use terminal commands or commit. Stop when done.'
          }
        ]
      })
      await king.execute(
        0,
        { type: 'settings', settings: { model, harness, instructions: '', skillIds: [] } },
        harnesses
      )
      await king.execute(king.state.revision, { type: 'select', ids: ['api', 'web'] }, harnesses)
      await king.execute(
        king.state.revision,
        {
          type: 'send',
          text: 'Read README.md in both selected projects with projects_read_file, then use workflows_propose to prepare enabling coupons in flags.json for both projects. Use the toggle template for each. The web project must wait for api and receive its final reply. Set dependencies on web to [{ "projectId": "api", "shareResult": true }]. No other changes.'
        },
        harnesses
      )
      const reply = king.state.messages.at(-1)!
      expect(reply.items, reply.text).toHaveLength(2)
      expect(
        reply.tools?.filter((t) => t.input === 'projects.read_file' && t.status === 'completed')
          .length
      ).toBeGreaterThanOrEqual(2)
      expect(store.listWorkflows()).toHaveLength(0)
      expect(reply.items?.every((i) => i.templateId === 'toggle' && i.worktree)).toBe(true)
      expect(reply.items?.find((i) => i.projectId === 'web')?.dependencies).toEqual([
        { projectId: 'api', shareResult: true }
      ])
      await king.execute(king.state.revision, { type: 'start', index: 1 }, harnesses)
      expect(store.listWorkflows()).toHaveLength(2)
      await vi.waitFor(
        () =>
          expect(
            store
              .listWorkflows()
              .every(
                (w) =>
                  w.status === 'completed' ||
                  w.status === 'failed' ||
                  sessions.getPendingPermissions(w.stages[0].sessionId).length
              )
          ).toBe(true),
        { timeout: 90000, interval: 300 }
      )
      const web = store.listWorkflows().find((w) => w.projectId === 'web')!
      const api = store.listWorkflows().find((w) => w.projectId === 'api')!
      expect(web.stages[0].startedAt).toBeGreaterThanOrEqual(api.stages[0].completedAt!)
      expect(web.handoffs?.[0].result).toBeTruthy()
      for (const w of store.listWorkflows()) {
        expect(w.status, w.stages[0].error ?? w.stages[0].outputSummary).toBe('completed')
        expect(JSON.parse(readFileSync(join(w.worktreePath!, 'flags.json'), 'utf8')).coupons).toBe(
          true
        )
        expect(
          JSON.parse(readFileSync(join(root, w.projectId, 'flags.json'), 'utf8')).coupons
        ).toBe(false)
      }
    } finally {
      king.shutdown()
      await sessions.disposeAll()
      rmSync(root, { recursive: true, force: true })
    }
  },
  180000
)

it.runIf(Boolean(harness))(
  'prepares a linked agent and template through the live catalog tool',
  async () => {
    const root = mkdtempSync(join(tmpdir(), 'king-catalog-'))
    const store = new LocalStore(root)
    const sessions = new SessionManager(store, () => {})
    const runner = new WorkflowRunner(store, sessions, () => {}, join(root, 'trees'))
    const king = new KingService(store, new ApplicationCommands(store, runner), () => {})
    try {
      const harnesses = await sessions.getHarnesses()
      const model = process.env.COTM_LIVE_MODEL || ''
      await king.execute(
        0,
        { type: 'settings', settings: { model, harness, instructions: '', skillIds: [] } },
        harnesses
      )
      const count = store.listAgents().length
      await king.execute(
        king.state.revision,
        {
          type: 'send',
          text:
            'Use catalog_propose to create an agent named Fixture Inspector using ' +
            harness +
            ' with ask permission and a system prompt for inspecting JSON. Also create a template named Inspect Fixture with one stage using that new agent to inspect a JSON file. Do not start any workflows.'
        },
        harnesses
      )
      const reply = king.state.messages.at(-1)!
      expect(reply.catalog, reply.text).toBeDefined()
      expect(store.listAgents()).toHaveLength(count)
      const { agents, templates } = reply.catalog!
      expect(agents).toHaveLength(1)
      expect(templates).toHaveLength(1)
      expect(templates[0].stages[0].agentId).toBe(agents[0].id)
      await king.execute(
        king.state.revision,
        { type: 'apply_catalog', index: 1, draft: { agents, templates } },
        harnesses
      )
      const saved = store.listWorkflowTemplates().find((t) => t.name === 'Inspect Fixture')!
      expect(store.getAgent(saved.stages[0].agentId!)?.name).toBe('Fixture Inspector')
      expect(store.listWorkflows()).toHaveLength(0)
    } finally {
      king.shutdown()
      await sessions.disposeAll()
      rmSync(root, { recursive: true, force: true })
    }
  },
  120000
)
