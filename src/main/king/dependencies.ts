import type { KingDraft } from '../../shared/king'

type Node = Pick<KingDraft, 'projectId' | 'dependencies'>

export function validateDependencies(items: Node[]) {
  const nodes = new Map(items.map((i) => [i.projectId, i]))
  const visiting = new Set<string>()
  const done = new Set<string>()
  function visit(id: string) {
    if (done.has(id)) return
    if (visiting.has(id)) throw Error('Remove the circular workflow dependency.')
    const node = nodes.get(id)
    if (!node) throw Error('Include each required project or remove its dependency.')
    visiting.add(id)
    const seen = new Set<string>()
    for (const edge of node.dependencies ?? []) {
      if (seen.has(edge.projectId)) throw Error('Duplicate workflow dependency.')
      seen.add(edge.projectId)
      visit(edge.projectId)
    }
    visiting.delete(id)
    done.add(id)
  }
  for (const id of nodes.keys()) visit(id)
}
