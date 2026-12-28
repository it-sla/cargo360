import { useSearchParams } from 'react-router-dom'
import type { HawbListParams } from '../api/useHawbs'

const KEYS = [
  'q',
  'date_from',
  'date_to',
  'customer_id',
  'destination_airport_id',
  'country_code',
  'airline_id',
  'ae_id',
  'product_id',
  'direction',
  'freight_term',
  'service',
  'is_legacy',
  'profit_negative',
  'sort',
  'page',
] as const

const NUMERIC_KEYS = new Set([
  'customer_id',
  'destination_airport_id',
  'airline_id',
  'ae_id',
  'product_id',
  'page',
])
const BOOLEAN_KEYS = new Set(['is_legacy', 'profit_negative'])

export type FilterPatch = Record<string, string | number | boolean | undefined>

/** The Shipments list's filters, paging and sort all live in the URL query string, so a
 * reload keeps them exactly as-is (05-frontend.md §4). */
export function useShipmentFilters(): [HawbListParams, (patch: FilterPatch) => void] {
  const [searchParams, setSearchParams] = useSearchParams()

  const filters: Record<string, string | number | boolean> = {}
  for (const key of KEYS) {
    const raw = searchParams.get(key)
    if (raw === null || raw === '') continue
    if (BOOLEAN_KEYS.has(key)) filters[key] = raw === 'true'
    else if (NUMERIC_KEYS.has(key)) filters[key] = Number(raw)
    else filters[key] = raw
  }

  function setFilter(patch: FilterPatch) {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev)
      for (const [key, value] of Object.entries(patch)) {
        if (value === undefined || value === '') next.delete(key)
        else next.set(key, String(value))
      }
      // Any filter change other than paging itself resets back to page 1.
      if (!('page' in patch)) next.delete('page')
      return next
    })
  }

  return [filters as HawbListParams, setFilter]
}
