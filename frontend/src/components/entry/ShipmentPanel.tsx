import { forwardRef, type ReactNode } from 'react'
import { useFormContext } from 'react-hook-form'
import { Link } from 'react-router-dom'
import type { HawbFormValues } from '../../lib/hawbSchema'
import { cn } from '../../lib/cn'
import { Field } from '../ui/Field'
import { ComboboxField } from './ComboboxField'
import { ConsigneePostal } from './ConsigneePostal'
import { DimensionsEditor, type Weights } from './DimensionsEditor'

interface Props {
  duplicateHawbNo?: string | null
  active: boolean
  /** HAWB detail (05-frontend.md §5): HAWB no. cannot be changed once saved. */
  hawbNoReadOnly?: boolean
  /** Live weights from `/calc/preview`, shown under the dimension lines. */
  weights?: Weights | null
  /** Entry only: save this HAWB and start another on the same MAWB. */
  onAddAnother?: () => void
  addAnotherDisabled?: boolean
  /** The MAWB has a flight date, so the booking date is that date. */
  bookingDateLocked?: boolean
  /** Postal code given on the linked inquiry (Q71). */
  inquiryPostal?: string | null
  /** The inquiry form (Q72): this same panel without the HAWB number and delivery date, where
   * only the date and shipper are required and a plain weight may stand in for box sizes. */
  inquiry?: { extraFields: ReactNode; hasSizes: boolean }
}

/** Panel 2 — Shipment. Field order matches 05-frontend.md §3 exactly. The "Linked inquiry"
 * field from that spec has no manual picker here: the only documented way to link an inquiry
 * is "Mark won" on /inquiries, which pre-fills this form via ?inquiry=<id> (S3-02). */
