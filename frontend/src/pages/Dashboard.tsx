import { useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import type { MetricRow } from '../api/types'
import {
  useByAirline, useByCountry, useByMonth, useByProduct,
  useCustomerMix, useKpis,
} from '../api/useReports'
import { Chart } from '../components/dashboard/Chart'
import { DashPage } from '../components/dashboard/DashPage'
import { ExportExcelButton } from '../components/dashboard/ExportExcelButton'
import { WeightDistribution } from '../components/dashboard/WeightRanges'
import { Card } from '../viewer/ui/card'
import { categoryOption } from '../lib/chartOptions'
import { formatKg, formatMoney, formatPercent } from '../lib/format'
import { useReportFilters } from '../lib/reportFilters'
import { useTheme } from '../lib/theme'

const metrics = { profit: 'Gross profit', freight_revenue: 'Revenue', chargeable_kg: 'Weight' }
type RetryQuery = { isError: boolean; refetch: () => unknown }

function Retry({ query, label }: { query: RetryQuery; label: string }) {
  return (
    <span role="alert" className="inline-flex items-center gap-2 text-sm">
      {label} unavailable
      <button type="button" className="rounded border border-border px-3 py-2 hover:bg-muted" onClick={() => query.refetch()}>
        Retry
      </button>
    </span>
  )
}

const heading = 'text-sm font-semibold text-foreground'
const link = 'text-xs font-medium text-primary hover:underline'
const muted = 'text-xs text-muted-foreground'
const amount = (v: number) => formatMoney(v.toFixed(2))
const weight = (v: number) => formatKg(v.toFixed(2))

function MonthlyPerformance({ rows }: { rows: MetricRow[] }) {
  const [metric, setMetric] = useState<keyof typeof metrics>('profit')
  const dark = useTheme().theme === 'dark'
  const latest = rows.at(-1)
  const option = categoryOption({
    labels: rows.map((r) => r.key), dark, fmt: metric === 'chargeable_kg' ? weight : amount,
    series: [{ name: metrics[metric], data: rows.map((r) => Number(r[metric])) }],
  })
  const targets = [
    ['Gross profit', latest?.profit, latest?.grate_target, latest?.grate_achievement_pct, formatMoney],
    ['Weight', latest?.chargeable_kg, latest?.weight_target_kg, latest?.weight_achievement_pct, formatKg],
  ] as const
  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1.7fr)_minmax(19rem,1fr)]">
      <Card className="min-w-0 p-4 shadow-none">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className={heading}>Monthly performance</h2>
          <div className="flex gap-1 rounded-2xl bg-muted p-1">
            {(Object.keys(metrics) as (keyof typeof metrics)[]).map((key) => (
              <button key={key} type="button" aria-pressed={metric === key} onClick={() => setMetric(key)}
                className="rounded-full px-3 py-1.5 text-xs font-medium text-muted-foreground aria-pressed:bg-primary aria-pressed:text-primary-foreground">
                {metrics[key]}
              </button>
            ))}
          </div>
        </div>
        <Chart height={196} option={{
          ...option,
          series: option.series.map((series) => ({
            ...series,
            barMaxWidth: 60,
            data: series.data.map((v) => v != null && v < 0 ? { value: v, itemStyle: { color: dark ? '#f2937c' : '#b1412a' } } : v),
          })),
        }} />
        {metric === 'profit' && rows.some((r) => r.profit.startsWith('-')) && (
          <p className="mb-2 text-xs font-medium text-destructive">
            Losses · {rows.filter((r) => r.profit.startsWith('-')).map((r) => r.key + ' ' + formatMoney(r.profit)).join(' · ')}
          </p>
        )}
        {rows.length > 0 && <details className="text-xs">
          <summary className="cursor-pointer font-medium text-primary">View monthly figures</summary>
          <dl className="mt-2 divide-y divide-border">
            {rows.map((r) => <div key={r.key} className="flex justify-between py-1 tabular-nums">
              <dt>{r.key}</dt><dd>{metric === 'chargeable_kg' ? formatKg(r[metric]) : formatMoney(r[metric])}</dd>
            </div>)}
          </dl>
        </details>}
      </Card>
      <Card className="p-4 shadow-none">
        <h2 className={heading}>Target achievement {latest && <span className={muted}> · {latest.key}</span>}</h2>
        {!latest ? <p className="mt-4 text-sm">No shipments in this period.</p> : <>
          <p className={muted}>Latest month with shipments · filtered actuals vs full monthly targets</p>
          {targets.map(([label, actual, target, pct, format]) => (
            <div key={label} className="mt-5 space-y-1.5 tabular-nums">
              <div className="flex justify-between text-sm font-medium">
                <span>{label}</span><span>{pct != null ? formatPercent(pct) : '—'}</span>
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                {pct != null && <div className={Number(pct) >= 100 ? 'h-full bg-emerald-600' : 'h-full bg-primary'}
                  style={{ width: Math.min(100, Math.max(0, Number(pct))) + '%' }} />}
              </div>
              <p className={muted}>{actual && format(actual)} · {target != null ? 'Target ' + format(target) : 'No target set'}</p>
            </div>
          ))}
        </>}
      </Card>
    </div>
  )
}

