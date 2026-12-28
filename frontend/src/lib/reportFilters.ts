import { useSearchParams } from 'react-router-dom'
import type { ReportFilterParams } from '../api/types'
import { DEFAULT_TIMEFRAME, resolveTimeframeDates } from './timeframe'

const KEYS = [
  'direction',
  'freight_term',
  'service',
  'ae_id',
  'product_id',
  'customer_id',
  'airline_id',
  'destination_airport_id',
  'country_code',
  'include_legacy',
  'weight_range',
  'sort',
] as const

const NUMERIC_KEYS = new Set([
  'ae_id',
  'product_id',
  'customer_id',
  'airline_id',
  'destination_airport_id',
])

export type FilterPatch = Record<string, string | number | boolean | undefined>

/** The URL stores `range` (a preset id, or `custom` with `date_from`/`date_to`) and `compare`
 * (`yoy` default, or `pop`); this turns them into concrete `date_from`/`date_to`/`compare`
 * so every page keeps using plain dates. Shared by every dashboard page (06 §6). */
export function useReportFilters(): [
  ReportFilterParams,
  (patch: FilterPatch) => void,
  { range: string },
] {
  const [searchParams, setSearchParams] = useSearchParams()

  const filters: Record<string, string | number | boolean> = {}
  for (const key of KEYS) {
    const raw = searchParams.get(key)
    if (raw === null || raw === '') continue
    if (key === 'include_legacy') filters[key] = raw === 'true'
    else if (NUMERIC_KEYS.has(key)) filters[key] = Number(raw)
    else filters[key] = raw
  }

  const rawFrom = searchParams.get('date_from')
  const rawTo = searchParams.get('date_to')
  const range = searchParams.get('range') ?? (rawFrom || rawTo ? 'custom' : DEFAULT_TIMEFRAME)
  if (range === 'custom') {
    if (rawFrom) filters.date_from = rawFrom
    if (rawTo) filters.date_to = rawTo
  } else {
    const { from, to } = resolveTimeframeDates(range)
    filters.date_from = from
    filters.date_to = to
  }
  filters.compare = searchParams.get('compare') === 'pop' ? 'pop' : 'yoy'

  function setFilter(patch: FilterPatch) {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev)
      for (const [key, value] of Object.entries(patch)) {
        if (value === undefined || value === '') next.delete(key)
        else next.set(key, String(value))
      }
      return next
    })
  }

  return [filters as ReportFilterParams, setFilter, { range }]
}
