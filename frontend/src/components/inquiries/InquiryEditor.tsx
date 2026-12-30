import { ArrowLeft } from 'lucide-react'
import { useEffect, useState } from 'react'
import { FormProvider, useForm, type Resolver } from 'react-hook-form'
import { toast } from 'sonner'
import { ApiError } from '../../api/client'
import type { InquiryDetail, InquiryIn } from '../../api/types'
import { useCreateInquiry, useInquiry, usePatchInquiry, useSelling } from '../../api/useInquiries'
import { formatKg, formatMoney } from '../../lib/format'
import {
  emptyDimensionLine,
  emptyHawbForm,
  lineIsComplete,
  positive,
  POSTAL_CODE,
  type DimensionLineValues,
  type HawbFormValues,
} from '../../lib/hawbSchema'
import { EntryLabelsContext } from '../entry/EntryLabelsContext'
import { ShipmentPanel } from '../entry/ShipmentPanel'
import { MasterCombobox } from '../MasterCombobox'
import { SavedQuotes } from '../quotes/SavedQuotes'
import { Button } from '../ui/Button'
import { Card } from '../ui/Card'
import { Field } from '../ui/Field'

/** Lines with nothing but the default piece count are blank: the box sizes are optional. */
const lineIsUsed = (l: DimensionLineValues) => !!(l.length_cm || l.breadth_cm || l.height_cm || l.actual_kg)

/** Party id of a name that was typed before and matches no saved party. */
const UNSAVED_NAME = 0

function toForm(q: InquiryDetail): HawbFormValues {
  return {
    ...emptyHawbForm,
    booking_date: q.inquiry_date,
    direction: q.direction,
    freight_term: q.freight_term ?? 'PP',
    incoterm: q.incoterm,
    service: q.service,
    won_type: q.won_type,
    shipper_id: q.shipper_text ? (q.shipper_party?.id ?? UNSAVED_NAME) : null,
    consignee_id: q.consignee_text ? (q.consignee_party?.id ?? UNSAVED_NAME) : null,
    consignee_postal: q.consignee_postal ?? '',
    destination_airport_id: q.destination_airport?.id ?? null,
    product_id: q.product?.id ?? null,
    ae_id: q.ae?.id ?? null,
    dimensions: q.dimensions?.map((l) => ({ ...l, pieces: String(l.pieces) })) ?? [{ ...emptyDimensionLine }],
    // with sizes, both are worked out from them
    chargeable_kg: q.dimensions ? '' : (q.chargeable_kg ?? ''),
    pieces: q.dimensions || q.pieces === null ? '' : String(q.pieces),
    selling_rate: q.offered_rate ?? '',
    remarks: q.remarks ?? '',
  }
}

/** The server checks everything again; these only point at the box to fix. */
const resolver: Resolver<HawbFormValues> = (values) => {
  const lines = values.dimensions.filter(lineIsUsed)
  const plain = lines.length === 0 // otherwise kg and pieces come from the sizes
  const postal = values.consignee_postal.trim()
  const problems: [keyof HawbFormValues, boolean, string][] = [
    ['booking_date', !values.booking_date, 'Required'],
    ['shipper_id', values.shipper_id === null, 'Required'],
    ['consignee_postal', !!postal && !POSTAL_CODE.test(postal), '3 to 10 letters, digits, spaces or hyphens'],
    ['selling_rate', !!values.selling_rate && !positive(values.selling_rate, 6), 'Must be greater than 0, max 2 decimals'],
    ['dimensions', !lines.every(lineIsComplete), 'Fill every box of each line, or clear the line'],
    ['chargeable_kg', plain && !!values.chargeable_kg && !positive(values.chargeable_kg), 'Must be greater than 0, max 2 decimals'],
    ['pieces', plain && !!values.pieces && !/^\d+$/.test(values.pieces), 'Must be a whole number'],
  ]
  const errors = Object.fromEntries(
    problems.filter(([, bad]) => bad).map(([name, , message]) => [name, { type: 'check', message }]),
  )
  return Object.keys(errors).length > 0 ? { values: {}, errors } : { values, errors: {} }
}