function Ranking({ airlines, rows, query }: { airlines?: boolean; rows?: MetricRow[]; query: RetryQuery }) {
  const { search } = useLocation()
  return (
    <Card className="min-w-0 p-4 shadow-none">
      <div className="mb-3 flex justify-between">
        <h2 className={heading}>{airlines ? 'Top airlines by weight' : 'Top products by gross profit'}</h2>
        <Link className={link} to={{ pathname: airlines ? '/dashboard/airlines' : '/dashboard/products', search }}>View all →</Link>
      </div>
      {!rows?.length ? <p className={muted}>{query.isError ? <Retry query={query} label="Report" /> : rows ? 'No shipments in this period' : 'Loading…'}</p> :
        <div className="overflow-auto">
          <table className="w-full text-right text-sm tabular-nums">
            <thead className={muted}><tr>
              <th className="py-2 text-left">{airlines ? 'Airline' : 'Product'}</th>
              <th>Weight</th><th className="pl-3">{airlines ? 'Kg share' : 'Gross profit'}</th>
            </tr></thead>
            <tbody className="divide-y divide-border">
              {rows.slice(0, 5).map((r) => <tr key={r.key}>
                <th className="py-2 pr-2 text-left font-medium">{r.label}</th>
                <td className="whitespace-nowrap">{formatKg(r.chargeable_kg)}</td>
                <td className={`pl-3 ${!airlines && r.profit.startsWith('-') ? 'text-destructive' : ''}`}>
                  {airlines ? (r.kg_share_pct == null ? '—' : formatPercent(r.kg_share_pct)) : formatMoney(r.profit)}
                </td>
              </tr>)}
            </tbody>
          </table>
        </div>}
    </Card>
  )
}

function Measure({ label, value, prior }: { label: string; value: string | number; prior?: string | number }) {
  return (
    <div>
      <dt className={muted}>{label}</dt>
      <dd className={`text-lg font-semibold tabular-nums [overflow-wrap:anywhere] ${String(value).startsWith('-') ? 'text-destructive' : ''}`}>{value}</dd>
      {prior != null && <dd className={muted}>Prior {prior}</dd>}
    </div>
  )
}

export function Dashboard() {
  const [filters] = useReportFilters()
  const { search } = useLocation()
  const kpis = useKpis(filters)
  const k = kpis.data
  const months = useByMonth(filters)
  const mix = useCustomerMix(filters)
  const countries = useByCountry(filters)
  const airlines = useByAirline({ ...filters, sort: '-chargeable_kg' })
  const products = useByProduct({ ...filters, sort: '-profit' })
  const comparison = filters.compare === 'pop' ? 'Previous period' : 'Same period last year'
  const prior = k?.previous_period
  return (
    <DashPage title="Executive Overview" hideUps totals={k} comparison={comparison}
      isLoading={kpis.isLoading} error={kpis.error} retry={kpis.refetch}
      actions={months.data?.rows.length ? <ExportExcelButton hideUps label="Export monthly figures" rows={months.data.rows} filename="monthly-performance.xlsx" /> : undefined}>
      {k && prior && <>
        <Card className="shadow-none">
          <div className="grid divide-y divide-border xl:grid-cols-3 xl:divide-x xl:divide-y-0">
            <section className="p-4">
              <h2 className={heading}>Shipment volume</h2>
              <dl className="mt-3 grid grid-cols-2 gap-2">
                <Measure label="Shipments" value={k.shipments} prior={prior.shipments} />
                <Measure label="Chargeable weight" value={formatKg(k.chargeable_kg)} prior={formatKg(prior.chargeable_kg)} />
              </dl>
              <p className="mt-2 text-xs text-muted-foreground">{k.mawbs} MAWBs (prior {prior.mawbs}) · {k.consoles} consoles · {k.singles} singles</p>
            </section>
            <section className="p-4">
              <h2 className={heading}>Profitability</h2>
              <dl className="mt-3 grid grid-cols-2 gap-2">
                <Measure label="Gross margin" value={k.margin_pct == null ? '—' : formatPercent(k.margin_pct)}
                  prior={prior.margin_pct == null ? '—' : formatPercent(prior.margin_pct)} />
                <Measure label="Gross profit / kg" value={formatMoney(k.profit_per_kg)} prior={formatMoney(prior.profit_per_kg)} />
              </dl>
            </section>
            <section className="p-4">
              <h2 className={heading}>Customer activity</h2>
              <dl className="mt-3 grid grid-cols-2 gap-2">
                <Measure label="Active customers" value={k.active_customers} />
                {mix.isError ? <div><dt className="sr-only">New customers</dt><dd><Retry query={mix} label="Customer count" /></dd></div> :
                  <Measure label="New customers" value={mix.data?.months.reduce((sum, m) => sum + m.new_customers, 0) ?? '…'} />}
              </dl>
              <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
                {countries.isError ? <Retry query={countries} label="Country count" /> : <span>Countries served {countries.data?.rows.length ?? '…'}</span>}
                <Link className={link} to={{ pathname: '/dashboard/overview-details', search }}>View revenue drivers →</Link>
              </div>
            </section>
          </div>
        </Card>
      </>}
      {months.data ? <MonthlyPerformance rows={months.data.rows} /> :
        <p role="status">{months.error ? <Retry query={months} label="Monthly report" /> : 'Loading monthly report…'}</p>}
      <WeightDistribution filters={filters} />
      <div className="grid gap-4 lg:grid-cols-2">
        <Ranking rows={products.data?.rows} query={products} />
        <Ranking airlines rows={airlines.data?.rows} query={airlines} />
      </div>
    </DashPage>
  )
}
