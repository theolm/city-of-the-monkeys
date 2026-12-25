import { realpathSync } from 'node:fs'
import type { CreateWorkflowInput, HarnessId, WorkflowRun } from '../../shared/types'
import type { LocalStore } from '../storage/store'
import type { WorkflowRunner } from '../workflows/workflow-runner'
import { inspectProject } from './project-inspection'

// Desktop and King confirmations share these operations. The model receives
// only the explicitly registered projections in scoped-commands.ts.
export class ApplicationCommands {
  constructor(
    private store: LocalStore,
    private runner: WorkflowRunner,
    private pending: (sessionId: string) => boolean = () => false
  ) {}

  projects() {
    return this.store.listProjects()
  }
  agents() {
    return this.store.listAgents()
  }
  templates(installed: HarnessId[]) {
    return this.store.listWorkflowTemplates(installed)
  }
  workflows() {
    return this.runner.listWorkflows()
  }
  workflow(id: string) {
    return this.store.getWorkflow(id)
  }
  progress() {
    return this.workflows().map((w) => ({
      id: w.id,
      title: w.title,
      projectId: w.projectId,
      status: w.status,
      dependencies: w.dependencies,
      stage: w.stages[w.currentStageIndex]?.name,
      position: w.currentStageIndex + 1,
      total: w.stages.length,
      needsPermission: this.pending(w.stages[w.currentStageIndex]?.sessionId)
    }))
  }

  async inspect(selected: ReadonlySet<string>, id: string, path: string, query?: string) {
    const project = this.store.getProject(id)
    if (!selected.has(id) || !project) throw Error('Select the project first.')
    const root = realpathSync(project.path)
    const excluded = this.projects().flatMap((p) => {
      if (selected.has(p.id)) return []
      try {
        const dir = realpathSync(p.path)
        return dir.startsWith(root + '/') ? [dir] : []
      } catch {
        return []
      }
    })
    return inspectProject(project, path, query, excluded)
  }

  create(
    input: CreateWorkflowInput,
    kingItemId?: string,
    dependencies?: WorkflowRun['dependencies']
  ) {
    return this.runner.createWorkflow({ ...input, kingItemId }, undefined, dependencies)
  }
  run(id: string, stage: number) {
    return this.runner.runStage(id, stage)
  }
  stop(id: string) {
    return this.runner.stopWorkflow(id)
  }
  retry(id: string, stage: number) {
    if (!this.runner.canRetry(id) || this.workflow(id)?.currentStageIndex !== stage)
      throw Error('Wait for the current turn to finish and check the failed stage.')
    return this.run(id, stage)
  }
}
