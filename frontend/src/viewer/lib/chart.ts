import { useTheme } from '../../lib/theme';

export const PALETTE = [
  '#121212', '#4a90bf', '#2f9a7e', '#df7659', '#c08a22', '#7d6bb5',
  '#8e8e89', '#1b6e78', '#b0527a', '#6d8f35',
];
const PALETTE_DARK = [
  '#ededeb', '#79b6e3', '#5fcaa8', '#f09a82', '#e7b552', '#b3a4e6',
  '#8e8e8a', '#6ccbd3', '#e39bbb', '#b4d37a',
];

// Shared ECharts defaults. Spread into each chart's option: { ...base, xAxis: { ...axis, ... }, ... }
export function useChartTheme() {
  const dark = useTheme().theme === 'dark';
  const text = dark ? '#a9a9a5' : '#5a5a57';
  const line = dark ? '#2b2b2a' : '#dcdcd8';
  return {
    dark,
    base: {
      color: dark ? PALETTE_DARK : PALETTE,
      textStyle: { fontFamily: 'Urbanist Variable, Inter Variable, sans-serif' },
      tooltip: {
        trigger: 'axis' as const,
        confine: true,
        backgroundColor: dark ? '#1a1a1a' : '#fcfcfb',
        borderColor: dark ? '#2b2b2a' : '#dcdcd8',
        textStyle: { color: dark ? '#ededeb' : '#121212' },
      },
      grid: { left: '3%', right: '4%', bottom: '10%', top: '8%', containLabel: true },
    },
    axis: {
      axisLabel: { color: text },
      axisLine: { lineStyle: { color: line } },
      splitLine: { lineStyle: { color: line } },
    },
  };
}

export const fmt$ = (n: number) =>
  n >= 1_000_000 ? `$${(n / 1_000_000).toFixed(1)}M` : n >= 10_000 ? `$${(n / 1000).toFixed(0)}K` : `$${n.toLocaleString()}`;
export const fmtNum = (n: number) => n.toLocaleString();
