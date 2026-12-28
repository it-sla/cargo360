import { useByProduct } from '../../api/useReports'
import { Chart } from '../../components/dashboard/Chart'
import { DashPage } from '../../components/dashboard/DashPage'
import { DashSection } from '../../components/dashboard/DashSection'
import { ExportExcelButton } from '../../components/dashboard/ExportExcelButton'
import { MetricTable } from '../../components/dashboard/MetricTable'
import { PREVIOUS_PROFIT_COLUMN } from '../../components/dashboard/reportColumns'
import { Card } from '../../viewer/ui/card'
import { categoryOption } from '../../lib/chartOptions'
import { formatKg, formatMoney } from '../../lib/format'
import { useReportFilters } from '../../lib/reportFilters'
import { useTheme } from '../../lib/theme'

/** Product Mix: what we ship and what it earns (profit, kg share, profit per kg by product). */
export function ProductsReport() {
  const [filters, setFilter] = useReportFilters()
  const dark = useTheme().theme === 'dark'
  const { data, isLoading, error } = useByProduct(filters)
  const rows = data?.rows ?? []

  return (
    <DashPage totals={data?.totals} title="Product performance" isLoading={isLoading} error={error}>
      <DashSection title="Performance Drivers">
        <div className="mb-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Card className="p-4">
            <h2 className="mb-2 text-sm font-semibold text-foreground">Profit by product</h2>
            <Chart
              option={categoryOption({
                labels: rows.slice(0, 12).map((r) => r.label),
                dark,
                horizontal: true,
                fmt: (v) => formatMoney(v.toFixed(2)),
                series: [{ name: 'Profit', data: rows.slice(0, 12).map((r) => Number(r.profit)) }],
              })}
            />
          </Card>
          <Card className="p-4">
            <h2 className="mb-2 text-sm font-semibold text-foreground">Weight by product</h2>
            <Chart
              option={categoryOption({
                labels: rows.slice(0, 12).map((r) => r.label),
                dark,
                horizontal: true,
                fmt: (v) => formatKg(v.toFixed(2)),
                series: [{ name: 'Weight', data: rows.slice(0, 12).map((r) => Number(r.chargeable_kg)) }],
              })}
            />
          </Card>
        </div>
      </DashSection>
      <DashSection title="Detailed results">
        <div className="mb-2 flex justify-end">
          <ExportExcelButton filename="products.xlsx" rows={rows} />
        </div>
        <MetricTable rows={rows} totals={data?.totals} extraColumns={[PREVIOUS_PROFIT_COLUMN]} onRowClick={(r) => r.id != null && setFilter({ product_id: r.id })} />
      </DashSection>
    </DashPage>
  )
}
