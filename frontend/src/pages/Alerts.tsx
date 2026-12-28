import { Loader2 } from 'lucide-react'
import { useState } from 'react'
import { useMarkAllSeen, useNotifications } from '../api/useNotifications'
import { NotificationRow } from '../components/NotificationRow'
import { Button } from '../viewer/ui/button'
import { Card } from '../viewer/ui/card'
import { cn } from '../lib/cn'

/** /dashboard/alerts: every current notification, grouped by category. */
export function Alerts() {
  const [category, setCategory] = useState<string | undefined>()
  const all = useNotifications()
  const { data, isLoading, error } = useNotifications(category)
  const markAll = useMarkAllSeen()

  return (
    <div
      className="mx-auto w-full max-w-[1600px] flex-1 space-y-5 overflow-y-auto bg-background p-4 sm:p-6 lg:p-8"
    >
      <div className="mb-4 flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold text-foreground">Alerts</h1>
          <p className="text-xs text-muted-foreground">{all.data?.unread_count ?? '—'} unread · Customer movement, targets and shipment warnings</p>
        </div>
        <Button variant="secondary" size="sm" disabled={!all.data?.unread_count} onClick={() => markAll.mutate(undefined)}>
          Mark all read
        </Button>
      </div>
      <div className="mb-3 flex flex-wrap gap-1">
        {[undefined, ...(all.data?.categories ?? [])].map((c) => (
          <button
            key={c ?? 'all'}
            aria-pressed={category === c}
            type="button"
            onClick={() => setCategory(c)}
            className={cn(
              'rounded-md px-3 py-1.5 text-sm font-medium text-muted-foreground hover:text-foreground',
              category === c && 'bg-card text-foreground shadow-sm',
            )}
          >
            {c ?? 'All'}
          </button>
        ))}
      </div>
      {error ? (
        <div className="text-sm text-destructive">Failed to load — the backend might be unreachable.</div>
      ) : isLoading ? (
        <Loader2 className="animate-spin text-muted-foreground" aria-label="Loading" />
      ) : (
        <Card className="divide-y divide-border overflow-hidden">
          {(data?.items ?? []).map((item) => (
            <NotificationRow key={item.key} item={item} />
          ))}
          {data?.items.length === 0 && (
            <p className="px-3 py-10 text-center text-sm text-muted-foreground">Nothing needs attention.</p>
          )}
        </Card>
      )}
    </div>
  )
}
