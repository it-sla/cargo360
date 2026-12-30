import { AnimatePresence, motion } from 'framer-motion'
import { forwardRef, useState } from 'react'
import { Link } from 'react-router-dom'
import type { MawbOut } from '../../api/types'
import { useMawbDetail } from '../../api/useMawbDetail'
import { toast } from 'sonner'
import { useCreateMawb, useLookupMawb, usePatchMawb } from '../../api/useMawbs'
import { formatMoney } from '../../lib/format'
import { formatMawbNoInput, MAWB_NO_PATTERN } from '../../lib/mawbNoMask'
import { cn } from '../../lib/cn'
import { Field } from '../ui/Field'
import { MasterCombobox } from '../MasterCombobox'
import { ApiError } from '../../api/client'

type MawbFieldKey = 'flight_date' | 'total_cost'
const MAWB_FIELDS: { key: MawbFieldKey; label: string; type: string }[] = [
  { key: 'flight_date', label: 'Flight date', type: 'date' },
  { key: 'total_cost', label: 'AF (total cost)', type: 'text' },
]

interface Props {
  confirmedMawbNo: string | null
  onConfirmed: (mawbNo: string) => void
  onCleared: () => void
  active: boolean
  justSavedHawbNo: string | null
  /** The airline quoted on the linked inquiry (Q72): shown, and warned about when it differs. */
  quotedAirline?: { iata_code: string; name: string } | null
}

/** Panel 1 — MAWB (05-frontend.md §3). Confirms an existing or newly created MAWB before
 * Panels 2-3 (the caller) become usable. */
