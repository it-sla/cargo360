import { useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import type { CustomerMoversOut } from '../../api/types'
import { formatDateDisplay, formatKg, formatMoney, formatPercent } from '../../lib/format'

const groups = ['decliners', 'gainers'] as const
const labels = { decliners: 'Declines', gainers: 'Gains' }

export function MoversTable({ data }: { data: CustomerMoversOut }) {
  const { search } = useLocation()
  const [selection, setSelection] = useState<typeof groups[number]>()
  const [expanded, setExpanded] = useState(false)
  const group = selection ?? (data.decliners.length ? 'decliners' : 'gainers')
  const rows = data[group]
  const shown = expanded ? rows : rows.slice(0, 10)
  const previous = formatDateDisplay(data.previous.from) + ' – ' + formatDateDisplay(data.previous.to)
  const customerLink = (id: number) => {
    const params = new URLSearchParams(search)
    params.set('customer_id', String(id))
    return '/dashboard/customers?' + params.toString()
  }
  return (
    <section aria-labelledby="changes">
      <div className="flex flex-wrap items-center justify-between gap-3 p-4">
        <div>
          <h2 className="text-base font-semibold" id="changes">Customer revenue changes</h2>
          <p className="mt-1 text-sm text-muted-foreground">Compared with {previous}</p>
        </div>
        <div className="flex gap-1 rounded-lg bg-muted p-1" role="group" aria-label="Revenue direction">
          {groups.map((key) => (
            <button key={key} type="button" aria-pressed={group === key}
              onClick={() => { setSelection(key); setExpanded(false) }}
              className="rounded-md px-3 py-2 text-sm font-medium text-muted-foreground hover:text-foreground aria-pressed:bg-card aria-pressed:text-foreground aria-pressed:shadow-sm">
              {labels[key]} ({data[key].length})
            </button>
          ))}
        </div>
      </div>
      {!rows.length ? (
        <p role="status" className="border-t border-border p-5 text-sm text-muted-foreground">
          {data.decliners.length + data.gainers.length === 0
            ? 'No customer revenue changes for these dates and filters.'
            : 'No revenue ' + labels[group].toLowerCase() + ' in this period.'}
        </p>
      ) : (
        <div className="overflow-auto">
          <table className="block w-full text-right text-sm tabular-nums lg:table">
            <caption className="sr-only">Customer revenue {labels[group].toLowerCase()} in USD. Shipments, weight and GRATE profit refer to the selected period.</caption>
            <thead className="bg-muted/60 text-xs text-muted-foreground max-lg:sr-only">
              <tr>
                {['Customer', 'Previous revenue', 'Current revenue', 'Change', 'Growth', 'Shipments', 'Chargeable weight', 'GRATE profit'].map((title) => (
                  <th key={title} scope="col" className="px-3 py-3 font-medium first:text-left">{title}</th>
                ))}
              </tr>
            </thead>
            <tbody className="block divide-y divide-border lg:table-row-group">
              {shown.map((r) => {
                const change = (group === 'gainers' ? '+' : '') + formatMoney(r.change)
                const growth = r.growth_pct == null ? 'No prior revenue' : formatPercent(r.growth_pct)
                const tone = group === 'decliners' ? 'text-destructive' : 'text-emerald-700 dark:text-emerald-400'
                const cells = [
                  ['Previous revenue', formatMoney(r.prev_revenue), ''],
                  ['Current revenue', formatMoney(r.cur_revenue), 'font-medium'],
                  ['Change', change, tone + ' font-semibold'],
                  ['Growth', growth, tone],
                  ['Shipments', String(r.shipments), ''],
                  ['Chargeable weight', formatKg(r.chargeable_kg), ''],
                  ['GRATE profit', formatMoney(r.cur_profit), r.cur_profit.startsWith('-') ? 'text-destructive' : ''],
                ]
                return (
                  <tr key={r.customer_id} className="grid grid-cols-2 gap-3 border-t border-border p-4 hover:bg-muted/40 sm:grid-cols-4 lg:table-row lg:border-0 lg:p-0">
                    <th scope="row" className="col-span-full text-left font-medium lg:min-w-32 lg:px-3 lg:py-3">
                      <Link to={customerLink(r.customer_id)} className="underline decoration-muted-foreground/50 underline-offset-4 [overflow-wrap:anywhere] hover:text-primary">{r.label}</Link>
                    </th>
                    {cells.map(([label, value, color]) => (
                      <td key={label} className={`text-left lg:px-3 lg:py-3 lg:text-right ${color}`}>
                        <span aria-hidden className="block text-xs font-normal text-muted-foreground lg:hidden">{label}</span>
                        <span className="lg:whitespace-nowrap">{value}</span>
                      </td>
                    ))}
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
      {rows.length > 10 && (
        <button type="button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}
          className="w-full border-t border-border py-3 text-sm font-medium text-primary hover:bg-muted">
          {expanded ? 'Show top 10' : `Show all ${rows.length} customers`}
        </button>
      )}
    </section>
  )
}