export const ShipmentPanel = forwardRef<HTMLElement, Props>(function ShipmentPanel(
  { duplicateHawbNo, active, hawbNoReadOnly, weights = null, onAddAnother, addAnotherDisabled, bookingDateLocked, inquiryPostal, inquiry },
  ref,
) {
  const {
    register,
    watch,
    formState: { errors },
  } = useFormContext<HawbFormValues>()
  const manual = watch('manual')
  const freightTerm = watch('freight_term')
  const required = !inquiry

  return (
    <section
      ref={ref}
      className={cn(
        'rounded-lg border bg-surface p-4 transition-shadow',
        active ? 'border-primary shadow-sm ring-1 ring-primary/10' : 'border-border',
      )}
    >
      <h2 className="mb-3 text-sm font-semibold tracking-wide text-text-muted uppercase">Shipment</h2>
      <div className="grid grid-cols-2 gap-4">
        {!inquiry && (
        <Field label="HAWB no." required error={errors.hawb_no?.message} htmlFor="hawb_no">
          <input
            id="hawb_no"
            readOnly={hawbNoReadOnly}
            className="w-full rounded-md border border-border px-3 py-2 text-sm uppercase read-only:bg-surface-muted read-only:text-text-muted"
            {...register('hawb_no')}
          />
          {duplicateHawbNo && (
            <p className="mt-1 text-sm text-red-600">
              HAWB {duplicateHawbNo} already exists —{' '}
              <Link to={`/shipments/${duplicateHawbNo}`} className="underline">
                view it
              </Link>
            </p>
          )}
        </Field>
        )}

        <Field label={inquiry ? 'Inquiry date' : 'Booking date'} required error={errors.booking_date?.message} htmlFor="booking_date">
          <input
            id="booking_date"
            type="date"
            className="w-full rounded-md border border-border px-3 py-2 text-sm"
            readOnly={bookingDateLocked}
            {...register('booking_date')}
          />
          {bookingDateLocked && (
            <p className="mt-1 text-xs text-text-muted">Same as the MAWB flight date</p>
          )}
        </Field>

        <Field label="Direction" htmlFor="direction">
          <select
            id="direction"
            className="w-full rounded-md border border-border px-3 py-2 text-sm"
            {...register('direction')}
          >
            <option value="EXPORT">Export</option>
            <option value="IMPORT">Import</option>
          </select>
        </Field>

        <Field label="Freight term" htmlFor="freight_term">
          <select
            id="freight_term"
            className="w-full rounded-md border border-border px-3 py-2 text-sm"
            {...register('freight_term')}
          >
            <option value="PP">PP</option>
            <option value="FC">FC</option>
            <option value="IFC">IFC</option>
          </select>
        </Field>

        {freightTerm === 'PP' && (
          <Field label="Incoterm" required={required && !manual} error={errors.incoterm?.message} htmlFor="incoterm">
            <select
              id="incoterm"
              className="w-full rounded-md border border-border px-3 py-2 text-sm"
              {...register('incoterm', { setValueAs: (v) => (v === '' ? null : v) })}
            >
              <option value="">— choose —</option>
              <option value="DDP">DDP</option>
              <option value="DDU">DDU</option>
            </select>
          </Field>
        )}

        <Field label="Service" required={required} error={errors.service?.message} htmlFor="service">
          <select
            id="service"
            className="w-full rounded-md border border-border px-3 py-2 text-sm"
            {...register('service', { setValueAs: (v) => (v === '' ? null : v) })}
          >
            <option value="">— choose a service —</option>
            <option value="DTD">DTD</option>
            <option value="DTA">DTA</option>
            <option value="ATD">ATD</option>
            <option value="ATA">ATA</option>
          </select>
        </Field>

        <Field label="Won type" htmlFor="won_type">
          <select
            id="won_type"
            className="w-full rounded-md border border-border px-3 py-2 text-sm"
            {...register('won_type')}
          >
            <option value="LOCAL">Local</option>
            <option value="NOMINATED">Nominated</option>
          </select>
        </Field>

        <ComboboxField name="shipper_id" resource="parties" label="Shipper (customer)" required />
        <ComboboxField name="consignee_id" resource="parties" label="Consignee" required={required} />
        <ConsigneePostal inquiryPostal={inquiryPostal} required={required} />
        <ComboboxField
          name="destination_airport_id"
          resource="airports"
          label="Destination airport"
          required={required}
        />
        {inquiry?.extraFields}
        <ComboboxField name="product_id" resource="products" label="Product" />
        <ComboboxField name="ae_id" resource="account-executives" label="AE" />

        {(manual || inquiry) && (
          <>
            <Field label="Chargeable kg" required={required} error={errors.chargeable_kg?.message} htmlFor="chargeable_kg">
              <input
                id="chargeable_kg"
                inputMode="decimal"
                disabled={inquiry?.hasSizes}
                title={inquiry?.hasSizes ? 'Worked out from the box sizes' : undefined}
                className="w-full disabled:opacity-50 rounded-md border border-border px-3 py-2 text-sm"
                {...register('chargeable_kg')}
              />
            </Field>
            <Field label="Pieces" error={errors.pieces?.message} htmlFor="pieces">
              <input
                id="pieces"
                inputMode="numeric"
                disabled={inquiry?.hasSizes}
                title={inquiry?.hasSizes ? 'Worked out from the box sizes' : undefined}
                className="w-full disabled:opacity-50 rounded-md border border-border px-3 py-2 text-sm"
                {...register('pieces')}
              />
            </Field>
          </>
        )}
        {!manual && (
          <Field label="Selling rate/kg" required={required} error={errors.selling_rate?.message} htmlFor="selling_rate">
            <input
              id="selling_rate"
              inputMode="decimal"
              className="w-full rounded-md border border-border px-3 py-2 text-sm"
              {...register('selling_rate')}
            />
          </Field>
        )}

        {!manual && (
          <div className="col-span-2">
            <DimensionsEditor weights={weights} required={required} />
          </div>
        )}

        <div className="col-span-2">
          <Field label="Remarks" htmlFor="remarks">
            <textarea
              id="remarks"
              rows={2}
              className="w-full rounded-md border border-border px-3 py-2 text-sm"
              {...register('remarks')}
            />
          </Field>
        </div>

        {!inquiry && (
        <div className="col-span-2">
          <Field label="Delivery date" error={errors.delivered_on?.message} htmlFor="delivered_on">
            <input
              id="delivered_on"
              type="date"
              min={watch('booking_date')}
              className="w-full rounded-md border border-border px-3 py-2 text-sm"
              {...register('delivered_on')}
            />
            <p className="mt-1 text-xs text-text-muted">
              Enter once delivered. A warning shows after 7 business days from booking.
            </p>
          </Field>
        </div>
        )}

        {onAddAnother && (
          <div className="col-span-2">
            <button
              type="button"
              onClick={onAddAnother}
              disabled={addAnotherDisabled}
              title="Save this HAWB and add another one on the same MAWB"
              className="inline-flex items-center gap-1.5 rounded-md border border-primary px-3 py-1.5 text-sm font-medium text-primary hover:bg-primary/5 disabled:opacity-50"
            >
              <span className="text-base leading-none">+</span> Add another HAWB
            </button>
            <span className="ml-2 text-xs text-text-muted">
              Saves this one, keeps the MAWB, shipper, consignee and route for the next.
            </span>
          </div>
        )}
      </div>
    </section>
  )
})
