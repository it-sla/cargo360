import { Autocomplete } from '@base-ui/react/autocomplete'
import { useMasterList } from '../api/useMasters'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { FormProvider, useForm, useWatch } from 'react-hook-form'
import { toast } from 'sonner'
import { api, ApiError } from '../api/client'
import { useInquiryList } from '../api/useInquiries'
import { useSaveQuote, type SavedQuote } from '../api/useQuotes'
import { SavedQuotes } from '../components/quotes/SavedQuotes'
import { Button } from '../components/ui/Button'
import { DimensionsEditor } from '../components/entry/DimensionsEditor'
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/Card'
import { Field } from '../components/ui/Field'
import { formatMoney } from '../lib/format'
import { emptyDimensionLine, lineIsComplete, type HawbFormValues } from '../lib/hawbSchema'
import { useDebouncedValue } from '../lib/useDebouncedValue'

interface Quote {
  lines: { code: string; label: string; amount: string; per_kg: string }[]
  totals: { amount: string; margin: string; total: string; per_kg: string }
  chargeable_kg: string
  actual_kg: string | null
  volumetric_kg: string | null
}

const DECIMAL = /^\d{1,6}(\.\d{0,2})?$/
const input =
  'h-10 w-full rounded-md border border-border px-3 text-sm tabular-nums disabled:cursor-not-allowed disabled:opacity-60'
const TERMS = [
  ['DTD', 'Door to door'],
  ['DTA', 'Door to airport'],
  ['ATD', 'Airport to door'],
]
const ZONES = [
  ['NORMAL', 'Normal'],
  ['B1', 'B1'],
  ['B2', 'B2'],
  ['B3', 'B3'],
]
const SURCHARGES = [
  ['residential', 'Residential', '$160'],
  ['lift_gate', 'Lift gate', '$150'],
  ['forwarding', 'Forwarding', '$0.10/kg'],
]

