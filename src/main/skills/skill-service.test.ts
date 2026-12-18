import { describe, expect, it } from 'vitest'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { discoverSkills, parseSkillFrontmatter, readSkillInstructions } from './skill-service'

describe('skill-service', () => {
  it('parses YAML frontmatter and body from SKILL.md', () => {
    const parsed = parseSkillFrontmatter(
      `---\nname: qa-audit\ndescription: "Run QA verification checks"\n---\n\nAlways verify edge cases and tests.`,
      'fallback'
    )
    expect(parsed.name).toBe('qa-audit')
    expect(parsed.description).toBe('Run QA verification checks')
    expect(parsed.body).toBe('Always verify edge cases and tests.')
  })

  it('discovers project skills and loads their instruction bodies', () => {
    const projectDir = mkdtempSync(join(tmpdir(), 'cotm-skill-test-'))
    try {
      const skillDir = join(projectDir, '.agents', 'skills', 'e2e-qa')
      mkdirSync(skillDir, { recursive: true })
      writeFileSync(
        join(skillDir, 'SKILL.md'),
        `---\nname: e2e-qa\ndescription: End-to-end QA checklist\n---\n\nCheck build, typecheck, and regression tests.`,
        'utf-8'
      )

      const discovered = discoverSkills(projectDir)
      const projectSkill = discovered.find((s) => s.id === 'project:e2e-qa')
      expect(projectSkill).toBeDefined()
      expect(projectSkill?.description).toBe('End-to-end QA checklist')

      const loaded = readSkillInstructions(['project:e2e-qa'], projectDir)
      expect(loaded).toEqual([
        { name: 'e2e-qa', body: 'Check build, typecheck, and regression tests.' }
      ])
    } finally {
      rmSync(projectDir, { recursive: true, force: true })
    }
  })
})
