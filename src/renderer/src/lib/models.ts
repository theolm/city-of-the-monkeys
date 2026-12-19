import type { HarnessId, HarnessModelOption, HarnessStatus } from '@shared/types'

const FALLBACK_MODELS: Record<HarnessId, HarnessModelOption[]> = {
  antigravity: [
    { id: 'gemini-4-neon-high', label: 'Gemini Neon (High)' },
    { id: 'gemini-4-neon-medium', label: 'Gemini Neon (Medium)' },
    { id: 'gemini-4-neon-low', label: 'Gemini Neon (Low)' },
    { id: 'gemini-4-carbon-high', label: 'Gemini Carbon (High)' },
    { id: 'gemini-4-carbon-medium', label: 'Gemini Carbon (Medium)' }
  ],
  claude: [
    { id: 'claude-opus-4-6', label: 'Claude Opus 4.6' },
    { id: 'claude-sonnet-4-6', label: 'Claude Sonnet 4.6' },
    { id: 'claude-haiku-4-5', label: 'Claude Haiku 4.5' },
    { id: 'opus', label: 'Opus (CLI alias)' },
    { id: 'sonnet', label: 'Sonnet (CLI alias)' },
    { id: 'haiku', label: 'Haiku (CLI alias)' }
  ],
  codex: [
    { id: 'gpt-5.4', label: 'GPT-5.4' },
    { id: 'gpt-5.3-codex', label: 'GPT-5.3 Codex' },
    { id: 'gpt-5.2-codex', label: 'GPT-5.2 Codex' },
    { id: 'o3', label: 'o3' },
    { id: 'o4-mini', label: 'o4-mini' }
  ]
}

export function getHarnessModels(
  harnesses: HarnessStatus[],
  harnessId: HarnessId
): HarnessModelOption[] {
  const found = harnesses.find((h) => h.id === harnessId)
  if (found?.models && found.models.length > 0) {
    return found.models
  }
  return FALLBACK_MODELS[harnessId]
}

export function getModelLabel(
  harnesses: HarnessStatus[],
  harnessId: HarnessId,
  modelId: string | undefined
): string | undefined {
  if (!modelId) return undefined
  const models = getHarnessModels(harnesses, harnessId)
  return models.find((m) => m.id === modelId)?.label ?? modelId
}
