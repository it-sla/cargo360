import { ChevronDown, Download, RotateCcw } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { useMasterList } from '../api/useMasters'
import { downloadHawbsExport, useHawbList } from '../api/useHawbs'
import type {
  AccountExecutiveOut,
  AirlineOut,
  AirportOut,
  CustomerOut,
  HawbOut,
  ProductOut,
} from '../api/types'
import { Badge } from '../components/ui/Badge'
import { Button } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { useShipmentFilters } from '../lib/shipmentFilters'
import { formatDateDisplay, formatKg, formatMoney, formatPercent } from '../lib/format'

const PAGE_SIZE = 50
const MASTER_PAGE = { active: 'true' as const, page_size: 200 }
const SELECT_CLASS =
  'h-9 w-full min-w-0 rounded-[var(--radius-control)] border border-border bg-surface px-2.5 text-sm text-text transition-colors hover:border-slate-400'

/** Filters tucked behind "More filters". */
const HIDDEN_FILTER_KEYS = [
  'destination_airport_id',
  'country_code',
  'airline_id',
  'ae_id',
  'product_id',
  'direction',
  'freight_term',
  'service',
  'is_legacy',
] as const

const SORT_OPTIONS = [
  { value: '-booking_date', label: 'Date (newest)' },
  { value: 'booking_date', label: 'Date (oldest)' },
  { value: '-profit', label: 'Profit (high-low)' },
  { value: 'profit', label: 'Profit (low-high)' },
]

/** Fields 05-frontend.md §4 says "Duplicate" pre-fills. Passed via router state, not the URL
 * query string, since no param naming for this hand-off is specified anywhere in the docs
 * (R1/R5) and the Entry screen's only documented URL params are ?mawb= and ?inquiry=. */
export interface DuplicatePrefill {
  shipper_id: number | null
  shipper_label: string | null
  consignee_id: number | null
  consignee_label: string | null
  destination_airport_id: number | null
  destination_label: string | null
  product_id: number | null
  product_label: string | null
  ae_id: number | null
  ae_label: string | null
  service: HawbOut['service']
  freight_term: HawbOut['freight_term']
}

function duplicateOf(row: HawbOut): DuplicatePrefill {
  return {
    shipper_id: row.shipper?.id ?? null,
    shipper_label: row.shipper?.name ?? null,
    consignee_id: row.consignee?.id ?? null,
    consignee_label: row.consignee?.name ?? null,
    destination_airport_id: row.destination_airport.id,
    destination_label: row.destination_airport.code,
    product_id: row.product?.id ?? null,
    product_label: row.product?.name ?? null,
    ae_id: row.ae?.id ?? null,
    ae_label: row.ae?.initials ?? null,
    service: row.service,
    freight_term: row.freight_term,
  }
}

