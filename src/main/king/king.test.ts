import { afterEach, describe, expect, it, vi } from 'vitest'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { KingCommand } from '../../shared/king'
import type { HarnessStatus } from '../../shared/types'
import { LocalStore } from '../storage/store'
import { WorkflowRunner } from '../workflows/workflow-runner'
import { SessionManager } from '../harnesses/session-manager'
import { KingService } from './service'
import { inspectProject } from '../commands/project-inspection'
import { ApplicationCommands } from '../commands/application'
import { scopedCommands } from '../commands/scoped-commands'
import { startKingServer } from '../mcp/king-server'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import type { McpServerConfig } from '../../shared/types'
import { kingProfile } from './isolation'
import { converse } from './chat'

const dirs: string[] = []
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})
const harnesses: HarnessStatus[] = [
  { id: 'antigravity', label: 'Test', binaryName: 'test', installed: true }
]
const proposed = ['a', 'b'].map((projectId) => ({
  projectId,
  templateId: 'tpl-plan-implement-review',
  title: 'Feature',
  goal: 'Demo goal',
  rationale: 'Needs planning.'
}))
function setup(chat: typeof converse = async () => ({ text: 'Ready', propose: proposed })) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'king-test-')))
  dirs.push(root)
  const store = new LocalStore(root)
  for (const id of ['a', 'b']) {
    const path = join(root, id)
    mkdirSync(path)
    store.upsertProject({
      id,
      name: 'Duplicate',
      path,
      isGitRepo: false,
      createdAt: 1,
      updatedAt: 1
    })
  }
  const sessions = new SessionManager(store, () => {})
  const turns = vi.spyOn(sessions, 'runTurnAndWait').mockImplementation(() => new Promise(() => {}))
  const runner = new WorkflowRunner(store, sessions, () => {}, join(root, 'trees'))
  const service = new KingService(store, new ApplicationCommands(store, runner), () => {}, chat)
  const run = (cmd: KingCommand, rev = service.state.revision) =>
    service.execute(rev, cmd, harnesses)
  const plan = async () => {
    await run({ type: 'select', ids: ['a', 'b'] })
    await run({ type: 'send', text: 'Plan this change' })
  }
  return { root, store, service, runner, turns, run, plan }
}

