import { Link, useLocation } from 'react-router-dom'
import {
  useByAirline,
  useByDirection,
  useByFreightTerm,
  useByService,
  useByWonType,
  useConsoles,
} from '../../api/useReports'
import { Chart } from '../../components/dashboard/Chart'
import { DashPage } from '../../components/dashboard/DashPage'
import { DashSection } from '../../components/dashboard/DashSection'
import { ExportExcelButton } from '../../components/dashboard/ExportExcelButton'
import { KpiCard } from '../../components/dashboard/KpiCard'
import { MetricTable } from '../../components/dashboard/MetricTable'
import { WeightTable } from '../../components/dashboard/WeightRanges'
import type { ExtraColumn } from '../../components/dashboard/reportColumns'
import { Card } from '../../viewer/ui/card'
import { categoryOption, pieOption } from '../../lib/chartOptions'
import { formatMoney, formatPercent } from '../../lib/format'
import { useReportFilters } from '../../lib/reportFilters'
import { useTheme } from '../../lib/theme'
import type { MetricRow } from '../../api/types'

const AIRLINE_COLUMNS: ExtraColumn[] = [
  { header: 'Kg share %', render: (r) => (r.kg_share_pct ? formatPercent(r.kg_share_pct) : '—') },
]

/** One pie of shipment counts for a grouped report (service, term, won type, direction). */
function MixCard({ title, rows }: { title: string; rows: MetricRow[] }) {
  return (
    <Card className="p-4">
      <h2 className="mb-2 text-sm font-semibold text-foreground">{title}</h2>
      <Chart
        height={240}
        option={pieOption(
          rows.map((r) => ({ name: r.label, value: r.shipments })),
          (v) => `${v} shipments`,
        )}
      />
    </Card>
  )
}

/** Operational KPIs: console vs single, airline kg share and cost/kg, and the service /
 * freight term / Locally-Nominated / direction mix. */
export function OperationsReport() {
  const [filters] = useReportFilters()
  const { search } = useLocation()
  const dark = useTheme().theme === 'dark'
  const consoles = useConsoles(filters)
  const airlines = useByAirline(filters)
  const service = useByService(filters)
  const term = useByFreightTerm(filters)
  const won = useByWonType(filters)
  const direction = useByDirection(filters)

  const consoleRow = consoles.data?.rows.find((r) => r.key === 'CONSOLE')
  const singleRow = consoles.data?.rows.find((r) => r.key === 'SINGLE')
  const air = airlines.data?.rows ?? []

  return (
    <DashPage totals={consoles.data?.totals} title="Operations" isLoading={consoles.isLoading} error={consoles.error}>
      <WeightTable filters={filters} />
      <DashSection title="Performance Summary">
        <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Link className="block rounded-[var(--radius-control)] focus-visible:outline-2 focus-visible:outline-primary [&>*]:h-full [&>*]:hover:border-primary"
            to={{ pathname: '/dashboard/shipments/type/CONSOLE', search }}>
            <KpiCard label="Console shipments" value={String(consoleRow?.shipments ?? 0)} formatter={(v) => v} hint="View shipments" />
          </Link>
          <KpiCard label="Console profit/kg" value={consoleRow?.profit_per_kg ?? '0.00'} formatter={formatMoney} />
          <Link className="block rounded-[var(--radius-control)] focus-visible:outline-2 focus-visible:outline-primary [&>*]:h-full [&>*]:hover:border-primary"
            to={{ pathname: '/dashboard/shipments/type/SINGLE', search }}>
            <KpiCard label="Single shipments" value={String(singleRow?.shipments ?? 0)} formatter={(v) => v} hint="View shipments" />
          </Link>
          <KpiCard label="Single profit/kg" value={singleRow?.profit_per_kg ?? '0.00'} formatter={formatMoney} />
        </div>
      </DashSection>
      <DashSection title="Performance Drivers">
        <div className="mb-4 grid grid-cols-2 gap-4 lg:grid-cols-4">
          <MixCard title="Service" rows={service.data?.rows ?? []} />
          <MixCard title="Freight term" rows={term.data?.rows ?? []} />
          <MixCard title="Locally / Nominated" rows={won.data?.rows ?? []} />
          <MixCard title="Direction" rows={direction.data?.rows ?? []} />
        </div>
        <div className="mb-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Card className="p-4">
            <h2 className="mb-2 text-sm font-semibold text-foreground">Airline kg share</h2>
            <Chart
              option={categoryOption({
                labels: air.map((r) => r.label),
                dark,
                fmt: (v) => formatPercent(v.toFixed(2)),
                series: [{ name: 'Kg share', data: air.map((r) => Number(r.kg_share_pct ?? 0)) }],
              })}
            />
          </Card>
          <Card className="p-4">
            <h2 className="mb-2 text-sm font-semibold text-foreground">Airline cost per kg</h2>
            <Chart
              option={categoryOption({
                labels: air.map((r) => r.label),
                dark,
                fmt: (v) => formatMoney(v.toFixed(2)),
                series: [{ name: 'Cost/kg', data: air.map((r) => Number(r.cost_per_kg)) }],
              })}
            />
          </Card>
        </div>
      </DashSection>
      <DashSection title="Detailed results">
        <div className="mb-2 flex justify-end">
          <ExportExcelButton filename="operations.xlsx" rows={air} extraColumns={AIRLINE_COLUMNS} />
        </div>
        <MetricTable rows={air} totals={airlines.data?.totals} extraColumns={AIRLINE_COLUMNS} />
      </DashSection>
    </DashPage>
  )
}
