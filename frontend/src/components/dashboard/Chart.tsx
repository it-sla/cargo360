import ReactECharts from 'echarts-for-react'
import { useChartTheme } from '../../viewer/lib/chart'

/** ECharts wrapper that applies the template chart theme (palette, Inter, confined tooltip,
 * theme-aware text); every chart passes its own series/axes. */
export function Chart({
  option,
  height = 300,
}: {
  option: Record<string, unknown>
  height?: number
}) {
  const { base, axis } = useChartTheme()
  const text = axis.axisLabel.color
  const series = (option.series as Record<string, unknown>[] | undefined)?.map((s) =>
    s.type === 'pie' ? { ...s, label: { color: text, textBorderWidth: 0, ...(s.label as object) } } : s,
  )
  const themed = {
    backgroundColor: 'transparent',
    color: base.color,
    textStyle: { ...base.textStyle, color: text },
    ...option,
    ...(series && { series }),
    legend: { textStyle: { color: text }, top: 0, ...(option.legend as object | undefined) },
    tooltip: { ...base.tooltip, ...(option.tooltip as Record<string, unknown> | undefined) },
  }
  return <ReactECharts option={themed} style={{ height }} notMerge />
}
