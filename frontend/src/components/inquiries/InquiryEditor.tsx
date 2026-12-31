import { ArrowLeft } from 'lucide-react'
import { useEffect, useState } from 'react'
import { FormProvider, useForm, type Resolver } from 'react-hook-form'
import { toast } from 'sonner'
import { ApiError } from '../../api/client'
import type { InquiryDetail, InquiryIn, InquiryQuoteIn } from '../../api/types'
import { useCreateInquiry, useInquiry, usePatchInquiry, useSelling } from '../../api/useInquiries'
import { useUsQuote } from '../../api/useQuotes'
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
import { badDecimal, CountrySelect, MoneyBox, Segmented, SurchargeTicks, ZONES } from '../quotes/RateBoxes'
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

const noRates: InquiryQuoteIn = { zone: 'NORMAL', af_per_kg: '', margin_per_kg: '', surcharges: [] }
const CALC_TERMS = ['DTD', 'DTA', 'ATD']

/** What POST /calc/us needs, or null while a box is missing. The calculator is used once an AF is typed. */
function calcBody(rates: InquiryQuoteIn, service: string | null, dimensions: object[], ready: boolean, kg: string) {
  if (!rates.af_per_kg || badDecimal(rates.af_per_kg) || badDecimal(rates.margin_per_kg)) return null
  if (!service || !CALC_TERMS.includes(service)) return null
  if (dimensions.length ? !ready : !positive(kg)) return null
  return {
    term: service,
    zone: rates.zone,
    ...(dimensions.length ? { dimensions } : { chargeable_kg: kg }),
    af_per_kg: rates.af_per_kg,
    margin_per_kg: rates.margin_per_kg || '0',
    surcharges: rates.surcharges,
  }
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
  const [country, setCountry] = useState('US')
  const [rates, setRates] = useState<InquiryQuoteIn>(() => {
    const q = inquiry?.quote_inputs
    return q
      ? { zone: q.zone, af_per_kg: q.af_per_kg, margin_per_kg: q.margin_per_kg, surcharges: q.surcharges }
      : noRates
  })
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
  const canQuote = !inquiry || inquiry.status === 'INQUIRY' || inquiry.status === 'PIPELINE'
  const calc = canQuote
    ? calcBody(rates, values.service, apiLines, sizesReady, values.chargeable_kg)
    : null
  const { data: quote, stale: quoting, query: quoteQuery } = useUsQuote(calc)
  // Changing a box fills in the selling rate; opening an inquiry must not touch a rate typed by hand.
  const calcKey = JSON.stringify(calc)
  const [initialKey] = useState(calcKey)
  const [filledFor, setFilledFor] = useState(calcKey)
  const quotedRate = quote && !quoting ? quote.totals.per_kg : null
  useEffect(() => {
    if (quotedRate === null || calcKey === filledFor) return
    form.setValue('selling_rate', quotedRate, { shouldValidate: form.formState.isSubmitted })
    setFilledFor(calcKey)
    setError(null)
  }, [quotedRate, calcKey, filledFor, form])
  const ratesError = canQuote && !!(badDecimal(rates.af_per_kg) || badDecimal(rates.margin_per_kg))
  const calcHint = !rates.af_per_kg
    ? 'Type the AF per kg to work out the selling rate. Leave it empty to type your own rate above.'
    : !values.service
      ? 'Choose the service above to see the rate.'
      : !CALC_TERMS.includes(values.service)
        ? 'The calculator covers DTD, DTA and ATD only. Type the rate yourself for ATA.'
        : calc === null && !ratesError
          ? 'Fill in the chargeable kg or the sizes above to see the rate.'
          : null
  const unsaved = [
    values.shipper_id === UNSAVED_NAME && 'shipper',
    values.consignee_id === UNSAVED_NAME && 'consignee',
  ].filter(Boolean)

  const save = form.handleSubmit(async () => {
    setError(null)
    if (ratesError) return setError('Please fix the calculator boxes marked in red.')
    if (canQuote && rates.af_per_kg && !calc) {
      return setError('The rate calculator needs a service (DTD, DTA or ATD) and a weight. Fill them in, or clear the AF per kg.')
    }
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
      // the lane is part of the quote, but changing it leaves the rate alone
      quote: calc && (calcKey !== initialKey || values.destination_airport_id !== initial.destination_airport_id) ? { country, ...rates, margin_per_kg: rates.margin_per_kg || '0' } : undefined,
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
              {canQuote && (
                <section className="space-y-4 rounded-lg border border-border bg-surface p-4">
                  <div>
                    <h2 className="text-sm font-semibold tracking-wide text-text-muted uppercase">Rate calculator</h2>
                    <p className="text-xs text-text-muted">Uses the service and weight above. Change any box and the selling rate updates.</p>
                  </div>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <CountrySelect value={country} onChange={setCountry} />
                    {values.service !== 'DTA' && (
                      <Segmented legend="Delivery area" name="inquiry_zone" options={ZONES} value={rates.zone} onChange={(zone) => setRates({ ...rates, zone })} />
                    )}
                    <MoneyBox label="AF per kg (USD)" id="inquiry_af" value={rates.af_per_kg} onChange={(v) => setRates({ ...rates, af_per_kg: v })} />
                    <MoneyBox label="Margin per kg (USD)" id="inquiry_margin" value={rates.margin_per_kg} onChange={(v) => setRates({ ...rates, margin_per_kg: v })} />
                  </div>
                  {values.service !== 'DTA' && (
                    <SurchargeTicks value={rates.surcharges} onChange={(surcharges) => setRates({ ...rates, surcharges })} />
                  )}
                  {calcHint && <p role="status" className="text-sm text-text-muted">{calcHint}</p>}
                  {quoteQuery.error && calc && (
                    <p role="alert" className="text-sm text-destructive">
                      Could not calculate: {quoteQuery.error.message}{' '}
                      <button type="button" className="font-medium underline" onClick={() => quoteQuery.refetch()}>Try again</button>
                    </p>
                  )}
                </section>
              )}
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
                {quote && (
                  <div className={quoting ? 'opacity-60' : undefined}>
                    {quotedRate && Number(quotedRate) !== Number(values.selling_rate) && calcKey === filledFor && (
                      <p className="mb-2 text-text-muted">
                        The calculator gives {formatMoney(quotedRate)}/kg.{' '}
                        <button type="button" className="font-medium text-text underline" onClick={() => form.setValue('selling_rate', quotedRate, { shouldValidate: true })}>
                          Use it
                        </button>
                      </p>
                    )}
                    <details>
                      <summary className="cursor-pointer font-medium text-text">Charge breakdown</summary>
                      <dl className="mt-2 space-y-1 tabular-nums">
                        {[...quote.lines, { code: 'margin', label: 'Margin', amount: quote.totals.margin }].map((line) => (
                          <div key={line.code} className="flex justify-between gap-2">
                            <dt className="text-text-muted">{line.label}</dt>
                            <dd className="text-text">{formatMoney(line.amount)}</dd>
                          </div>
                        ))}
                      </dl>
                    </details>
                  </div>
                )}
                <p className="text-xs text-text-muted">
                  Only the date and shipper are required. The MAWB, HAWB number and AF are entered after the win.
                </p>
                {message && <p role="alert" className="text-destructive">{message}</p>}
                <Button type="button" onClick={() => void save()} loading={create.isPending || patch.isPending} disabled={calc !== null && quoting} className="w-full">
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