describe('King of the Monkeys', () => {
  it('requires a reviewed click, starts independent sessions once and clears context without touching runs', async () => {
    const { plan, run, service, store, turns, root } = setup()
    await plan()
    expect(store.listWorkflows()).toHaveLength(0)
    expect(store.listSessions()).toHaveLength(0)
    const rev = service.state.revision
    const launch = run({ type: 'start', index: 1 }, rev)
    await expect(run({ type: 'start', index: 1 }, rev)).rejects.toThrow('changed')
    await launch
    expect(turns).toHaveBeenCalledTimes(2)
    expect(store.listSessions()).toHaveLength(6)
    expect(new LocalStore(root).readKing().messages[1].items?.every((i) => i.workflowId)).toBe(true)
    await run({ type: 'clear' })
    expect(store.readKing().messages).toEqual([])
    expect(store.listWorkflows()).toHaveLength(2)
  })
  it('preserves excluded projects and rejects stale templates', async () => {
    const { plan, run, service, store } = setup()
    await plan()
    const items = service.state.messages[1].items!.map((i) => ({
      ...i,
      included: i.projectId === 'a',
      title: 'Edited'
    }))
    const tpl = store.saveWorkflowTemplate({ ...store.listWorkflowTemplates()[0], id: 'custom' })
    items[0].templateId = tpl.id
    await run({ type: 'edit', index: 1, items })
    store.saveWorkflowTemplate({ ...tpl, stages: tpl.stages.slice(0, 1) })
    await expect(run({ type: 'start', index: 1 })).rejects.toThrow('changed')
    expect(store.listWorkflows()).toHaveLength(0)
    await run({ type: 'edit', index: 1, items })
    await run({ type: 'start', index: 1 })
    expect(store.listWorkflows().map((w) => w.title)).toEqual(['Edited'])
    expect(service.state.messages[1].items![1].workflowId).toBeUndefined()
  })
  it('keeps a successful launch when another worktree cannot be created', async () => {
    const { plan, run, store, service } = setup()
    for (const p of store.listProjects()) {
      const git = (...args: string[]) => execFileSync('git', args, { cwd: p.path })
      git('init', '-q')
      if (p.id === 'a')
        git(
          '-c',
          'user.name=Tests',
          '-c',
          'user.email=test@example.invalid',
          'commit',
          '--allow-empty',
          '-m',
          'Initial'
        )
      store.upsertProject({ ...p, isGitRepo: true })
    }
    await plan()
    await run({ type: 'start', index: 1 })
    expect(store.listWorkflows()).toHaveLength(1)
    const wf = store.listWorkflows()[0]
    expect(wf.worktreePath).toBeTruthy()
    expect(store.getSession(wf.stages[0].sessionId)?.workingDir).toBe(wf.worktreePath)
    expect(service.state.messages[1].items![1].error).toBeTruthy()
  })
  it('ignores late replies after a clear', async () => {
    let finish!: (v: { text: string }) => void
    const { run, service } = setup(
      () =>
        new Promise((resolve) => {
          finish = resolve
        })
    )
    const pending = run({ type: 'send', text: 'Question' })
    await run({ type: 'clear' })
    finish({ text: 'Stale' })
    await pending
    expect(service.state.messages).toEqual([])
  })
  it('rejects proposals outside selection and cannot execute a forged command', async () => {
    const { run, store, service } = setup()
    await run({ type: 'select', ids: ['a'] })
    await run({ type: 'send', text: 'Prepare' })
    expect(service.state.messages[1].items).toBeUndefined()
    await expect(run({ type: 'start', index: 1 })).rejects.toThrow()
    expect(store.listSessions()).toEqual([])
  })
  it('blocks traversal, symlinks, secrets and nested unselected roots', async () => {
    const { store, root } = setup()
    const p = store.getProject('a')!
    writeFileSync(join(p.path, 'README.md'), 'Hello')
    symlinkSync(join(root, 'b'), join(p.path, 'outside'))
    mkdirSync(join(p.path, 'nested'))
    writeFileSync(join(p.path, 'nested', 'data.txt'), 'Private')
    writeFileSync(join(p.path, '.env'), 'Private')
    expect(await inspectProject(p, 'README.md')).toBe('Hello')
    expect(await inspectProject(p, '', undefined, [join(p.path, 'nested')])).toBe('README.md')
    for (const path of ['../b', 'outside', '.env', '/etc/hosts', 'nested/data.txt'])
      await expect(inspectProject(p, path, undefined, [join(p.path, 'nested')])).rejects.toThrow()
  })
  it.runIf(process.platform === 'darwin')(
    'denies native reads even for selected project files',
    () => {
      const { root } = setup()
      const file = join(root, 'a', 'README.md')
      writeFileSync(file, 'Fixture')
      const profile = kingProfile('/bin/cat', root, [join(root, 'a')], false)
      expect(() =>
        execFileSync('/usr/bin/sandbox-exec', ['-p', profile, '/bin/cat', file], { stdio: 'pipe' })
      ).toThrow()
    }
  )
})

describe('King controls and recovery', () => {
  it('requires confirmation to stop a manual run, ignores late completion and retries the failed stage once', async () => {
    let workflowId = ''
    let action: 'stop' | 'retry' = 'stop'
    const { runner, turns, store, run } = setup(async (_state, _harness, _projects, commands) => {
      await commands.invoke('workflows.request_' + action, { workflowId })
      return { text: 'Confirm?', ...commands.finish() }
    })
    let finish!: () => void
    turns.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = () => resolve({ content: 'Late completion' })
        })
    )
    const w = await runner.createWorkflow({
      projectId: 'a',
      goal: 'Manual',
      stages: store.listWorkflowTemplates()[1].stages
    })
    workflowId = w.id
    const pending = runner.runStage(w.id, 0)
    await run({ type: 'send', text: 'Stop the manual run' })
    expect(store.getWorkflow(w.id)?.status).toBe('running')
    await run({ type: 'confirm', index: 1 })
    finish()
    await pending
    expect(store.getWorkflow(w.id)?.status).toBe('failed')
    expect(turns).toHaveBeenCalledTimes(1)
    action = 'retry'
    await run({ type: 'send', text: 'Retry this stage' })
    turns.mockResolvedValueOnce({ content: '', error: 'Still failed' })
    await run({ type: 'confirm', index: 3 })
    await expect(run({ type: 'confirm', index: 3 })).rejects.toThrow()
    expect(turns).toHaveBeenCalledTimes(2)
    expect(store.getWorkflow(w.id)?.currentStageIndex).toBe(0)
  })
  it('reconciles a reserved item with the existing workflow on restart without replay', async () => {
    const { service, store, runner, plan } = setup()
    await plan()
    const item = service.state.messages[1].items![0]
    item.launching = true
    store.saveKing(service.state)
    const w = await runner.createWorkflow({
      projectId: 'a',
      goal: 'Existing',
      stages: store.listWorkflowTemplates()[0].stages,
      kingItemId: item.id
    })
    const restored = new KingService(store, new ApplicationCommands(store, runner), () => {})
    expect(restored.state.messages[1].items![0].workflowId).toBe(w.id)
    expect(store.listWorkflows()).toHaveLength(1)
  })
})

