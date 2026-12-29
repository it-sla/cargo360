import { useEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useByWeightRange, useCustomerWeightMix } from '../../api/useReports'
import type { ReportFilterParams, WeightRow } from '../../api/types'
import { formatKg, formatMoney, formatPercent } from '../../lib/format'
import { WEIGHT_RANGES } from '../../lib/weightRanges'
import { ExportButton } from '../../viewer/ExportButton'
import { exportXlsx, type ColumnFormat } from '../../viewer/lib/exportXlsx'
import { Card } from '../../viewer/ui/card'

type Kind = 'count' | 'kg' | 'money' | 'pct'

const format = (value: string | number | null, kind: Kind) =>
  value === null ? '—'
    : kind === 'count' ? Number(value).toLocaleString('en-US')
    : kind === 'kg' ? formatKg(String(value))
    : kind === 'money' ? formatMoney(String(value))
    : formatPercent(String(value))

const loss = (value: string | number | null) => (String(value).startsWith('-') ? 'text-destructive' : '')
const heading = 'text-sm font-semibold text-foreground'
const muted = 'text-xs text-muted-foreground'
const CHIP = 'rounded-full px-3 py-1.5 text-xs font-medium text-muted-foreground aria-pressed:bg-primary aria-pressed:text-primary-foreground'

function Switch<T extends string>({ label, options, value, onChange }: {
  label: string; options: readonly (readonly [T, string])[]; value: T; onChange: (v: T) => void
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-1 rounded-2xl bg-muted p-1">
      {options.map(([key, text]) => (
        <button key={key} type="button" aria-pressed={value === key} onClick={() => onChange(key)} className={CHIP}>
          {text}
        </button>
      ))}
    </div>
  )
}

function State({ query }: { query: { isError: boolean; refetch: () => unknown } }) {
  return query.isError ? (
    <p role="alert" className="mt-3 text-sm">
      Weight ranges unavailable{' '}
      <button type="button" className="rounded border border-border px-3 py-1.5 hover:bg-muted" onClick={() => query.refetch()}>
        Retry
      </button>
    </p>
  ) : <p role="status" className="mt-3 text-sm">Loading weight ranges…</p>
}

const BAR_METRICS = [
  ['shipments', 'Shipments', 'count', 'shipments_share_pct'],
  ['chargeable_kg', 'Weight', 'kg', 'kg_share_pct'],
  ['freight_revenue', 'Revenue', 'money', 'revenue_share_pct'],
  ['profit', 'GRATE profit', 'money', 'profit_share_pct'],
  ['our_profit', 'STPL profit', 'money', 'our_profit_share_pct'],
  ['profit_per_kg', 'Profit / kg', 'money', null],
] as const

/** One bar per range, always in weight order; each row opens the detailed analysis. */
export function WeightDistribution({ filters }: { filters: ReportFilterParams }) {
  const query = useByWeightRange(filters)
  const [metric, setMetric] = useState<(typeof BAR_METRICS)[number][0]>('shipments')
  const { search } = useLocation()
  const [, name, kind, share] = BAR_METRICS.find((m) => m[0] === metric)!
  const rows = query.data?.rows ?? []
  // Bar length only: the printed figures are the server's strings (R4).
  const max = Math.max(0, ...rows.map((r) => Math.abs(Number(r[metric] ?? 0))))
  const drill = (key: string) => {
    const params = new URLSearchParams(search)
    params.set('weight_range', key)
    return { pathname: '/dashboard/operations', search: `?${params}`, hash: '#weight-ranges' }
  }
  return (
    <Card className="min-w-0 p-4 shadow-none">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className={heading}>Weight distribution</h2>
          <p className={muted}>{name} by chargeable weight{share ? ' and share of total' : ''}. Select a range for details.</p>
        </div>
        <Switch label="Weight distribution measure" value={metric} onChange={setMetric}
          options={BAR_METRICS.map((m) => [m[0], m[1]] as const)} />
      </div>
      {!query.data ? <State query={query} /> : !query.data.totals.shipments ? (
        <p className="mt-3 text-sm">No shipments in this period.</p>
      ) : (
        <ul className="mt-3 text-xs tabular-nums">
          {rows.map((r) => {
            const value = r[metric]
            const width = max ? (Math.abs(Number(value ?? 0)) / max) * 100 : 0
            return (
              <li key={r.key}>
                <Link to={drill(r.key)}
                  className="grid min-h-9 grid-cols-[7rem_minmax(0,1fr)_auto] items-center gap-3 rounded px-1 hover:bg-muted focus-visible:outline-2 focus-visible:outline-primary">
                  <span className="font-medium text-foreground">{r.label}</span>
                  <span aria-hidden="true" className="h-3 overflow-hidden rounded-sm bg-muted">
                    <span className={`block h-full ${String(value).startsWith('-') ? 'bg-destructive' : 'bg-primary'}`} style={{ width: `${width}%` }} />
                  </span>
                  <span className="flex justify-end gap-2 whitespace-nowrap">
                    <span className={`font-medium ${loss(value)}`}>{format(value, kind)}</span>
                    {share && <span className="w-14 text-right text-muted-foreground">{format(r[share], 'pct')}</span>}
                  </span>
                </Link>
              </li>
            )
          })}
        </ul>
      )}
    </Card>
  )
}

