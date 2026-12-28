export interface TimeframeOption {
  id: string
  label: string
}

export const TIMEFRAME_GROUPS: { label: string; options: TimeframeOption[] }[] = [
  {
    label: 'Quick ranges',
    options: [
      { id: 'today', label: 'Today' },
      { id: 'yesterday', label: 'Yesterday' },
      { id: 'last_7', label: 'Last 7 days' },
      { id: 'last_30', label: 'Last 30 days' },
      { id: 'last_90', label: 'Last 90 days' },
    ],
  },
  {
    label: 'Calendar period',
    options: [
      { id: 'this_week', label: 'This week' },
      { id: 'this_month', label: 'This month' },
      { id: 'last_month', label: 'Last month' },
      { id: 'this_quarter', label: 'This quarter' },
      { id: 'last_quarter', label: 'Last quarter' },
      { id: 'this_year', label: 'This year' },
      { id: 'last_year', label: 'Last year' },
    ],
  },
  {
    label: 'By year',
    options: Array.from(new Set([2024, 2025, 2026, new Date().getFullYear()]))
      .sort((a, b) => b - a)
      .map((y) => ({ id: `year_${y}`, label: String(y) })),
  },
  { label: 'All history', options: [{ id: 'all', label: 'All time' }] },
]

export const DEFAULT_TIMEFRAME = 'this_year'

export const TIMEFRAME_LABELS: Record<string, string> = {
  custom: 'Custom range',
  ...Object.fromEntries(TIMEFRAME_GROUPS.flatMap((g) => g.options.map((o) => [o.id, o.label]))),
}

/** Local calendar date as YYYY-MM-DD. Not toISOString(): that is UTC and shifts the day in
 * timezones ahead of UTC (Asia/Kathmandu). */
export function isoDate(d: Date): string {
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${d.getFullYear()}-${m}-${day}`
}

function addDays(d: Date, n: number): Date {
  const out = new Date(d)
  out.setDate(out.getDate() + n)
  return out
}

/** The date range a preset stands for. Unknown presets fall back to the last 30 days. */
export function resolveTimeframeDates(tf: string, now = new Date()): { from: string; to: string } {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const y = today.getFullYear()
  const m = today.getMonth()
  const range = (from: Date, to: Date) => ({ from: isoDate(from), to: isoDate(to) })
  const quarterStart = (year: number, month: number) => new Date(year, Math.floor(month / 3) * 3, 1)

  if (tf.startsWith('year_')) {
    const year = Number(tf.slice(5))
    return range(new Date(year, 0, 1), new Date(year, 11, 31))
  }
  switch (tf) {
    case 'today':
      return range(today, today)
    case 'yesterday':
      return range(addDays(today, -1), addDays(today, -1))
    case 'last_7':
      return range(addDays(today, -6), today)
    case 'last_30':
      return range(addDays(today, -29), today)
    case 'last_90':
      return range(addDays(today, -89), today)
    case 'this_week':
      return range(addDays(today, -((today.getDay() + 6) % 7)), today)
    case 'this_month':
      return range(new Date(y, m, 1), today)
    case 'last_month':
      return range(new Date(y, m - 1, 1), new Date(y, m, 0))
    case 'this_quarter':
      return range(quarterStart(y, m), today)
    case 'last_quarter': {
      const start = quarterStart(y, m)
      return range(new Date(start.getFullYear(), start.getMonth() - 3, 1), addDays(start, -1))
    }
    case 'this_year':
      return range(new Date(y, 0, 1), today)
    case 'last_year':
      return range(new Date(y - 1, 0, 1), new Date(y - 1, 11, 31))
    case 'all':
      return range(new Date(2000, 0, 1), today)
    default:
      return range(addDays(today, -29), today)
  }
}
