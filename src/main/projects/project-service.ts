import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { existsSync, statSync } from 'node:fs'
import { basename, resolve } from 'node:path'
import { randomUUID } from 'node:crypto'
import type { Project } from '../../shared/types'
import type { LocalStore } from '../storage/store'

const execFileAsync = promisify(execFile)

export type GitMetadata = {
  isGitRepo: boolean
  gitBranch?: string
}

export async function inspectGitMetadata(dirPath: string): Promise<GitMetadata> {
  try {
    const { stdout: inside } = await execFileAsync(
      'git',
      ['rev-parse', '--is-inside-work-tree'],
      { cwd: dirPath, timeout: 3_000 }
    )
    if (inside.trim() !== 'true') {
      return { isGitRepo: false }
    }
    try {
      const { stdout: branch } = await execFileAsync(
        'git',
        ['symbolic-ref', '--short', 'HEAD'],
        { cwd: dirPath, timeout: 3_000 }
      )
      return { isGitRepo: true, gitBranch: branch.trim() || undefined }
    } catch {
      try {
        const { stdout: sha } = await execFileAsync(
          'git',
          ['rev-parse', '--short', 'HEAD'],
          { cwd: dirPath, timeout: 3_000 }
        )
        return { isGitRepo: true, gitBranch: sha.trim() ? `@${sha.trim()}` : 'HEAD' }
      } catch {
        return { isGitRepo: true, gitBranch: 'main' }
      }
    }
  } catch {
    return { isGitRepo: false }
  }
}

export class ProjectService {
  constructor(private readonly store: LocalStore) {}

  listProjects(): Project[] {
    return this.store.listProjects()
  }

  async addLocalPath(rawPath: string): Promise<Project> {
    const normalizedPath = resolve(rawPath)
    if (!existsSync(normalizedPath) || !statSync(normalizedPath).isDirectory()) {
      throw new Error(`Directory does not exist: ${normalizedPath}`)
    }

    const git = await inspectGitMetadata(normalizedPath)
    const existing = this.store.getProjectByPath(normalizedPath)
    const now = Date.now()

    if (existing) {
      const updated: Project = {
        ...existing,
        isGitRepo: git.isGitRepo,
        gitBranch: git.gitBranch,
        updatedAt: now
      }
      return this.store.upsertProject(updated)
    }

    const project: Project = {
      id: randomUUID(),
      name: basename(normalizedPath) || normalizedPath,
      path: normalizedPath,
      isGitRepo: git.isGitRepo,
      gitBranch: git.gitBranch,
      createdAt: now,
      updatedAt: now
    }

    return this.store.upsertProject(project)
  }

  async refreshGit(projectId: string): Promise<Project | undefined> {
    const existing = this.store.getProject(projectId)
    if (!existing) return undefined
    const git = await inspectGitMetadata(existing.path)
    const latest = this.store.getProject(projectId)
    if (!latest) return undefined
    const updated: Project = {
      ...latest,
      isGitRepo: git.isGitRepo,
      gitBranch: git.gitBranch
    }
    return this.store.upsertProject(updated)
  }

  removeProject(projectId: string): string[] {
    return this.store.removeProject(projectId)
  }
}
