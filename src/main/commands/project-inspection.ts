import { constants, promises as fs } from 'node:fs'
import { join, resolve, sep } from 'node:path'
import type { Project } from '../../shared/types'

const skip =
  /^(?:\.|node_modules$|vendor$|out$|dist$|build$|target$|coverage$)|secret|credential|private[-_]?key|password|\.env|\.(pem|p12|keystore|key|pfx|jks|der|crt)$/i
export async function inspectProject(
  project: Project,
  path: string,
  query?: string,
  excluded: string[] = []
): Promise<string> {
  const root = await fs.realpath(project.path)
  if (path && path.split(/[\\/]/).some((part) => !part || skip.test(part)))
    throw Error('Invalid project path.')
  const target = resolve(root, path)
  const canonical = await fs.realpath(target)
  if (
    canonical !== target ||
    (target !== root && !target.startsWith(root + sep)) ||
    excluded.some((dir) => target === dir || target.startsWith(dir + sep))
  )
    throw Error('Outside selected scope.')
  const info = await fs.lstat(target)
  if (info.isDirectory()) {
    const files: string[] = []
    const queue = [target]
    let budget = 4000
    while (queue.length && files.length < 250 && budget > 0) {
      const dir = queue.shift()!
      if ((await fs.realpath(dir)) !== dir || excluded.includes(dir)) continue
      for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
        if (--budget <= 0 || files.length >= 250) break
        if (skip.test(entry.name)) continue
        const full = join(dir, entry.name)
        if (entry.isDirectory()) queue.push(full)
        else if (entry.isFile() && (!query || full.toLowerCase().includes(query.toLowerCase())))
          files.push(full.slice(root.length + 1))
      }
    }
    return files.join('\n').slice(0, 8000)
  }
  if (!info.isFile() || info.size > 2_000_000 || info.nlink !== 1) throw Error('Unsupported file.')
  const file = await fs.open(target, constants.O_RDONLY | constants.O_NOFOLLOW)
  try {
    const stat = await file.stat()
    if (stat.dev !== info.dev || stat.ino !== info.ino || (await fs.realpath(target)) !== target)
      throw Error('File changed.')
    const buffer = Buffer.alloc(Math.min(stat.size, 256000))
    await file.read(buffer, 0, buffer.length, 0)
    if (buffer.includes(0)) throw Error('Binary file.')
    const content = buffer.toString()
    return (
      query
        ? content
            .split('\n')
            .filter((line) => line.toLowerCase().includes(query.toLowerCase()))
            .join('\n')
        : content
    ).slice(0, 10000)
  } finally {
    await file.close()
  }
}