const COLUMNS: { header: string; key: keyof WeightRow; kind: Kind }[] = [
  { header: 'Shipments', key: 'shipments', kind: 'count' },
  { header: 'Ship. share', key: 'shipments_share_pct', kind: 'pct' },
  { header: 'Chargeable kg', key: 'chargeable_kg', kind: 'kg' },
  { header: 'Weight share', key: 'kg_share_pct', kind: 'pct' },
  { header: 'Freight revenue', key: 'freight_revenue', kind: 'money' },
  { header: 'MAWB cost', key: 'mawb_fee', kind: 'money' },
  { header: 'GRATE profit', key: 'profit', kind: 'money' },
  { header: 'UPS share', key: 'ups_share', kind: 'money' },
  { header: 'STPL profit', key: 'our_profit', kind: 'money' },
  { header: 'Gross margin', key: 'margin_pct', kind: 'pct' },
  { header: 'Profit / kg', key: 'profit_per_kg', kind: 'money' },
  { header: 'Avg kg', key: 'avg_kg', kind: 'kg' },
  { header: 'Shipments vs prior', key: 'shipments_change', kind: 'count' },
  { header: 'Kg vs prior', key: 'kg_change', kind: 'kg' },
  { header: 'Profit vs prior', key: 'profit_change', kind: 'money' },
]

const EXCEL: Record<Kind, ColumnFormat> = { count: 'integer', kg: 'decimal', money: 'currency', pct: 'percent' }

function download(rows: WeightRow[]) {
  exportXlsx('weight-ranges', [{
    name: 'Weight ranges',
    rows: rows.map((r) => ({
      'Weight range': r.label,
      ...Object.fromEntries(COLUMNS.map((c) => {
        const v = r[c.key] as string | number | null
        return [c.header, v === null ? null : c.kind === 'pct' ? Number(v) / 100 : Number(v)]
      })),
    })),
    formats: Object.fromEntries(COLUMNS.map((c) => [c.header, EXCEL[c.kind]])),
  }])
}

const TH = 'whitespace-nowrap px-2 py-2 font-medium'
const TD = 'whitespace-nowrap border-b border-border px-2 py-2'
const STICK = 'sticky left-0 text-left'

export function WeightTable({ filters }: { filters: ReportFilterParams }) {
  const query = useByWeightRange(filters)
  const [sort, setSort] = useState<{ key: keyof WeightRow; asc: boolean } | null>(null)
  const { hash, search } = useLocation()
  const ref = useRef<HTMLDivElement>(null)
  const loaded = !!query.data
  useEffect(() => {
    if (loaded && hash === '#weight-ranges') ref.current?.scrollIntoView()
  }, [loaded, hash])

  const data = query.data
  const rows = data?.rows ?? []
  // "Weight range" sorts by band order, every other column by value with blanks last.
  const sorted = !sort ? rows
    : sort.key === 'label' ? (sort.asc ? rows : [...rows].reverse())
    : [...rows].sort((a, b) => {
        const [x, y] = [a[sort.key] as string | number | null, b[sort.key] as string | number | null]
        if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1
        return (Number(x) - Number(y)) * (sort.asc ? 1 : -1)
      })
  const head = (key: keyof WeightRow, header: string, extra = '') => (
    <th key={key} className={`${TH} ${extra}`}
      aria-sort={sort?.key === key ? (sort.asc ? 'ascending' : 'descending') : 'none'}>
      <button type="button" className="py-1 hover:text-foreground"
        onClick={() => setSort({ key, asc: sort?.key === key ? !sort.asc : key === 'label' })}>
        {header}{sort?.key === key && <span aria-hidden="true">{sort.asc ? ' ▲' : ' ▼'}</span>}
      </button>
    </th>
  )
  const cells = (r: WeightRow) => COLUMNS.map((c) => {
    // An empty range shows its zero count only; "vs prior" still says what was lost.
    const blank = !r.shipments && c.key !== 'shipments' && !String(c.key).endsWith('_change')
    const v = blank ? null : (r[c.key] as string | number | null)
    return <td key={c.key} className={`${TD} ${loss(v)}`}>{format(v, c.kind)}</td>
  })

  return (
    <div ref={ref} id="weight-ranges" className="mb-4 scroll-mt-20">
      <Card className="min-w-0 overflow-hidden shadow-none">
        <div className="flex flex-wrap items-center justify-between gap-2 p-3">
          <div>
            <h2 className={heading}>Weight range analysis</h2>
            <p className={muted}>Chargeable weight per HAWB. "vs prior" is the change against the comparison period.</p>
          </div>
          {data && <ExportButton onExport={() => download([...rows, data.totals])} />}
        </div>
        {!data ? <div className="px-3 pb-3"><State query={query} /></div> : (
          <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Weight range table">
            <table className="w-full border-separate border-spacing-0 text-right text-xs tabular-nums">
              <thead className="bg-muted text-muted-foreground">
                <tr>{head('label', 'Weight range', `${STICK} bg-muted`)}{COLUMNS.map((c) => head(c.key, c.header))}</tr>
              </thead>
              <tbody>
                {sorted.map((r) => (
                  <tr key={r.key}>
                    <th scope="row" className={`${TD} ${STICK} bg-card font-medium`}>
                      <Link className="text-primary underline-offset-2 hover:underline"
                        to={{ pathname: `/dashboard/shipments/weight/${r.key}`, search }}>{r.label}</Link>
                    </th>
                    {cells(r)}
                  </tr>
                ))}
              </tbody>
              <tfoot className="bg-muted font-semibold">
                <tr><th scope="row" className={`${TD} ${STICK} bg-muted`}>Total</th>{cells(data.totals)}</tr>
              </tfoot>
            </table>
          </div>
        )}
        <p className={`p-3 ${muted}`}>
          GRATE profit includes losses. UPS share and STPL profit come from profitable shipments only, so together they can exceed GRATE profit.
        </p>
      </Card>
    </div>
  )
}