/** /shipments (05-frontend.md §4). */
export function Shipments() {
  const navigate = useNavigate()
  const [filters, setFilter] = useShipmentFilters()
  const [search, setSearch] = useState(filters.q ?? '')

  const page = Number(filters.page ?? 1)
  const { data, isFetching } = useHawbList({ ...filters, page, page_size: PAGE_SIZE })

  const { data: aes } = useMasterList('account-executives', MASTER_PAGE)
  const { data: products } = useMasterList('products', MASTER_PAGE)
  const { data: customers } = useMasterList('customers', MASTER_PAGE)
  const { data: airlines } = useMasterList('airlines', MASTER_PAGE)
  const { data: airports } = useMasterList('airports', MASTER_PAGE)

  const aeItems = (aes?.items ?? []) as AccountExecutiveOut[]
  const productItems = (products?.items ?? []) as ProductOut[]
  const customerItems = (customers?.items ?? []) as CustomerOut[]
  const airlineItems = (airlines?.items ?? []) as AirlineOut[]
  const airportItems = (airports?.items ?? []) as AirportOut[]

  const rows = data?.items ?? []
  const total = data?.total ?? 0
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE))
  const hasActiveFilters = Object.keys(filters).some((k) => k !== 'page' && k !== 'sort')
  const hiddenActive = HIDDEN_FILTER_KEYS.filter((k) => filters[k] !== undefined).length
  const [moreOpen, setMoreOpen] = useState(hiddenActive > 0)

  function submitSearch(e: React.FormEvent) {
    e.preventDefault()
    setFilter({ q: search })
  }

  async function handleExport() {
    try {
      await downloadHawbsExport(filters)
    } catch {
      toast.error('Could not export the file')
    }
  }


  return (
    <div className="p-6">
      <div className="mb-4 flex items-center justify-between">
        <h1 className="text-xl font-semibold text-text">Shipments</h1>
        <Button variant="secondary" size="sm" onClick={handleExport}>
          <Download size={14} aria-hidden="true" />
          Export Excel
        </Button>
      </div>

      <Card className="mb-4 p-3">
        <form onSubmit={submitSearch} className="mb-2 flex items-center gap-2">
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search HAWB, MAWB, shipper…"
            className={`w-72 ${SELECT_CLASS}`}
          />
          <Button type="submit" variant="secondary" size="sm">
            Search
          </Button>
          {hasActiveFilters && (
            <Button
              type="button"
              variant="link"
              size="sm"
              className="ml-auto text-xs text-text-muted hover:text-destructive"
              onClick={() => {
                setSearch('')
                setFilter(Object.fromEntries(Object.keys(filters).map((k) => [k, undefined])))
              }}
            >
              <RotateCcw size={12} aria-hidden="true" />
              Reset
            </Button>
          )}
        </form>

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
          <div className="col-span-2 flex items-center gap-1.5 sm:col-span-1">
            <input
              type="date"
              value={filters.date_from ?? ''}
              onChange={(e) => setFilter({ date_from: e.target.value })}
              className={`${SELECT_CLASS} flex-1`}
            />
            <span className="shrink-0 text-sm text-text-muted">to</span>
          </div>
          <input
            type="date"
            value={filters.date_to ?? ''}
            onChange={(e) => setFilter({ date_to: e.target.value })}
            className={SELECT_CLASS}
          />

          <select
            value={filters.customer_id ?? ''}
            onChange={(e) => setFilter({ customer_id: e.target.value })}
            className={SELECT_CLASS}
          >
            <option value="">Shipper: all</option>
            {customerItems.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>

          <select
            value={filters.sort ?? '-booking_date'}
            onChange={(e) => setFilter({ sort: e.target.value })}
            className={SELECT_CLASS}
          >
            {SORT_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>

          <label className="flex items-center gap-1.5 text-sm text-text-muted">
            <input
              type="checkbox"
              checked={filters.profit_negative === true}
              onChange={(e) => setFilter({ profit_negative: e.target.checked ? true : undefined })}
              className="h-4 w-4 cursor-pointer rounded border-border accent-accent"
            />
            Loss-making only
          </label>

          <Button
            type="button"
            variant="secondary"
            size="sm"
            aria-expanded={moreOpen}
            onClick={() => setMoreOpen((o) => !o)}
          >
            <ChevronDown
              size={14}
              aria-hidden="true"
              className={moreOpen ? 'rotate-180 transition-transform' : 'transition-transform'}
            />
            More filters{hiddenActive > 0 ? ` (${hiddenActive})` : ''}
          </Button>
        </div>

        {moreOpen && (
        <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
          <select
            value={filters.destination_airport_id ?? ''}
            onChange={(e) => setFilter({ destination_airport_id: e.target.value })}
            className={SELECT_CLASS}
          >
            <option value="">Destination: all</option>
            {airportItems.map((a) => (
              <option key={a.id} value={a.id}>
                {a.code}
              </option>
            ))}
          </select>

          <input
            placeholder="Country code"
            value={filters.country_code ?? ''}
            onChange={(e) => setFilter({ country_code: e.target.value })}
            className={`w-28 ${SELECT_CLASS}`}
          />

          <select
            value={filters.airline_id ?? ''}
            onChange={(e) => setFilter({ airline_id: e.target.value })}
            className={SELECT_CLASS}
          >
            <option value="">Airline: all</option>
            {airlineItems.map((a) => (
              <option key={a.id} value={a.id}>
                {a.iata_code}
              </option>
            ))}
          </select>

          <select
            value={filters.ae_id ?? ''}
            onChange={(e) => setFilter({ ae_id: e.target.value })}
            className={SELECT_CLASS}
          >
            <option value="">AE: all</option>
            {aeItems.map((ae) => (
              <option key={ae.id} value={ae.id}>
                {ae.initials}
              </option>
            ))}
          </select>

          <select
            value={filters.product_id ?? ''}
            onChange={(e) => setFilter({ product_id: e.target.value })}
            className={SELECT_CLASS}
          >
            <option value="">Product: all</option>
            {productItems.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>

          <select
            value={filters.direction ?? ''}
            onChange={(e) => setFilter({ direction: e.target.value })}
            className={SELECT_CLASS}
          >
            <option value="">Direction: all</option>
            <option value="EXPORT">EXPORT</option>
            <option value="IMPORT">IMPORT</option>
          </select>

          <select
            value={filters.freight_term ?? ''}
            onChange={(e) => setFilter({ freight_term: e.target.value })}
            className={SELECT_CLASS}
          >
            <option value="">Freight term: all</option>
            <option value="PP">PP</option>
            <option value="FC">FC</option>
            <option value="IFC">IFC</option>
          </select>

          <select
            value={filters.service ?? ''}
            onChange={(e) => setFilter({ service: e.target.value })}
            className={SELECT_CLASS}
          >
            <option value="">Service: all</option>
            <option value="DTD">DTD</option>
            <option value="DTA">DTA</option>
            <option value="ATD">ATD</option>
            <option value="ATA">ATA</option>
          </select>

          <label className="flex items-center gap-1.5 text-sm text-text-muted">
            <input
              type="checkbox"
              checked={filters.is_legacy === false}
              onChange={(e) => setFilter({ is_legacy: e.target.checked ? false : undefined })}
              className="h-4 w-4 cursor-pointer rounded border-border accent-accent"
            />
            Hide legacy
          </label>
        </div>
        )}
      </Card>

      <Card className="overflow-hidden">
        <table className="table-fixed w-full border-collapse text-xs">
          <colgroup>
            <col style={{ width: '10%' }} />
            <col style={{ width: '11%' }} />
            <col style={{ width: '12%' }} />
            <col style={{ width: '15%' }} />
            <col style={{ width: '9%' }} />
            <col style={{ width: '8%' }} />
            <col style={{ width: '12%' }} />
            <col style={{ width: '11%' }} />
            <col style={{ width: '12%' }} />
          </colgroup>
          <thead>
            <tr className="border-b border-border bg-surface-muted text-left text-text-muted">
              <th className="px-2 py-2 font-medium">Date</th>
              <th className="px-2 py-2 font-medium">HAWB</th>
              <th className="px-2 py-2 font-medium">MAWB</th>
              <th className="px-2 py-2 font-medium">Shipper</th>
              <th className="px-2 py-2 font-medium">Route</th>
              <th className="px-2 py-2 font-medium text-right">Kg</th>
              <th className="px-2 py-2 font-medium text-right">Rev. / Fee</th>
              <th className="px-2 py-2 font-medium text-right">Profit</th>
              <th className="px-2 py-2 font-medium text-right">Mgn %</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, i) => (
              <tr
                key={row.hawb_no}
                onClick={() => navigate(`/shipments/${row.hawb_no}`)}
                className={`cursor-pointer border-b border-border last:border-0 hover:bg-surface-muted ${i % 2 === 1 ? 'bg-surface-muted/50' : ''}`}
              >
                <td className="px-2 py-1.5 whitespace-nowrap">{formatDateDisplay(row.booking_date)}</td>
                <td className="px-2 py-1.5 font-medium truncate">
                  {row.hawb_no}
                  {row.delivery_business_days !== null && (
                    <span
                      title="Business days from booking to delivery"
                      className="ml-1.5 rounded bg-surface-muted px-1 text-[10px] font-semibold text-text-muted"
                    >
                      Delivered in {row.delivery_business_days} business{' '}
                      {row.delivery_business_days === 1 ? 'day' : 'days'}
                    </span>
                  )}
                  {row.delivery_overdue && (
                    <span
                      title="Enter the delivery date: more than 7 business days since booking"
                      className="ml-1.5 rounded bg-destructive/10 px-1 text-[10px] font-semibold text-destructive"
                    >
                      ADD DATE
                    </span>
                  )}
                  <Link
                    to={`/entry?mawb=${encodeURIComponent(row.mawb_no)}`}
                    onClick={(e) => e.stopPropagation()}
                    title={`Add another HAWB to ${row.mawb_no}`}
                    aria-label={`Add another HAWB to ${row.mawb_no}`}
                    className="ml-1.5 rounded border border-border px-1 text-xs text-primary hover:bg-surface"
                  >
                    +
                  </Link>
                  <button
                    type="button"
                    title="Duplicate: new HAWB with this shipment's shipper, consignee and route"
                    aria-label={`Duplicate ${row.hawb_no}`}
                    onClick={(e) => {
                      e.stopPropagation()
                      navigate('/entry', { state: { duplicate: duplicateOf(row) } })
                    }}
                    className="ml-1 rounded border border-border px-1 text-xs text-text-muted hover:bg-surface"
                  >
                    ⧉
                  </button>
                  <Link
                    to={`/marking?hawb=${encodeURIComponent(row.hawb_no)}`}
                    onClick={(e) => e.stopPropagation()}
                    aria-label={`Marking for ${row.hawb_no}`}
                    className="mt-1 block w-fit rounded border border-border px-1 text-xs text-text-muted hover:bg-surface"
                  >
                    Marking
                  </Link>
                </td>
                <td className="px-2 py-1.5 truncate">
                  <span className="block truncate">{row.mawb_no}</span>
                  {row.is_console && <Badge variant="accent" className="text-[10px] px-1 py-0">C</Badge>}
                </td>
                <td className="px-2 py-1.5 truncate" title={row.customer.name}>{row.customer.name}</td>
                <td className="px-2 py-1.5 truncate">{row.destination_airport.code} · {row.airline.iata_code}</td>
                <td className="px-2 py-1.5 tabular-nums text-right">{formatKg(row.chargeable_kg)}</td>
                <td className="px-2 py-1.5 tabular-nums text-right">
                  <span className="block">{formatMoney(row.freight_revenue)}</span>
                  <span className="block text-text-muted">{formatMoney(row.mawb_fee)}</span>
                </td>
                <td className={`px-2 py-1.5 tabular-nums font-medium text-right ${Number(row.profit) < 0 ? 'text-destructive' : ''}`}>
                  {formatMoney(row.profit)}
                  <span className="block text-xs font-normal text-text-muted" title="Our profit (half) / UPS share">
                    {row.our_profit ? `${formatMoney(row.our_profit)} ours` : '—'}
                  </span>
                </td>
                <td className="px-2 py-1.5 tabular-nums text-right">
                  {row.margin_pct ? formatPercent(row.margin_pct) : '—'}
                </td>
              </tr>
            ))}
            {rows.length === 0 && !isFetching && (
              <tr>
                <td colSpan={9} className="px-3 py-10 text-center text-text-muted">
                  No results
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </Card>

      <div className="mt-3 flex items-center justify-between text-sm text-text-muted">
        <span>{total} shipments</span>
        <div className="flex items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            disabled={page <= 1}
            onClick={() => setFilter({ page: page - 1 })}
          >
            Previous
          </Button>
          <span>
            Page {page} of {pageCount}
          </span>
          <Button
            variant="secondary"
            size="sm"
            disabled={page >= pageCount}
            onClick={() => setFilter({ page: page + 1 })}
          >
            Next
          </Button>
        </div>
      </div>
    </div>
  )
}