/** A radio group drawn as one row of buttons: every choice is visible, one click to change. */
function Segmented(props: {
  legend: string
  name: string
  options: string[][]
  value: string
  onChange: (v: string) => void
  disabled?: boolean
}) {
  return (
    <fieldset disabled={props.disabled} className="disabled:opacity-50">
      <legend className="mb-1 text-sm font-medium text-text">{props.legend}</legend>
      <div className="flex rounded-md border border-border p-0.5">
        {props.options.map(([code, label]) => (
          <label key={code} className="flex-1">
            <input
              type="radio"
              name={props.name}
              value={code}
              checked={props.value === code}
              onChange={() => props.onChange(code)}
              className="peer sr-only"
            />
            <span className="flex h-9 cursor-pointer items-center justify-center rounded px-2 text-sm text-text-muted transition-colors duration-150 hover:text-text peer-checked:bg-primary peer-checked:font-medium peer-checked:text-primary-foreground peer-focus-visible:outline-2 peer-focus-visible:outline-accent">
              {label}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}

function CustomerSearch({ value, onChange }: { value: string; onChange: (name: string) => void }) {
  const q = useDebouncedValue(value.trim(), 200)
  const lookup = useMasterList('customers', { q, active: 'true', page_size: 12 })
  const busy = lookup.isFetching || q !== value.trim()
  const names = busy ? [] : (lookup.data?.items ?? []).flatMap((row) => 'name' in row ? [row.name] : [])

  return (
    <Field label="Customer" htmlFor="calc_customer">
      <Autocomplete.Root value={value} onValueChange={onChange} items={names} mode="none">
        <Autocomplete.Input
          id="calc_customer"
          className={input}
          maxLength={300}
          placeholder="Search customers or type a new name"
        />
        <Autocomplete.Portal>
          <Autocomplete.Positioner sideOffset={4} className="z-50 w-[var(--anchor-width)]">
            <Autocomplete.Popup className="max-h-[min(16rem,var(--available-height))] overflow-y-auto rounded-md border border-border bg-surface p-1 text-sm text-text shadow-lg">
              {!names.length && (
                <Autocomplete.Status className="block p-3 text-text-muted">
                  {busy ? 'Searching…' : lookup.error ? 'Search unavailable. You can still enter a name.'
                    : 'No matching customers. You can save with the name you type.'}
                </Autocomplete.Status>
              )}
              <Autocomplete.List>
                {(name: string) => (
                  <Autocomplete.Item key={name} value={name} className="cursor-pointer rounded px-3 py-2.5 data-highlighted:bg-surface-muted">
                    {name}
                  </Autocomplete.Item>
                )}
              </Autocomplete.List>
            </Autocomplete.Popup>
          </Autocomplete.Positioner>
        </Autocomplete.Portal>
      </Autocomplete.Root>
    </Field>
  )
}

/** Rate calculator (Q66, Q67). US only for now. All math is done by POST /calc/us. */
export function Calculator() {
  const [country, setCountry] = useState('US')
  const [target, setTarget] = useState('') // inquiry id, or '' for a new inquiry
  const [customer, setCustomer] = useState('')
  const newInquiries = useInquiryList({ status: 'INQUIRY', page_size: 100 })
  const pipelineInquiries = useInquiryList({ status: 'PIPELINE', page_size: 100 })
  const openInquiries = [...(newInquiries.data?.items ?? []), ...(pipelineInquiries.data?.items ?? [])]
  const save = useSaveQuote()
  const [kg, setKg] = useState('')
  const [term, setTerm] = useState('DTD')
  const [zone, setZone] = useState('NORMAL')
  const [af, setAf] = useState('')
  const [margin, setMargin] = useState('')
  const [surcharges, setSurcharges] = useState<string[]>([])

  // Only the dimension lines of this form are used; it lets the Entry screen's editor be reused.
  const form = useForm<HawbFormValues>({ defaultValues: { dimensions: [{ ...emptyDimensionLine }] } })
  const dims = useWatch({ control: form.control, name: 'dimensions' })
  // Once any box of a line is filled, the weight comes from the lines, not the typed kg.
  const fromDims = dims.some((l) => l.length_cm || l.breadth_cm || l.height_cm || l.actual_kg)
  const toDoor = term !== 'DTA'

  const bad = (v: string) => (v !== '' && !DECIMAL.test(v) ? 'Numbers only, 2 decimals at most' : undefined)
  const inputError = bad(af) || bad(margin) || (fromDims ? undefined : bad(kg))
  const valid =
    !inputError && (fromDims ? dims.every(lineIsComplete) : DECIMAL.test(kg) && Number(kg) > 0)
  const body = valid
    ? {
        term,
        zone,
        ...(fromDims
          ? { dimensions: dims.map((l) => ({ ...l, pieces: Number(l.pieces) })) }
          : { chargeable_kg: kg }),
        af_per_kg: af || '0',
        margin_per_kg: margin || '0',
        surcharges,
      }
    : null
  const debounced = useDebouncedValue(body, 300)
  const quote = useQuery({
    queryKey: ['us-quote', debounced],
    queryFn: () => api.post<Quote>('/calc/us', debounced),
    enabled: debounced !== null,
    placeholderData: (previous) => previous,
  })
  const data = body && !quote.error ? quote.data : undefined
  const stale = quote.isFetching || JSON.stringify(body) !== JSON.stringify(debounced)

  async function saveQuote() {
    if (!body) return
    try {
      const saved = await save.mutateAsync({
        country,
        quote: body,
        ...(target ? { inquiry_id: Number(target) } : { customer_name: customer.trim() }),
      })
      // Keep saving onto the same inquiry: a second click must not create a second one.
      setTarget(String(saved.inquiry_id))
      setCustomer('')
      toast.success(`Saved. Offered rate on the inquiry is now ${formatMoney(saved.per_kg)}/kg`)
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : 'Could not save the quote')
    }
  }

  function copy({ inputs }: SavedQuote) {
    setTarget('')
    setCustomer('')
    setTerm(inputs.term)
    setZone(inputs.zone)
    setAf(inputs.af_per_kg)
    setMargin(inputs.margin_per_kg)
    setSurcharges(inputs.surcharges)
    setKg(inputs.chargeable_kg ?? '')
    form.reset({
      dimensions: inputs.dimensions.length
        ? inputs.dimensions.map((l) => ({ ...l, pieces: String(l.pieces) }))
        : [{ ...emptyDimensionLine }],
    })
    window.scrollTo({ top: 0, behavior: 'smooth' })
    toast.success('Copied. Amounts are recalculated at current rates.')
  }

  const money = (label: string, id: string, value: string, set: (v: string) => void) => (
    <Field label={label} htmlFor={id} error={bad(value)}>
      <input
        id={id}
        inputMode="decimal"
        placeholder="0.00"
        autoComplete="off"
        className={input}
        value={value}
        onChange={(e) => set(e.target.value)}
      />
    </Field>
  )

  return (
    <div className="mx-auto max-w-6xl p-4 sm:p-6">
      <h1 className="text-xl font-semibold text-text">Calculator</h1>
      <p className="mb-4 text-sm text-text-muted">Enter the weight and rates to calculate a quote in USD.</p>

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_26rem] lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <div className="min-w-0 space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Service</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-2">
              <Field label="Destination country" htmlFor="calc_country">
                <select
                  id="calc_country"
                  className={input}
                  value={country}
                  onChange={(e) => setCountry(e.target.value)}
                >
                  <option value="US">USA</option>
                </select>
              </Field>

              <Segmented legend="Service term" name="us_term" options={TERMS.map(([c]) => [c, c])} value={term} onChange={setTerm} />
              {toDoor && <Segmented legend="Delivery area" name="us_zone" options={ZONES} value={zone} onChange={setZone} />}
              <p className="self-center text-sm text-text-muted">
                {TERMS.find(([c]) => c === term)?.[1]}
                {!toDoor && ' — no destination fees, delivery or surcharges.'}
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Weight and rates</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-3">
                <Field label="Chargeable kg" htmlFor="us_kg" error={fromDims ? undefined : bad(kg)}>
                  <input
                    id="us_kg"
                    inputMode="decimal"
                    autoComplete="off"
                    className={input}
                    value={fromDims ? (data?.chargeable_kg ?? '') : kg}
                    disabled={fromDims}
                    placeholder={fromDims ? 'From dimensions' : undefined}
                    onChange={(e) => setKg(e.target.value)}
                  />
                </Field>
                {money('AF per kg (USD)', 'us_af', af, setAf)}
                {money('Margin per kg (USD)', 'us_margin', margin, setMargin)}
              </div>
              <details open={fromDims || undefined} className="border-t border-border pt-3">
                <summary className="cursor-pointer text-sm font-medium text-text">
                  {fromDims ? 'Using dimensions for weight' : 'Calculate weight from dimensions'}
                </summary>
                <div className="mt-3">
                <FormProvider {...form}>
                  <DimensionsEditor required={false} weights={fromDims && data?.actual_kg ? data : null} />
                </FormProvider>
                <p className="mt-2 text-xs text-text-muted">
                  Clear all dimension lines to use the typed weight again.
                </p>
                </div>
              </details>
            </CardContent>
          </Card>

          {toDoor && <Card>
            <CardHeader>
              <CardTitle>Optional surcharges</CardTitle>
            </CardHeader>
            <CardContent>
              <fieldset disabled={!toDoor} className="grid gap-2 disabled:opacity-50 sm:grid-cols-3">
                <legend className="sr-only">Surcharges</legend>
                {SURCHARGES.map(([code, label, price]) => (
                  <label
                    key={code}
                    className="flex cursor-pointer items-start gap-2 rounded-md border border-border p-3 text-sm text-text transition-colors duration-150 has-checked:border-accent"
                  >
                    <input
                      type="checkbox"
                      className="mt-0.5 size-4 accent-accent"
                      checked={toDoor && surcharges.includes(code)}
                      onChange={(e) =>
                        setSurcharges(e.target.checked ? [...surcharges, code] : surcharges.filter((c) => c !== code))
                      }
                    />
                    <span>
                      {label}
                      <span className="block text-xs text-text-muted">{price}</span>
                    </span>
                  </label>
                ))}
              </fieldset>
            </CardContent>
          </Card>}
        </div>

        <Card className="min-w-0 lg:sticky lg:top-4" aria-live="polite" aria-busy={stale}>
          <CardHeader>
            <CardTitle>{stale && body ? 'Updating quote…' : 'Live quote · USD'}</CardTitle>
          </CardHeader>
          <CardContent>
            {quote.error && body ? (
              <div role="alert" className="text-sm text-destructive">
                <p>Could not calculate: {quote.error.message}</p>
                <button type="button" className="mt-2 font-medium underline" onClick={() => quote.refetch()}>
                  Try again
                </button>
              </div>
            ) : !data ? (
              <p className="py-6 text-center text-sm text-text-muted">
                {quote.isFetching
                  ? 'Calculating…'
                  : inputError
                    ? 'Fix the box marked in red to see the quote.'
                    : fromDims
                      ? 'Fill every box on each dimension line, or empty them to use the chargeable kg.'
                      : 'Enter the chargeable kg, or complete the dimension lines, to see the quote.'}
              </p>
            ) : (
              <div className={stale ? 'opacity-60 transition-opacity' : 'transition-opacity'}>
                <div className="flex flex-wrap items-end justify-between gap-3 rounded-lg bg-primary p-4 text-primary-foreground tabular-nums">
                  <div>
                    <p className="text-sm">Total for {data.chargeable_kg} kg</p>
                    <p className="text-3xl font-semibold">{formatMoney(data.totals.total)}</p>
                  </div>
                  <div>
                    <p className="text-sm">Selling rate / kg</p>
                    <p className="text-2xl font-semibold">{formatMoney(data.totals.per_kg)}</p>
                  </div>
                </div>
                <details className="mt-3">
                  <summary className="cursor-pointer py-2 text-sm font-medium text-text">Charge breakdown</summary>
                <table className="mt-4 w-full text-sm tabular-nums text-text">
                  <thead>
                    <tr className="border-b border-border text-xs text-text-muted">
                      <th scope="col" className="py-1.5 text-left font-medium">Charge</th>
                      <th scope="col" className="py-1.5 text-right font-medium">Amount</th>
                      <th scope="col" className="py-1.5 pl-4 text-right font-medium">Per kg</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {data.lines.map((line) => (
                      <tr key={line.code}>
                        <th scope="row" className="py-1.5 text-left font-normal">{line.label}</th>
                        <td className="py-1.5 text-right">{formatMoney(line.amount)}</td>
                        <td className="py-1.5 pl-4 text-right text-text-muted">{formatMoney(line.per_kg)}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot className="border-t-2 border-border">
                    {[
                      ['Charges', data.totals.amount],
                      ['Margin', data.totals.margin],
                    ].map(([label, value]) => (
                      <tr key={label} className="text-text-muted">
                        <th scope="row" className="pt-1.5 text-left font-normal">{label}</th>
                        <td className="pt-1.5 text-right">{formatMoney(value)}</td>
                        <td />
                      </tr>
                    ))}
                    <tr className="font-semibold">
                      <th scope="row" className="pt-1.5 text-left">Total</th>
                      <td className="pt-1.5 text-right">{formatMoney(data.totals.total)}</td>
                      <td className="pt-1.5 pl-4 text-right">{formatMoney(data.totals.per_kg)}</td>
                    </tr>
                  </tfoot>
                </table>
                <p className="mt-2 text-xs text-text-muted">Per kg figures are rounded up to the next $0.05.</p>
                </details>

                <div className="mt-4 space-y-3 border-t border-border pt-3">
                  <Field label="Save to inquiry" htmlFor="calc_target">
                    <select
                      id="calc_target"
                      className={input}
                      value={target}
                      onChange={(e) => setTarget(e.target.value)}
                    >
                      <option value="">New inquiry</option>
                      {openInquiries.map((i) => (
                        <option key={i.id} value={i.id}>
                          {i.customer?.name ?? i.shipper_text ?? 'No customer'} · {i.inquiry_date}
                          {i.destination_airport ? ` · ${i.destination_airport.code}` : ''}
                        </option>
                      ))}
                    </select>
                  </Field>
                  {!target && <CustomerSearch value={customer} onChange={setCustomer} />}
                  <p className="text-xs text-text-muted">Saving records this quote as shared and updates the inquiry’s offered rate.</p>
                  <Button
                    onClick={saveQuote}
                    loading={save.isPending}
                    disabled={stale || (!target && !customer.trim())}
                    className="w-full"
                  >
                    Save quote
                  </Button>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <Card className="mt-4">
        <CardHeader>
          <CardTitle>Saved quotes</CardTitle>
        </CardHeader>
        <CardContent>
          <SavedQuotes onCopy={copy} />
        </CardContent>
      </Card>
    </div>
  )
}