const MIX_METRICS = [
  ['profit', 'GRATE profit', 'money'],
  ['shipments', 'Shipments', 'count'],
  ['chargeable_kg', 'Weight', 'kg'],
] as const

export function CustomerWeightTable({ filters, onSelect }: {
  filters: ReportFilterParams; onSelect: (id: number) => void
}) {
  const query = useCustomerWeightMix(filters)
  const [metric, setMetric] = useState<(typeof MIX_METRICS)[number][0]>('profit')
  const kind = MIX_METRICS.find((m) => m[0] === metric)![2]
  const rows = query.data?.rows ?? []
  return (
    <Card className="min-w-0 overflow-hidden shadow-none">
      <div className="flex flex-wrap items-center justify-between gap-2 p-3">
        <div>
          <h2 className={heading}>Customers by weight range</h2>
          <p className={muted}>Top 10 by GRATE profit. Outlined: each customer's most profitable range.</p>
        </div>
        <Switch label="Customer table measure" value={metric} onChange={setMetric}
          options={MIX_METRICS.map((m) => [m[0], m[1]] as const)} />
      </div>
      {!query.data ? <div className="px-3 pb-3"><State query={query} /></div> : !rows.length ? (
        <p className="px-3 pb-3 text-sm">No shipments in this period.</p>
      ) : (
        <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Customer weight table">
          <table className="w-full border-separate border-spacing-0 text-right text-xs tabular-nums">
            <thead className="bg-muted text-muted-foreground">
              <tr>
                <th className={`${TH} ${STICK} bg-muted`}>Customer</th>
                <th className={TH}>Total</th>
                {WEIGHT_RANGES.map((w) => <th key={w.key} className={TH} title={w.label}>{w.short}</th>)}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const best = WEIGHT_RANGES.filter((w) => r.cells[w.key].shipments)
                  .sort((a, b) => Number(r.cells[b.key].profit) - Number(r.cells[a.key].profit))[0]?.key
                return (
                  <tr key={r.id}>
                    <th scope="row" className={`${TD} ${STICK} bg-card`}>
                      <button type="button" className="max-w-40 truncate py-1 text-left font-medium hover:underline" title={`Filter to ${r.label}`} onClick={() => onSelect(r.id)}>
                        {r.label}
                      </button>
                    </th>
                    <td className={`${TD} font-semibold ${loss(r.total[metric])}`}>{format(r.total[metric], kind)}</td>
                    {WEIGHT_RANGES.map((w) => {
                      const c = r.cells[w.key]
                      return (
                        <td key={w.key} className={`${TD} ${c.shipments ? loss(c[metric]) : 'text-muted-foreground'}`}>
                          <span className={w.key === best ? 'rounded px-1 py-0.5 font-semibold ring-1 ring-primary' : ''}>
                            {c.shipments ? format(c[metric], kind) : '—'}
                          </span>
                        </td>
                      )
                    })}
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  )
}
