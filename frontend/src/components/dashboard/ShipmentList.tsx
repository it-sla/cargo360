import { useState } from 'react'
import type { ReportFilterParams, ReportShipmentRow } from '../../api/types'
import { formatDateDisplay, formatKg, formatMoney, formatPercent } from '../../lib/format'
import { Card } from '../../viewer/ui/card'

const TH = 'py-2 text-xs font-medium text-muted-foreground whitespace-nowrap'
const TD = 'py-2 border-t border-border whitespace-nowrap'
const BTN = 'rounded-full border border-border px-3 py-2 hover:bg-muted disabled:opacity-40'
const PAGE_SIZE = 50
const money = (v: string | null) => (v === null ? '—' : formatMoney(v))

type Column = { header: string; cell: (r: ReportShipmentRow) => string | number; text?: true; full?: true; signed?: true }
const COLUMNS: Column[] = [
  { header: 'HAWB', cell: (r) => r.hawb_no, text: true },
  { header: 'MAWB', cell: (r) => r.mawb_no, text: true },
  { header: 'Date', cell: (r) => formatDateDisplay(r.booking_date), text: true },
  { header: 'Customer', cell: (r) => r.customer ?? '—', text: true, full: true },
  { header: 'Destination', cell: (r) => r.destination, text: true },
  { header: 'Service', cell: (r) => r.service, text: true, full: true },
  { header: 'Term', cell: (r) => r.freight_term, text: true },
  { header: 'Pieces', cell: (r) => r.pieces },
  { header: 'Chargeable kg', cell: (r) => formatKg(r.chargeable_kg) },
  { header: 'Freight revenue', cell: (r) => formatMoney(r.freight_revenue) },
  { header: 'MAWB fee', cell: (r) => formatMoney(r.mawb_fee), full: true },
  { header: 'GRATE profit', cell: (r) => formatMoney(r.profit), signed: true },
  { header: 'UPS share', cell: (r) => money(r.ups_share), full: true },
  { header: 'STPL profit', cell: (r) => money(r.our_profit), full: true },
  { header: 'Margin %', cell: (r) => (r.margin_pct === null ? '—' : formatPercent(r.margin_pct)), full: true, signed: true },
]

/** Searchable, paged shipments behind a report row. `full` adds the customer and cost columns. */
export function ShipmentList({ useRows, filters, full }: {
  useRows: (p: ReportFilterParams) => {
    data?: { rows: ReportShipmentRow[]; total: number }; isLoading: boolean; isError: boolean; refetch: () => unknown
  }
  filters: ReportFilterParams
  full?: boolean
}) {
  const [q, setQ] = useState('')
  const [page, setPage] = useState(1)
  const [order, setOrder] = useState<'desc' | 'asc'>('desc')
  const { data, isLoading, isError, refetch } = useRows({ ...filters, q, page, order, page_size: PAGE_SIZE })
  const pages = Math.max(1, Math.ceil((data?.total ?? 0) / PAGE_SIZE))
  const columns = COLUMNS.filter((c) => full || !c.full)
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <input type="search" aria-label="Search shipments" placeholder={full ? 'Search HAWB, MAWB or customer…' : 'Search HAWB or MAWB…'}
          className="w-full max-w-xs rounded-md border border-border bg-background px-3 py-2 text-sm"
          value={q} onChange={(e) => { setQ(e.target.value); setPage(1) }} />
        <span role="status" className="text-xs text-muted-foreground">{data ? `${data.total} shipments` : isError ? '' : 'Loading…'}</span>
      </div>
      <Card className="overflow-x-auto p-0 shadow-none">
        <table className={`w-full ${full ? 'text-xs [&_:is(td,th)]:px-1.5 [&_:is(td,th):first-child]:pl-3 [&_:is(td,th):last-child]:pr-3' : 'text-sm [&_:is(td,th)]:px-3'}`}>
          <thead>
            <tr>{columns.map((c) => (
              <th key={c.header} scope="col" className={`${TH} ${c.text ? 'text-left' : 'text-right'}`}
                aria-sort={c.header === 'Date' ? (order === 'asc' ? 'ascending' : 'descending') : undefined}>
                {c.header === 'Date' ? (
                  <button type="button" className="py-1 font-medium hover:text-foreground"
                    title={order === 'asc' ? 'Oldest first. Click for newest first.' : 'Newest first. Click for oldest first.'}
                    onClick={() => { setOrder(order === 'asc' ? 'desc' : 'asc'); setPage(1) }}>
                    Date <span aria-hidden="true">{order === 'asc' ? '▲' : '▼'}</span>
                  </button>
                ) : c.header}
              </th>
            ))}</tr>
          </thead>
          <tbody>
            {data?.rows.map((r) => (
              <tr key={r.hawb_no} className="hover:bg-muted/50">
                {columns.map((c, i) => (
                  <td key={c.header} className={`${TD} ${c.text ? '' : 'text-right tabular-nums'} ${i === 0 ? 'font-medium' : ''} ${c.signed && r.profit.startsWith('-') ? 'text-destructive' : ''}`}>
                    {c.cell(r)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        {isError && <p role="alert" className="p-4 text-sm">Could not load shipments. <button type="button" className={BTN} onClick={() => refetch()}>Retry</button></p>}
        {!isLoading && !isError && !data?.rows.length && <p className="p-4 text-sm">{q ? 'No shipments match this search.' : 'No shipments in this period.'}</p>}
      </Card>
      {pages > 1 && (
        <div className="flex items-center justify-end gap-3 text-sm">
          <button type="button" className={BTN} disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
          <span className="text-muted-foreground">Page {page} of {pages}</span>
          <button type="button" className={BTN} disabled={page >= pages} onClick={() => setPage(page + 1)}>Next</button>
        </div>
      )}
    </div>
  )
}
