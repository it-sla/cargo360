import { AlertTriangle } from 'lucide-react'
import { useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useMasterList } from '../api/useMasters'
import { useMawbList } from '../api/useMawbs'
import type { AirlineOut } from '../api/types'
import { Badge } from '../components/ui/Badge'
import { Card } from '../components/ui/Card'
import { formatDateDisplay, formatKg, formatMoney } from '../lib/format'

const PAGE_SIZE = 50
const SELECT_CLASS =
  'h-9 rounded-[var(--radius-control)] border border-border bg-surface px-2.5 text-sm text-text transition-colors hover:border-slate-400'

/** /mawbs (05-frontend.md §6). Filters live in the URL, same convention as /shipments. */
export function Mawbs() {
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const [search, setSearch] = useState(searchParams.get('q') ?? '')
  const page = Number(searchParams.get('page') ?? '1')

  const { data: airlines } = useMasterList('airlines', { active: 'true', page_size: 200 })
  const airlineItems = (airlines?.items ?? []) as AirlineOut[]

  const params = {
    q: searchParams.get('q') ?? undefined,
    date_from: searchParams.get('date_from') ?? undefined,
    date_to: searchParams.get('date_to') ?? undefined,
    airline_id: searchParams.get('airline_id') ? Number(searchParams.get('airline_id')) : undefined,
    console: searchParams.get('console') ? searchParams.get('console') === 'true' : undefined,
    page,
    page_size: PAGE_SIZE,
  }
  const { data, isFetching } = useMawbList(params)
  const rows = data?.items ?? []
  const total = data?.total ?? 0
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE))

  function setFilter(patch: Record<string, string | undefined>) {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev)
      for (const [key, value] of Object.entries(patch)) {
        if (value === undefined || value === '') next.delete(key)
        else next.set(key, value)
      }
      if (!('page' in patch)) next.delete('page')
      return next
    })
  }

  return (
    <div className="p-6">
      <h1 className="mb-4 text-xl font-semibold text-text">MAWBs</h1>

      <Card className="mb-4 p-3">
        <form
          onSubmit={(e) => {
            e.preventDefault()
            setFilter({ q: search })
          }}
          className="mb-2 flex items-center gap-2"
        >
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search MAWB no…"
            className={`w-64 ${SELECT_CLASS}`}
          />
        </form>
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="date"
            value={searchParams.get('date_from') ?? ''}
            onChange={(e) => setFilter({ date_from: e.target.value })}
            className={SELECT_CLASS}
          />
          <span className="text-sm text-text-muted">to</span>
          <input
            type="date"
            value={searchParams.get('date_to') ?? ''}
            onChange={(e) => setFilter({ date_to: e.target.value })}
            className={SELECT_CLASS}
          />
          <select
            value={searchParams.get('airline_id') ?? ''}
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
            value={searchParams.get('console') ?? ''}
            onChange={(e) => setFilter({ console: e.target.value })}
            className={SELECT_CLASS}
          >
            <option value="">Console: all</option>
            <option value="true">Console only</option>
            <option value="false">Single only</option>
          </select>
        </div>
      </Card>

      <Card className="overflow-auto">
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr className="border-b border-border bg-surface-muted text-left text-text-muted">
              <th className="px-3 py-2.5 font-medium whitespace-nowrap">MAWB no.</th>
              <th className="px-3 py-2.5 font-medium whitespace-nowrap">Airline</th>
              <th className="px-3 py-2.5 font-medium whitespace-nowrap">Flight date</th>
              <th className="px-3 py-2.5 font-medium whitespace-nowrap">HAWBs</th>
              <th className="px-3 py-2.5 font-medium whitespace-nowrap"></th>
              <th className="px-3 py-2.5 font-medium whitespace-nowrap">Total kg</th>
              <th className="px-3 py-2.5 font-medium whitespace-nowrap">AF (total cost)</th>
              <th className="px-3 py-2.5 font-medium whitespace-nowrap">Allocated</th>
              <th className="px-3 py-2.5 font-medium whitespace-nowrap">Profit</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, i) => {
              const mismatch = row.allocated_total !== row.total_cost
              return (
                <tr
                  key={row.mawb_no}
                  onClick={() => navigate(`/mawbs/${row.mawb_no}`)}
                  className={`cursor-pointer border-b border-border last:border-0 hover:bg-surface-muted ${i % 2 === 1 ? 'bg-surface-muted/50' : ''}`}
                >
                  <td className="px-3 py-2 font-medium whitespace-nowrap">{row.mawb_no}</td>
                  <td className="px-3 py-2 whitespace-nowrap">{row.airline.iata_code}</td>
                  <td className="px-3 py-2 whitespace-nowrap">
                    {row.flight_date ? formatDateDisplay(row.flight_date) : '—'}
                  </td>
                  <td className="px-3 py-2 tabular-nums whitespace-nowrap">{row.hawb_count}</td>
                  <td className="px-3 py-2 whitespace-nowrap">
                    {row.is_console && <Badge variant="accent">Console</Badge>}
                  </td>
                  <td className="px-3 py-2 tabular-nums whitespace-nowrap">
                    {formatKg(row.total_chargeable_kg)}
                  </td>
                  <td className="px-3 py-2 tabular-nums whitespace-nowrap">{formatMoney(row.total_cost)}</td>
                  <td className="px-3 py-2 tabular-nums whitespace-nowrap">
                    <span className="inline-flex items-center gap-1">
                      {formatMoney(row.allocated_total)}
                      {mismatch && (
                        <AlertTriangle
                          size={14}
                          className="text-destructive"
                          aria-label="Allocated total does not match AF (total cost)"
                        />
                      )}
                    </span>
                  </td>
                  <td className="px-3 py-2 tabular-nums whitespace-nowrap">
                    {formatMoney(row.total_profit)}
                  </td>
                </tr>
              )
            })}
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
        <span>{total} MAWBs</span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => setFilter({ page: String(page - 1) })}
            className="rounded-md border border-border px-3 py-1 disabled:opacity-50"
          >
            Previous
          </button>
          <span>
            Page {page} of {pageCount}
          </span>
          <button
            type="button"
            disabled={page >= pageCount}
            onClick={() => setFilter({ page: String(page + 1) })}
            className="rounded-md border border-border px-3 py-1 disabled:opacity-50"
          >
            Next
          </button>
        </div>
      </div>
    </div>
  )
}
