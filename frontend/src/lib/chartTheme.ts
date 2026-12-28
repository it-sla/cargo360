export { PALETTE } from '../viewer/lib/chart'
export const GRID = { left: '3%', right: '4%', bottom: '8%', top: '12%', containLabel: true }

/** Axis defaults that follow the theme; spread into xAxis/yAxis. */
export function axisStyle(dark: boolean) {
  const line = dark ? '#2b2b2a' : '#dcdcd8'
  return {
    axisLabel: { color: dark ? '#a9a9a5' : '#5a5a57' },
    axisLine: { lineStyle: { color: line } },
    splitLine: { lineStyle: { color: line } },
  }
}
