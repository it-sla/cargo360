import { useByDestination, useByMonth, useByProduct, useKpis } from '../../api/useReports'
import type { MetricRow, ReportFilterParams } from '../../api/types'
import { PALETTE } from '../../lib/chartTheme'
import { formatMoney, formatPercent } from '../../lib/format'
import { forYear, reportYear } from '../../lib/reportYear'
import { AnalyticsBento } from '../../viewer/ui/analytics-bento'

/** Executive Overview bento (ADR-035). Every figure is a /reports value; the browser only
 * parses strings for drawing and computes the % change badges (same as KpiCard, see Q45). */

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
// Palette entries light enough to need dark text on a treemap tile.
const DARK_INK = new Set([1, 2, 5, 7])
// CARPET is ~85% of product profit: past 4 tiles the rest become unlabeled slivers.
// The full list is on Product Analysis (/dashboard/products).
const TOP_PRODUCTS = 4
// ponytail: fixed at page load; a tab left open past midnight keeps yesterday until reload.
const TODAY = new Date().toISOString().slice(0, 10)

const num = (v: string | null | undefined) => Number(v ?? 0)

/** "+12.3%" / "-4.0%" / "" when there is no previous value. */
function change(current: string | undefined, previous: string | undefined | null): string {
  const p = num(previous)
  if (current === undefined || previous == null || p === 0) return ''
  const pct = ((num(current) - p) / Math.abs(p)) * 100
  return `${pct < 0 ? '-' : ''}${Math.abs(pct).toFixed(1)}%`
}

/** One value per calendar month (Jan..Dec) from by-month rows, which come unsorted and sparse. */
function byMonthKey(rows: MetricRow[] | undefined, year: number, pick: (r: MetricRow) => string) {
  const m = new Map((rows ?? []).map((r) => [r.key, num(pick(r))]))
  return MONTHS.map((_, i) => m.get(`${year}-${String(i + 1).padStart(2, '0')}`) ?? 0)
}

const hasData = (v: number[]) => v.some((x) => x !== 0)

