import type { WorkflowRun } from '../../shared/types'

export function renderWorkflowMarkdown(workflow: WorkflowRun, projectName: string): string {
  const lines: string[] = []
  lines.push(`# ${workflow.title}`)
  lines.push('')
  lines.push(`- **Repository:** ${projectName}`)
  if (workflow.worktreeBranch) {
    lines.push(`- **Branch (Worktree):** \`${workflow.worktreeBranch}\``)
  }
  lines.push(`- **Status:** ${workflow.status}`)
  lines.push(`- **Created:** ${new Date(workflow.createdAt).toLocaleString('en-US')}`)
  lines.push('')
  lines.push('## Goal')
  lines.push('')
  lines.push(workflow.goal)
  lines.push('')
  lines.push('## Stages')
  lines.push('')

  workflow.stages.forEach((stage, idx) => {
    lines.push(`### ${idx + 1}. ${stage.name} (\`${stage.harnessId}\`)`)
    lines.push('')
    lines.push(`- **Status:** ${stage.status}`)
    if (stage.diffSummary) {
      lines.push(
        `- **Changes:** ${stage.diffSummary.filesChanged} file(s), +${stage.diffSummary.additions} / -${stage.diffSummary.deletions}`
      )
    }
    if (stage.instruction.trim()) {
      lines.push(`- **Instruction:** ${stage.instruction.trim()}`)
    }
    lines.push('')
    if (stage.outputSummary?.trim()) {
      lines.push(stage.outputSummary.trim())
      lines.push('')
    } else if (stage.error) {
      lines.push(`> Error: ${stage.error}`)
      lines.push('')
    } else {
      lines.push('_No output recorded._')
      lines.push('')
    }
  })

  return lines.join('\n')
}
