/**
 * Splits Markdown into independent top-level blocks so completed blocks can be memoized
 * while a response is still streaming. Only the trailing block changes with each delta,
 * so earlier blocks (and their syntax highlighting / diagrams) never re-render.
 *
 * Splitting happens at blank lines outside fenced code, except when the next line is
 * indented (list continuation / indented code) or continues the current list. Documents
 * with reference-style definitions or footnotes are kept whole because those constructs
 * resolve across blocks.
 */

const FENCE_OPEN_RE = /^ {0,3}(`{3,}|~{3,})/
const LIST_ITEM_RE = /^ {0,3}(?:[-*+]|\d{1,9}[.)])(?:[ \t]|$)/
const INDENTED_RE = /^(?: {2,}|\t)/
const DEFINITION_RE = /^ {0,3}\[[^\]\n]+\]:[ \t]*\S/m

function isBlank(line: string): boolean {
  return line.trim().length === 0
}

export function splitMarkdownBlocks(source: string): string[] {
  if (!source) return []
  if (DEFINITION_RE.test(source)) return [source]

  const lines = source.split('\n')
  const blocks: string[] = []
  let current: string[] = []
  let currentIsList = false
  let fence: { char: string; length: number } | null = null
  let sawBlank = false

  const flush = (): void => {
    while (current.length > 0 && isBlank(current[current.length - 1])) {
      current.pop()
    }
    if (current.length > 0) {
      blocks.push(current.join('\n'))
    }
    current = []
    currentIsList = false
  }

  for (const line of lines) {
    if (fence) {
      current.push(line)
      const close = new RegExp(`^ {0,3}${fence.char === '`' ? '`' : '~'}{${fence.length},}[ \\t]*$`)
      if (close.test(line)) fence = null
      continue
    }

    if (isBlank(line)) {
      if (current.length > 0) {
        sawBlank = true
        current.push(line)
      }
      continue
    }

    if (sawBlank) {
      sawBlank = false
      const continuesBlock = INDENTED_RE.test(line) || (currentIsList && LIST_ITEM_RE.test(line))
      if (!continuesBlock) flush()
    }

    if (current.length === 0) {
      currentIsList = LIST_ITEM_RE.test(line)
    }
    current.push(line)

    const fenceMatch = FENCE_OPEN_RE.exec(line)
    if (fenceMatch) {
      fence = { char: fenceMatch[1][0], length: fenceMatch[1].length }
    }
  }

  flush()
  return blocks
}
