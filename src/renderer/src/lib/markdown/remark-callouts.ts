/**
 * Remark plugin that turns GitHub-style alert blockquotes into callouts:
 *
 *   > [!NOTE]
 *   > Useful information.
 *
 * The marker is stripped and the blockquote gets a `data-callout="note"` attribute that the
 * React `blockquote` renderer uses to draw a styled callout box.
 */

export const CALLOUT_TYPES = ['note', 'tip', 'important', 'warning', 'caution'] as const
export type CalloutType = (typeof CALLOUT_TYPES)[number]

const MARKER_RE = /^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\][ \t]*(?:\r?\n)?/i

/** Minimal mdast shapes needed by this plugin (avoids a direct `@types/mdast` dependency). */
type MdNode = {
  type: string
  value?: string
  children?: MdNode[]
  data?: { hProperties?: Record<string, unknown>; [key: string]: unknown }
}

function applyCallout(node: MdNode): void {
  const firstChild = node.children?.[0]
  if (!firstChild || firstChild.type !== 'paragraph' || !firstChild.children?.length) return

  const firstText = firstChild.children[0]
  if (firstText.type !== 'text' || typeof firstText.value !== 'string') return

  const match = MARKER_RE.exec(firstText.value)
  if (!match) return

  const calloutType = match[1].toLowerCase() as CalloutType
  firstText.value = firstText.value.slice(match[0].length)

  if (!firstText.value) {
    firstChild.children.shift()
    if (firstChild.children[0]?.type === 'break') firstChild.children.shift()
  }
  if (firstChild.children.length === 0) {
    node.children?.shift()
  }

  node.data = {
    ...node.data,
    hProperties: { ...(node.data?.hProperties ?? {}), 'data-callout': calloutType }
  }
}

function walk(node: MdNode): void {
  if (node.type === 'blockquote') applyCallout(node)
  node.children?.forEach(walk)
}

export function remarkCallouts() {
  return (tree: MdNode): void => {
    walk(tree)
  }
}
