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
const harnessId = z.enum(['antigravity', 'claude', 'codex'])
const permissionMode = z.enum(['ask', 'auto'])
const name = text.max(160)
const model = z.string().trim().max(150)
const description = z.string().max(2000)
const stage = z.strictObject({
  id,
  name,
  agentId: id.optional(),
  harnessId,
  model: model.optional(),
  permissionMode,
  instruction: z.string().max(10000),
  gate: z.enum(['human', 'auto']),
  includeGitDiff: z.boolean()
})
const agent = z.strictObject({
  id,
  name,
  description,
  harnessId,
  model: model.optional(),
  permissionMode,
  systemPrompt: z.string().max(16000)
})
const template = z.strictObject({ id, name, description, stages: z.array(stage).min(1).max(20) })
const catalogDraft = z.strictObject({
  agents: z.array(agent).max(10),
  templates: z.array(template).max(5)
})
export const catalogInput = z.strictObject({
  agents: z
    .array(agent.partial().required({ id: true }))
    .max(10)
    .optional(),
  templates: z
    .array(
      template
        .partial()
        .required({ id: true })
        .extend({
          stages: z.array(stage.partial()).min(1).max(20).optional()
        })
    )
    .max(5)
    .optional(),
  items: z.array(proposal.strict()).max(25).optional()
})
export const kingCommand = z.discriminatedUnion('type', [
  z.strictObject({
    type: z.literal('apply_catalog'),
    index: z.number().int().nonnegative(),
    draft: catalogDraft
  }),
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
