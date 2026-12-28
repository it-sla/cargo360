import {
  useByLane,
  useInquiryTrend,
  useLostReasons,
  usePipeline,
  useQuoteVsActual,
} from '../../api/useReports'
import { Chart } from '../../components/dashboard/Chart'
import { DashPage } from '../../components/dashboard/DashPage'
import { ExportExcelButton } from '../../components/dashboard/ExportExcelButton'
import type { ExtraColumn } from '../../components/dashboard/reportColumns'
import { KpiCard } from '../../components/dashboard/KpiCard'
import { Card } from '../../viewer/ui/card'
import { categoryOption } from '../../lib/chartOptions'
import { formatKg, formatMoney, formatPercent } from '../../lib/format'
import { useReportFilters } from '../../lib/reportFilters'
import { useTheme } from '../../lib/theme'

const LANE_COLUMNS: ExtraColumn[] = [
  { header: 'Inquiries', render: (r) => String(r.inquiries ?? 0) },
  { header: 'Win rate %', render: (r) => (r.win_rate_pct ? formatPercent(r.win_rate_pct) : '—') },
]

const STATUS_LABEL: Record<string, string> = { INQUIRY: 'New inquiry', PIPELINE: 'Pipeline', WON: 'Won', LOST: 'Lost' }

/** Sales Pipeline: funnel, win-rate trend, lost reasons, quoted vs actual rate, win rate by lane. */
export function PipelineReport() {
  const [filters] = useReportFilters()
  const dark = useTheme().theme === 'dark'
  const pipeline = usePipeline(filters)
  const lanes = useByLane(filters)
  const lost = useLostReasons(filters)
  const trend = useInquiryTrend(filters)
  const quote = useQuoteVsActual(filters)

  const rows = pipeline.data?.rows ?? []
  const laneRows = (lanes.data?.rows ?? []).filter((r) => (r.inquiries ?? 0) > 0)
  const trendRows = trend.data?.rows ?? []
  const quoteRows = quote.data?.rows ?? []
  const lostRows = lost.data?.rows ?? []
  // Win rate, funnel, lost reasons, quote-vs-actual and win rate by lane all need inquiries
  // marked Won or Lost. Until some are (imported inquiries are all Pipeline today, Q44) they
  // would only show 0% and empty charts, so they stay hidden and come back on their own.
  const hasOutcomes = rows.some((r) => (r.status === 'WON' || r.status === 'LOST') && r.count > 0)

  const funnel = {
    tooltip: { trigger: 'item' },
    series: [
      {
        type: 'funnel',
        left: '10%',
        width: '80%',
        label: { color: '#fff' },
        data: rows.map((r) => ({ name: STATUS_LABEL[r.status] ?? r.status, value: r.count })),
      },
    ],
  }

  return (
    <DashPage title="Sales Pipeline" isLoading={pipeline.isLoading} error={pipeline.error}>
      <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {rows.map((row) => (
          <KpiCard key={row.status} label={STATUS_LABEL[row.status] ?? row.status} hint={formatKg(row.chargeable_kg)} value={String(row.count)} formatter={(v) => v} />
        ))}
        {hasOutcomes && <KpiCard label="Win rate" value={pipeline.data?.win_rate_pct ?? ''} formatter={(v) => (v ? formatPercent(v) : '—')} />}
      </div>

      {!hasOutcomes && (
        <p className="mb-4 rounded-lg border border-border bg-muted/50 px-4 py-3 text-sm text-muted-foreground">
          No inquiries in this range are marked Won or Lost yet, so win rate, funnel, lost reasons and quoted-vs-actual are hidden.
        </p>
      )}

      <div className={`mb-4 grid grid-cols-1 gap-4 ${hasOutcomes ? 'lg:grid-cols-2' : ''}`}>
        {hasOutcomes && (
          <Card className="p-4">
            <h2 className="mb-2 text-sm font-semibold text-foreground">Inquiries by status</h2>
            <Chart option={funnel} />
          </Card>
        )}
        <Card className="p-4">
          <h2 className="mb-2 text-sm font-semibold text-foreground">Inquiries and wins by month</h2>
          <Chart
            option={categoryOption({
              labels: trendRows.map((r) => r.month),
              dark,
              series: [
                { name: 'Inquiries', data: trendRows.map((r) => r.inquiries) },
                { name: 'Won', data: trendRows.map((r) => r.won) },
              ],
            })}
          />
        </Card>
        {hasOutcomes && (
          <>
            <Card className="p-4">
              <h2 className="mb-2 text-sm font-semibold text-foreground">Why inquiries are lost</h2>
              <Chart
                option={categoryOption({
                  labels: lostRows.slice(0, 10).map((r) => r.reason),
                  dark,
                  horizontal: true,
                  series: [{ name: 'Lost', data: lostRows.slice(0, 10).map((r) => r.count) }],
                })}
              />
            </Card>
            <Card className="p-4">
              <h2 className="mb-2 text-sm font-semibold text-foreground">Quoted vs actual rate per kg (won)</h2>
              <Chart
                option={categoryOption({
                  labels: quoteRows.map((r) => r.key),
                  dark,
                  fmt: (v) => formatMoney(v.toFixed(2)),
                  series: [
                    { name: 'Avg offered', data: quoteRows.map((r) => Number(r.avg_offered_rate)) },
                    { name: 'Actual sell rate', data: quoteRows.map((r) => (r.actual_sell_rate_per_kg ? Number(r.actual_sell_rate_per_kg) : null)) },
                  ],
                })}
              />
            </Card>
          </>
        )}
      </div>

      {hasOutcomes && (
        <>
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-foreground">Win rate by lane</h2>
            <ExportExcelButton filename="pipeline-lanes.xlsx" rows={laneRows} extraColumns={LANE_COLUMNS} />
          </div>
          <Card className="overflow-auto">
            <table className="w-full border-collapse text-right text-sm [&_tr>*:first-child]:text-left">
              <thead>
                <tr className="border-b border-border bg-muted text-muted-foreground">
                  <th className="px-3 py-2.5 font-medium">Lane</th>
                  <th className="px-3 py-2.5 font-medium">Inquiries</th>
                  <th className="px-3 py-2.5 font-medium">Win rate %</th>
                </tr>
              </thead>
              <tbody>
                {laneRows.map((r, i) => (
                  <tr key={r.key} className={`border-b border-border last:border-0 ${i % 2 === 1 ? 'bg-muted/50' : ''}`}>
                    <td className="px-3 py-2 font-medium text-foreground">{r.label}</td>
                    <td className="px-3 py-2 tabular-nums text-muted-foreground">{r.inquiries}</td>
                    <td className="px-3 py-2 tabular-nums">{r.win_rate_pct ? formatPercent(r.win_rate_pct) : '—'}</td>
                  </tr>
                ))}
                {laneRows.length === 0 && (
                  <tr>
                    <td colSpan={3} className="px-3 py-10 text-center text-muted-foreground">
                      No inquiries in this range
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </Card>
        </>
      )}
    </DashPage>
  )
}
