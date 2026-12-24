import { describe, expect, it } from 'vitest'
import {
  buildTurnDiffRollup,
  classifyTool,
  extractToolDiff,
  summarizeToolRun
} from './tool-helpers'

describe('tool-helpers', () => {
  it('classifies tool calls semantically across harnesses', () => {
    expect(classifyTool({ title: 'Read src/app.ts', kind: 'Read' })).toBe('read')
    expect(classifyTool({ title: 'Edit src/app.ts', kind: 'edit_file' })).toBe('edit')
    expect(classifyTool({ title: 'Run pnpm test', kind: 'commandExecution' })).toBe('shell')
    expect(classifyTool({ title: 'Grep pattern', kind: 'Grep' })).toBe('search')
    expect(classifyTool({ title: 'mcp__github__list_issues', kind: 'mcp__github__list_issues' })).toBe('mcp')
  })

  it('summarizes a multi-tool run into a readable phrase', () => {
    const summary = summarizeToolRun([
      { title: 'Read a.ts', kind: 'Read' },
      { title: 'Read b.ts', kind: 'Read' },
      { title: 'Grep foo', kind: 'Grep' },
      { title: 'Edit a.ts', kind: 'Edit' },
      { title: 'pnpm test', kind: 'Bash' },
      { title: 'pnpm build', kind: 'Bash' }
    ])
    expect(summary).toBe('Read 2 files · Searched 1 pattern · Edited 1 file · Ran 2 commands')
  })

  it('extracts line-by-line diffs from JSON edit payloads and unified diffs', () => {
    const jsonEdit = extractToolDiff({
      id: '1',
      title: 'Edit src/app.ts',
      kind: 'Edit',
      status: 'completed',
      input: JSON.stringify({
        file_path: 'src/app.ts',
        old_string: 'const a = 1\nconst b = 2',
        new_string: 'const a = 1\nconst b = 3\nconst c = 4'
      })
    })

    expect(jsonEdit?.filePath).toBe('src/app.ts')
    expect(jsonEdit?.additions).toBe(2)
    expect(jsonEdit?.deletions).toBe(1)

    const unified = extractToolDiff({
      id: '2',
      title: 'Apply patch',
      kind: 'fileChange',
      status: 'completed',
      output: [
        '--- a/README.md',
        '+++ b/README.md',
        '@@ -1,2 +1,2 @@',
        ' # Title',
        '-Old line',
        '+New line'
      ].join('\n')
    })

    expect(unified?.filePath).toBe('README.md')
    expect(unified?.additions).toBe(1)
    expect(unified?.deletions).toBe(1)
  })

  it('aggregates modified files across a turn into a rollup', () => {
    const rollup = buildTurnDiffRollup([
      {
        id: '1',
        title: 'Edit a.ts',
        kind: 'Edit',
        status: 'completed',
        input: JSON.stringify({ file_path: 'src/a.ts', old_string: 'x', new_string: 'x\ny' })
      },
      {
        id: '2',
        title: 'Edit a.ts again',
        kind: 'Edit',
        status: 'completed',
        input: JSON.stringify({ file_path: 'src/a.ts', old_string: 'z', new_string: '' })
      },
      {
        id: '3',
        title: 'Read b.ts',
        kind: 'Read',
        status: 'completed',
        input: JSON.stringify({ file_path: 'src/b.ts' })
      }
    ])

    expect(rollup).toEqual([
      { filePath: 'src/a.ts', additions: 1, deletions: 1, editCount: 2 }
    ])
  })
})
