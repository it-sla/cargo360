import { useDebouncedValue } from '../../lib/useDebouncedValue'
import { useState } from 'react'
import { useQuoteList, type SavedQuote } from '../../api/useQuotes'
import { formatMoney } from '../../lib/format'

/** Rates shared with customers (Q67): all of them, or one inquiry's. Breakdowns are as quoted. */
export function SavedQuotes({
  inquiryId,
  onCopy,
}: {
  inquiryId?: number
  onCopy?: (q: SavedQuote) => void
}) {
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const q = useDebouncedValue(search.trim(), 200)
  const { data, error, isPlaceholderData, isPending } = useQuoteList({ inquiry_id: inquiryId, q: q || undefined, page })
  const searching = isPending || isPlaceholderData || q !== search.trim()
  const pages = data ? Math.max(1, Math.ceil(data.total / data.page_size)) : 1

  return (
    <div className="space-y-2">
      {inquiryId === undefined && (
        <input
          type="search"
          aria-label="Search saved quotes by customer"
          placeholder="Filter saved quotes by customer…"
          className="h-10 w-full max-w-xs rounded-md border border-border px-3 text-sm"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value)
            setPage(1)
          }}
        />
      )}
      {searching ? (
        <p role="status" className="text-sm text-text-muted">Loading quotes…</p>
      ) : error ? (
        <p role="alert" className="text-sm text-destructive">
          Could not load saved quotes: {error.message}
        </p>
      ) : data?.items.length === 0 ? (
        <p role="status" className="text-sm text-text-muted">
          {q ? <>No saved quotes for “{q}”. <button type="button" className="underline" onClick={() => setSearch('')}>Clear search</button></> : 'No saved quotes yet.'}
        </p>
      ) : (
        <ul className="divide-y divide-border text-sm text-text">
          {data?.items.map((quote) => (
            <li key={quote.id} className="py-2">
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <span className="font-medium">{quote.customer_name ?? 'No customer'}</span>
                <span className="text-text-muted">
                  {quote.inputs.destination ? `KTM → ${quote.inputs.destination}` : quote.country} · {quote.inputs.term} · {quote.chargeable_kg} kg
                </span>
                <span className="ml-auto tabular-nums">
                  <strong>{formatMoney(quote.per_kg)}</strong>/kg · {formatMoney(quote.total)}
                </span>
              </div>
              <div className="flex flex-wrap items-baseline gap-x-3 text-xs text-text-muted">
                <span>
                  {new Date(quote.created_at).toLocaleDateString()} by {quote.created_by} ·{' '}
                  {quote.inquiry_status}
                </span>
                <details className="min-w-0">
                  <summary className="cursor-pointer">Breakdown</summary>
                  <ul className="mt-1 tabular-nums">
                    {quote.lines.map((line) => (
                      <li key={line.code}>
                        {line.label}: {formatMoney(line.amount)}
                      </li>
                    ))}
                  </ul>
                </details>
                {onCopy && (
                  <button type="button" className="font-medium underline" onClick={() => onCopy(quote)}>
                    Copy to calculator
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      {!searching && pages > 1 && (
        <div className="flex items-center gap-3 text-xs text-text-muted">
          <button type="button" disabled={page === 1} onClick={() => setPage(page - 1)} className="underline disabled:opacity-40">
            Newer
          </button>
          Page {page} of {pages}
          <button type="button" disabled={page === pages} onClick={() => setPage(page + 1)} className="underline disabled:opacity-40">
            Older
          </button>
        </div>
      )}
    </div>
  )
}
