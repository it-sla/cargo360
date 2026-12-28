import { AlertTriangle, Plus } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { toast } from 'sonner'
import { ApiError } from '../api/client'
import { useMawbDetail } from '../api/useMawbDetail'
import { usePatchMawb } from '../api/useMawbs'
import { useAuth } from '../auth/useAuth'
import { canWrite } from '../lib/permissions'
import { Badge } from '../components/ui/Badge'
import { Card } from '../components/ui/Card'
import { Field } from '../components/ui/Field'
import { MasterCombobox } from '../components/MasterCombobox'
import { formatDateDisplay, formatKg, formatMoney } from '../lib/format'

/** /mawbs/:mawbNo (05-frontend.md §6). */
export function MawbDetail() {
  const { mawbNo } = useParams<{ mawbNo: string }>()
  const { user } = useAuth()
  const canEdit = canWrite(user)

  const { data: mawb, isLoading } = useMawbDetail(mawbNo ?? null)
  const patchMawb = usePatchMawb()

  const [totalCost, setTotalCost] = useState('')
  const [flightDate, setFlightDate] = useState('')
  const [notes, setNotes] = useState('')

  useEffect(() => {
    if (!mawb) return
    setTotalCost(mawb.total_cost)
    setFlightDate(mawb.flight_date ?? '')
    setNotes(mawb.notes ?? '')
  }, [mawb])

  async function saveField(
    field: 'total_cost' | 'flight_date' | 'notes',
    value: string,
  ) {
    if (!mawbNo || !mawb) return
    const current =
      field === 'total_cost' ? mawb.total_cost
      : field === 'flight_date' ? (mawb.flight_date ?? '')
      : (mawb.notes ?? '')
    if (value === current) return
    try {
      const result = await patchMawb.mutateAsync({
        mawbNo,
        body: { [field]: value || null },
      })
      if (result.warnings.length > 0) for (const w of result.warnings) toast.warning(w.message)
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : 'Could not save this field')
    }
  }

  if (isLoading || !mawb) {
    return <div className="p-6 text-sm text-text-muted">Loading…</div>
  }

  const mismatch = mawb.allocated_total !== mawb.total_cost

  return (
    <div className="p-6">
      <div className="mb-4 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <h1 className="text-xl font-semibold text-text">{mawb.mawb_no}</h1>
          {mawb.is_console && <Badge variant="accent">Console</Badge>}
          {mismatch && (
            <Badge variant="destructive">
              <AlertTriangle size={12} aria-hidden="true" />
              Allocated total ≠ AF (total cost)
            </Badge>
          )}
        </div>
      </div>

      <Card className="mb-4 grid grid-cols-2 gap-4 p-4 md:grid-cols-3">
        <div>
          <div className="text-xs text-text-muted">Airline</div>
          <div className="text-sm">
            {mawb.airline.iata_code} — {mawb.airline.name}
          </div>
        </div>
        <Field label="Destination (gateway IATA)">
          {canEdit ? (
            <MasterCombobox
              resource="airports"
              value={mawb.destination_airport?.id ?? null}
              selectedLabel={mawb.destination_airport?.code ?? null}
              onChange={async (item) => {
                if (!item || !mawbNo) return
                try {
                  await patchMawb.mutateAsync({ mawbNo, body: { destination_airport_id: item.id } })
                } catch (error) {
                  toast.error(error instanceof ApiError ? error.message : 'Could not save this field')
                }
              }}
            />
          ) : (
            <div className="text-sm">{mawb.destination_airport?.code ?? '—'}</div>
          )}
        </Field>
        <Field label="Flight date" htmlFor="flight_date">
          <input
            id="flight_date"
            type="date"
            disabled={!canEdit}
            value={flightDate}
            onChange={(e) => setFlightDate(e.target.value)}
            onBlur={(e) => saveField('flight_date', e.target.value)}
            className="w-full rounded-md border border-border px-3 py-2 text-sm disabled:bg-surface-muted"
          />
        </Field>
        <Field label="AF (total cost)" htmlFor="total_cost">
          <input
            id="total_cost"
            disabled={!canEdit}
            value={totalCost}
            onChange={(e) => setTotalCost(e.target.value)}
            onBlur={(e) => saveField('total_cost', e.target.value)}
            className="w-full rounded-md border border-border px-3 py-2 text-sm disabled:bg-surface-muted"
          />
        </Field>
        <Field label="Notes" htmlFor="notes">
          <input
            id="notes"
            disabled={!canEdit}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            onBlur={(e) => saveField('notes', e.target.value)}
            className="w-full rounded-md border border-border px-3 py-2 text-sm disabled:bg-surface-muted"
          />
        </Field>
      </Card>

      <div className="mb-4 grid grid-cols-4 gap-4">
        <Card className="p-3">
          <div className="text-xs text-text-muted">Total kg</div>
          <div className="text-lg font-semibold">{formatKg(mawb.total_chargeable_kg)}</div>
        </Card>
        <Card className="p-3">
          <div className="text-xs text-text-muted">Freight Revenue</div>
          <div className="text-lg font-semibold">{formatMoney(mawb.total_freight_revenue)}</div>
        </Card>
        <Card className="p-3">
          <div className="text-xs text-text-muted">Allocated total</div>
          <div className="text-lg font-semibold">{formatMoney(mawb.allocated_total)}</div>
        </Card>
        <Card className="p-3">
          <div className="text-xs text-text-muted">Total profit</div>
          <div className="text-lg font-semibold">{formatMoney(mawb.total_profit)}</div>
        </Card>
      </div>

      {canEdit && (
        <div className="mb-4">
          <Link
            to={`/entry?mawb=${mawb.mawb_no}`}
            className="inline-flex h-9 items-center justify-center gap-1.5 rounded-[var(--radius-control)] bg-primary px-3.5 text-sm font-medium text-primary-foreground transition-colors duration-150 hover:opacity-90"
          >
            <Plus size={14} aria-hidden="true" />
            Add HAWB to this MAWB
          </Link>
        </div>
      )}

      <Card className="overflow-auto">
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr className="border-b border-border bg-surface-muted text-left text-text-muted">
              <th className="px-3 py-2.5 font-medium whitespace-nowrap">HAWB</th>
              <th className="px-3 py-2.5 font-medium whitespace-nowrap">Date</th>
              <th className="px-3 py-2.5 font-medium whitespace-nowrap">Customer</th>
              <th className="px-3 py-2.5 font-medium whitespace-nowrap">Kg</th>
              <th className="px-3 py-2.5 font-medium whitespace-nowrap">Share (MAWB fee)</th>
              <th className="px-3 py-2.5 font-medium whitespace-nowrap">Freight Revenue</th>
              <th className="px-3 py-2.5 font-medium whitespace-nowrap">Profit</th>
            </tr>
          </thead>
          <tbody>
            {mawb.hawbs.map((h, i) => (
              <tr key={h.hawb_no} className={`border-b border-border last:border-0 ${i % 2 === 1 ? 'bg-surface-muted/50' : ''}`}>
                <td className="px-3 py-2 font-medium whitespace-nowrap">
                  <Link to={`/shipments/${h.hawb_no}`} className="text-accent hover:underline">
                    {h.hawb_no}
                  </Link>
                </td>
                <td className="px-3 py-2 whitespace-nowrap">{formatDateDisplay(h.booking_date)}</td>
                <td className="px-3 py-2 whitespace-nowrap">{h.customer.name}</td>
                <td className="px-3 py-2 tabular-nums whitespace-nowrap">{formatKg(h.chargeable_kg)}</td>
                <td className="px-3 py-2 tabular-nums whitespace-nowrap">
                  {formatMoney(h.mawb_fee)}
                  {h.mawb_fee_overridden && <span className="ml-1 text-xs text-text-muted">(override)</span>}
                </td>
                <td className="px-3 py-2 tabular-nums whitespace-nowrap">{formatMoney(h.freight_revenue)}</td>
                <td
                  className={`px-3 py-2 tabular-nums whitespace-nowrap font-medium ${Number(h.profit) < 0 ? 'text-destructive' : 'text-text'}`}
                >
                  {formatMoney(h.profit)}
                </td>
              </tr>
            ))}
            {mawb.hawbs.length === 0 && (
              <tr>
                <td colSpan={7} className="px-3 py-10 text-center text-text-muted">
                  No HAWBs on this MAWB yet
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </Card>
    </div>
  )
}
