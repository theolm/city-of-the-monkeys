import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { listWorkspaceFiles } from './file-index-service'

describe('file-index-service', () => {
  let rootDir: string

  beforeEach(() => {
    rootDir = mkdtempSync(join(tmpdir(), 'cotm-file-index-'))
  })

  afterEach(() => {
    rmSync(rootDir, { recursive: true, force: true })
  })

  it('lists tracked and untracked files while respecting .gitignore in a Git repo', async () => {
    execFileSync('git', ['init'], { cwd: rootDir, stdio: 'ignore' })
    writeFileSync(join(rootDir, '.gitignore'), 'ignored.log\nsecret/\n', 'utf-8')
    mkdirSync(join(rootDir, 'src'), { recursive: true })
    mkdirSync(join(rootDir, 'secret'), { recursive: true })
    writeFileSync(join(rootDir, 'src/app.ts'), 'export const x = 1\n', 'utf-8')
    writeFileSync(join(rootDir, 'ignored.log'), 'noise\n', 'utf-8')
    writeFileSync(join(rootDir, 'secret/keys.txt'), 'nope\n', 'utf-8')

    const files = await listWorkspaceFiles(rootDir)
    expect(files).toContain('src/app.ts')
    expect(files).toContain('.gitignore')
    expect(files).not.toContain('ignored.log')
    expect(files).not.toContain('secret/keys.txt')
  })

  it('falls back to a bounded directory walk outside Git repos and skips node_modules', async () => {
    mkdirSync(join(rootDir, 'src'), { recursive: true })
    mkdirSync(join(rootDir, 'node_modules/pkg'), { recursive: true })
    writeFileSync(join(rootDir, 'src/index.ts'), 'console.log(1)\n', 'utf-8')
    writeFileSync(join(rootDir, 'node_modules/pkg/index.js'), '// ignored\n', 'utf-8')

    const files = await listWorkspaceFiles(rootDir)
    expect(files).toEqual(['src/index.ts'])
  })
})