async function connect(config: McpServerConfig) {
  const client = new Client({ name: 'cotm-tests', version: '1' })
  await client.connect(
    new StreamableHTTPClientTransport(new URL(config.url!), {
      requestInit: { headers: config.headers }
    })
  )
  return client
}

it.runIf(process.platform === 'darwin')(
  'streams ordinary text and handles an MCP proposal in one restricted adapter turn',
  async () => {
    const { store, service, run, runner } = setup()
    await run({ type: 'select', ids: ['a'] })
    writeFileSync(join(store.getProject('a')!.path, 'README.md'), 'Demo fixture')
    const signal = new AbortController().signal
    const commands = scopedCommands(
      new ApplicationCommands(store, runner),
      ['antigravity'],
      ['a'],
      signal
    )
    const ask = vi.fn()
    let endpoint = ''
    const reply = await converse(
      service.state,
      { ...harnesses[0], executablePath: '/bin/cat' },
      store.listProjects(),
      commands,
      signal,
      undefined,
      (id) => ({
        id,
        async cancel() {},
        async dispose() {},
        async sendPrompt(prompt, config, callbacks) {
          ask()
          expect(config.strictMcp).toBe(true)
          expect(config.kingProfile).toBeTruthy()
          expect(config.nativeSessionId).toBeUndefined()
          expect(config.systemPrompt).toContain('workflows_propose')
          expect(prompt).not.toContain('Demo fixture')
          expect((await callbacks.onPermissionRequest({ title: 'write', options: [] })).kind).toBe(
            'deny'
          )
          const server = config.mcpServers![0]
          endpoint = server.url!
          const client = await connect(server)
          try {
            const read = await client.callTool({
              name: 'projects_read_file',
              arguments: { projectId: 'a', path: 'README.md' }
            })
            expect(JSON.stringify(read.content)).toContain('Demo fixture')
            const proposal = await client.callTool({
              name: 'workflows_propose',
              arguments: { items: [proposed[0]] }
            })
            expect(proposal.isError).toBeFalsy()
            callbacks.onEvent({ type: 'message.delta', text: 'Ready for review.' })
          } finally {
            await client.close()
          }
        }
      })
    )
    expect(ask).toHaveBeenCalledTimes(1)
    expect(reply).toEqual({ text: 'Ready for review.', propose: [proposed[0]] })
    expect(store.listWorkflows()).toHaveLength(0)
    await expect(fetch(endpoint)).rejects.toThrow()
  }
)
it('only shares detailed stage output on request for a selected project', async () => {
  const { store, runner, run, service } = setup(async (_state, _harness, _projects, commands) => {
    const catalog = await commands.invoke('workflows.list', {})
    expect(JSON.stringify(catalog)).not.toContain('Selected output')
    expect(await commands.invoke('workflows.get', { workflowId: a.id })).toMatchObject([
      { output: 'Selected output' }
    ])
    await expect(commands.invoke('workflows.get', { workflowId: b.id })).rejects.toThrow('Select')
    return { text: 'Status checked' }
  })
  const stages = store.listWorkflowTemplates()[0].stages.slice(0, 1)
  const a = await runner.createWorkflow({ projectId: 'a', goal: 'First', stages })
  const b = await runner.createWorkflow({ projectId: 'b', goal: 'Second', stages })
  a.stages[0].outputSummary = 'Selected output'
  store.upsertWorkflow(a)
  await run({ type: 'select', ids: ['a'] })
  await run({ type: 'send', text: 'How did the first stage go?' })
  expect(service.state.messages.at(-1)?.text).toBe('Status checked')
})

