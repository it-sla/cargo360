import { useState } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import {
  useByAe, useByCustomer, useByDestination, useByMonth, useCustomerShipments, useKpis,
} from '../../api/useReports'
import { Chart } from '../../components/dashboard/Chart'
import { DashPage } from '../../components/dashboard/DashPage'
import { ExportExcelButton } from '../../components/dashboard/ExportExcelButton'
import { ShipmentList } from '../../components/dashboard/ShipmentList'
import { WeightDistribution } from '../../components/dashboard/WeightRanges'
import { categoryOption } from '../../lib/chartOptions'
import { formatDateDisplay, formatKg, formatMoney } from '../../lib/format'
import { useReportFilters } from '../../lib/reportFilters'
import { useTheme } from '../../lib/theme'
import type { MetricRow, ReportFilterParams } from '../../api/types'
import { Card } from '../../viewer/ui/card'

const TABLE = 'w-full text-sm'
const TH = 'px-3 py-2 text-left text-xs font-medium text-muted-foreground whitespace-nowrap'
const TD = 'px-3 py-2 border-t border-border whitespace-nowrap'
const NUM = `${TD} text-right tabular-nums`
const INPUT = 'w-full max-w-xs rounded-md border border-border bg-background px-3 py-2 text-sm'
const loss = (v: string) => (v.startsWith('-') ? 'text-destructive' : '')
const date = (v: string | null | undefined) => (v ? formatDateDisplay(v) : '—')

const COLUMNS = [
  ['label', 'Customer'],
  ['shipments', 'Shipments'],
  ['chargeable_kg', 'Chargeable kg'],
  ['freight_revenue', 'Freight revenue'],
  ['profit', 'GRATE profit'],
  ['last_booking_date', 'Last booking'],
] as const
type SortKey = (typeof COLUMNS)[number][0]

