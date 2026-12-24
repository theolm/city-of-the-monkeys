/** Formats text as a Markdown blockquote ready to be inserted into the composer. */
export function quoteMarkdown(text: string): string {
  const normalized = text.replace(/\r\n/g, '\n').replace(/^\n+|\s+$/g, '')
  if (!normalized) return ''
  const quoted = normalized
    .split('\n')
    .map((line) => (line.trim() ? `> ${line}` : '>'))
    .join('\n')
  return `${quoted}\n\n`
}
