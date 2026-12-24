import { describe, expect, it } from 'vitest'
import {
  buildSlashCommandList,
  filterSlashCommands,
  findActiveSlashCommand
} from './slash-commands'

describe('slash-commands', () => {
  it('detects active slash command only at the start of the draft', () => {
    expect(findActiveSlashCommand('/', 1)).toBe('')
    expect(findActiveSlashCommand('/dif', 4)).toBe('dif')
    expect(findActiveSlashCommand('/diff now', 9)).toBeNull()
    expect(findActiveSlashCommand('hello /diff', 11)).toBeNull()
  })

  it('merges discovered skills with built-in commands and filters by query', () => {
    const items = buildSlashCommandList([
      {
        id: 's1',
        name: 'review-pr',
        description: 'Review pull request changes',
        filePath: '/repo/.agents/skills/review-pr/SKILL.md',
        source: 'project'
      }
    ])

    expect(items[0].kind).toBe('skill')
    expect(filterSlashCommands(items, 'review').map((i) => i.name)).toEqual(['review-pr'])
    expect(filterSlashCommands(items, 'diff').map((i) => i.name)).toEqual(['diff'])
  })
})
