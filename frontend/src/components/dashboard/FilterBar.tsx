import { RotateCcw, SlidersHorizontal } from 'lucide-react'
import { useState, type ChangeEvent, type ReactNode } from 'react'
import { useFilterOptions } from '../../api/useReports'
import { useReportFilters } from '../../lib/reportFilters'
import { DEFAULT_TIMEFRAME } from '../../lib/timeframe'
import { WEIGHT_RANGES } from '../../lib/weightRanges'
import { CompareModeSelect, DateRangeControl, FilterSelect } from '../../viewer/AnalyticsFilterBar'

const DIRECTIONS = ['EXPORT', 'IMPORT'] as const
const FREIGHT_TERMS = ['PP', 'FC', 'IFC'] as const
const SERVICES = ['DTD', 'DTA', 'ATD', 'ATA'] as const

/** The filter keys that count as "more filters" being active (everything but range/compare). */
const EXTRA_KEYS = [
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
] as const

const BUTTON =
  'flex h-9 items-center gap-1.5 rounded-full border border-border bg-card px-3 text-xs font-semibold text-foreground shadow-sm transition-colors hover:bg-muted'

/** Template filter controls (date range, compare, more filters) driven by the URL-backed
 * `useReportFilters` (06 §6, ADR-025). `actions` render on the same row (Export etc.). */
