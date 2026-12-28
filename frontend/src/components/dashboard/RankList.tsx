import { Link, useLocation } from 'react-router-dom'
import { ArrowRight } from 'lucide-react'
import { formatMoney } from '../../lib/format'
import type { MetricRow } from '../../api/types'

export function RankList({ kind, rows }: { kind: 'customer' | 'country'; rows: MetricRow[] }) {
  const { search } = useLocation()
  const country = kind === 'country'
  const name = country ? 'countries' : 'customers'
  const params = new URLSearchParams(search)
  if (country) params.set('group', 'country')
  const pathname = country ? '/dashboard/destinations' : '/dashboard/customers'
  return (
    <section>
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
        <h2 className="text-sm font-semibold">{country ? 'Top destination countries' : 'Top customers'} by revenue</h2>
        <Link to={{ pathname, search: params.toString() }} className="inline-flex items-center gap-1 py-1 text-sm font-medium text-primary hover:underline">
          All {name} <ArrowRight size={14} aria-hidden />
        </Link>
      </div>
      {rows.length === 0 ? (
        <p className="px-4 pb-4 text-sm text-muted-foreground">No shipments match these filters.</p>
      ) : (
        <div className="overflow-auto">
          <table className="w-full text-right text-sm tabular-nums">
            <caption className="sr-only">Top five {name} by freight revenue in USD</caption>
            <thead className="bg-muted/60 text-xs text-muted-foreground">
              <tr>
                {[country ? 'Country' : 'Customer', 'Revenue', 'Gross profit', 'Shipments'].map((label) => (
                  <th key={label} scope="col" className="px-3 py-2.5 font-medium first:text-left">{label}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {rows.slice(0, 5).map((r) => (
                <tr key={r.key}>
                  <th scope="row" className="min-w-24 px-3 py-3 text-left font-medium [overflow-wrap:anywhere]">{r.label}</th>
                  <td className="px-3 font-medium">{formatMoney(r.freight_revenue)}</td>
                  <td className={r.profit.startsWith('-') ? 'px-3 text-destructive' : 'px-3'}>{formatMoney(r.profit)}</td>
                  <td className="px-3">{r.shipments}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}
