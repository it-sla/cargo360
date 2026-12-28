import type { ReportFilterParams } from '../api/types'

/** The year the dashboard is "looking at": the filter's date_to year, else the current year. */
export function reportYear(filters: ReportFilterParams): number {
  return Number((filters.date_to ?? '').slice(0, 4)) || new Date().getFullYear()
}

/** Same filters, but the date range forced to one whole calendar year. */
export function forYear(filters: ReportFilterParams, year: number): ReportFilterParams {
  return { ...filters, date_from: `${year}-01-01`, date_to: `${year}-12-31` }
}
