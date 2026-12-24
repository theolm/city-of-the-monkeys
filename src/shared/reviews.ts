export type ReviewSettings = {
  watch: boolean
  templateId: string
  agentId: string
  prompt: string
  script: string
}

export const defaultReviewSettings: ReviewSettings = {
  watch: false,
  templateId: '',
  agentId: 'agent-reviewer',
  prompt:
    'Review {repo}#{number} against its base. Prioritize regressions and missing tests. For each finding give severity, file, line, impact and a suggested fix. If there are no findings, say so.',
  script: ''
}

export type ReviewRequest = {
  repo: string
  number: number
  title: string
  author: string
  head: string
  requestId: string
}

export type ReviewRound = ReviewRequest & {
  base: string
  round: number
}

export function reviewUrl(pr: ReviewRequest): string {
  return `https://github.com/${pr.repo}/pull/${pr.number}`
}