describe('Turn-scoped MCP server', () => {
  it('restricts discovery, scopes reads, and never accepts execution through the model connection', async () => {
    const { store, runner } = setup()
    const turn = new AbortController()
    const commands = scopedCommands(
      new ApplicationCommands(store, runner),
      ['antigravity'],
      ['a'],
      turn.signal
    )
    const server = await startKingServer(commands, turn.signal)
    try {
      const client = await connect(server.config)
      try {
        const { tools } = await client.listTools()
        expect(tools.map((t) => t.name)).toEqual([
          'projects_list',
          'projects_inspect',
          'projects_read_file',
          'templates_list',
          'templates_get',
          'agents_list',
          'agents_get',
          'catalog_propose',
          'workflows_list',
          'workflows_get',
          'workflows_propose',
          'workflows_request_stop',
          'workflows_request_retry'
        ])
        for (const [name, args] of [
          ['catalog_apply', {}],
          ['catalog_propose', { agents: [{ id: 'agent-planner', skillIds: ['private'] }] }],
          ['catalog_propose', { agents: [{ id: 'agent-planner', mcpServerIds: ['private'] }] }],
          [
            'catalog_propose',
            {
              templates: [
                {
                  id: 'new:broken',
                  name: 'Missing agent',
                  stages: [{ agentId: 'no-agent', name: 'Test', instruction: 'Test' }]
                }
              ]
            }
          ],
          ['workflows_start', {}],
          ['workflows_confirm', {}],
          ['projects_inspect', { projectId: 'b' }],
          ['projects_read_file', { projectId: 'a', path: '../b' }],
          ['workflows_propose', { items: proposed }],
          ['workflows_propose', { items: [{ ...proposed[0], autoStart: true }] }],
          ['workflows_propose', { items: [{ ...proposed[0], templateId: 'missing' }] }]
        ] as const) {
          expect((await client.callTool({ name, arguments: args })).isError).toBe(true)
        }
        const list = await client.callTool({ name: 'projects_list', arguments: {} })
        expect(JSON.stringify(list)).not.toContain(store.listProjects()[0].path)
        const agents = await client.callTool({
          name: 'agents_get',
          arguments: { agentId: store.listAgents()[0].id }
        })
        expect(agents.isError).toBeFalsy()
        expect(JSON.stringify(agents)).not.toContain('systemPrompt')
        const request = { name: 'workflows_propose', arguments: { items: [proposed[0]] } }
        expect((await client.callTool(request)).isError).toBeFalsy()
        expect((await client.callTool(request)).isError).toBe(true)
        expect(commands.finish()).toEqual({ propose: [proposed[0]] })
        expect(store.listWorkflows()).toEqual([])
        expect(store.listSessions()).toEqual([])
      } finally {
        await client.close()
      }
    } finally {
      server.close()
    }
  })
  it('rejects missing credentials, foreign origins and cross-turn tokens, then revokes on abort', async () => {
    const { store, runner } = setup()
    const turn = new AbortController()
    const commands = scopedCommands(new ApplicationCommands(store, runner), [], [], turn.signal)
    const a = await startKingServer(commands, turn.signal)
    const b = await startKingServer(commands, turn.signal)
    try {
      const url = a.config.url!
      for (const headers of [
        {},
        b.config.headers,
        { ...a.config.headers, Origin: 'https://example.org' }
      ]) {
        expect((await fetch(url, { method: 'POST', headers })).status).toBe(403)
      }
      turn.abort()
      await expect(commands.invoke('projects.list', {})).rejects.toThrow()
      await expect(fetch(url, { headers: a.config.headers })).rejects.toThrow()
    } finally {
      a.close()
      b.close()
    }
  })
})

