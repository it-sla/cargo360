import { animate, useReducedMotion } from 'motion/react'
import { useEffect, useRef } from 'react'
import type { MetricRow } from '../../api/types'
import { formatMoney } from '../../lib/format'
import { Card } from '../../viewer/ui/card'

const metrics = [
  ['freight_revenue', 'Freight Revenue'],
  ['profit', 'GRATE Profit'],
  ['ups_share', 'UPS Share'],
  ['our_profit', 'STPL Profit'],
] as const

/** Counts up to the server's figure; the last frame is exactly that string (R4: display only). */
function CountUp({ value }: { value: string }) {
  const ref = useRef<HTMLSpanElement>(null)
  const reduce = useReducedMotion()
  useEffect(() => {
    const show = (text: string) => { if (ref.current) ref.current.textContent = formatMoney(text) }
    if (reduce) return show(value)
    const run = animate(0, Number(value), {
      duration: 1.2,
      ease: [0.33, 1, 0.68, 1],
      onUpdate: (v) => show(v.toFixed(2)),
      onComplete: () => show(value),
    })
    return () => run.stop()
  }, [value, reduce])
  return <span ref={ref}>{formatMoney(value)}</span>
}

export function FinancialSummary({ row, comparison, hideUps }: { row: MetricRow; comparison?: string; hideUps?: boolean }) {
  const shown = hideUps ? metrics.filter(([key]) => key !== 'ups_share') : metrics
  const prior = row.previous_period
  return (
    <section aria-label="Financial summary" className="space-y-2">
      {comparison && <p className="px-1 text-xs text-muted-foreground">
        Comparison figures below each value · {comparison}
      </p>}
      <dl className={`grid gap-3 ${hideUps ? 'grid-cols-1 sm:grid-cols-3' : 'grid-cols-2 lg:grid-cols-4'}`}>
        {shown.map(([key, label], i) => (
          <Card key={key} className={`p-4 sm:p-5 ${i === 0 ? 'border-transparent bg-primary text-primary-foreground' : ''}`}>
            <dt className="text-sm font-medium opacity-75">{label}</dt>
            <dd className={`mt-1 text-lg font-semibold tracking-tight tabular-nums [overflow-wrap:anywhere] xl:text-2xl ${row[key].startsWith('-') ? 'text-destructive' : ''}`}>
              <CountUp value={row[key]} />
            </dd>
            {prior && comparison && (
              <dd className="mt-1 text-xs opacity-75 tabular-nums"><span className="sr-only">{comparison} </span>Prior {formatMoney(prior[key])}</dd>
            )}
          </Card>
        ))}
      </dl>
      <p className="px-1 text-xs text-muted-foreground">
        GRATE profit includes losses. Only positive shipment profits are split 50/50 with UPS.
      </p>
    </section>
  )
}