export function OverviewBento({ filters }: { filters: ReportFilterParams }) {
  const year = reportYear(filters)
  const thisY = forYear(filters, year)
  const lastY = forYear(filters, year - 1)

  // Period buttons on the product treemap: the selected range, its year to date, its month.
  const end = filters.date_to ?? TODAY
  const ytd = { ...filters, date_from: `${end.slice(0, 4)}-01-01`, date_to: end }
  const month = { ...filters, date_from: `${end.slice(0, 7)}-01`, date_to: end }
  const periods = [
    { label: 'Selected range', f: filters },
    { label: 'Year to date', f: ytd },
    { label: 'This month', f: month },
  ]

  const kpis = useKpis(filters)
  const monthThis = useByMonth(thisY)
  const monthLast = useByMonth(lastY)
  const expThis = useByMonth({ ...thisY, direction: 'EXPORT' })
  const expLast = useByMonth({ ...lastY, direction: 'EXPORT' })
  const impThis = useByMonth({ ...thisY, direction: 'IMPORT' })
  const impLast = useByMonth({ ...lastY, direction: 'IMPORT' })
  const periodKpis = [useKpis(periods[0].f), useKpis(ytd), useKpis(month)]
  const periodProducts = [
    useByProduct({ ...filters, sort: '-profit' }),
    useByProduct({ ...ytd, sort: '-profit' }),
    useByProduct({ ...month, sort: '-profit' }),
  ]
  const destThis = useByDestination({ ...thisY, sort: '-profit' })
  const destLast = useByDestination({ ...lastY, sort: '-profit' })

  const k = kpis.data
  if (!k || !monthThis.data) return null

  // Revenue line: Jan up to the last month with data (at least two points to draw a line).
  const revenue = byMonthKey(monthThis.data.rows, year, (r) => r.freight_revenue)
  const lastIdx = Math.max(1, revenue.reduce((last, v, i) => (v !== 0 ? i : last), 0))
  const series = revenue.slice(0, lastIdx + 1).map((value, i) => ({ value, label: `${MONTHS[i]} ${year}` }))

  // Waves end at the same month as the revenue line, so future months don't read as a drop.
  const kg = (rows: MetricRow[] | undefined, y: number) => byMonthKey(rows, y, (r) => r.chargeable_kg).slice(0, lastIdx + 1)
  const exportKg = [kg(expThis.data?.rows, year)]
  const importKg = [kg(impThis.data?.rows, year)]
  const expPrev = kg(expLast.data?.rows, year - 1)
  const impPrev = kg(impLast.data?.rows, year - 1)
  if (hasData(expPrev) || hasData(impPrev)) {
    exportKg.push(expPrev)
    importKg.push(impPrev)
  }

  // Treemap: top products by profit; tiles need a positive size, and no "Others" remainder is
  // summed in the browser (R4). One colour per product, keyed by its rank in the selected range.
  const ranked = (periodProducts[0].data?.rows ?? []).filter((r) => num(r.profit) > 0).slice(0, TOP_PRODUCTS)
  const groups = ranked.map((r, i) => ({
    id: r.key,
    name: r.label,
    color: PALETTE[i % PALETTE.length],
    ink: (DARK_INK.has(i % PALETTE.length) ? 'dark' : 'light') as 'dark' | 'light',
  }))
  const items = ranked.map((r) => ({
    name: r.label,
    group: r.key,
    values: periodProducts.map((q) => Math.max(0, num(q.data?.rows.find((x) => x.key === r.key)?.profit))),
  }))
  const compareWord = filters.compare === 'pop' ? 'previous period' : 'last year'

  // Seasonality: this year and, when it has data, last year.
  const latest = [...monthThis.data.rows].sort((a, b) => b.key.localeCompare(a.key)).find((r) => r.grate_achievement_pct)
  const yearCards = [
    { y: year, m: monthThis.data, prev: monthLast.data, dest: destThis.data },
    { y: year - 1, m: monthLast.data, prev: undefined, dest: destLast.data },
  ]
    .filter((c) => c.m && hasData(byMonthKey(c.m.rows, c.y, (r) => r.profit)))
    .map((c) => ({
      label: String(c.y),
      values: byMonthKey(c.m!.rows, c.y, (r) => r.profit),
      stats: [
        { label: 'Profit (GRATE)', value: num(c.m!.totals.profit), delta: change(c.m!.totals.profit, c.prev?.totals.profit), note: `${c.m!.totals.shipments} shipments` },
        { label: 'Freight revenue', value: num(c.m!.totals.freight_revenue), delta: change(c.m!.totals.freight_revenue, c.prev?.totals.freight_revenue), note: `${c.m!.totals.mawbs} MAWBs` },
      ],
      rows: [
        ...(c.y === year && latest ? [{ label: `GRATE target, ${latest.key}`, value: formatPercent(latest.grate_achievement_pct!) }] : []),
        ...(c.dest?.rows ?? []).slice(0, 3).map((r) => ({ label: r.label, value: formatMoney(r.profit) })),
      ],
    }))
  if (yearCards.length === 0) return null

  return (
    <AnalyticsBento
      credit={false}
      // Geist Mono's wide comma read as "$581 , 326"; the sans face with tabular figures doesn't.
      monoFamily="Geist, ui-sans-serif, system-ui, sans-serif"
      revenue={{
        label: 'Freight Revenue',
        value: num(k.freight_revenue),
        delta: change(k.freight_revenue, k.previous_period.freight_revenue),
        note: (
          <>
            Profit <span className="text-foreground/80">{formatMoney(k.profit)}</span>
            <span className="block">STPL profit <span className="text-foreground/80">{formatMoney(k.our_profit)}</span></span>
            {latest?.grate_achievement_pct && <span className="block">{latest.key} GRATE target <span className="text-foreground/80">{formatPercent(latest.grate_achievement_pct)}</span></span>}
          </>
        ),
        caption: `${year} by month`,
        metric: 'Freight revenue',
        series,
      }}
      sessions={{
        label: 'Chargeable Kg',
        value: num(k.chargeable_kg),
        delta: change(k.chargeable_kg, k.previous_period.chargeable_kg),
        note: (
          <>
            By month, {year}
            {latest?.weight_achievement_pct && <span className="block">{latest.key} kg target <span className="text-foreground/80">{formatPercent(latest.weight_achievement_pct)}</span></span>}
          </>
        ),
        desktop: exportKg,
        mobile: importKg,
        axis: MONTHS,
        labels: { desktop: 'Export', mobile: 'Import', prior: String(year - 1), current: String(year) },
      }}
      categories={{
        title: `Top ${ranked.length} products by profit`,
        groups,
        periods: periods.map((p, i) => {
          const pk = periodKpis[i].data
          return {
            label: p.label,
            total: num(pk?.profit),
            delta: change(pk?.profit, pk?.previous_period.profit),
            compare: pk ? `vs ${formatMoney(pk.previous_period.profit)} ${compareWord}` : '',
          }
        }),
        items,
      }}
      seasonality={{ title: 'Profit seasonality', metric: 'Profit', years: yearCards }}
    />
  )
}
