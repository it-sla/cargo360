import { format as formatDate, parseISO } from 'date-fns'

/** Money strings from the API always have exactly 2 decimals (CLAUDE.md R3). */
export function formatMoney(value: string): string {
  const amount = Number(value)
  const formatted = Math.abs(amount).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })
  return amount < 0 ? `-$${formatted}` : `$${formatted}`
}

export function formatKg(value: string): string {
  const amount = Number(value).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })
  return `${amount} kg`
}

/** Percent strings from the API are plain numbers ("18.29"), not already suffixed. */
export function formatPercent(value: string): string {
  return `${Number(value).toFixed(2)}%`
}

/** `"2026-01-03"` -> `"03 Jan 2026"` (05-frontend.md §1). */
export function formatDateDisplay(value: string): string {
  return formatDate(parseISO(value), 'dd MMM yyyy')
}

/** `"2026-01-03"` for sending to the API. */
export function toApiDate(date: Date): string {
  return formatDate(date, 'yyyy-MM-dd')
}
