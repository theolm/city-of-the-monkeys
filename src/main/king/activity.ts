import { randomUUID } from 'node:crypto'
import type { ToolCallRecord } from '../../shared/types'
import type { ApplicationCommands } from '../commands/application'

const labels: Record<string, string> = {
  'projects.list': 'List projects',
  'projects.inspect': 'Inspect project',
  'projects.read_file': 'Read file',
  'templates.list': 'List templates',
  'templates.get': 'Check template',
  'agents.list': 'List agents',
  'catalog.propose': 'Prepare agent and template changes',
  'agents.get': 'Check agent',
  'workflows.list': 'Check progress',
  'workflows.get': 'Review stages',
  'workflows.propose': 'Prepare proposal',
  'workflows.request_stop': 'Request stop',
  'workflows.request_retry': 'Request retry'
}

// Only persist display metadata. Neither tool arguments nor file contents
// should be copied into the transcript or the next model prompt.
export function toolActivity(app: ApplicationCommands, name: string, args: unknown) {
  const a = args as Record<string, unknown>
  const project = app.projects().find((p) => p.id === a.projectId)
  const workflow = typeof a.workflowId === 'string' ? app.workflow(a.workflowId) : undefined
  const target = project?.name ?? workflow?.title
  const title = [labels[name] ?? name, target].filter(Boolean).join(' · ')
  const started = Date.now()
  const record: ToolCallRecord = {
    id: randomUUID(),
    kind: 'mcp',
    title,
    input: name,
    status: 'running'
  }
  function finish(result: unknown, error?: string): ToolCallRecord {
    let detail = 'Request prepared for confirmation'
    let label = title
    if (error) detail = error
    else if (Array.isArray(result)) {
      const unit =
        name.split('.')[0] === 'workflows' && name.endsWith('.get') ? 'stages' : name.split('.')[0]
      detail = result.length + ' ' + unit
      label += ' · ' + detail
    } else if (
      result &&
      typeof result === 'object' &&
      'content' in result &&
      typeof result.content === 'string'
    ) {
      if (name === 'projects.inspect') {
        const files = result.content ? result.content.split('\n').length : 0
        detail = files + ' file' + (files === 1 ? '' : 's') + ' returned'
        label += ' · ' + detail
      } else {
        const file = typeof a.path === 'string' ? a.path : ''
        label += ' · ' + file
        detail = result.content.length + ' characters returned'
      }
    } else if (result && typeof result === 'object' && 'name' in result)
      detail = String(result.name)
    else if (name === 'workflows.propose' && Array.isArray(a.items))
      detail = a.items.length + ' proposed · waiting for confirmation'
    return {
      ...record,
      status: error ? 'failed' : 'completed',
      title: label,
      output: detail + ' · ' + (Date.now() - started) + ' ms'
    }
  }
  return { record, finish }
}

export function endActivity(tools: ToolCallRecord[] | undefined) {
  return tools?.map((t) =>
    t.status === 'running' ? { ...t, status: 'failed' as const, output: 'Interrupted' } : t
  )
}