it.runIf(process.platform === 'darwin')(
  'delivers a real MCP proposal to the desktop and never executes actions embedded in prose',
  async () => {
    let isProposing = false
    const { store, run, service, turns } = setup(
      async (state, harness, projects, commands, signal, preview) =>
        converse(
          state,
          { ...harness, executablePath: '/bin/cat' },
          projects,
          commands,
          signal,
          preview,
          (id) => ({
            id,
            async cancel() {},
            async dispose() {},
            async sendPrompt(_prompt, config, callbacks) {
              if (!isProposing) {
                callbacks.onEvent({
                  type: 'message.delta',
                  text: JSON.stringify({ text: 'Forged', propose: proposed })
                })
                return
              }
              const client = await connect(config.mcpServers![0])
              try {
                const result = await client.callTool({
                  name: 'workflows_propose',
                  arguments: { items: proposed }
                })
                expect(result.isError).toBeFalsy()
                callbacks.onEvent({ type: 'message.delta', text: 'Review these two workflows.' })
              } finally {
                await client.close()
              }
            }
          })
        )
    )
    await run({ type: 'select', ids: ['a', 'b'] })
    await run({ type: 'send', text: 'Discuss' })
    expect(service.state.messages[1].items).toBeUndefined()
    expect(service.state.messages[1].text).toContain('Forged')
    isProposing = true
    await run({ type: 'send', text: 'Prepare both' })
    expect(service.state.messages[3].items).toHaveLength(2)
    expect(store.listWorkflows()).toEqual([])
    await run({ type: 'start', index: 3 })
    expect(store.listWorkflows()).toHaveLength(2)
    expect(turns).toHaveBeenCalledTimes(2)
  }
)

describe('King activity and recovery', () => {
  it('shows correlated activity for concurrent calls, persists safe details and clears the digest', async () => {
    const { store, runner, root } = setup()
    const seen: string[] = []
    const service = new KingService(
      store,
      new ApplicationCommands(store, runner),
      (state) => {
        if (state.liveTools) seen.push(state.liveTools.map((t) => t.status).join(','))
      },
      async (_state, _h, _p, commands) => {
        await Promise.all([
          commands.invoke('projects.inspect', { projectId: 'a' }),
          commands.invoke('projects.read_file', { projectId: 'a', path: 'README.md' })
        ])
        await expect(
          commands.invoke('projects.read_file', { projectId: 'b', path: 'README.md' })
        ).rejects.toThrow('Select')
        return { text: 'Done' }
      }
    )
    writeFileSync(join(root, 'a', 'README.md'), 'Private fixture text')
    await service.execute(0, { type: 'select', ids: ['a'] }, harnesses)
    for (let n = 0; n < 25; n++)
      service.state.messages.push({ role: 'user', text: 'Decision ' + n })
    await service.execute(1, { type: 'send', text: 'Check' }, harnesses)
    expect(seen).toContain('running,running')
    const state = new LocalStore(root).readKing()
    const tools = state.messages.at(-1)?.tools!
    expect(tools.map((t) => t.status)).toEqual(['completed', 'completed', 'failed'])
    expect(new Set(tools.map((t) => t.id)).size).toBe(3)
    expect(tools[1].title).toContain('README.md')
    expect(JSON.stringify(state)).not.toContain('Private fixture text')
    expect(state.liveTools).toBeUndefined()
    expect(state.summary?.count).toBe(2)
    await service.execute(state.revision, { type: 'clear' }, harnesses)
    expect(store.readKing().summary).toBeUndefined()
  })
  it('retries a transient read once without retrying a denied read', async () => {
    const { store, runner } = setup()
    const app = new ApplicationCommands(store, runner)
    const read = vi
      .spyOn(app, 'inspect')
      .mockRejectedValueOnce(Object.assign(new Error(), { code: 'EBUSY' }))
      .mockResolvedValueOnce('Example')
      .mockRejectedValueOnce(Object.assign(new Error(), { code: 'EACCES' }))
    const commands = scopedCommands(app, [], ['a'], new AbortController().signal)
    await expect(commands.invoke('projects.inspect', { projectId: 'a' })).resolves.toMatchObject({
      content: 'Example'
    })
    await expect(commands.invoke('projects.inspect', { projectId: 'a' })).rejects.toThrow(
      'File unavailable'
    )
    expect(read).toHaveBeenCalledTimes(3)
  })
  it('allows explicit retry only for the latest failure and the original selection', async () => {
    let calls = 0
    const { run, service, store } = setup(async () => {
      if (++calls === 1) throw Error('Disconnected')
      return { text: 'Recovered' }
    })
    await run({ type: 'select', ids: ['a'] })
    await run({ type: 'send', text: 'Plan' })
    expect(service.state.messages.at(-1)?.failed).toBe(true)
    await run({ type: 'select', ids: ['b'] })
    await expect(run({ type: 'retry_reply' })).rejects.toThrow('selection')
    await run({ type: 'select', ids: ['a'] })
    await run({ type: 'retry_reply' })
    expect(service.state.messages.map((m) => m.text)).toEqual(['Plan', 'Recovered'])
    await expect(run({ type: 'retry_reply' })).rejects.toThrow()
    expect(store.listWorkflows()).toHaveLength(0)
  })
  it('interrupts a running tool on cancellation and ignores late completion', async () => {
    const { store, runner } = setup()
    const app = new ApplicationCommands(store, runner)
    let done!: (result: string) => void
    vi.spyOn(app, 'inspect').mockImplementation(
      () =>
        new Promise((resolve) => {
          done = resolve
        })
    )
    const service = new KingService(
      store,
      app,
      () => {},
      async (_s, _h, _p, commands) => {
        await commands.invoke('projects.inspect', { projectId: 'a' })
        return { text: 'Late' }
      }
    )
    await service.execute(0, { type: 'select', ids: ['a'] }, harnesses)
    const pending = service.execute(1, { type: 'send', text: 'Read' }, harnesses)
    await service.execute(2, { type: 'cancel' }, harnesses)
    done('Late')
    await pending
    expect(service.state.messages.at(-1)?.tools?.[0]).toMatchObject({
      status: 'failed',
      output: 'Interrupted'
    })
    expect(service.state.liveTools).toBeUndefined()
  })
})

