import { useState } from 'react'
import { Link, type To } from 'react-router-dom'
import type { MetricRow } from '../../api/types'
import { formatKg, formatMoney, formatPercent } from '../../lib/format'
import { Card } from '../../viewer/ui/card'
import type { ExtraColumn } from './reportColumns'

interface Props {
  rows: MetricRow[]
  totals?: MetricRow
  extraColumns?: ExtraColumn[]
  /** Row click handler (ADR-031 drill-down); rows are only clickable when this is given. */
  onRowClick?: (row: MetricRow) => void
  /** Turns each label into a link to that row's detail page. */
  rowLink?: (row: MetricRow) => To
}

type SortKey = 'label' | 'shipments' | 'mawbs' | 'chargeable_kg' | 'freight_revenue' | 'mawb_fee' | 'profit' | 'ups_share' | 'our_profit' | 'margin_pct'
type Sort = { key: SortKey; dir: 'asc' | 'desc' }

const COLUMNS: { header: string; key: SortKey }[] = [
  { header: 'Label', key: 'label' },
  { header: 'Shipments', key: 'shipments' },
  { header: 'MAWBs', key: 'mawbs' },
  { header: 'Kg', key: 'chargeable_kg' },
  { header: 'Freight Revenue', key: 'freight_revenue' },
  { header: 'MAWB fee', key: 'mawb_fee' },
  { header: 'GRATE Profit', key: 'profit' },
  { header: 'UPS Share', key: 'ups_share' },
  { header: 'STPL Profit', key: 'our_profit' },
  { header: 'Margin %', key: 'margin_pct' },
]

const TH = 'px-1.5 py-2 font-medium whitespace-nowrap'
const TD = 'px-1.5 py-2 whitespace-nowrap border-b border-border'

function sortValue(row: MetricRow, key: SortKey): string | number {
  if (key === 'label') return row.label
  const v = row[key]
  return v === null || v === undefined ? Number.NEGATIVE_INFINITY : Number(v)
}

/** The standard metric-row table shared by every report page (06 §2). Sticky header +
 * zebra rows + tabular numerals for a dense, scannable data table (ui-ux-pro-max
 * data-dense-dashboard / number-tabular). Compact text-xs sizing (not text-sm) so the full
 * 8+ column row fits one view at normal desktop widths without horizontal scroll.
 * Headers sort and the search box filters rows by label (ADR-031, layer 5); totals always
 * cover every row. */