export function FilterBar({ actions }: { actions?: ReactNode }) {
  const [filters, setFilter, { range }] = useReportFilters()
  const choices = useFilterOptions()
  const options = choices.data
  const [showMore, setShowMore] = useState(false)

  const extraActive = EXTRA_KEYS.some((k) => filters[k] !== undefined)

  const weights = filters.weight_range ? String(filters.weight_range).split(',') : []

  const activeLabels = EXTRA_KEYS.flatMap((key) => {
    const value = filters[key]
    if (value === undefined) return []
    if (key === 'include_legacy') return [value ? 'Including legacy' : 'Excluding legacy']
    if (key === 'weight_range') return ['Weight · ' + WEIGHT_RANGES.filter((w) => weights.includes(w.key)).map((w) => w.label).join(', ')]
    const names = {
      ae_id: options?.aes, product_id: options?.products, customer_id: options?.customers,
      airline_id: options?.airlines, destination_airport_id: options?.airports,
    }
    const items = names[key as keyof typeof names]
    const label = items?.find((item) => item.id === value)?.label
    const field = {
      direction: 'Direction', freight_term: 'Freight term', service: 'Service', ae_id: 'AE',
      product_id: 'Product', customer_id: 'Customer', airline_id: 'Airline',
      destination_airport_id: 'Destination', country_code: 'Country',
    }
    return [field[key] + ' · ' + (label ?? String(value))]
  })

  const clearExtras = () => setFilter(Object.fromEntries(EXTRA_KEYS.map((k) => [k, undefined])))

  const select = (
    key: (typeof EXTRA_KEYS)[number],
    label: string,
    items: { id: number | string; label: string }[],
  ) => (
    <FilterSelect
      key={key}
      label={label}
      value={filters[key] === undefined ? '' : String(filters[key])}
      onChange={(e: ChangeEvent<HTMLSelectElement>) => setFilter({ [key]: e.target.value })}
      placeholder={key === 'freight_term' ? 'Freight term · PP + IFC' : `${label} · all`}
      options={items.map((i) => ({ value: String(i.id), label: i.label }))}
    />
  )
  const plain = (values: readonly string[]) => values.map((v) => ({ id: v, label: v }))

  return (
    <div className="flex flex-col gap-2 md:items-end">
      <div className="flex flex-wrap items-center gap-2 md:justify-end">
        <CompareModeSelect
          value={filters.compare ?? 'yoy'}
          onChange={(v) => setFilter({ compare: v === 'yoy' ? undefined : v })}
        />
        <DateRangeControl
          timeframe={range}
          dateFrom={filters.date_from ?? ''}
          dateTo={filters.date_to ?? ''}
          bounds={
            filters.date_from && filters.date_to && range !== 'all'
              ? { c_start: filters.date_from, c_end: filters.date_to }
              : undefined
          }
          defaultPreset={DEFAULT_TIMEFRAME}
          onPreset={(id) =>
            setFilter({ range: id === DEFAULT_TIMEFRAME ? undefined : id, date_from: undefined, date_to: undefined })
          }
          onCustom={(from, to) => setFilter({ range: 'custom', date_from: from, date_to: to })}
        />
        <button type="button" onClick={() => setShowMore((v) => !v)} aria-expanded={showMore} className={BUTTON}>
          <SlidersHorizontal size={14} aria-hidden="true" />
          More filters
          {extraActive && <span className="h-1.5 w-1.5 rounded-full bg-primary" aria-label="active" />}
        </button>
        {extraActive && (
          <button
            type="button"
            onClick={clearExtras}
            className="flex h-9 items-center gap-1 text-xs font-semibold text-muted-foreground hover:text-danger"
          >
            <RotateCcw size={12} aria-hidden="true" /> Clear extra filters
          </button>
        )}
        {actions}
      </div>

      {(!showMore || choices.isError) && extraActive && (
        <p className="max-w-lg text-xs text-muted-foreground [overflow-wrap:anywhere]">
          Active filters · {activeLabels.join(' / ')}
        </p>
      )}
      {showMore && (
        <div className="flex max-w-full flex-wrap items-center gap-2 md:justify-end">
          {select('direction', 'Direction', plain(DIRECTIONS))}
          {select('freight_term', 'Freight term', plain(FREIGHT_TERMS))}
          {select('service', 'Service', plain(SERVICES))}
          {choices.isError ? (
            <div role="alert" className="flex flex-wrap items-center gap-2 text-sm">
              Could not load customer, airline, destination, product and AE filters.
              <button type="button" onClick={() => choices.refetch()} className={BUTTON}>Retry filters</button>
            </div>
          ) : !options ? (
            <span role="status" className="text-sm text-muted-foreground">Loading filter options…</span>
          ) : (
            <>
              {select('ae_id', 'AE', options.aes)}
              {select('product_id', 'Product', options.products)}
              {select('customer_id', 'Customer', options.customers)}
              {select('airline_id', 'Airline', options.airlines)}
              {select('destination_airport_id', 'Destination', options.airports)}
            </>
          )}
          <form className="flex items-center gap-1" key={filters.country_code ?? ''}
            onSubmit={(event) => {
              event.preventDefault()
              const code = String(new FormData(event.currentTarget).get('country') ?? '').trim().toUpperCase()
              if (code !== (filters.country_code ?? '')) setFilter({ country_code: code || undefined })
            }}>
            <input name="country" aria-label="Country code" placeholder="Code (US)" pattern="[A-Za-z]{2}" title="Enter a two-letter country code such as US, or leave blank for all countries."
              defaultValue={filters.country_code ?? ''}
              className="h-9 w-28 rounded-lg border border-border bg-card px-3 text-xs font-medium text-foreground" />
            <button type="submit" className={BUTTON}>Apply country</button>
          </form>
          <label className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
            <input
              type="checkbox"
              checked={filters.include_legacy !== false}
              onChange={(e) => setFilter({ include_legacy: e.target.checked ? undefined : false })}
              className="h-4 w-4 cursor-pointer rounded border-border accent-primary"
            />
            Include legacy
          </label>
          <fieldset className="flex w-full flex-wrap items-center gap-1 md:justify-end">
            <legend className="sr-only">Weight ranges (chargeable kg), choose any</legend>
            <span aria-hidden="true" className="mr-1 text-xs font-semibold text-muted-foreground">Weight range</span>
            {WEIGHT_RANGES.map((w) => (
              <button key={w.key} type="button" aria-pressed={weights.includes(w.key)} title={w.label}
                className={`${BUTTON} aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground`}
                onClick={() => {
                  const next = WEIGHT_RANGES.map((x) => x.key).filter((k) => (k === w.key ? !weights.includes(k) : weights.includes(k)))
                  setFilter({ weight_range: next.join(',') || undefined })
                }}>
                {w.short}
              </button>
            ))}
          </fieldset>
        </div>
      )}
    </div>
  )
}
