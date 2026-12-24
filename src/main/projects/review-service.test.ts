import { execFileSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it, vi } from 'vitest'
import { LocalStore } from '../storage/store'
import { SessionManager } from '../harnesses/session-manager'
import { WorkflowRunner } from '../workflows/workflow-runner'
import { defaultReviewSettings } from '../../shared/reviews'
import { getFileDiff, getRepoChanges } from './git-service'
import { ReviewService, parseReference } from './review-service'

it('rejects mismatched repositories and invalid references', () => {
  expect(parseReference('a/b', 'https://github.com/A/B/pull/42')).toBe(42)
  for (const ref of ['https://github.com/a/c/pull/42', '0', '1;exit', 'abc']) {
    expect(() => parseReference('a/b', ref)).toThrow()
  }
})

it('checks requests, prepares the pinned PR and carries findings to a new round', async () => {
  const root = mkdtempSync(join(tmpdir(), 'cotm-review-'))
  try {
    const repo = join(root, 'repo')
    mkdirSync(repo)
    const git = (...args: string[]) =>
      execFileSync('git', args, { cwd: repo, encoding: 'utf8' }).trim()
    git('init', '-q')
    git('config', 'user.name', 'Reviewer')
    git('config', 'user.email', 'review@example.test')
    git('remote', 'add', 'origin', 'git@github.com:abc/example.git')
    writeFileSync(join(repo, 'file.txt'), 'before\n')
    git('add', '.')
    git('commit', '-qm', 'base')
    const base = git('rev-parse', 'HEAD')
    writeFileSync(join(repo, 'file.txt'), 'after\n')
    git('commit', '-qam', 'change')
    const head = git('rev-parse', 'HEAD')
    git('checkout', '-q', '--detach', base)
    const pull = JSON.stringify({
      number: 3,
      state: 'open',
      title: 'Update',
      user: { login: 'Alice' },
      requested_reviewers: [{ login: 'Bob' }],
      base: { sha: base },
      head: { sha: head }
    })
    writeFileSync(
      join(root, 'gh'),
      `#!/bin/sh
case "$2" in
user) echo '{"login":"Bob"}' ;;
*timeline*) echo '[[{"id":7,"event":"review_requested","requested_reviewer":{"login":"Bob"}}]]' ;;
*/pulls/3/reviews*) echo '[[{"body":"Please check retries","user":{"login":"Bob"}}]]' ;;
*/pulls/3) echo '${pull}' ;;
*/pulls?*) echo '[[${pull}]]' ;;
*) exit 1 ;;
esac`,
      { mode: 0o755 }
    )
    writeFileSync(
      join(root, 'git'),
      `#!/bin/sh
if [ "$1" = fetch ]; then exit 0; fi
exec "${execFileSync('which', ['git'], { encoding: 'utf8' }).trim()}" "$@"`,
      { mode: 0o755 }
    )
    const env = { PATH: root + ':' + process.env.PATH }
    const discovery = await import('../harnesses/cli-discovery')
    vi.spyOn(discovery, 'resolveShellEnv').mockResolvedValue(env)
    const store = new LocalStore(join(root, 'data'))
    store.upsertProject({
      id: 'p',
      path: repo,
      name: 'Demo',
      isGitRepo: true,
      createdAt: 1,
      updatedAt: 1
    })
    const sessions = new SessionManager(store, vi.fn())
    const turn = vi
      .spyOn(sessions, 'runTurnAndWait')
      .mockResolvedValue({ content: 'Check the fallback' })
    const runner = new WorkflowRunner(store, sessions, vi.fn())
    const confirm = vi.fn().mockResolvedValueOnce(false).mockResolvedValue(true)
    const service = new ReviewService(store, runner, vi.fn(), confirm, join(root, 'trees'))
    service.save('p', {
      ...defaultReviewSettings,
      agentId: 'agent-qa',
      prompt: 'Inspect {repo} {round}',
      script: 'test "$PR_NUMBER" = 3'
    })
    await service.check('p')
    expect(new LocalStore(join(root, 'data')).getProject('p')?.reviewRequests?.[0].requestId).toBe(
      '7'
    )
    expect(await service.start('p', '3')).toBeNull()
    expect(turn).not.toHaveBeenCalled()
    const id = await service.start('p', '#3')
    await vi.waitFor(() => expect(store.getWorkflow(id!)?.status).toBe('completed'))
    const workflow = store.getWorkflow(id!)!
    expect(workflow.stages[0].agentId).toBe('agent-qa')
    expect(turn.mock.calls[0][1]).toMatch(/^Inspect abc\/example 1/)
    expect(workflow.goal).toContain('+after')
    expect(workflow.goal).toContain('Please check retries')
    expect(git('rev-parse', 'HEAD')).toBe(base)
    expect(git('-C', workflow.worktreePath!, 'rev-parse', 'HEAD')).toBe(head)
    expect((await getRepoChanges(workflow.worktreePath!, workflow.review)).totalAdditions).toBe(1)
    expect(await getFileDiff(workflow.worktreePath!, 'file.txt', false, workflow.review)).toContain(
      '+after'
    )
    const stage = {
      id: 'audit', name: 'Audit', instruction: 'Check behavior', harnessId: 'codex',
      gate: 'human', permissionMode: 'auto', includeGitDiff: true
    } as const
    store.saveWorkflowTemplate({
      id: 'custom', name: 'Team review', description: '',
      stages: [stage, { ...stage, id: 'validate', agentId: 'agent-reviewer', instruction: 'Verify findings' }]
    })
    service.save('p', { ...defaultReviewSettings, agentId: 'agent-qa', templateId: 'custom' })
    const next = await service.start('p', '3')
    await vi.waitFor(() => expect(store.getWorkflow(next!)?.status).toBe('waiting_approval'))
    expect(store.getWorkflow(next!)?.stages.map(s => s.agentId)).toEqual(['agent-qa', 'agent-reviewer'])
    expect(store.getWorkflow(next!)?.stages[0].permissionMode).toBe('ask')
    await runner.approveAndAdvance(next!)
    expect(turn.mock.calls[2][1]).toContain('Verify findings')
    await vi.waitFor(() => expect(store.getWorkflow(next!)?.status).toBe('completed'))
    expect(turn.mock.calls[1][1]).toContain('Check the fallback')
    expect(store.getWorkflow(next!)?.review?.round).toBe(2)
    await runner.deleteWorkflow(id!)
    expect(existsSync(workflow.worktreePath!)).toBe(false)
  } finally {
    vi.restoreAllMocks()
    rmSync(root, { recursive: true, force: true })
  }
})
