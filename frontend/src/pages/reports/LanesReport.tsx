import { useLocation } from 'react-router-dom'
import { useByLane } from '../../api/useReports'
import { Chart } from '../../components/dashboard/Chart'
import { DashPage } from '../../components/dashboard/DashPage'
import { TerritoryTabs } from '../../components/dashboard/TerritoryTabs'
import { DashSection } from '../../components/dashboard/DashSection'
import { ExportExcelButton } from '../../components/dashboard/ExportExcelButton'
import { MetricTable } from '../../components/dashboard/MetricTable'
import type { ExtraColumn } from '../../components/dashboard/reportColumns'
import { Card } from '../../viewer/ui/card'
import { categoryOption } from '../../lib/chartOptions'
import { formatMoney, formatPercent } from '../../lib/format'
import { useReportFilters } from '../../lib/reportFilters'
import { useTheme } from '../../lib/theme'

const EXTRA_COLUMNS: ExtraColumn[] = [
  { header: 'Sell rate/kg', render: (r) => formatMoney(r.sell_rate_per_kg) },
  { header: 'Cost/kg', render: (r) => formatMoney(r.cost_per_kg) },
  { header: 'Win rate %', render: (r) => (r.win_rate_pct ? formatPercent(r.win_rate_pct) : '—') },
]

/** Geography: lanes (origin-destination) with sell/cost per kg and win rate (06 §6). */
export function LanesReport() {
  const [filters] = useReportFilters()
  const { search } = useLocation()
  const dark = useTheme().theme === 'dark'
  const { data, isLoading, error } = useByLane(filters)
  const rows = data?.rows ?? []
  const top = rows.slice(0, 15)

  return (
    <DashPage totals={data?.totals} title="Lane performance" isLoading={isLoading} error={error}>
      <TerritoryTabs />
      <DashSection title="Performance Drivers">
        <Card className="mb-4 p-4">
          <h2 className="mb-2 text-sm font-semibold text-foreground">Sell vs cost per kg</h2>
          <Chart
            option={categoryOption({
              labels: top.map((r) => r.label),
              dark,
              fmt: (v) => formatMoney(v.toFixed(2)),
              series: [
                { name: 'Sell rate/kg', data: top.map((r) => Number(r.sell_rate_per_kg)) },
                { name: 'Cost/kg', data: top.map((r) => Number(r.cost_per_kg)) },
                { name: 'Profit/kg', type: 'line', data: top.map((r) => Number(r.profit_per_kg)) },
              ],
            })}
          />
        </Card>
      </DashSection>
      <DashSection title="Detailed results">
        <div className="mb-2 flex justify-end">
          <ExportExcelButton filename="lanes.xlsx" rows={rows} extraColumns={EXTRA_COLUMNS} />
        </div>
        <MetricTable rows={rows} totals={data?.totals} extraColumns={EXTRA_COLUMNS}
          rowLink={(r) => ({ pathname: `/dashboard/shipments/lane/${r.key}-${r.id}`, search })} />
      </DashSection>
    </DashPage>
  )
}
