import { forwardRef } from 'react'
import { useFormContext } from 'react-hook-form'
import type { PreviewHawb } from '../../api/types'
import type { HawbFormValues } from '../../lib/hawbSchema'
import { isAirportOrigin } from '../../lib/hawbSchema'
import { formatMoney } from '../../lib/format'
import { cn } from '../../lib/cn'
import { Field } from '../ui/Field'

// 02-business-rules.md §5.1: pu is never charged for airport-origin services (ATD/ATA)
// — the customer delivers to the airport counter themselves, so there's no pick-up.
const AIRPORT_ORIGIN_ZEROED = ['pu'] as const

const CHARGE_FIELDS: { key: 'pu' | 'tc' | 'c16' | 'c79' | 'c90'; label: string }[] = [
  { key: 'pu', label: 'Pick-up (PU)' },
  { key: 'tc', label: 'TC' },
  { key: 'c16', label: '16 — Document preparation' },
  { key: 'c79', label: '79 — Airway bill preparation' },
  { key: 'c90', label: '90 — Export customs clearance fee' },
]

type StoredCharges = Record<'pu' | 'tc' | 'c16' | 'c79' | 'c90', string>

interface Props {
  previewMawbFee: string | null
  /** The live-computed pu/tc/c16/c79/c90 for the current service/kg, from `POST
   * /calc/preview` (`PreviewOut.hawb`) — these are weight-based (pu/tc) so the frontend
   * can't compute them itself (CLAUDE.md R4); it only ever displays what the backend says,
   * which is exactly what gets stored on Save. */
  previewCharges: PreviewHawb | null
  active: boolean
  /** HAWB detail only, for a legacy row: the backend never recomputes a legacy HAWB's charges
   * from the current service default (its `pu` holds the old total origin charge instead —
   * see the legacy badge note on 05-frontend.md §5), so this panel must show what's actually
   * stored rather than a live preview. */
  legacyCharges?: StoredCharges | null
}

/** Panel 3 — Charges (05-frontend.md §3). Labels are exact text from the spec. AF is typed (Q65);
 * the selling total (rate × chargeable kg) is shown for information. Fuel is only for old rows — pu/tc/c16/c79/c90 are always computed
 * by the backend from `service` + `chargeable_kg` (02-business-rules.md §5.1.1) and shown
 * read-only here (developer request, 2026-10-02 — staff can no longer type a per-shipment
 * value for them). */
export const ChargesPanel = forwardRef<HTMLElement, Props>(function ChargesPanel(
  { previewMawbFee, previewCharges, active, legacyCharges = null },
  ref,
) {
  const {
    register,
    watch,
    formState: { errors },
  } = useFormContext<HawbFormValues>()
  const overridden = watch('mawb_fee_overridden')
  const service = watch('service')
  const manual = watch('manual')
  const sellingRate = watch('selling_rate')
  const fuel = watch('fuel')
  const restricted = isAirportOrigin(service)

  return (
    <section
      ref={ref}
      className={cn(
        'rounded-lg border bg-surface p-4 transition-shadow',
        active ? 'border-primary shadow-sm ring-1 ring-primary/10' : 'border-border',
      )}
    >
      <h2 className="mb-3 text-sm font-semibold tracking-wide text-text-muted uppercase">
        Charges (USD)
      </h2>
      <div className="grid grid-cols-2 gap-4">
        <Field label="Selling total (rate × chargeable kg)" htmlFor="selling_total">
          <div
            id="selling_total"
            className="rounded-md border border-border bg-surface-muted px-3 py-2 text-sm text-text"
          >
            {previewCharges?.selling_total ? formatMoney(previewCharges.selling_total) : '—'}
          </div>
          {previewCharges?.selling_total && sellingRate && (
            <p className="mt-1 text-xs text-text-muted">
              {previewCharges.chargeable_kg} kg × {sellingRate} per kg
            </p>
          )}
        </Field>
        <Field label="AF (carrier cost + our margin)" error={errors.af?.message} htmlFor="af">
          <input
            id="af"
            inputMode="decimal"
            className="w-full rounded-md border border-border px-3 py-2 text-sm"
            {...register('af')}
          />
        </Field>
        {(manual || Number(fuel) > 0) && (
          <Field label="Fuel surcharge (old rows)" error={errors.fuel?.message} htmlFor="fuel">
            <input
              id="fuel"
              inputMode="decimal"
              className="w-full rounded-md border border-border px-3 py-2 text-sm"
              {...register('fuel')}
            />
          </Field>
        )}

        {CHARGE_FIELDS.map(({ key, label }) => {
          const zeroed = restricted && (AIRPORT_ORIGIN_ZEROED as readonly string[]).includes(key)
          const value = legacyCharges ? legacyCharges[key] : (previewCharges?.[key] ?? null)
          return (
            <Field key={key} label={label} htmlFor={key}>
              <div
                id={key}
                className="rounded-md border border-border bg-surface-muted px-3 py-2 text-sm text-text"
              >
                {value !== null ? formatMoney(value) : service ? '—' : 'Choose a service first'}
              </div>
              {zeroed && <p className="mt-1 text-xs text-text-muted">Not charged for this service</p>}
            </Field>
          )
        })}

        <Field label="MAWB fee (share)" error={errors.mawb_fee?.message} htmlFor="mawb_fee">
          {overridden ? (
            <input
              id="mawb_fee"
              inputMode="decimal"
              className="w-full rounded-md border border-border px-3 py-2 text-sm"
              {...register('mawb_fee')}
            />
          ) : (
            <div className="rounded-md border border-border bg-surface-muted px-3 py-2 text-sm text-text">
              {previewMawbFee ? formatMoney(previewMawbFee) : '—'}
            </div>
          )}
          <label className="mt-2 flex items-center gap-2 text-sm text-text-muted">
            <input type="checkbox" {...register('mawb_fee_overridden')} />
            Override
          </label>
        </Field>
      </div>
    </section>
  )
})
