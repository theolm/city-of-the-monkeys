import { z } from 'zod'

const id = z.string().min(1).max(256)
const text = z.string().trim().min(1).max(10000)
export const proposal = z.object({
  projectId: id,
  templateId: id,
  title: text.max(160),
  goal: text,
  dependencies: z
    .array(z.strictObject({ projectId: id, shareResult: z.boolean() }))
    .max(24)
    .optional(),
  rationale: text
})
export const kingCommand = z.discriminatedUnion('type', [
  z.object({ type: z.literal('send'), text: text.max(32000) }),
  z.object({
    type: z.literal('settings'),
    settings: z.object({
      harness: z.enum(['antigravity', 'claude', 'codex']).optional(),
      model: z.string().max(150),
      instructions: z.string().max(8000),
      skillIds: z.array(id).max(30)
    })
  }),
  z.object({ type: z.literal('select'), ids: z.array(id).max(25) }),
  z.object({ type: z.enum(['cancel', 'clear', 'retry_reply']) }),
  z.object({
    type: z.enum(['start', 'discard', 'confirm']),
    index: z.number().int().nonnegative()
  }),
  z.object({
    type: z.literal('edit'),
    index: z.number().int().nonnegative(),
    items: z
      .array(
        proposal.extend({
          included: z.boolean(),
          worktree: z.boolean(),
          branch: z.string().max(100)
        })
      )
      .max(25)
  })
])
