import { realpathSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

// The model receives project excerpts through the app only. Never grant its
// native process access to a checkout, including the selected ones.
export function kingProfile(binary: string, cwd: string, roots: string[], codex: boolean): string {
  if (process.platform !== 'darwin') throw new Error('King isolation requires macOS.')
  const quote = (s: string): string => JSON.stringify(s)
  const executable = quote(realpathSync(binary))
  const data = join(homedir(), codex ? '.codex' : '.gemini/antigravity-cli')
  const config = codex
    ? ''
    : '(literal ' + quote(join(homedir(), '.gemini/config/config.json')) + ')'
  const blocked = roots.flatMap((root) => {
    try {
      return [`(deny file-read-data file-write* (subpath ${quote(realpathSync(root))}))`]
    } catch {
      return []
    }
  })
  return `(version 1)
(allow default)
(deny file-read-data file-write* process-exec)
(allow process-exec (literal "/usr/bin/security") (literal ${executable}))
(allow file-read-data (literal ${quote(join(homedir(), 'Library/Keychains/login.keychain-db'))}) ${config} (literal ${executable}) (literal "/") (subpath "/System") (subpath "/usr")
 (subpath "/Library/Apple") (subpath "/private/etc") (subpath "/private/var/db")
 (subpath "/dev") (subpath "/opt/homebrew") (subpath "/Applications"))
(allow file-read-data file-write* (literal "/dev/null") (subpath ${quote(realpathSync(cwd))}) (subpath ${quote(data)}))
${blocked.join('\n')}`
}
