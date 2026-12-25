import { useEffect, useState } from 'react'
import type { Usage, WorkflowStageRun } from '@shared/types'
import { sumUsage } from '@shared/usage'

const style = 'text-2xs font-normal tabular-nums text-muted-foreground'

export function UsageLabel({ usage }: { usage?: Usage }) {
  if (!usage) return null
  const parts = []
  if (usage.inputTokens != null) parts.push(`${usage.inputTokens.toLocaleString()} in`)
  if (usage.outputTokens != null) parts.push(`${usage.outputTokens.toLocaleString()} out`)
  if (usage.cachedTokens != null) parts.push(`${usage.cachedTokens.toLocaleString()} cached`)
  if (usage.cacheWriteTokens != null)
    parts.push(`${usage.cacheWriteTokens.toLocaleString()} cache write`)
  if (usage.costUsd != null)
    parts.push(
      usage.costUsd.toLocaleString('en-US', {
        style: 'currency',
        currency: 'USD',
        maximumFractionDigits: 5
      })
    )
  return (
    <span className={style} title="Reported tokens and cost only">
      {parts.join(' · ')}
    </span>
  )
}

function duration(ms: number): string {
  const seconds = Math.max(0, Math.floor(ms / 1000))
  if (seconds < 60) return seconds + 's'
  return `${Math.floor(seconds / 60)}m ${seconds % 60}s`
}

export function ExecutionTime({ stages }: { stages: WorkflowStageRun[] }) {
  const running = stages.some((stage) => stage.status === 'running')
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    if (!running) return
    setNow(Date.now())
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [running])
  const measured = stages.filter(
    (s) => s.startedAt != null && (s.completedAt != null || s.status === 'running')
  )
  if (!measured.length) return null
  const ms = measured.reduce(
    (sum, s) => sum + Math.max(0, (s.completedAt ?? now) - s.startedAt!),
    0
  )
  return (
    <span className={style} title="Latest stage runs, excluding approval wait">
      {duration(ms)}
    </span>
  )
}

export function WorkflowMetrics({ stages }: { stages: WorkflowStageRun[] }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <ExecutionTime stages={stages} />
      <UsageLabel usage={sumUsage(stages.map((stage) => stage.usage))} />
    </span>
  )
}
