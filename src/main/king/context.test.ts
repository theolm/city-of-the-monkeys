import { describe, expect, it } from 'vitest'
import type { KingMessage, KingState } from '../../shared/king'
import { compactHistory, promptContext } from './context'

function context(messages: KingMessage[]) {
  const state: KingState = {
    messages,
    revision: 1,
    selected: [],
    busy: true,
    settings: { instructions: '', model: '', skillIds: [] },
    summary: compactHistory(messages)
  }
  return JSON.parse(promptContext(state, [], []))
}

describe('Automatic King context compaction', () => {
  it('keeps the original user constraint, recent turns and new request without rewriting the transcript', () => {
    const messages: KingMessage[] = [
      {
        role: 'user',
        targets: ['Demo'],
        text: 'Use a feature flag. Never change the API contract.'
      }
    ]
    for (let n = 0; n < 100; n++)
      messages.push({ role: 'assistant', text: 'Background ' + n + ' ' + 'x'.repeat(500) })
    messages.push({
      role: 'user',
      text: 'Keep the existing API. ' + 'y'.repeat(31000) + ' End of request.'
    })
    const before = structuredClone(messages)
    const result = context(messages)
    expect(result.history.length).toBeLessThanOrEqual(24)
    expect(result.history.at(-1).text).toBe(messages.at(-1)?.text)
    expect(result.earlierConversation.count + result.history.length).toBe(messages.length)
    expect(result.earlierConversation.excerpts).toContain('Never change the API contract.')
    expect(result.earlierConversation.excerpts.length).toBeLessThanOrEqual(6000)
    expect(messages).toEqual(before)
  })
  it('compacts by size even below 24 messages and omits errors, tool details and code blocks from the digest', () => {
    const result = context([
      {
        role: 'user',
        text: 'Always preserve IDs.\n```ts\nsecretSource()\n```',
        tools: [{ id: 'id', title: 'Hidden tool', status: 'completed' }]
      },
      { role: 'assistant', text: 'Provider failure', failed: true },
      { role: 'assistant', text: 'x'.repeat(30000) },
      { role: 'user', text: 'y'.repeat(23000) }
    ])
    expect(result.earlierConversation.count).toBe(3)
    expect(result.earlierConversation.excerpts).toContain('Always preserve IDs')
    expect(JSON.stringify(result)).not.toMatch(/secretSource|Provider failure|Hidden tool/)
  })
  it('retains an ordinary short conversation directly', () => {
    const messages: KingMessage[] = [
      { role: 'user', text: 'Hello' },
      { role: 'assistant', text: 'Hi' }
    ]
    expect(context(messages).history).toEqual(messages)
    expect(compactHistory(messages)).toBeUndefined()
  })
})