/** Add or edit an inquiry on a full page laid out like Entry (Q72): it uses Entry's own Shipment
 * panel, so after a win only the MAWB, HAWB number and AF are left to enter. */
export function InquiryEditor({ id, onClose }: { id: number | null; onClose: () => void }) {
  const query = useInquiry(id)
  if (id === null) return <InquiryForm inquiry={null} onClose={onClose} />
  if (query.isError) {
    return (
      <div className="p-6">
        <Card className="p-4 text-sm" role="alert">
          Could not load inquiry #{id}.{' '}
          <Button size="sm" variant="secondary" onClick={onClose}>Back to the list</Button>
        </Card>
      </div>
    )
  }
  // a cached copy may miss the last edits, so wait for the fresh one
  if (!query.data || !query.isFetchedAfterMount) return <p className="p-6 text-sm text-text-muted">Loading…</p>
  return <InquiryForm inquiry={query.data} onClose={onClose} />
}

function InquiryForm({ inquiry, onClose }: { inquiry: InquiryDetail | null; onClose: () => void }) {
  const [initial] = useState(() => (inquiry ? toForm(inquiry) : { ...emptyHawbForm, booking_date: new Date().toISOString().slice(0, 10) }))
  const [labels, setLabels] = useState<Record<string, string | null>>({
    shipper_id: inquiry?.shipper_text || null,
    consignee_id: inquiry?.consignee_text || null,
    destination_airport_id: inquiry?.destination_airport?.code ?? null,
    product_id: inquiry?.product?.name ?? null,
    ae_id: inquiry?.ae?.initials ?? null,
  })
  const [airline, setAirline] = useState<{ id: number; label: string } | null>(
    inquiry?.airline ? { id: inquiry.airline.id, label: inquiry.airline.name } : null,
  )
  const [error, setError] = useState<string | null>(null)
  const form = useForm<HawbFormValues>({ defaultValues: initial, resolver })
  const values = form.watch()
  const create = useCreateInquiry()
  const patch = usePatchInquiry()

  const lines = values.dimensions.filter(lineIsUsed)
  const sizesReady = lines.length > 0 && lines.every(lineIsComplete)
  // the error sits on the whole list, so fixing one box does not clear it by itself
  const linesOk = lines.every(lineIsComplete)
  useEffect(() => {
    if (linesOk) form.clearErrors('dimensions')
  }, [linesOk, form])
  const apiLines = lines.map((l) => ({ ...l, pieces: Number(l.pieces) }))
  const rate = positive(values.selling_rate, 6) ? values.selling_rate : undefined
  const selling = useSelling(
    sizesReady
      ? { dimensions: apiLines, selling_rate: rate }
      : lines.length === 0 && positive(values.chargeable_kg)
        ? { chargeable_kg: values.chargeable_kg, selling_rate: rate }
        : null,
  ).data
  const unsaved = [
    values.shipper_id === UNSAVED_NAME && 'shipper',
    values.consignee_id === UNSAVED_NAME && 'consignee',
  ].filter(Boolean)

  const save = form.handleSubmit(async () => {
    setError(null)
    const body: InquiryIn = {
      inquiry_date: values.booking_date,
      direction: values.direction,
      ae_id: values.ae_id,
      shipper_text: labels.shipper_id ?? null,
      consignee_text: labels.consignee_id ?? null,
      destination_airport_id: values.destination_airport_id,
      product_id: values.product_id,
      airline_id: airline?.id ?? null,
      chargeable_kg: lines.length ? null : values.chargeable_kg || null,
      pieces: lines.length || !values.pieces ? null : Number(values.pieces),
      dimensions: lines.length ? apiLines : null,
      freight_term: values.freight_term,
      service: values.service || null,
      incoterm: values.freight_term === 'PP' ? values.incoterm || null : null,
      consignee_postal: values.consignee_postal.trim() || null,
      won_type: values.won_type,
      offered_rate: values.selling_rate || null,
      remarks: values.remarks || null,
    }
    // a linked customer record belongs to the old shipper
    if (inquiry?.customer && values.shipper_id !== initial.shipper_id) body.customer_id = null
    try {
      if (inquiry) await patch.mutateAsync({ id: inquiry.id, body })
      else await create.mutateAsync(body)
      toast.success(inquiry ? 'Inquiry updated' : 'Inquiry added')
      onClose()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong')
    }
  })
  const message = Object.keys(form.formState.errors).length > 0 ? 'Please fix the boxes marked in red.' : error

  return (
    <FormProvider {...form}>
      <EntryLabelsContext.Provider
        value={{ labels, setLabel: (name, label) => setLabels((l) => ({ ...l, [name]: label })) }}
      >
        <div className="p-6">
          <button
            type="button"
            onClick={onClose}
            className="mb-2 inline-flex items-center gap-1 text-sm text-text-muted hover:text-text"
          >
            <ArrowLeft size={14} aria-hidden="true" /> Back to the list
          </button>
          <h1 className="mb-4 text-xl font-semibold text-text">
            {inquiry ? `Edit inquiry #${inquiry.id}${inquiry.hawb_no ? ` (HAWB ${inquiry.hawb_no})` : ''}` : 'Add inquiry'}
          </h1>

          {unsaved.length > 0 && (
            <p role="status" className="mb-4 rounded-md bg-yellow-50 px-3 py-2 text-sm text-yellow-800">
              Not in the saved names yet: {unsaved.join(' and ')}. Pick a saved name or use “Add new”
              so it fills in on Entry after a win. You can also save without doing this.
            </p>
          )}

          <div className="grid gap-4 lg:grid-cols-3">
            <div className="space-y-4 lg:col-span-2">
              <ShipmentPanel
                active
                weights={sizesReady && selling ? selling : null}
                inquiryPostal={values.consignee_id === initial.consignee_id ? inquiry?.consignee_postal : null}
                inquiry={{
                  hasSizes: lines.length > 0,
                  extraFields: (
                    <Field label="Airline quoted">
                      <MasterCombobox
                        resource="airlines"
                        value={airline?.id ?? null}
                        selectedLabel={airline?.label ?? null}
                        onChange={setAirline}
                      />
                      {airline && (
                        <button type="button" onClick={() => setAirline(null)} className="mt-1 text-xs text-text-muted underline">
                          Clear airline
                        </button>
                      )}
                    </Field>
                  ),
                }}
              />
              {inquiry && (
                <Card className="p-4">
                  <p className="mb-1 text-sm font-medium text-text">Saved quotes</p>
                  <SavedQuotes inquiryId={inquiry.id} />
                </Card>
              )}
            </div>

            <div className="self-start lg:sticky lg:top-20">
              <Card className="space-y-3 p-4 text-sm">
                <h2 className="font-semibold tracking-wide text-text-muted uppercase">Summary</h2>
                <dl className="space-y-2">
                  {[
                    ['Chargeable weight', selling ? formatKg(selling.chargeable_kg) : '—'],
                    ['Selling rate/kg', rate ? formatMoney(rate) : '—'],
                    ['Selling total', selling?.selling_total ? formatMoney(selling.selling_total) : '—'],
                  ].map(([label, value]) => (
                    <div key={label} className="flex justify-between gap-2 last:border-t last:border-border last:pt-2 last:font-semibold">
                      <dt className="text-text-muted">{label}</dt>
                      <dd className="tabular-nums text-text">{value}</dd>
                    </div>
                  ))}
                </dl>
                <p className="text-xs text-text-muted">
                  Only the date and shipper are required. The MAWB, HAWB number and AF are entered after the win.
                </p>
                {message && <p role="alert" className="text-destructive">{message}</p>}
                <Button type="button" onClick={() => void save()} loading={create.isPending || patch.isPending} className="w-full">
                  {inquiry ? 'Save changes' : 'Add inquiry'}
                </Button>
                <Button type="button" variant="secondary" onClick={onClose} className="w-full">
                  Cancel
                </Button>
              </Card>
            </div>
          </div>
        </div>
      </EntryLabelsContext.Provider>
    </FormProvider>
  )
}
