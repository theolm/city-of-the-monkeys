import type { Usage } from './types'

export function sumUsage(items: (Usage | undefined)[]): Usage | undefined {
  const total: Usage = {}
  for (const item of items) {
    if (!item) continue
    for (const key of Object.keys(item) as (keyof Usage)[]) {
      const value = item[key]
      if (typeof value === 'number' && Number.isFinite(value) && value >= 0) {
        total[key] = (total[key] ?? 0) + value
      }
    }
  }
  return Object.keys(total).length ? total : undefined
}