export function MetricTable({ rows, totals, extraColumns = [], onRowClick, rowLink }: Props) {
  const [sort, setSort] = useState<Sort | null>(null)
  const [query, setQuery] = useState('')
  const colCount = COLUMNS.length + extraColumns.length

  const needle = query.trim().toLowerCase()
  const filtered = needle ? rows.filter((r) => r.label.toLowerCase().includes(needle)) : rows
  const visible = sort
    ? [...filtered].sort((a, b) => {
        const av = sortValue(a, sort.key)
        const bv = sortValue(b, sort.key)
        const cmp = av < bv ? -1 : av > bv ? 1 : 0
        return sort.dir === 'asc' ? cmp : -cmp
      })
    : filtered

  function toggleSort(key: SortKey) {
    setSort((current) => {
      if (current?.key === key) return { key, dir: current.dir === 'asc' ? 'desc' : 'asc' }
      return { key, dir: key === 'label' ? 'asc' : 'desc' }
    })
  }

  return (
    <Card className="min-w-0 overflow-hidden shadow-none">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border p-3">
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Filter rows by name…"
          aria-label="Search rows by label"
          className="w-full max-w-xs rounded-[var(--radius-control)] border border-border bg-background px-3 py-2 text-sm text-foreground"
        />
        <span className="text-xs text-muted-foreground">{visible.length} of {rows.length} rows{needle && totals ? ' · Totals include all rows' : ''}</span>
      </div>
      <div className="max-h-[65vh] overflow-auto">
      <table className="w-full border-separate border-spacing-0 text-right text-xs [&_tr>*:first-child]:text-left">
        <thead className="sticky top-0 z-10 bg-muted">
          <tr className="border-b border-border bg-muted text-muted-foreground">
            {COLUMNS.map((c) => (
              <th
                key={c.key}
                className={TH}
                aria-sort={sort?.key === c.key ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}
              >
                <button
                  type="button"
                  onClick={() => toggleSort(c.key)}
                  className="inline-flex items-center gap-1 hover:text-foreground"
                >
                  {c.header}
                  {sort?.key === c.key && <span aria-hidden="true">{sort.dir === 'asc' ? '▲' : '▼'}</span>}
                </button>
              </th>
            ))}
            {extraColumns.map((c) => (
              <th key={c.header} className={TH}>
                {c.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {visible.map((row, i) => (
            <tr
              key={row.key}
              onClick={onRowClick ? () => onRowClick(row) : undefined}
              onKeyDown={onRowClick ? (e) => e.key === 'Enter' && onRowClick(row) : undefined}
              tabIndex={onRowClick ? 0 : undefined}
              title={onRowClick ? 'Filter the dashboard to this row' : undefined}
              className={`border-b border-border last:border-0 ${i % 2 === 1 ? 'bg-muted/50' : ''} ${onRowClick ? 'cursor-pointer hover:bg-muted' : ''}`}
            >
              <td className={`${TD} max-w-[140px] truncate font-medium text-foreground`} title={row.label}>
                {rowLink ? <Link to={rowLink(row)} className="text-primary">{row.label}</Link> : row.label}
              </td>
              <td className={`${TD} tabular-nums text-muted-foreground`}>{row.shipments}</td>
              <td className={`${TD} tabular-nums text-muted-foreground`}>{row.mawbs}</td>
              <td className={`${TD} tabular-nums`}>{formatKg(row.chargeable_kg)}</td>
              <td className={`${TD} tabular-nums`}>{formatMoney(row.freight_revenue)}</td>
              <td className={`${TD} tabular-nums`}>{formatMoney(row.mawb_fee)}</td>
              <td
                className={`${TD} tabular-nums font-medium ${Number(row.profit) < 0 ? 'text-destructive' : 'text-foreground'}`}
              >
                {formatMoney(row.profit)}
              </td>
              <td className={`${TD} tabular-nums`}>{formatMoney(row.ups_share)}</td>
              <td className={`${TD} tabular-nums`}>{formatMoney(row.our_profit)}</td>
              <td className={`${TD} tabular-nums`}>
                {row.margin_pct ? formatPercent(row.margin_pct) : '—'}
              </td>
              {extraColumns.map((c) => (
                <td key={c.header} className={`${TD} tabular-nums`}>
                  {c.render(row)}
                </td>
              ))}
            </tr>
          ))}
          {visible.length === 0 && (
            <tr>
              <td colSpan={colCount} className="px-3 py-10 text-center text-muted-foreground">
                No data for this filter
              </td>
            </tr>
          )}
        </tbody>
        {totals && (
          <tfoot className="sticky bottom-0 bg-muted">
            <tr className="border-t-2 border-border bg-muted font-semibold">
              <td className={TD}>{totals.label}</td>
              <td className={`${TD} tabular-nums`}>{totals.shipments}</td>
              <td className={`${TD} tabular-nums`}>{totals.mawbs}</td>
              <td className={`${TD} tabular-nums`}>{formatKg(totals.chargeable_kg)}</td>
              <td className={`${TD} tabular-nums`}>{formatMoney(totals.freight_revenue)}</td>
              <td className={`${TD} tabular-nums`}>{formatMoney(totals.mawb_fee)}</td>
              <td className={`${TD} tabular-nums ${totals.profit.startsWith('-') ? 'text-destructive' : ''}`}>{formatMoney(totals.profit)}</td>
              <td className={`${TD} tabular-nums`}>{formatMoney(totals.ups_share)}</td>
              <td className={`${TD} tabular-nums`}>{formatMoney(totals.our_profit)}</td>
              <td className={`${TD} tabular-nums`}>
                {totals.margin_pct ? formatPercent(totals.margin_pct) : '—'}
              </td>
              {extraColumns.map((c) => (
                <td key={c.header} className={TD} />
              ))}
            </tr>
          </tfoot>
        )}
      </table>
      </div>
    </Card>
  )
}