describe('Coordinated workflows', () => {
  it.each([true, false])(
    'waits for success after retry and respects sharing=%s',
    async (shareResult) => {
      const { plan, run, turns, runner, service, store } = setup()
      await plan()
      const template = store.listWorkflowTemplates()[0]
      store.saveWorkflowTemplate({ ...template, id: 'single', stages: template.stages.slice(0, 1) })
      const items = service.state.messages[1].items!.map((i) => ({
        ...i,
        templateId: 'single',
        dependencies: i.projectId === 'a' ? [{ projectId: 'b', shareResult }] : []
      }))
      await run({ type: 'edit', index: 1, items })
      turns.mockResolvedValueOnce({ content: '', error: 'Try again' })
      await run({ type: 'start', index: 1 })
      const parent = store.listWorkflows().find((w) => w.projectId === 'b')!
      const child = store.listWorkflows().find((w) => w.projectId === 'a')!
      expect(parent.status).toBe('failed')
      expect(child.status).toBe('draft')
      await runner.runStage(child.id, 0)
      expect(turns).toHaveBeenCalledTimes(1)
      await run({ type: 'clear' })
      turns.mockResolvedValueOnce({ content: 'API v2' + 'x'.repeat(9000) + 'private tail' })
      await runner.runStage(parent.id, 0)
      runner.resumeDependencies()
      expect(turns).toHaveBeenCalledTimes(3)
      expect(turns.mock.calls[2][0]).toBe(child.stages[0].sessionId)
      expect(turns.mock.calls[2][1].includes('API v2')).toBe(shareResult)
      expect(turns.mock.calls[2][1]).not.toContain('private tail')
    }
  )

  it('rejects cycles and excluded prerequisites before creating sessions', async () => {
    const { plan, run, service, store } = setup()
    await plan()
    const items = service.state.messages[1].items!.map((i) => ({
      ...i,
      dependencies: [{ projectId: i.projectId === 'a' ? 'b' : 'a', shareResult: false }]
    }))
    await expect(run({ type: 'edit', index: 1, items })).rejects.toThrow('circular')
    items[1].included = false
    await expect(run({ type: 'edit', index: 1, items })).rejects.toThrow('required project')
    expect(store.listSessions()).toHaveLength(0)
  })
})

