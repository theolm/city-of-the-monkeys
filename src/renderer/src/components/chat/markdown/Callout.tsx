import { AlertOctagon, AlertTriangle, Flame, Info, Lightbulb } from 'lucide-react'
import type { CalloutType } from '@/lib/markdown/remark-callouts'

type CalloutMeta = {
  label: string
  Icon: React.ComponentType<{ className?: string }>
}

const CALLOUT_META: Record<CalloutType, CalloutMeta> = {
  note: { label: 'Note', Icon: Info },
  tip: { label: 'Tip', Icon: Lightbulb },
  important: { label: 'Important', Icon: Flame },
  warning: { label: 'Warning', Icon: AlertTriangle },
  caution: { label: 'Caution', Icon: AlertOctagon }
}

type CalloutProps = {
  type: CalloutType
  children?: React.ReactNode
}

export function Callout({ type, children }: CalloutProps): React.JSX.Element {
  const { label, Icon } = CALLOUT_META[type]
  return (
    <aside className={`chat-callout chat-callout-${type}`} data-callout={type}>
      <div className="chat-callout-title">
        <Icon className="size-3.5 shrink-0" />
        <span>{label}</span>
      </div>
      <div className="chat-callout-body">{children}</div>
    </aside>
  )
}
