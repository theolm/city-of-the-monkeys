import type { HarnessId, ToolCallRecord } from './types'

export type KingSettings = {
  harness?: HarnessId
  model: string
  instructions: string
  skillIds: string[]
}

export type KingDraft = {
  projectId: string
  templateId: string
  title: string
  goal: string
  dependencies?: { projectId: string; shareResult: boolean }[]
  rationale: string
  included: boolean
  worktree: boolean
  branch: string
}
export type KingItem = KingDraft & {
  id: string
  fingerprint: string
  workflowId?: string
  launching?: boolean
  error?: string
}
export type KingMessage = {
  role: 'user' | 'assistant'
  targets?: string[]
  targetIds?: string[]
  failed?: boolean
  tools?: ToolCallRecord[]
  text: string
  items?: KingItem[]
  control?: { action: 'stop' | 'retry'; workflowId: string; updatedAt: number; stage: number }
}
export type KingState = {
  revision: number
  settings: KingSettings
  selected: string[]
  messages: KingMessage[]
  busy: boolean
  preview?: string
  liveTools?: ToolCallRecord[]
  summary?: { count: number; excerpts: string }
}
export type KingCommand =
  | { type: 'select'; ids: string[] }
  | { type: 'settings'; settings: KingSettings }
  | { type: 'clear' | 'cancel' | 'retry_reply' }
  | { type: 'send'; text: string }
  | { type: 'edit'; index: number; items: KingDraft[] }
  | { type: 'start' | 'discard' | 'confirm'; index: number }
