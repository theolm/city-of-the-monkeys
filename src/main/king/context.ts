import type { KingMessage, KingState } from '../../shared/king'
import type { Project } from '../../shared/types'

const RECENT_LIMIT = 24
const RECENT_CHARS = 48000
const DIGEST_CHARS = 6000
const decision =
  /\b(must|never|always|require[sd]?|decid\w*|agreed|approved|avoid|only|instead|do not|não|nunca|sempre|apenas|prefiro|vamos|combinado|obrigatóri[oa]|restrição|aprovado|sem|manter|usar)\b/iu

function bounded(text: string, size: number): string {
  if (text.length <= size) return text
  const head = Math.floor((size - 3) * 0.7)
  return text.slice(0, head) + ' … ' + text.slice(-(size - head - 3))
}

// Extract verbatim snippets locally. Instructions, chat roles and excerpts stay
// distinct. Activity payloads, errors and stale confirmation cards are excluded.
function digest(messages: KingMessage[], end: number) {
  const candidates: { order: number; score: number; line: string }[] = []
  for (let n = 0; n < end; n++) {
    const m = messages[n]
    if (m.failed) continue
    const prefix =
      m.role + (m.targets?.length ? ' [' + bounded(m.targets.join(', '), 120) + ']' : '')
    const sentences = m.text.replace(/```[\s\S]*?```/g, ' ').split(/\n+|(?<=[.!?])\s+/u)
    const important = sentences.filter((s) => decision.test(s))
    const snippet = (important.length ? important : sentences)
      .map((s) => s.trim())
      .filter(Boolean)
      .join(' ')
    if (!snippet) continue
    const score = (important.length ? 4 : 0) + (m.role === 'user' ? 2 : 0) + (n === 0 ? 8 : 0)
    candidates.push({ order: n, score, line: prefix + ' — ' + bounded(snippet, 360) })
  }
  const seen = new Set<string>()
  let remaining = DIGEST_CHARS
  const lines = candidates
    .sort((a, b) => b.score - a.score || b.order - a.order)
    .filter(({ line }) => {
      if (seen.has(line) || line.length + 1 > remaining) return false
      remaining -= line.length + 1
      seen.add(line)
      return true
    })
  return lines
    .sort((a, b) => a.order - b.order)
    .map((c) => c.line)
    .join('\n')
}

export function compactHistory(messages: KingMessage[]) {
  let start = messages.length
  let budget = RECENT_CHARS
  while (start > 0 && messages.length - start < RECENT_LIMIT) {
    const cost = messages[start - 1].text.length + 100
    if (cost > budget && start !== messages.length) break
    budget -= cost
    start--
  }
  if (!start) return undefined
  return { count: start, excerpts: digest(messages, start) }
}

export function promptContext(state: KingState, projects: Project[], skills: string[]) {
  const summary = state.summary
  const selected = projects
    .filter((p) => state.selected.includes(p.id))
    .map(({ id, name }) => ({ id, name }))
  const draft = state.messages
    .slice()
    .reverse()
    .find((m) =>
      m.items?.some((i) => !i.workflowId && !i.launching && state.selected.includes(i.projectId))
    )
  const items =
    draft?.items?.filter(
      (i) => !i.workflowId && !i.launching && state.selected.includes(i.projectId)
    ) ?? []
  const perGoal = Math.floor(18000 / Math.max(1, items.length))
  return JSON.stringify({
    preferences: state.settings.instructions,
    skills: skills.map((s) =>
      bounded(s, Math.min(4000, Math.floor(16000 / Math.max(1, skills.length))))
    ),
    selected,
    earlierConversation: summary,
    history: state.messages
      .slice(summary?.count ?? 0)
      .filter((m) => !m.failed)
      .map((m) => ({ role: m.role, targets: m.targets, text: m.text })),
    latestDraft: items.map(
      ({ projectId, templateId, title, goal, rationale, included, dependencies }) => ({
        dependencies,
        projectId,
        templateId,
        title,
        goal: bounded(goal, perGoal),
        rationale: bounded(rationale, 200),
        included
      })
    )
  })
}