export const MawbPanel = forwardRef<HTMLElement, Props>(function MawbPanel(
  { confirmedMawbNo, onConfirmed, onCleared, active, justSavedHawbNo, quotedAirline },
  ref,
) {
  const [rawInput, setRawInput] = useState(confirmedMawbNo ?? '')
  const [notFoundGuess, setNotFoundGuess] = useState<{ iata_code: string; name: string } | null | undefined>(
    undefined, // undefined = no lookup yet, null = lookup ran and found no guess
  )
  // An existing MAWB found by the lookup waits here until the user confirms it is the one meant.
  const [existing, setExisting] = useState<MawbOut | null>(null)
  const [flightDate, setFlightDate] = useState('')
  const [totalCost, setTotalCost] = useState('')
  const [destId, setDestId] = useState<number | null>(null)
  const [destLabel, setDestLabel] = useState<string | null>(null)
  const [createError, setCreateError] = useState<string | null>(null)

  const lookup = useLookupMawb()
  const createMawb = useCreateMawb()
  const detail = useMawbDetail(confirmedMawbNo)
  const patchMawb = usePatchMawb()

  const mawbAirline = confirmedMawbNo ? detail.data?.airline : (existing?.airline ?? notFoundGuess)
  const airlineDiffers = !!quotedAirline && !!mawbAirline && mawbAirline.iata_code !== quotedAirline.iata_code

  async function saveMawbField(key: MawbFieldKey, value: string, current: string) {
    if (!confirmedMawbNo || value === current) return
    if (key === 'total_cost' && value === '') return toast.error('AF (total cost) is required')
    try {
      const result = await patchMawb.mutateAsync({
        mawbNo: confirmedMawbNo,
        body: { [key]: value || null },
      })
      toast.success('MAWB saved')
      for (const w of result.warnings) toast.warning(w.message)
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : 'Could not save this field')
    }
  }

  function handleBlur() {
    if (confirmedMawbNo || !MAWB_NO_PATTERN.test(rawInput)) return
    setNotFoundGuess(undefined)
    lookup.mutate(rawInput, {
      onSuccess: (result) => {
        if (result.exists) setExisting(result.mawb)
        else setNotFoundGuess(result.airline_guess)
      },
    })
  }

  async function handleCreate() {
    setCreateError(null)
    try {
      const created = await createMawb.mutateAsync({
        mawb_no: rawInput,
        destination_airport_id: destId!,
        flight_date: flightDate || null,
        total_cost: totalCost,
      })
      onConfirmed(created.mawb_no)
    } catch (error) {
      setCreateError(error instanceof ApiError ? error.message : 'Something went wrong')
    }
  }

  function handleChangeInput(value: string) {
    const formatted = formatMawbNoInput(value)
    setRawInput(formatted)
    setNotFoundGuess(undefined)
    setExisting(null)
    if (confirmedMawbNo) onCleared()
  }

  return (
    <section
      ref={ref}
      className={cn(
        'rounded-lg border bg-surface p-4 transition-shadow',
        active ? 'border-primary shadow-sm ring-1 ring-primary/10' : 'border-border',
      )}
    >
      <h2 className="mb-3 text-sm font-semibold tracking-wide text-text-muted uppercase">MAWB</h2>

      <Field label="MAWB no." htmlFor="mawb_no">
        <input
          id="mawb_no"
          value={rawInput}
          onChange={(e) => handleChangeInput(e.target.value)}
          onBlur={handleBlur}
          onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
          placeholder="160-10000012"
          className="w-full rounded-md border border-border px-3 py-2 text-sm"
        />
      </Field>

      {quotedAirline && (
        <p className="mt-2 text-sm text-text-muted">
          Airline quoted on the inquiry: {quotedAirline.iata_code} — {quotedAirline.name}
        </p>
      )}
      {airlineDiffers && (
        <p role="status" className="mt-2 rounded-md bg-yellow-50 px-3 py-2 text-sm text-yellow-800">
          This MAWB is {mawbAirline.iata_code} — {mawbAirline.name}, not the airline you quoted. You
          can still save if the airline changed.
        </p>
      )}

      {!confirmedMawbNo && existing && (
        <div className="mt-3 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm">
          <p className="font-medium text-amber-900">This MAWB already exists. Is it the one you mean?</p>
          <p className="mt-1 text-amber-900">
            {existing.mawb_no} · {existing.airline.iata_code} — {existing.airline.name} · flight{' '}
            {existing.flight_date ?? '—'} · AF {formatMoney(existing.total_cost)} ·{' '}
            {existing.hawb_count} HAWB{existing.hawb_count === 1 ? '' : 's'}
          </p>
          <div className="mt-2 flex gap-2">
            <button
              type="button"
              onClick={() => {
                setExisting(null)
                onConfirmed(rawInput)
              }}
              className="rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground"
            >
              Yes, add HAWBs to it
            </button>
            <button
              type="button"
              onClick={() => {
                setExisting(null)
                setRawInput('')
                document.getElementById('mawb_no')?.focus()
              }}
              className="rounded-md border border-border px-3 py-1.5 text-sm"
            >
              No, enter another number
            </button>
          </div>
        </div>
      )}

      {confirmedMawbNo && detail.data && (
        <div className="mt-4 space-y-3">
          <p className="text-sm text-text-muted">
            {detail.data.airline.iata_code} — {detail.data.airline.name}. Edit any detail here; it
            saves when you leave the box. Add HAWBs below.
          </p>
          <label className="block text-sm">
            <span className="text-text-muted">Destination (gateway IATA)</span>
            <MasterCombobox
              resource="airports"
              value={detail.data.destination_airport?.id ?? null}
              selectedLabel={detail.data.destination_airport?.code ?? null}
              onChange={async (item) => {
                if (!item || !confirmedMawbNo) return
                try {
                  await patchMawb.mutateAsync({
                    mawbNo: confirmedMawbNo,
                    body: { destination_airport_id: item.id },
                  })
                  toast.success('MAWB saved')
                } catch (error) {
                  toast.error(error instanceof ApiError ? error.message : 'Could not save this field')
                }
              }}
            />
          </label>
          <div className="grid grid-cols-2 gap-3 text-sm">
            {MAWB_FIELDS.map(({ key, label, type }) => (
              <label key={`${key}-${String(detail.data[key] ?? '')}`} className="block">
                <span className="text-text-muted">{label}</span>
                <input
                  type={type}
                  defaultValue={String(detail.data[key] ?? '')}
                  onBlur={(e) => saveMawbField(key, e.target.value, String(detail.data[key] ?? ''))}
                  className="mt-1 w-full rounded-md border border-border px-3 py-1.5 text-sm"
                />
              </label>
            ))}
          </div>
          {detail.data.is_console && (
            <span className="inline-block rounded bg-blue-100 px-2 py-0.5 text-xs font-medium text-blue-700">
              Console
            </span>
          )}
          <Link to={`/mawbs/${confirmedMawbNo}`} className="block text-sm text-blue-600 hover:underline">
            Open full MAWB page
          </Link>
          {detail.data.hawbs.length > 0 && (
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border text-left text-text-muted">
                  <th className="py-1 pr-3 font-medium">HAWB</th>
                  <th className="py-1 pr-3 font-medium">Kg</th>
                  <th className="py-1 pr-3 font-medium">MAWB fee</th>
                  <th className="py-1 font-medium">Profit</th>
                </tr>
              </thead>
              <tbody>
                <AnimatePresence initial={false}>
                  {detail.data.hawbs.map((h) => (
                    <motion.tr
                      key={h.hawb_no}
                      className={cn(
                        'border-b border-border',
                        h.hawb_no === justSavedHawbNo && 'bg-green-50',
                      )}
                      initial={h.hawb_no === justSavedHawbNo ? { opacity: 0, x: -8 } : false}
                      animate={{ opacity: 1, x: 0, backgroundColor: 'transparent' }}
                      transition={{ backgroundColor: { duration: 1.6, delay: 0.3 } }}
                    >
                      <td className="py-1 pr-3">{h.hawb_no}</td>
                      <td className="py-1 pr-3">{h.chargeable_kg}</td>
                      <td className="py-1 pr-3">{formatMoney(h.mawb_fee)}</td>
                      <td className="py-1">{formatMoney(h.profit)}</td>
                    </motion.tr>
                  ))}
                </AnimatePresence>
              </tbody>
            </table>
          )}
        </div>
      )}

      {!confirmedMawbNo && notFoundGuess !== undefined && MAWB_NO_PATTERN.test(rawInput) && (
        <div className="mt-4 space-y-3">
          {notFoundGuess ? (
            <div className="text-sm">
              <span className="text-text-muted">Airline (from prefix): </span>
              {notFoundGuess.iata_code} — {notFoundGuess.name}
            </div>
          ) : (
            <p className="text-sm text-red-600">No active airline matches this AWB prefix.</p>
          )}
          <Field label="Destination (gateway IATA)" required>
            <MasterCombobox
              resource="airports"
              value={destId}
              selectedLabel={destLabel}
              onChange={(item) => {
                setDestId(item?.id ?? null)
                setDestLabel(item?.label ?? null)
              }}
            />
          </Field>
          <Field label="Flight date" htmlFor="flight_date">
            <input
              id="flight_date"
              type="date"
              value={flightDate}
              onChange={(e) => setFlightDate(e.target.value)}
              className="rounded-md border border-border px-3 py-2 text-sm"
            />
          </Field>
          <Field label="AF (total cost)" required htmlFor="total_cost">
            <input
              id="total_cost"
              value={totalCost}
              onChange={(e) => setTotalCost(e.target.value)}
              className="w-full rounded-md border border-border px-3 py-2 text-sm"
            />
          </Field>
          {createError && <p className="text-sm text-red-600">{createError}</p>}
          <button
            type="button"
            onClick={handleCreate}
            disabled={!notFoundGuess || !totalCost || destId === null || createMawb.isPending}
            className="rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50"
          >
            {createMawb.isPending ? 'Creating…' : 'Create MAWB'}
          </button>
        </div>
      )}
    </section>
  )
})
