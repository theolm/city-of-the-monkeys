import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { HarnessStatus, Project } from '../../shared/types'
import type { KingState } from '../../shared/king'
import type { ScopedCommands } from '../commands/scoped-commands'
import { resolveShellEnv } from '../harnesses/cli-discovery'
import { createAdapter } from '../harnesses/session-manager'
import { parseSkillFrontmatter, readSkillInstructions } from '../skills/skill-service'
import { startKingServer } from '../mcp/king-server'
import { kingProfile } from './isolation'
import { promptContext } from './context'
import skill from './skill/SKILL.md?raw'

export async function converse(
  state: KingState,
  harness: HarnessStatus,
  projects: Project[],
  commands: ScopedCommands,
  signal: AbortSignal,
  preview?: (text: string) => void,
  factory = createAdapter
) {
  if (!harness.executablePath) throw Error('Select an installed CLI in Settings.')
  const shell = await resolveShellEnv()
  const env = Object.fromEntries(
    Object.entries(shell).filter(([key]) =>
      /^(PATH|HOME|USER|LOGNAME|LANG|LC_.*|TMPDIR|SHELL|TERM|__CF_USER_TEXT_ENCODING|HTTPS?_PROXY|NO_PROXY)$/i.test(
        key
      )
    )
  )
  signal.throwIfAborted()
  const cwd = mkdtempSync(join(tmpdir(), 'cotm-king-'))
  try {
    env.TMPDIR = cwd
    // Keep the private endpoint out of system HTTP proxies.
    env.NO_PROXY = [env.NO_PROXY, env.no_proxy, '127.0.0.1', 'localhost'].filter(Boolean).join(',')
    env.no_proxy = env.NO_PROXY
    const profile = kingProfile(
      harness.executablePath,
      cwd,
      projects.map((p) => p.path),
      harness.id === 'codex'
    )
    const settings = state.settings
    const context = promptContext(
      state,
      projects,
      readSkillInstructions(settings.skillIds).map((s) => s.body)
    )
    const adapter = factory(harness.id)
    let text = ''
    let failure = ''
    let denied = false
    let lastPreview = 0
    const bridge = await startKingServer(commands, signal)
    const secret = bridge.config.headers!.Authorization.slice(7)
    const redact = (value: string) => value.replaceAll(secret, '[redacted]')
    const cancel = (): void => {
      void adapter.dispose()
    }
    signal.addEventListener('abort', cancel, { once: true })
    try {
      signal.throwIfAborted()
      await adapter.sendPrompt(
        context,
        {
          executablePath: harness.executablePath,
          env,
          cwd,
          model: settings.model || undefined,
          strictMcp: true,
          permissionMode: 'ask',
          kingProfile: profile,
          mcpServers: [bridge.config],
          systemPrompt: parseSkillFrontmatter(skill, 'king').body
        },
        {
          onPermissionRequest: async (req) => {
            const name = req.toolName ?? ''
            const known = bridge.toolNames.some(
              (tool) => name === 'mcp__cotm__' + tool || name === 'cotm_' + tool
            )
            const allow =
              known && !signal.aborted && req.options.find((o) => o.kind === 'allow_once')
            if (!allow) denied = true
            return allow
              ? { kind: 'allow_once', optionId: allow.id }
              : { kind: 'deny', optionId: req.options.find((o) => o.kind === 'deny')?.id ?? 'deny' }
          },
          onEvent: (event) => {
            if (event.type === 'message.delta') {
              text = redact(text + event.text)
              if (!signal.aborted && Date.now() - lastPreview > 100) {
                lastPreview = Date.now()
                preview?.(text)
              }
            }
            if (event.type === 'turn.error') failure = event.message
          }
        }
      )
      signal.throwIfAborted()
      if (failure) throw Error(failure)
      const pending = commands.finish()
      if (
        !pending &&
        /^\s*(?:⚠\uFE0F?\s*)?(?:individual quota reached|rate limit exceeded|quota exceeded)/i.test(
          text
        )
      )
        throw Error(text.trim())
      if (!pending && !text.trim() && denied)
        throw Error(
          'The CLI requested a tool outside the King permissions. Try again using the built-in project tools.'
        )
      if (!pending && !text.trim())
        throw Error('No response. Check your CLI login and model in Settings.')
      return { text: text.trim(), ...pending }
    } catch (error) {
      if (signal.aborted) signal.throwIfAborted()
      throw Error(redact(error instanceof Error ? error.message : String(error)))
    } finally {
      bridge.close()
      signal.removeEventListener('abort', cancel)
      await adapter.dispose()
    }
  } finally {
    rmSync(cwd, { recursive: true, force: true })
  }
}
