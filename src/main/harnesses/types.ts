import type {
  Usage,
  HarnessId,
  McpServerConfig,
  PermissionMode,
  PermissionOption,
  ToolCallStatus
} from '../../shared/types'

export type PermissionDecision = {
  optionId: string
  kind: 'allow_once' | 'allow_session' | 'deny'
}

export type NormalizedChatEvent =
  | { type: 'usage'; usage: Usage }
  | { type: 'session.usage'; contextTokens?: number; costUsd?: number }
  | { type: 'session.ready'; nativeSessionId: string; model?: string }
  | { type: 'message.delta'; text: string }
  | { type: 'thinking.delta'; text: string }
  | {
      type: 'tool.started'
      toolCallId: string
      title: string
      kind?: string
      input?: string
    }
  | {
      type: 'tool.updated'
      toolCallId: string
      title?: string
      status: ToolCallStatus
      output?: string
    }
  | { type: 'turn.completed'; stopReason?: string }
  | { type: 'turn.error'; message: string }

export type PermissionRequestInput = {
  title: string
  description?: string
  toolName?: string
  inputPreview?: string
  options: PermissionOption[]
}

export type HarnessTurnCallbacks = {
  onEvent: (event: NormalizedChatEvent) => void
  onPermissionRequest: (input: PermissionRequestInput) => Promise<PermissionDecision>
}

export type HarnessSessionConfig = {
  attachmentPaths?: string[]
  cwd: string
  executablePath: string
  env: Record<string, string>
  permissionMode: PermissionMode
  nativeSessionId?: string
  model?: string
  systemPrompt?: string
  mcpServers?: McpServerConfig[]
  strictMcp?: boolean
  kingProfile?: string
}

export interface AgentHarnessAdapter {
  readonly id: HarnessId
  sendPrompt(
    prompt: string,
    config: HarnessSessionConfig,
    callbacks: HarnessTurnCallbacks
  ): Promise<void>
  setPermissionMode?(mode: PermissionMode): void
  cancel(): Promise<void>
  dispose(): Promise<void>
}
