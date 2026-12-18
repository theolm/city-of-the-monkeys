import type { WorkflowRun } from '../../shared/types'

export function renderWorkflowMarkdown(workflow: WorkflowRun, projectName: string): string {
  const lines: string[] = []
  lines.push(`# ${workflow.title}`)
  lines.push('')
  lines.push(`- **Repositório:** ${projectName}`)
  if (workflow.worktreeBranch) {
    lines.push(`- **Branch (Worktree):** \`${workflow.worktreeBranch}\``)
  }
  lines.push(`- **Status:** ${workflow.status}`)
  lines.push(`- **Criado em:** ${new Date(workflow.createdAt).toLocaleString('pt-BR')}`)
  lines.push('')
  lines.push('## Objetivo')
  lines.push('')
  lines.push(workflow.goal)
  lines.push('')
  lines.push('## Etapas')
  lines.push('')

  workflow.stages.forEach((stage, idx) => {
    lines.push(`### ${idx + 1}. ${stage.name} (\`${stage.harnessId}\`)`)
    lines.push('')
    lines.push(`- **Status:** ${stage.status}`)
    if (stage.diffSummary) {
      lines.push(
        `- **Alterações:** ${stage.diffSummary.filesChanged} arquivo(s), +${stage.diffSummary.additions} / -${stage.diffSummary.deletions}`
      )
    }
    if (stage.instruction.trim()) {
      lines.push(`- **Instrução:** ${stage.instruction.trim()}`)
    }
    lines.push('')
    if (stage.outputSummary?.trim()) {
      lines.push(stage.outputSummary.trim())
      lines.push('')
    } else if (stage.error) {
      lines.push(`> Erro: ${stage.error}`)
      lines.push('')
    } else {
      lines.push('_Sem saída registrada._')
      lines.push('')
    }
  })

  return lines.join('\n')
}
