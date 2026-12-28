import { Link, useLocation, useParams } from 'react-router-dom'
import { useAirlineShipments, useByAirline, useKpis } from '../../api/useReports'
import { Chart } from '../../components/dashboard/Chart'
import { DashPage } from '../../components/dashboard/DashPage'
import { DashSection } from '../../components/dashboard/DashSection'
import { ExportExcelButton } from '../../components/dashboard/ExportExcelButton'
import { MetricTable } from '../../components/dashboard/MetricTable'
import { ShipmentList } from '../../components/dashboard/ShipmentList'
import type { ExtraColumn } from '../../components/dashboard/reportColumns'
import { Card } from '../../viewer/ui/card'
import { categoryOption } from '../../lib/chartOptions'
import { formatMoney, formatPercent } from '../../lib/format'
import { useReportFilters } from '../../lib/reportFilters'
import { useTheme } from '../../lib/theme'

const EXTRA_COLUMNS: ExtraColumn[] = [
  { header: 'Kg share %', render: (r) => (r.kg_share_pct ? formatPercent(r.kg_share_pct) : '—') },
]

/** /dashboard/airlines: kg-share bar, cost/kg bar, table (06 §6). */
export function AirlinesReport() {
  const [filters] = useReportFilters()
  const { search } = useLocation()
  const dark = useTheme().theme === 'dark'
  const { data, isLoading, error } = useByAirline(filters)
  const rows = data?.rows ?? []

  return (
    <DashPage totals={data?.totals} title="Airline performance" isLoading={isLoading} error={error}>
      <DashSection title="Performance Drivers">
        <div className="mb-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Card className="p-4">
            <h2 className="mb-2 text-sm font-semibold text-foreground">Kg share</h2>
            <Chart
              option={categoryOption({
                labels: rows.map((r) => r.label),
                dark,
                fmt: (v) => formatPercent(v.toFixed(2)),
                series: [{ name: 'Kg share', data: rows.map((r) => Number(r.kg_share_pct ?? 0)) }],
              })}
            />
          </Card>
          <Card className="p-4">
            <h2 className="mb-2 text-sm font-semibold text-foreground">Cost per kg</h2>
            <Chart
              option={categoryOption({
                labels: rows.map((r) => r.label),
                dark,
                fmt: (v) => formatMoney(v.toFixed(2)),
                series: [{ name: 'Cost/kg', data: rows.map((r) => Number(r.cost_per_kg)) }],
              })}
            />
          </Card>
        </div>
      </DashSection>
      <DashSection title="Detailed results">
        <div className="mb-2 flex justify-end">
          <ExportExcelButton filename="airlines.xlsx" rows={rows} extraColumns={EXTRA_COLUMNS} />
        </div>
        <MetricTable rows={rows} totals={data?.totals} extraColumns={EXTRA_COLUMNS}
          rowLink={(r) => ({ pathname: `/dashboard/airlines/${r.id}`, search })} />
      </DashSection>
    </DashPage>
  )
}

/** One airline's shipments, opened from its row above; same filters, so the totals match. */
export function AirlineDetail() {
  const id = Number(useParams().id)
  const [urlFilters] = useReportFilters()
  const { search } = useLocation()
  const filters = { ...urlFilters, airline_id: id }
  const head = useAirlineShipments({ ...filters, page_size: 1 })
  const kpis = useKpis(filters)
  const a = head.data?.airline

  return (
    <DashPage title={a?.name ?? 'Airline'} totals={kpis.data} subtitle={a && `${a.iata_code} · MAWB prefix ${a.awb_prefix}`}
      isLoading={head.isLoading} error={head.error} retry={head.refetch}>
      <Link className="text-xs font-medium text-primary" to={{ pathname: '/dashboard/airlines', search }}>← All airlines</Link>
      <ShipmentList key={`${id}${search}`} useRows={useAirlineShipments} filters={filters} full />
    </DashPage>
  )
}
