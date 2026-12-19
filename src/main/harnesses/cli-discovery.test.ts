import { describe, expect, it } from 'vitest'
import { extractMarkedPath, parseAgyModelsOutput, resolveShellEnv } from './cli-discovery'

describe('cli-discovery', () => {
  it('extracts PATH cleanly between sentinel markers even with noisy shell banners', () => {
    const noisyOutput = [
      'Welcome to zsh!',
      'Oh My Zsh loaded in 42ms',
      '__COTM_PATH_START__/opt/homebrew/bin:/Users/dev/.local/bin:/usr/bin__COTM_PATH_END__',
      'trailing line'
    ].join('\n')

    expect(extractMarkedPath(noisyOutput)).toBe(
      '/opt/homebrew/bin:/Users/dev/.local/bin:/usr/bin'
    )
  })

  it('returns undefined when markers are missing or empty', () => {
    expect(extractMarkedPath('plain stdout without markers')).toBeUndefined()
    expect(extractMarkedPath('__COTM_PATH_START__   __COTM_PATH_END__')).toBeUndefined()
  })

  it('resolves a deduplicated PATH including standard macOS CLI locations', async () => {
    const env = await resolveShellEnv()
    const parts = (env.PATH ?? '').split(':')
    expect(parts.length).toBeGreaterThan(0)
    expect(parts).toContain('/usr/bin')
    expect(parts).toContain('/opt/homebrew/bin')
    expect(new Set(parts).size).toBe(parts.length)
  })

  it('parses tab-separated agy models output and ignores status header lines', () => {
    const raw = [
      'Fetching available models...',
      'gemini-4-neon-high\tGemini Neon (High)',
      'gemini-4-neon-medium\tGemini Neon (Medium)',
      'gemini-4-neon-high\tDuplicate entry',
      ''
    ].join('\n')

    expect(parseAgyModelsOutput(raw)).toEqual([
      { id: 'gemini-4-neon-high', label: 'Gemini Neon (High)' },
      { id: 'gemini-4-neon-medium', label: 'Gemini Neon (Medium)' }
    ])
  })
})
