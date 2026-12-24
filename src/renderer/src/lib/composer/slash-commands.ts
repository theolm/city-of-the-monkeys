import type { SkillSummary } from '@shared/types'

export type SlashCommandItem = {
  id: string
  /** Command name without the leading `/` (e.g. `diff`, `my-skill`). */
  name: string
  description: string
  kind: 'command' | 'skill'
  skill?: SkillSummary
}

export const BUILTIN_SLASH_COMMANDS: SlashCommandItem[] = [
  {
    id: 'cmd-diff',
    name: 'diff',
    description: 'Toggle the Git Changes & Diff side panel',
    kind: 'command'
  },
  {
    id: 'cmd-auto',
    name: 'auto',
    description: 'Switch this session to Auto-approve tool mode',
    kind: 'command'
  },
  {
    id: 'cmd-ask',
    name: 'ask',
    description: 'Switch this session to Ask before running tools',
    kind: 'command'
  },
  {
    id: 'cmd-clear',
    name: 'clear',
    description: 'Clear the current draft and attachments',
    kind: 'command'
  }
]

/**
 * Detects an active `/command` query when `/` is at the very beginning of the composer
 * and the cursor is still inside the first token (no whitespace yet).
 */
export function findActiveSlashCommand(text: string, cursorPos: number): string | null {
  if (!text.startsWith('/')) return null
  const safeCursor = Math.max(0, Math.min(cursorPos, text.length))
  const token = text.slice(1, safeCursor)
  if (/\s/.test(token)) return null
  // Also make sure there isn't a space before the cursor inside the whole first word
  const firstSpace = text.indexOf(' ')
  if (firstSpace >= 0 && safeCursor > firstSpace) return null
  return token
}

export function buildSlashCommandList(skills: SkillSummary[]): SlashCommandItem[] {
  const skillItems: SlashCommandItem[] = skills.map((skill) => ({
    id: `skill-${skill.id}`,
    name: skill.name,
    description: skill.description || `Local skill (${skill.source})`,
    kind: 'skill',
    skill
  }))
  return [...skillItems, ...BUILTIN_SLASH_COMMANDS]
}

export function filterSlashCommands(
  items: SlashCommandItem[],
  query: string
): SlashCommandItem[] {
  const q = query.trim().toLowerCase()
  if (!q) return items
  return items.filter(
    (item) =>
      item.name.toLowerCase().includes(q) || item.description.toLowerCase().includes(q)
  )
}
