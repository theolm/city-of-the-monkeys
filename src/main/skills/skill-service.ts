import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { basename, join } from 'node:path'
import type { SkillSummary } from '../../shared/types'

export type ParsedSkill = {
  name: string
  description: string
  body: string
}

export function parseSkillFrontmatter(raw: string, fallbackName: string): ParsedSkill {
  const trimmed = raw.trimStart()
  if (!trimmed.startsWith('---')) {
    return {
      name: fallbackName,
      description: '',
      body: raw.trim()
    }
  }

  const endIdx = trimmed.indexOf('\n---', 3)
  if (endIdx < 0) {
    return {
      name: fallbackName,
      description: '',
      body: raw.trim()
    }
  }

  const frontmatter = trimmed.slice(3, endIdx).trim()
  const body = trimmed.slice(endIdx + 4).trim()

  let name = fallbackName
  let description = ''

  for (const line of frontmatter.split('\n')) {
    const colonIdx = line.indexOf(':')
    if (colonIdx <= 0) continue
    const key = line.slice(0, colonIdx).trim().toLowerCase()
    let val = line.slice(colonIdx + 1).trim()
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1)
    }
    if (key === 'name' && val) name = val
    if (key === 'description' && val) description = val
  }

  return { name, description, body }
}

function scanSkillsDir(rootDir: string, source: 'user' | 'project'): SkillSummary[] {
  if (!existsSync(rootDir)) return []
  const results: SkillSummary[] = []

  let entries: string[]
  try {
    entries = readdirSync(rootDir)
  } catch {
    return []
  }

  for (const entry of entries) {
    const entryPath = join(rootDir, entry)
    try {
      const st = statSync(entryPath)
      const skillFile = st.isDirectory()
        ? join(entryPath, 'SKILL.md')
        : entry.toLowerCase() === 'skill.md'
          ? entryPath
          : null

      if (!skillFile || !existsSync(skillFile)) continue
      const raw = readFileSync(skillFile, 'utf-8')
      const fallbackName = st.isDirectory() ? entry : basename(rootDir)
      const parsed = parseSkillFrontmatter(raw, fallbackName)
      results.push({
        id: `${source}:${parsed.name}`,
        name: parsed.name,
        description: parsed.description,
        filePath: skillFile,
        source
      })
    } catch {
      // Skip unreadable directories/files
    }
  }

  return results
}

export function discoverSkills(projectPath?: string): SkillSummary[] {
  const home = homedir()
  const userRoots = [
    join(home, '.agents', 'skills'),
    join(home, '.claude', 'skills'),
    join(home, '.gemini', 'skills'),
    join(home, '.gemini', 'config', 'skills')
  ]

  const found = new Map<string, SkillSummary>()

  for (const dir of userRoots) {
    for (const skill of scanSkillsDir(dir, 'user')) {
      if (!found.has(skill.id)) {
        found.set(skill.id, skill)
      }
    }
  }

  if (projectPath) {
    const projectRoots = [
      join(projectPath, '.agents', 'skills'),
      join(projectPath, '.claude', 'skills')
    ]
    for (const dir of projectRoots) {
      for (const skill of scanSkillsDir(dir, 'project')) {
        found.set(skill.id, skill)
      }
    }
  }

  return [...found.values()].sort((a, b) => a.name.localeCompare(b.name))
}

export function readSkillInstructions(
  skillIds: string[],
  projectPath?: string
): Array<{ name: string; body: string }> {
  if (skillIds.length === 0) return []
  const available = discoverSkills(projectPath)
  const byId = new Map(available.map((s) => [s.id, s]))

  const loaded: Array<{ name: string; body: string }> = []
  for (const id of skillIds) {
    const summary = byId.get(id)
    if (!summary || !existsSync(summary.filePath)) continue
    try {
      const raw = readFileSync(summary.filePath, 'utf-8')
      const parsed = parseSkillFrontmatter(raw, summary.name)
      if (parsed.body) {
        loaded.push({ name: parsed.name, body: parsed.body })
      }
    } catch {
      // Skip unreadable skill file
    }
  }
  return loaded
}
