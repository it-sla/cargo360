import { GRID, axisStyle } from './chartTheme'

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** Month keys from /reports ("2026-01") read as "Jan '26"; any other label is left as is. */
function monthLabel(label: string): string {
  const m = /^(\d{2})(\d{2})-(\d{2})$/.exec(label)
  return m ? `${MONTH_NAMES[Number(m[3]) - 1]} '${m[2]}` : label
}

interface Series {
  name: string
  data: (number | null)[]
  type?: 'bar' | 'line'
  stack?: string
  yAxisIndex?: number
}

/** Category-axis bar/line chart; `horizontal` puts categories on the y axis. Values are
 * only ever displayed here, never computed (R4). */
export function categoryOption(opts: {
  labels: string[]
  series: Series[]
  dark: boolean
  fmt?: (v: number) => string
  horizontal?: boolean
  legend?: boolean
}) {
  // A series with no values at all (e.g. a prior year that was never imported) would only add an
  // empty legend entry, so it is left out.
  const series = opts.series.filter((s) => s.data.some((v) => v !== null))
  const { labels, dark, fmt = (v) => String(v), horizontal, legend = series.length > 1 } = opts
  const cat = {
    type: 'category',
    data: labels.map(monthLabel),
    ...axisStyle(dark),
    axisLabel: { ...axisStyle(dark).axisLabel, interval: 0, hideOverlap: true },
  }
  const val = { type: 'value', ...axisStyle(dark) }
  return {
    tooltip: { trigger: 'axis', valueFormatter: (v: number) => fmt(Number(v)) },
    legend: { show: legend, top: 0 },
    grid: GRID,
    xAxis: { ...(horizontal ? val : cat), show: series.length > 0 },
    yAxis: { ...(horizontal ? { ...cat, inverse: true } : val), show: series.length > 0 },
    series: series.map((s) => ({ type: 'bar', ...(!s.stack && { itemStyle: { borderRadius: 6 } }), ...s })),
    // Without this an empty range draws bare axes and reads as a broken chart.
    ...(series.length === 0 && {
      title: { text: 'No data for this range', left: 'center', top: 'middle', textStyle: { fontSize: 13, fontWeight: 'normal', color: dark ? '#a1a1aa' : '#64748b' } },
    }),
  }
}

export function pieOption(data: { name: string; value: number }[], fmt: (v: number) => string) {
  return {
    tooltip: { trigger: 'item', valueFormatter: (v: number) => fmt(Number(v)) },
    legend: { top: 'auto', bottom: 0, icon: 'circle', itemWidth: 10, itemHeight: 10, itemGap: 14 },
    series: [
      {
        type: 'pie',
        radius: ['48%', '70%'],
        center: ['50%', '42%'],
        data,
        // Slices under ~3% keep their legend entry and tooltip but no label, so small slices never pile up.
        minShowLabelAngle: 10,
        label: { formatter: '{b}  {d}%', fontSize: 12 },
        labelLine: { length: 12, length2: 10 },
        itemStyle: { borderRadius: 4, borderWidth: 2, borderColor: 'transparent' },
      },
    ],
  }
}
