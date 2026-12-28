import { useByCustomer, useCustomerMix } from '../../api/useReports'
import { Chart } from '../../components/dashboard/Chart'
import { DashPage } from '../../components/dashboard/DashPage'
import { DashSection } from '../../components/dashboard/DashSection'
import { PREVIOUS_PROFIT_COLUMN } from '../../components/dashboard/reportColumns'
import { ExportExcelButton } from '../../components/dashboard/ExportExcelButton'
import { KpiCard } from '../../components/dashboard/KpiCard'
import { MetricTable } from '../../components/dashboard/MetricTable'
import { CustomerWeightTable, WeightDistribution } from '../../components/dashboard/WeightRanges'
import type { ExtraColumn } from '../../components/dashboard/reportColumns'
import { Card } from '../../viewer/ui/card'
import { categoryOption } from '../../lib/chartOptions'
import { formatDateDisplay, formatMoney, formatPercent } from '../../lib/format'
import { useReportFilters } from '../../lib/reportFilters'
import { useTheme } from '../../lib/theme'

const EXTRA_COLUMNS: ExtraColumn[] = [
  {
    header: 'Last booking',
    render: (r) => (r.last_booking_date ? formatDateDisplay(r.last_booking_date) : '—'),
  },
]
const pct = (v: string | null | undefined) => (v ? formatPercent(v) : '—')

/** Customer Analytics: top 10 by profit, profit concentration, new vs returning per month. */
export function CustomersReport() {
  const [filters, setFilter] = useReportFilters()
  const dark = useTheme().theme === 'dark'
  const { data, isLoading, error } = useByCustomer(filters)
  const mix = useCustomerMix(filters)
  const rows = data?.rows ?? []
  const top10 = [...rows].sort((a, b) => Number(b.profit) - Number(a.profit)).slice(0, 10)
  const months = mix.data?.months ?? []

  return (
    <DashPage totals={data?.totals} title="Customer performance" isLoading={isLoading} error={error}>
      <DashSection title="Performance Summary">
        <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <KpiCard label="Top 5 profit share" value={mix.data?.top5_profit_share_pct ?? ''} formatter={pct} />
          <KpiCard label="Top 10 profit share" value={mix.data?.top10_profit_share_pct ?? ''} formatter={pct} />
          <KpiCard label="Customers in range" value={String(rows.length)} formatter={(v) => v} />
        </div>
      </DashSection>
      <DashSection title="Performance Drivers">
        <div className="mb-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Card className="p-4">
            <h2 className="mb-2 text-sm font-semibold text-foreground">Top 10 by profit</h2>
            <Chart
              option={categoryOption({
                labels: top10.map((r) => r.label),
                dark,
                horizontal: true,
                fmt: (v) => formatMoney(v.toFixed(2)),
                series: [{ name: 'Profit', data: top10.map((r) => Number(r.profit)) }],
              })}
            />
          </Card>
          <Card className="p-4">
            <h2 className="mb-2 text-sm font-semibold text-foreground">New vs returning customers</h2>
            <Chart
              option={categoryOption({
                labels: months.map((m) => m.month),
                dark,
                series: [
                  { name: 'New', stack: 'c', data: months.map((m) => m.new_customers) },
                  { name: 'Returning', stack: 'c', data: months.map((m) => m.returning_customers) },
                ],
              })}
            />
          </Card>
        </div>
      </DashSection>
      <DashSection title="Weight ranges">
        <div className="mb-4 grid gap-4">
          <WeightDistribution filters={filters} />
          <CustomerWeightTable filters={filters} onSelect={(id) => setFilter({ customer_id: id })} />
        </div>
      </DashSection>
      <DashSection title="Detailed results">
        <div className="mb-2 flex justify-end">
          <ExportExcelButton filename="customers.xlsx" rows={rows} extraColumns={EXTRA_COLUMNS} />
        </div>
        <MetricTable
          rows={rows}
          totals={data?.totals}
          extraColumns={[...EXTRA_COLUMNS, PREVIOUS_PROFIT_COLUMN]}
          onRowClick={(r) => r.id != null && setFilter({ customer_id: r.id })}
        />
      </DashSection>
    </DashPage>
  )
}
