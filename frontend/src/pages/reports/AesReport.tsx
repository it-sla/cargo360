import { useByAe } from '../../api/useReports'
import { Chart } from '../../components/dashboard/Chart'
import { DashPage } from '../../components/dashboard/DashPage'
import { DashSection } from '../../components/dashboard/DashSection'
import { ExportExcelButton } from '../../components/dashboard/ExportExcelButton'
import { MetricTable } from '../../components/dashboard/MetricTable'
import { PREVIOUS_PROFIT_COLUMN, type ExtraColumn } from '../../components/dashboard/reportColumns'
import { Card } from '../../viewer/ui/card'
import { categoryOption } from '../../lib/chartOptions'
import { formatMoney, formatPercent } from '../../lib/format'
import { useReportFilters } from '../../lib/reportFilters'
import { useTheme } from '../../lib/theme'

const EXTRA_COLUMNS: ExtraColumn[] = [
  { header: 'Inquiries', render: (r) => String(r.inquiries ?? 0) },
  { header: 'Won', render: (r) => String(r.won_inquiries ?? 0) },
  { header: 'Win rate %', render: (r) => (r.win_rate_pct ? formatPercent(r.win_rate_pct) : '—') },
  PREVIOUS_PROFIT_COLUMN,
]

/** AE Performance: profit and win rate per account executive (06 §6). */
export function AesReport() {
  const [filters, setFilter] = useReportFilters()
  const dark = useTheme().theme === 'dark'
  const { data, isLoading, error } = useByAe(filters)
  const rows = data?.rows ?? []

  return (
    <DashPage totals={data?.totals} title="Account executive performance" isLoading={isLoading} error={error}>
      <DashSection title="Performance Drivers">
        <div className="mb-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Card className="p-4">
            <h2 className="mb-2 text-sm font-semibold text-foreground">Profit by AE</h2>
            <Chart
              option={categoryOption({
                labels: rows.map((r) => r.label),
                dark,
                fmt: (v) => formatMoney(v.toFixed(2)),
                series: [{ name: 'Profit', data: rows.map((r) => Number(r.profit)) }],
              })}
            />
          </Card>
          <Card className="p-4">
            <h2 className="mb-2 text-sm font-semibold text-foreground">Inquiries won vs total</h2>
            <Chart
              option={categoryOption({
                labels: rows.map((r) => r.label),
                dark,
                series: [
                  { name: 'Inquiries', data: rows.map((r) => r.inquiries ?? 0) },
                  { name: 'Won', data: rows.map((r) => r.won_inquiries ?? 0) },
                ],
              })}
            />
          </Card>
        </div>
      </DashSection>
      <DashSection title="Detailed results">
        <div className="mb-2 flex justify-end">
          <ExportExcelButton filename="aes.xlsx" rows={rows} extraColumns={EXTRA_COLUMNS} />
        </div>
        <MetricTable rows={rows} totals={data?.totals} extraColumns={EXTRA_COLUMNS} onRowClick={(r) => r.id != null && setFilter({ ae_id: r.id })} />
      </DashSection>
    </DashPage>
  )
}