/** Customer Directory (Q70): every customer with shipments in the filtered period. */
export function CustomerDirectory() {
  const [filters] = useReportFilters()
  const { search } = useLocation()
  const { data, isLoading, error, refetch } = useByCustomer(filters)
  const [q, setQ] = useState('')
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: 'profit', dir: -1 })

  const value = (r: MetricRow) =>
    sort.key === 'label' ? r.label.toLowerCase()
      : sort.key === 'last_booking_date' ? (r.last_booking_date ?? '')
      : Number(r[sort.key]) // ordering only; figures shown are the server's strings (R4)
  const rows = (data?.rows ?? [])
    .filter((r) => r.label.toLowerCase().includes(q.trim().toLowerCase()))
    .sort((a, b) => (value(a) < value(b) ? -sort.dir : value(a) > value(b) ? sort.dir : 0))

  return (
    <DashPage title="Customer Directory" isLoading={isLoading} error={error} retry={refetch}
      actions={rows.length ? <ExportExcelButton filename="customer-directory.xlsx" rows={rows} /> : undefined}>
      <div className="flex flex-wrap items-center gap-3">
        <input className={INPUT} type="search" aria-label="Search customers" placeholder="Search customers…"
          value={q} onChange={(e) => setQ(e.target.value)} />
        <span className="text-xs text-muted-foreground">{rows.length} customers</span>
      </div>
      <Card className="overflow-x-auto p-0 shadow-none">
        <table className={TABLE}>
          <thead>
            <tr>
              {COLUMNS.map(([key, label]) => (
                <th key={key} className={TH}
                  aria-sort={sort.key === key ? (sort.dir === 1 ? 'ascending' : 'descending') : undefined}>
                  <button type="button" onClick={() => setSort({ key, dir: sort.key === key && sort.dir === -1 ? 1 : -1 })}>
                    {label}{sort.key === key ? (sort.dir === 1 ? ' ↑' : ' ↓') : ''}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td className={TD}>
                  <Link className="font-medium text-primary hover:underline" to={{ pathname: `/dashboard/customer-directory/${r.id}`, search }}>
                    {r.label}
                  </Link>
                </td>
                <td className={NUM}>{r.shipments}</td>
                <td className={NUM}>{formatKg(r.chargeable_kg)}</td>
                <td className={NUM}>{formatMoney(r.freight_revenue)}</td>
                <td className={`${NUM} ${loss(r.profit)}`}>{formatMoney(r.profit)}</td>
                <td className={NUM}>{date(r.last_booking_date)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length && <p className="p-4 text-sm">No customers match this period and search.</p>}
      </Card>
    </DashPage>
  )
}

const TABS = [['overview', 'Overview'], ['analytics', 'Analytics'], ['shipments', 'Shipments']] as const

function Top({ title, rows }: { title: string; rows: MetricRow[] }) {
  return (
    <Card className="min-w-0 overflow-x-auto p-4 shadow-none">
      <h2 className="mb-2 text-sm font-semibold text-foreground">{title}</h2>
      {!rows.length ? <p className="text-sm text-muted-foreground">No data in this period.</p> : (
        <table className={TABLE}>
          <thead><tr><th className={TH}>Name</th><th className={TH}>Shipments</th><th className={TH}>GRATE profit</th></tr></thead>
          <tbody>
            {rows.slice(0, 5).map((r) => (
              <tr key={r.key}>
                <td className={`${TD} !whitespace-normal`}>{r.label}</td>
                <td className={NUM}>{r.shipments}</td>
                <td className={`${NUM} ${loss(r.profit)}`}>{formatMoney(r.profit)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Card>
  )
}

function Overview({ filters }: { filters: ReportFilterParams }) {
  const kpis = useKpis(filters)
  const destinations = useByDestination(filters)
  const aes = useByAe(filters)
  const k = kpis.data
  return (
    <div className="space-y-4">
      {k && (
        <Card className="p-4 shadow-none">
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {[['Shipments', String(k.shipments)], ['Chargeable weight', formatKg(k.chargeable_kg)], ['MAWBs', String(k.mawbs)]].map(([label, v]) => (
              <div key={label}>
                <dt className="text-xs text-muted-foreground">{label}</dt>
                <dd className="text-lg font-semibold tabular-nums">{v}</dd>
              </div>
            ))}
          </dl>
        </Card>
      )}
      <div className="grid gap-4 lg:grid-cols-2">
        <Top title="Top destinations" rows={destinations.data?.rows ?? []} />
        <Top title="Account executives" rows={aes.data?.rows ?? []} />
      </div>
    </div>
  )
}

function Analytics({ filters }: { filters: ReportFilterParams }) {
  const dark = useTheme().theme === 'dark'
  const months = [...(useByMonth(filters).data?.rows ?? [])].sort((a, b) => a.key.localeCompare(b.key))
  const chart = (title: string, name: string, data: number[], fmt: (v: number) => string) => (
    <Card className="min-w-0 p-4 shadow-none">
      <h2 className="mb-2 text-sm font-semibold text-foreground">{title}</h2>
      <Chart option={categoryOption({ labels: months.map((m) => m.key), dark, fmt, series: [{ name, data }] })} />
    </Card>
  )
  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-2">
        {chart('Monthly freight revenue', 'Freight revenue', months.map((m) => Number(m.freight_revenue)), (v) => formatMoney(v.toFixed(2)))}
        {chart('Monthly shipments', 'Shipments', months.map((m) => m.shipments), (v) => String(v))}
      </div>
      <WeightDistribution filters={filters} />
    </div>
  )
}

/** One customer's profile (Q70). Totals follow the dashboard filters and leave FC out
 * (ADR-044); the Shipments tab lists FC rows too, marked by their term. */
export function CustomerProfile() {
  const id = Number(useParams().id)
  const [urlFilters] = useReportFilters()
  const filters = { ...urlFilters, customer_id: id }
  const { search, hash } = useLocation()
  const tab = TABS.find(([key]) => hash === `#${key}`)?.[0] ?? 'overview'
  const head = useCustomerShipments({ ...filters, page_size: 1 })
  const kpis = useKpis(filters)
  const c = head.data?.customer

  return (
    <DashPage title={c?.name ?? 'Customer'} hideUps totals={kpis.data}
      subtitle={c ? `${c.is_active ? 'Active' : 'Merged or inactive'} · first booking ${date(c.first_booking)} · last booking ${date(c.last_booking)}` : undefined}
      isLoading={head.isLoading} error={head.error} retry={head.refetch}>
      <Link className="text-xs font-medium text-primary hover:underline" to={{ pathname: '/dashboard/customer-directory', search }}>← All customers</Link>
      <nav aria-label="Profile sections" className="flex gap-1 border-b border-border">
        {TABS.map(([key, label]) => (
          <Link key={key} to={{ search, hash: key }} replace aria-current={tab === key ? 'page' : undefined}
            className="px-4 py-2 text-sm font-medium text-muted-foreground aria-[current=page]:border-b-2 aria-[current=page]:border-primary aria-[current=page]:text-foreground">
            {label}
          </Link>
        ))}
      </nav>
      {tab === 'overview' ? <Overview filters={filters} /> : tab === 'analytics' ? <Analytics filters={filters} /> : <ShipmentList key={`${id}${search}`} useRows={useCustomerShipments} filters={filters} />}
    </DashPage>
  )
}
