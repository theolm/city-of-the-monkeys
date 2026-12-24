import { createContext, useContext } from 'react'

export type MarkdownEnv = {
  /** Session whose working directory resolves relative file links and images. */
  sessionId: string | null
}

export const MarkdownEnvContext = createContext<MarkdownEnv>({ sessionId: null })

/** True while the enclosing top-level block is the still-streaming tail of a response. */
export const BlockLiveContext = createContext(false)

export function useMarkdownEnv(): MarkdownEnv {
  return useContext(MarkdownEnvContext)
}

export function useBlockLive(): boolean {
  return useContext(BlockLiveContext)
}
