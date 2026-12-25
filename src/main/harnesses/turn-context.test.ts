import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it, vi } from 'vitest'
import { ClaudeAdapter } from './claude-adapter'
import { CodexAdapter } from './codex-adapter'
import { loadAttachments } from './turn-context'
import type { HarnessTurnCallbacks } from './types'

const { content } = vi.hoisted(() => ({ content: vi.fn() }))
vi.mock('@anthropic-ai/claude-agent-sdk', () => ({
  async *query({ prompt }: { prompt: AsyncIterable<unknown> }) {
    for await (const input of prompt) content(input)
    yield {
      type: 'result',
      usage: { input_tokens: 12, output_tokens: 4, cache_read_input_tokens: 9 },
      total_cost_usd: 0.012
    }
  }
}))

const dirs: string[] = []
afterEach(() => {
  for (const path of dirs.splice(0)) rmSync(path, { recursive: true, force: true })
})

function fixture() {
  const cwd = mkdtempSync(join(tmpdir(), 'cotm-attachments-'))
  dirs.push(cwd)
  const image = join(cwd, 'sample.png')
  const doc = join(cwd, 'notes.txt')
  writeFileSync(image, 'sample')
  writeFileSync(doc, 'notes')
  const callbacks: HarnessTurnCallbacks = {
    onEvent: vi.fn(),
    onPermissionRequest: async () => ({ kind: 'deny', optionId: 'deny' })
  }
  const config = {
    cwd,
    attachmentPaths: [image, doc],
    executablePath: join(cwd, 'fake.mjs'),
    permissionMode: 'ask' as const,
    env: process.env as Record<string, string>
  }
  return { config, callbacks }
}

it('passes inline text and image blocks to Claude and normalizes reported usage', async () => {
  const { config, callbacks } = fixture()
  await new ClaudeAdapter().sendPrompt('Review', config, callbacks)
  expect(content.mock.calls[0][0].message.content).toMatchObject([
    { type: 'text', text: 'Review' },
    { type: 'document', source: { data: 'notes' } },
    { type: 'image', source: { media_type: 'image/png', data: 'c2FtcGxl' } }
  ])
  expect(callbacks.onEvent).toHaveBeenCalledWith({
    type: 'usage',
    usage: { inputTokens: 12, outputTokens: 4, cachedTokens: 9, costUsd: 0.012 }
  })
})

it('keeps binary, oversized and unsupported content out of inline blocks', async () => {
  const { config } = fixture()
  const binary = join(config.cwd, 'binary')
  writeFileSync(binary, Buffer.from([0, 1]))
  writeFileSync(config.attachmentPaths[1], Buffer.alloc(65537, 65))
  expect(await loadAttachments([...config.attachmentPaths, binary], false)).toEqual({
    images: [],
    documents: []
  })
})

it('sends Codex local images and accounts for multiple model calls without counting prior turns', async () => {
  const { config, callbacks } = fixture()
  writeFileSync(
    config.executablePath,
    `#!${process.execPath}
import readline from 'node:readline'
const send = data => console.log(JSON.stringify({jsonrpc:'2.0', ...data}))
readline.createInterface({input:process.stdin}).on('line', line => {
  const {method,params,id} = JSON.parse(line)
  if (method === 'initialize') send({id,result:{}})
  if (method === 'thread/start') send({id,result:{thread:{id:'thread'}}})
  if (method !== 'turn/start') return
  const [, image] = params.input
  if (params.input.length !== 2 || image?.type !== 'localImage' || !image.path.endsWith('sample.png')) {
    send({id,error:{code:-1,message:'Wrong image'}})
    return
  }
  send({id,result:{turn:{id:'turn'}}})
  for (const inputTokens of [105,112,112]) {
    send({method:'thread/tokenUsage/updated',params:{threadId:'thread', turnId:'turn',
      tokenUsage:{total:{inputTokens},last:{inputTokens:inputTokens===105 ? 5 : 7}}}})
  }
  send({method:'turn/completed',params:{turn:{status:'completed'}}})
})
`,
    { mode: 0o755 }
  )
  const adapter = new CodexAdapter()
  try {
    await adapter.sendPrompt('Review', config, callbacks)
    expect(callbacks.onEvent).toHaveBeenCalledWith({ type: 'usage', usage: { inputTokens: 12 } })
  } finally {
    await adapter.dispose()
  }
})
