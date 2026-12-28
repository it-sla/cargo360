import { AlertTriangle, BellOff, Info, X } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { useMarkSeen, useSnooze } from '../api/useNotifications'
import type { NotificationOut } from '../api/types'
import { cn } from '../viewer/lib/utils'

const SEVERITY = {
  critical: { icon: AlertTriangle, bar: 'border-l-danger', tone: 'text-danger' },
  warning: { icon: AlertTriangle, bar: 'border-l-warning', tone: 'text-warning' },
  info: { icon: Info, bar: 'border-l-primary', tone: 'text-primary' },
} as const

/** One notification (ADR-025): click opens its link and marks it seen; snooze 7 days or dismiss. */
export function NotificationRow({ item }: { item: NotificationOut }) {
  const navigate = useNavigate()
  const markSeen = useMarkSeen()
  const snooze = useSnooze()
  const { icon: Icon, bar, tone } = SEVERITY[item.severity]

  return (
    <div
      className={cn(
        'group flex items-start gap-3 border-l-2 px-4 py-3 hover:bg-muted',
        item.seen ? 'border-l-transparent' : bar,
      )}
    >
      <Icon size={15} className={cn('mt-0.5 shrink-0', tone)} aria-hidden />
      <button
        type="button"
        onClick={() => {
          markSeen.mutate([item.key])
          navigate(item.link)
        }}
        className="min-w-0 flex-1 text-left"
      >
        <p className={cn('text-sm leading-snug', item.seen ? 'text-muted-foreground' : 'font-semibold text-foreground')}>
          {item.title}
        </p>
        <span className="mt-1 inline-block rounded bg-secondary px-1.5 py-0.5 text-[10px] font-bold tracking-wider text-muted-foreground uppercase">
          {item.category}
        </span>
      </button>
      <div className="flex shrink-0 gap-1 opacity-0 group-hover:opacity-100 focus-within:opacity-100">
        <button
          type="button"
          title="Snooze 7 days"
          onClick={() => snooze.mutate({ key: item.key, days: 7 })}
          className="rounded p-1 text-muted-foreground hover:bg-secondary hover:text-foreground"
        >
          <BellOff size={14} />
        </button>
        <button
          type="button"
          title="Dismiss"
          onClick={() => snooze.mutate({ key: item.key, days: null })}
          className="rounded p-1 text-muted-foreground hover:bg-secondary hover:text-foreground"
        >
          <X size={14} />
        </button>
      </div>
    </div>
  )
}