describe('King catalog approvals', () => {
  const request = {
    agents: [{ id: 'new:dev', name: 'Developer', systemPrompt: 'Build the feature.' }],
    templates: [
      {
        id: 'new:build',
        name: 'Build',
        stages: [{ name: 'Implement', agentId: 'new:dev', instruction: 'Implement and test.' }]
      }
    ],
    items: [{ ...proposed[0], templateId: 'new:build' }]
  }
  const configure = (input: unknown) =>
    setup(async (_s, _h, _p, commands) => {
      const result = await commands.invoke('catalog.propose', input)
      expect(result).toEqual({ status: 'awaiting_user_confirmation' })
      return { text: 'Review changes', ...commands.finish() }
    })
  it('saves linked resources together, then requires a separate click for the feature', async () => {
    const { plan, store, run, service, root, turns } = configure(request)
    const count = store.listAgents().length
    await plan()
    const m = service.state.messages[1]
    expect(store.listAgents()).toHaveLength(count)
    await expect(run({ type: 'start', index: 1 })).rejects.toThrow('pending')
    const { agents, templates } = m.catalog!
    const draft = { agents: agents.map((a) => ({ ...a, name: 'Edited developer' })), templates }
    await run({ type: 'apply_catalog', index: 1, draft })
    expect(m.catalog).toBeUndefined()
    expect(m.applied).toEqual(['Edited developer', 'Build'])
    const saved = new LocalStore(root)
    const template = saved.listWorkflowTemplates().find((t) => t.id === m.items![0].templateId)!
    const agent = saved.getAgent(template.stages[0].agentId!)!
    expect(agent.name).toBe('Edited developer')
    expect(agent.permissionMode).toBe('ask')
    expect(saved.listSessions()).toHaveLength(0)
    await expect(run({ type: 'apply_catalog', index: 1, draft })).rejects.toThrow('pending')
    await run({ type: 'start', index: 1 })
    expect(turns).toHaveBeenCalledTimes(1)
    expect(store.listSessions()[0].agentId).toBe(agent.id)
  })
  it('preserves private agent fields and copies built-in templates while retaining stage instructions', async () => {
    const { store, service, run } = configure({
      agents: [{ id: 'agent-planner', model: 'test-model' }],
      templates: [
        {
          id: 'tpl-plan-implement-review',
          name: 'My plan',
          stages: [{ id: 'stage-plan' }, { name: 'QA', instruction: 'Review' }]
        }
      ]
    })
    const prev = store.saveAgent({
      ...store.getAgent('agent-planner')!,
      skillIds: ['skill'],
      mcpServerIds: ['local'],
      strictMcp: true
    })
    await run({ type: 'send', text: 'Customize' })
    const { agents, templates } = service.state.messages[1].catalog!
    await run({ type: 'apply_catalog', index: 1, draft: { agents, templates } })
    expect(store.getAgent(prev.id)).toMatchObject({
      ...prev,
      model: 'test-model',
      updatedAt: expect.any(Number)
    })
    const original = store
      .listWorkflowTemplates()
      .find((t) => t.id === 'tpl-plan-implement-review')!
    const copy = store.listWorkflowTemplates().find((t) => t.name === 'My plan')!
    expect(copy.builtIn).toBe(false)
    expect(copy.stages[0].instruction).toBe(original.stages[0].instruction)
    expect(original.stages).toHaveLength(3)
  })
  it('rejects forged targets, broken references and stale approvals without partial changes', async () => {
    const { plan, store, run, service } = configure(request)
    await plan()
    const { agents, templates } = service.state.messages[1].catalog!
    const apply = (draft: { agents: typeof agents; templates: typeof templates }) =>
      run({ type: 'apply_catalog', index: 1, draft })
    await expect(
      apply({ agents: [{ ...agents[0], id: 'agent-planner' }], templates })
    ).rejects.toThrow('targets')
    await expect(
      apply({
        agents,
        templates: [
          { ...templates[0], stages: [{ ...templates[0].stages[0], agentId: 'missing' }] }
        ]
      })
    ).rejects.toThrow('Unknown')
    store.saveAgent({ ...store.listAgents()[0], description: 'Changed elsewhere' })
    await expect(apply({ agents, templates })).rejects.toThrow('catalog changed')
    await run({ type: 'discard', index: 1 })
    expect(store.listAgents().some((a) => a.name === 'Developer')).toBe(false)
    expect(service.state.messages[1].catalog).toBeUndefined()
  })
  it('keeps the in-memory catalog intact on a failed atomic write', async () => {
    const { plan, store, run, service, root } = configure(request)
    await plan()
    const before = store.listAgents()
    const { agents, templates } = service.state.messages[1].catalog!
    mkdirSync(join(root, 'index.json.tmp'))
    await expect(
      run({ type: 'apply_catalog', index: 1, draft: { agents, templates } })
    ).rejects.toThrow()
    expect(store.listAgents()).toEqual(before)
    expect(store.listWorkflowTemplates().some((t) => t.name === 'Build')).toBe(false)
    expect(service.state.messages[1].catalog).toBeDefined()
  })
})
