import { useByMonth } from '../../api/useReports'
import { Chart } from '../../components/dashboard/Chart'
import { DashPage } from '../../components/dashboard/DashPage'
import { DashSection } from '../../components/dashboard/DashSection'
import { ExportExcelButton } from '../../components/dashboard/ExportExcelButton'
import { MetricTable } from '../../components/dashboard/MetricTable'
import type { ExtraColumn } from '../../components/dashboard/reportColumns'
import { Card } from '../../viewer/ui/card'
import { categoryOption } from '../../lib/chartOptions'
import { formatKg, formatMoney } from '../../lib/format'
import { useReportFilters } from '../../lib/reportFilters'
import { forYear, reportYear } from '../../lib/reportYear'
import { useTheme } from '../../lib/theme'

const EXTRA_COLUMNS: ExtraColumn[] = [
  { header: 'GRATE target', render: (r) => (r.grate_target ? formatMoney(r.grate_target) : '—') },
  { header: 'Weight target', render: (r) => (r.weight_target_kg ? formatKg(r.weight_target_kg) : '—') },
]
const MONTHS = Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, '0'))
const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const money = (v: number) => formatMoney(v.toFixed(2))

/** Revenue Analytics: year-over-year overlay (selected year and the two before it), GRATE
 * target vs actual, weight vs weight target. */
export function TrendReport() {
  const [filters] = useReportFilters()
  const dark = useTheme().theme === 'dark'
  const year = reportYear(filters)
  const selected = useByMonth(filters)
  const current = useByMonth(forYear(filters, year))
  const prev1 = useByMonth(forYear(filters, year - 1))
  const prev2 = useByMonth(forYear(filters, year - 2))

  const rows = current.data?.rows ?? []
  const series = (
    label: string,
    data?: typeof rows,
    pick: 'profit' | 'freight_revenue' = 'profit',
  ) => {
    const by = new Map((data ?? []).map((r) => [r.key.slice(5), r]))
    return {
      name: label,
      type: 'line' as const,
      data: MONTHS.map((m) => (by.has(m) ? Number(by.get(m)![pick]) : null)),
    }
  }
  const byMonth = new Map(rows.map((r) => [r.key.slice(5), r]))
  const at = (m: string, k: 'grate_target' | 'weight_target_kg' | 'chargeable_kg') =>
    byMonth.get(m)?.[k] ? Number(byMonth.get(m)![k]) : null

  const yoy = categoryOption({
    labels: MONTH_NAMES,
    dark,
    fmt: money,
    series: [
      series(`Profit ${year}`, rows),
      series(`Profit ${year - 1}`, prev1.data?.rows),
      series(`Profit ${year - 2}`, prev2.data?.rows),
      { name: 'GRATE target', type: 'line', data: MONTHS.map((m) => at(m, 'grate_target')) },
    ],
  })
  const revenue = categoryOption({
    labels: MONTH_NAMES,
    dark,
    fmt: money,
    series: [
      series(`Revenue ${year}`, rows, 'freight_revenue'),
      series(`Revenue ${year - 1}`, prev1.data?.rows, 'freight_revenue'),
      series(`Revenue ${year - 2}`, prev2.data?.rows, 'freight_revenue'),
    ],
  })
  const weight = categoryOption({
    labels: MONTH_NAMES,
    dark,
    fmt: (v) => formatKg(v.toFixed(2)),
    series: [
      { name: 'Chargeable kg', data: MONTHS.map((m) => at(m, 'chargeable_kg')) },
      { name: 'Weight target', data: MONTHS.map((m) => at(m, 'weight_target_kg')) },
    ],
  })

  return (
    <DashPage totals={selected.data?.totals} title="Monthly performance" isLoading={selected.isLoading} error={selected.error}>
      <DashSection title="Monthly figures">
        <div className="mb-2 flex justify-end">
          <ExportExcelButton filename="trend.xlsx" rows={selected.data?.rows ?? []} extraColumns={EXTRA_COLUMNS} />
        </div>
        <MetricTable rows={selected.data?.rows ?? []} totals={selected.data?.totals} extraColumns={EXTRA_COLUMNS} />
      </DashSection>
      <DashSection title={`Calendar year comparison · ${year - 2} to ${year}`}>
        <Card className="mb-4 p-4">
          <h2 className="mb-2 text-sm font-semibold text-foreground">GRATE profit — year over year &amp; GRATE target</h2>
          <Chart option={yoy} />
        </Card>
        <Card className="mb-4 p-4">
          <h2 className="mb-2 text-sm font-semibold text-foreground">Freight revenue — year over year</h2>
          <Chart option={revenue} />
        </Card>
        <Card className="mb-4 p-4">
          <h2 className="mb-2 text-sm font-semibold text-foreground">Weight vs weight target</h2>
          <Chart option={weight} />
        </Card>
      </DashSection>
    </DashPage>
  )
}
