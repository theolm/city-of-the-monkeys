import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { PermissionMode, SessionStreamEvent } from '../../shared/types'
import { WorkflowRunner } from '../workflows/workflow-runner'
import { LocalStore } from '../storage/store'
import { SessionManager } from './session-manager'
import type { AgentHarnessAdapter, HarnessSessionConfig, HarnessTurnCallbacks, PermissionDecision } from './types'

describe('SessionManager live permission mode switching', () => {
  const tempDirs: string[] = []

  afterEach(() => {
    for (const dir of tempDirs.splice(0)) {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  function setupTestHarness(adapter: AgentHarnessAdapter): {
    store: LocalStore
    manager: SessionManager
    events: SessionStreamEvent[]
    projectId: string
  } {
    const dataDir = mkdtempSync(join(tmpdir(), 'cotm-sm-test-'))
    const repoDir = mkdtempSync(join(tmpdir(), 'cotm-sm-repo-'))
    tempDirs.push(dataDir, repoDir)

    const store = new LocalStore(dataDir)
    const now = Date.now()
    const project = store.upsertProject({
      id: 'proj-1',
      name: 'demo',
      path: repoDir,
      isGitRepo: false,
      createdAt: now,
      updatedAt: now
    })

    const events: SessionStreamEvent[] = []
    const manager = new SessionManager(store, (ev) => events.push(ev), () => adapter)
    // Inject a fake installed harness so startTurn does not depend on local machine CLIs
    ;(manager as unknown as { harnessCache: unknown[] }).harnessCache = [
      {
        id: 'claude',
        label: 'Claude Code',
        binaryName: 'claude',
        installed: true,
        executablePath: '/usr/bin/true'
      }
    ]

    return { store, manager, events, projectId: project.id }
  }

  it('keeps attached images and aggregates usage once per reply across stage follow-ups', async () => {
    let calls = 0
    const { store, manager, projectId } = setupTestHarness({
      id: 'claude',
      async sendPrompt(_prompt, config, callbacks) {
        calls++
        if (calls === 2) expect(config.attachmentPaths).toEqual(['/example.png'])
        callbacks.onEvent({ type: 'usage', usage: { inputTokens: 1 } })
        callbacks.onEvent({ type: 'usage', usage: { inputTokens: 5, outputTokens: 2 } })
        callbacks.onEvent({ type: 'session.usage', costUsd: calls / 10 })
        callbacks.onEvent({ type: 'turn.completed' })
      },
      async dispose() {},
      async cancel() {}
    })
    const runner = new WorkflowRunner(store, manager, vi.fn())
    const workflow = await runner.createWorkflow({
      projectId, goal: 'Inspect', stages: [{
        id: 'one', name: 'Review', instruction: 'Review', harnessId: 'claude',
        permissionMode: 'ask', gate: 'human', includeGitDiff: false
      }]
    })
    await runner.runStage(workflow.id, 0)
    const sessionId = workflow.stages[0].sessionId
    await manager.sendMessage(sessionId, 'Follow up', ['/example.png'])
    expect(store.getMessages(sessionId).at(-2)?.attachmentPaths).toEqual(['/example.png'])
    expect(store.getWorkflow(workflow.id)?.stages[0].usage).toEqual({
      inputTokens: 10, outputTokens: 4, costUsd: 0.2
    })
  })

  it('auto-approves pending and subsequent permission requests when switching ask -> auto mid-turn, and resumes prompting when switching auto -> ask', async () => {
    const modeChanges: PermissionMode[] = []
    const decisions: PermissionDecision[] = []
    let releaseAfterSecond!: () => void
    const secondBarrier = new Promise<void>((resolve) => {
      releaseAfterSecond = resolve
    })

    const fakeAdapter: AgentHarnessAdapter = {
      id: 'claude',
      setPermissionMode: (mode) => {
        modeChanges.push(mode)
      },
      async sendPrompt(
        _prompt: string,
        _config: HarnessSessionConfig,
        callbacks: HarnessTurnCallbacks
      ): Promise<void> {
        // 1. First request arrives while in 'ask' mode -> blocks until user toggles to 'auto'
        const d1 = await callbacks.onPermissionRequest({
          title: 'Run bash',
          toolName: 'Bash',
          options: [
            { id: 'allow_once', label: 'Approve', kind: 'allow_once' },
            { id: 'allow_session', label: 'Allow for session', kind: 'allow_session' },
            { id: 'deny', label: 'Deny', kind: 'deny' }
          ]
        })
        decisions.push(d1)

        // 2. Second request arrives while still in 'auto' mode -> should resolve immediately without prompting
        const d2 = await callbacks.onPermissionRequest({
          title: 'Edit file',
          toolName: 'Edit',
          options: [
            { id: 'allow_once', label: 'Approve', kind: 'allow_once' },
            { id: 'deny', label: 'Deny', kind: 'deny' }
          ]
        })
        decisions.push(d2)

        await secondBarrier

        // 3. Third request arrives after switching back to 'ask' -> must prompt again
        const d3 = await callbacks.onPermissionRequest({
          title: 'Write file',
          toolName: 'Write',
          options: [
            { id: 'allow_once', label: 'Approve', kind: 'allow_once' },
            { id: 'deny', label: 'Deny', kind: 'deny' }
          ]
        })
        decisions.push(d3)

        callbacks.onEvent({ type: 'turn.completed' })
      },
      cancel: vi.fn(async () => {}),
      dispose: vi.fn(async () => {})
    }

    const { manager, events, projectId } = setupTestHarness(fakeAdapter)
    const session = manager.createSession(projectId, 'claude', 'ask')

    const turnPromise = manager.runTurnAndWait(session.id, 'Do the task')

    // Wait until the first permission request is pending
    await vi.waitFor(() => {
      expect(manager.getPendingPermissions(session.id)).toHaveLength(1)
    })

    // Switch to 'auto' mid-turn: pending card should immediately auto-approve, and 2nd request should auto-approve without emitting a card
    manager.setPermissionMode(session.id, 'auto')

    await vi.waitFor(() => {
      expect(decisions).toHaveLength(2)
    })

    expect(decisions[0]).toEqual({ optionId: 'allow_once', kind: 'allow_once' })
    expect(decisions[1]).toEqual({ optionId: 'allow_once', kind: 'allow_once' })
    expect(manager.getPendingPermissions(session.id)).toHaveLength(0)

    const requestedBeforeSwitchBack = events.filter((e) => e.type === 'permission.requested')
    expect(requestedBeforeSwitchBack).toHaveLength(1)

    // Switch back to 'ask' mid-turn and release the 3rd request -> must prompt again
    manager.setPermissionMode(session.id, 'ask')
    releaseAfterSecond()

    await vi.waitFor(() => {
      expect(manager.getPendingPermissions(session.id)).toHaveLength(1)
    })

    const pendingThird = manager.getPendingPermissions(session.id)[0]
    expect(pendingThird.title).toBe('Write file')
    manager.respondPermission(pendingThird.requestId, 'deny')

    await turnPromise
    expect(decisions[2]).toEqual({ optionId: 'deny', kind: 'deny' })
    expect(modeChanges).toEqual(['auto', 'ask'])
  })

  it('syncs workflow stage permissionMode when toggling permissionMode on a workflow session', () => {
    const fakeAdapter: AgentHarnessAdapter = {
      id: 'claude',
      sendPrompt: vi.fn(async () => {}),
      cancel: vi.fn(async () => {}),
      dispose: vi.fn(async () => {})
    }
    const { store, manager, events, projectId } = setupTestHarness(fakeAdapter)
    const session = manager.createSession(projectId, 'claude', 'ask', {
      workflowId: 'wf-1',
      title: '1. Plan'
    })
    const now = Date.now()
    store.upsertWorkflow({
      id: 'wf-1',
      projectId,
      title: 'Test Workflow',
      goal: 'Test goal',
      status: 'running',
      currentStageIndex: 0,
      stages: [
        {
          id: 'stage-1',
          name: 'Plan',
          harnessId: 'claude',
          instruction: 'Plan it',
          permissionMode: 'ask',
          gate: 'human',
          includeGitDiff: false,
          sessionId: session.id,
          status: 'running'
        }
      ],
      createdAt: now,
      updatedAt: now
    })

    manager.setPermissionMode(session.id, 'auto')

    const wf = store.getWorkflow('wf-1')
    expect(wf?.stages[0].permissionMode).toBe('auto')
    expect(events.some((e) => e.type === 'workflow.updated')).toBe(true)
  })
})
