import NumberFlow from '@number-flow/react'
import { formatKg, formatMoney } from '../../lib/format'
import { cn } from '../../lib/cn'
import type { PreviewOut } from '../../api/types'

interface Props {
  preview: PreviewOut | undefined
  loading: boolean
  /** The typed selling rate; the preview only returns the total. */
  sellingRate: string
}

const TWO_DP = { minimumFractionDigits: 2, maximumFractionDigits: 2 }

function MoneyStat({ label, value }: { label: string; value: string | null }) {
  if (value === null) {
    // our profit / UPS share are blank for a loss: a loss is not split (Q60)
    return (
      <div>
        <div className="text-xs text-text-muted">{label}</div>
        <div className="text-lg font-semibold text-text-muted">—</div>
      </div>
    )
  }
  const amount = Number(value)
  const negative = amount < 0
  return (
    <div>
      <div className="text-xs text-text-muted">{label}</div>
      <div className={cn('text-lg font-semibold', negative ? 'text-red-600' : 'text-text')}>
        <NumberFlow value={Math.abs(amount)} format={TWO_DP} prefix={negative ? '-$' : '$'} />
      </div>
    </div>
  )
}

/** Panel 4 — Live summary (05-frontend.md §3). Every number here comes straight from
 * POST /calc/preview; nothing is computed in the frontend (CLAUDE.md R4). The values only
 * roll smoothly between updates (@number-flow/react) — the numbers themselves are untouched. */
export function SummaryPanel({ preview, loading, sellingRate }: Props) {
  if (!preview) {
    return (
      <section className="rounded-lg border border-border bg-surface p-4 text-sm text-text-muted">
        Fill in the MAWB, HAWB no. and chargeable kg to see a live preview.
      </section>
    )
  }

  const { hawb, console: consoleRows, warnings } = preview

  return (
    <section className={cn('rounded-lg border border-border bg-surface p-4', loading && 'opacity-60')}>
      <h2 className="mb-3 text-sm font-semibold tracking-wide text-text-muted uppercase">Summary</h2>

      <div className="grid grid-cols-2 gap-4">
        <MoneyStat label="Selling rate/kg" value={sellingRate || null} />
        <MoneyStat label="Selling total" value={hawb.selling_total} />
      </div>

      <h3 className="mt-4 mb-2 border-t border-border pt-3 text-xs font-semibold text-text-muted uppercase">
        Breakdown
      </h3>
      <dl className="space-y-1 text-sm">
        {(
          [
            ['Pick-up (PU)', hawb.pu],
            ['TC', hawb.tc],
            ['16 — Document preparation', hawb.c16],
            ['79 — Airway bill preparation', hawb.c79],
            ['90 — Export customs clearance', hawb.c90],
          ] as const
        ).map(([label, value]) => (
          <div key={label} className="flex justify-between text-text-muted">
            <dt>{label}</dt>
            <dd>{formatMoney(value)}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-3 grid grid-cols-2 gap-4">
        <MoneyStat label="Origin charges" value={hawb.origin_charge} />
        <MoneyStat label="MAWB AF (share)" value={hawb.mawb_fee} />
        <MoneyStat label="HAWB AF" value={hawb.freight_revenue} />
        <MoneyStat label="Gross profit" value={hawb.profit} />
      </div>

      <h3 className="mt-4 mb-2 border-t border-border pt-3 text-xs font-semibold text-text-muted uppercase">
        Overall
      </h3>
      <div className="grid grid-cols-2 gap-4">
        <MoneyStat label="Our profit" value={hawb.our_profit} />
        <MoneyStat label="UPS share" value={hawb.ups_share} />
        <div>
          <div className="text-xs text-text-muted">Margin %</div>
          <div className="text-lg font-semibold text-text">
            {hawb.margin_pct !== null ? (
              <NumberFlow value={Number(hawb.margin_pct)} format={TWO_DP} suffix="%" />
            ) : (
              '—'
            )}
          </div>
        </div>
        <MoneyStat label="Profit/kg" value={hawb.profit_per_kg} />
      </div>

      {warnings.length > 0 && (
        <ul className="mt-4 space-y-1 rounded-md bg-yellow-50 p-3 text-sm text-yellow-800">
          {warnings.map((w, i) => (
            <li key={i}>{w.message}</li>
          ))}
        </ul>
      )}

      {consoleRows.length > 1 && (
        <table className="mt-4 w-full text-sm">
          <thead>
            <tr className="border-b border-border text-left text-text-muted">
              <th className="py-1 pr-3 font-medium">HAWB</th>
              <th className="py-1 pr-3 font-medium">Kg</th>
              <th className="py-1 font-medium">Share</th>
            </tr>
          </thead>
          <tbody>
            {consoleRows.map((row) => (
              <tr key={row.hawb_no} className="border-b border-border">
                <td className="py-1 pr-3">{row.hawb_no}</td>
                <td className="py-1 pr-3">{formatKg(row.chargeable_kg)}</td>
                <td className="py-1">
                  {formatMoney(row.mawb_fee)}
                  {row.overridden && <span className="ml-1 text-xs text-text-muted">(override)</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  )
}
