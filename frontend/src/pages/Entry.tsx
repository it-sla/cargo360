import { zodResolver } from '@hookform/resolvers/zod'
import { MotionConfig } from 'framer-motion'
import { useEffect, useRef, useState } from 'react'
import { FormProvider, useForm } from 'react-hook-form'
import { useLocation, useSearchParams } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { ApiError } from '../api/client'
import type { HawbIn, PreviewIn, Warning } from '../api/types'
import { usePreview, useCreateHawb } from '../api/useHawbs'
import { useInquiry } from '../api/useInquiries'
import { ChargesPanel } from '../components/entry/ChargesPanel'
import { EntryLabelsContext } from '../components/entry/EntryLabelsContext'
import { EntryStepper, type EntryStep, type EntryStepKey } from '../components/entry/EntryStepper'
import { MawbPanel } from '../components/entry/MawbPanel'
import { ShipmentPanel } from '../components/entry/ShipmentPanel'
import { PreviewError } from '../components/entry/PreviewError'
import { SummaryPanel } from '../components/entry/SummaryPanel'
import {
  emptyHawbForm,
  hawbFormSchema,
  lineIsComplete,
  NEW_HAWB_NO,
  type HawbFormValues,
} from '../lib/hawbSchema'
import { formatKg } from '../lib/format'
import { useMawbDetail } from '../api/useMawbDetail'
import { clearEntryDraft, readEntryDraft, useSaveEntryDraft } from '../lib/useEntryDraft'
import type { DuplicatePrefill } from './Shipments'

const SECTION_FOCUS_ID: Record<Exclude<EntryStepKey, 'save'>, string> = {
  mawb: 'mawb_no',
  shipment: 'hawb_no',
  charges: 'af',
}

function money(value: string): string {
  return value === '' ? '0.00' : value
}

function dimensionsOf(values: HawbFormValues) {
  return values.dimensions.map((l) => ({
    pieces: Number(l.pieces),
    length_cm: l.length_cm,
    breadth_cm: l.breadth_cm,
    height_cm: l.height_cm,
    actual_kg: l.actual_kg,
  }))
}

/** The backend computes weight and every charge (CLAUDE.md R4); `af` is typed (Q65): the preview only runs
 * once the lines and selling rate are complete. */
function buildPreviewInput(mawbNo: string | null, values: HawbFormValues): PreviewIn | null {
  const hawbNo = values.hawb_no.trim().toUpperCase()
  if (!mawbNo || !NEW_HAWB_NO.test(hawbNo) || !values.service) return null
  const base = {
    mawb_no: mawbNo,
    hawb_no: hawbNo,
    service: values.service,
    af: money(values.af),
    mawb_fee_overridden: values.mawb_fee_overridden,
    mawb_fee: values.mawb_fee_overridden ? values.mawb_fee || null : null,
  }
  if (!values.dimensions.every(lineIsComplete) || !(Number(values.selling_rate) > 0)) return null
  return { ...base, dimensions: dimensionsOf(values), selling_rate: values.selling_rate }
}

function buildHawbIn(mawbNo: string, values: HawbFormValues): HawbIn {
  return {
    hawb_no: values.hawb_no.trim().toUpperCase(),
    mawb_no: mawbNo,
    booking_date: values.booking_date,
    direction: values.direction,
    freight_term: values.freight_term,
    incoterm: values.freight_term === 'PP' ? values.incoterm : null,
    service: values.service,
    won_type: values.won_type,
    shipper_id: values.shipper_id!,
    consignee_id: values.consignee_id!,
    consignee_postal: values.consignee_postal,
    destination_airport_id: values.destination_airport_id!,
    product_id: values.product_id,
    ae_id: values.ae_id,
    dimensions: dimensionsOf(values),
    selling_rate: values.selling_rate,
    af: money(values.af),
    mawb_fee_overridden: values.mawb_fee_overridden,
    mawb_fee: values.mawb_fee_overridden ? values.mawb_fee || null : null,
    inquiry_id: values.inquiry_id,
    remarks: values.remarks || null,
    delivered_on: values.delivered_on || null,
  }
}

/** Copied to the next HAWB by "+ Add another HAWB"; the labels of the pickers stay as they are. */
const KEPT_FOR_NEXT_HAWB = [
  'direction',
  'freight_term',
  'incoterm',
  'service',
  'won_type',
  'shipper_id',
  'consignee_id',
  'consignee_postal',
  'destination_airport_id',
  'product_id',
  'ae_id',
  'booking_date',
] as const satisfies readonly (keyof HawbFormValues)[]

/** A draft saved by an older version of the form has other fields (customer, typed af/kg) and
 * no dimension lines; merge it over the empty form so the new form never sees a missing key. */
function draftValues(saved: Partial<HawbFormValues>): HawbFormValues {
  const lines = Array.isArray(saved.dimensions) && saved.dimensions.length > 0
  return { ...emptyHawbForm, ...saved, dimensions: lines ? saved.dimensions! : emptyHawbForm.dimensions, manual: false }
}

const CHARGE_KEYS = ['selling_rate', 'af', 'mawb_fee'] as const

export function Entry() {
  const [searchParams, setSearchParams] = useSearchParams()
  const location = useLocation()
  const duplicatePrefill = (location.state as { duplicate?: DuplicatePrefill } | null)?.duplicate ?? null
  const [confirmedMawbNo, setConfirmedMawbNo] = useState<string | null>(searchParams.get('mawb'))
  const [mawbPanelKey, setMawbPanelKey] = useState(0)
  const [duplicateHawbNo, setDuplicateHawbNo] = useState<string | null>(null)
  const [savedWarnings, setSavedWarnings] = useState<Warning[]>([])
  const [labels, setLabelsState] = useState<Record<string, string | null>>({})
  const [justSavedHawbNo, setJustSavedHawbNo] = useState<string | null>(null)
  const [draftReady, setDraftReady] = useState(false)
  const [showRestoredBanner, setShowRestoredBanner] = useState(false)
  const [activeStep, setActiveStep] = useState<EntryStepKey>('mawb')

  const mawbSectionRef = useRef<HTMLElement>(null)
  const shipmentSectionRef = useRef<HTMLElement>(null)
  const chargesSectionRef = useRef<HTMLElement>(null)

  const setLabel = (name: string, label: string | null) =>
    setLabelsState((prev) => ({ ...prev, [name]: label }))

  const form = useForm<HawbFormValues>({
    resolver: zodResolver(hawbFormSchema),
    defaultValues: emptyHawbForm,
  })

  const values = form.watch()
  const preview = usePreview(buildPreviewInput(confirmedMawbNo, values))

  // Booking date is the MAWB flight date whenever the MAWB has one.
  const flightDate = useMawbDetail(confirmedMawbNo).data?.flight_date ?? null
  useEffect(() => {
    if (flightDate && values.booking_date !== flightDate) form.setValue('booking_date', flightDate)
  }, [flightDate, values.booking_date, form])
  const createHawb = useCreateHawb()
  const queryClient = useQueryClient()

  // A win on /inquiries opens /entry?inquiry=<id> (Q71): everything the inquiry knows is filled
  // in once; the MAWB, HAWB number and AF are left. The rate may have changed, so it stays editable.
  const inquiryIdParam = searchParams.get('inquiry')
  const inquiry = useInquiry(inquiryIdParam ? Number(inquiryIdParam) : values.inquiry_id)
  const prefilledInquiry = useRef<number | null>(null)
  useEffect(() => {
    const q = inquiry.data
    // wait for the fresh copy: a cached one may miss the last edits
    if (!inquiryIdParam || !q || inquiry.isFetching || q.hawb_no || prefilledInquiry.current === q.id) return
    prefilledInquiry.current = q.id
    const pick = (name: 'shipper_id' | 'consignee_id' | 'destination_airport_id' | 'product_id' | 'ae_id', id?: number, label?: string) => {
      if (id === undefined) return
      form.setValue(name, id)
      setLabel(name, label ?? null)
    }
    form.setValue('inquiry_id', q.id)
    form.setValue('direction', q.direction)
    form.setValue('won_type', q.won_type)
    pick('shipper_id', q.shipper_party?.id, q.shipper_party?.name)
    pick('consignee_id', q.consignee_party?.id, q.consignee_party?.name)
    pick('destination_airport_id', q.destination_airport?.id, q.destination_airport?.code)
    pick('product_id', q.product?.id, q.product?.name)
    pick('ae_id', q.ae?.id, q.ae?.initials)
    if (q.service) form.setValue('service', q.service)
    if (q.freight_term) form.setValue('freight_term', q.freight_term)
    if (q.incoterm) form.setValue('incoterm', q.incoterm)
    if (q.offered_rate) form.setValue('selling_rate', q.offered_rate)
    if (q.remarks) form.setValue('remarks', q.remarks)
    if (q.dimensions) {
      form.setValue('dimensions', q.dimensions.map((l) => ({ ...l, pieces: String(l.pieces) })))
    } else if (q.pieces) {
      form.setValue('dimensions', [{ ...emptyHawbForm.dimensions[0], pieces: String(q.pieces) }])
    }
    // Runs once per inquiry, not on every form-value change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inquiry.data, inquiry.isFetching, inquiryIdParam])
  const linked = values.inquiry_id !== null || inquiryIdParam ? inquiry.data : undefined
  // the inquiry's postal code belongs to its own consignee, not to another one picked instead
  const inquiryPostal =
    linked && (!linked.consignee_party || values.consignee_id === null || values.consignee_id === linked.consignee_party.id)
      ? linked.consignee_postal
      : null
  const unmatched = linked
    ? [
        values.shipper_id === null && linked.shipper_text && `Shipper: “${linked.shipper_text}”`,
        values.consignee_id === null && linked.consignee_text && `Consignee: “${linked.consignee_text}”`,
      ].filter(Boolean)
    : []

  const stillNeeded = [
    !confirmedMawbNo && 'MAWB',
    values.hawb_no === '' && 'HAWB no.',
    values.shipper_id === null && 'shipper',
    values.consignee_id === null && 'consignee',
    values.consignee_postal === '' && 'postal code',
    values.destination_airport_id === null && 'destination',
    values.service === null && 'service',
    values.freight_term === 'PP' && values.incoterm === null && 'DDP/DDU',
    values.selling_rate === '' && 'selling rate',
    !values.dimensions.every(lineIsComplete) &&
      `box sizes${linked?.chargeable_kg && !linked.dimensions ? ` (quoted ${formatKg(linked.chargeable_kg)})` : ''}`,
    values.af === '' && 'AF',
  ].filter(Boolean)

  // "Duplicate" on /shipments (05-frontend.md §4) pre-fills only these fields, once on mount.
  useEffect(() => {
    if (!duplicatePrefill) return
    form.setValue('service', duplicatePrefill.service)
    form.setValue('freight_term', duplicatePrefill.freight_term)
    if (duplicatePrefill.shipper_id !== null) {
      form.setValue('shipper_id', duplicatePrefill.shipper_id)
      setLabel('shipper_id', duplicatePrefill.shipper_label)
    }
    if (duplicatePrefill.consignee_id !== null) {
      form.setValue('consignee_id', duplicatePrefill.consignee_id)
      setLabel('consignee_id', duplicatePrefill.consignee_label)
    }
    if (duplicatePrefill.destination_airport_id !== null) {
      form.setValue('destination_airport_id', duplicatePrefill.destination_airport_id)
      setLabel('destination_airport_id', duplicatePrefill.destination_label)
    }
    if (duplicatePrefill.product_id !== null) {
      form.setValue('product_id', duplicatePrefill.product_id)
      setLabel('product_id', duplicatePrefill.product_label)
    }
    if (duplicatePrefill.ae_id !== null) {
      form.setValue('ae_id', duplicatePrefill.ae_id)
      setLabel('ae_id', duplicatePrefill.ae_label)
    }
    // Runs once on mount from router state, not on every form-value change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Restore a saved draft once on mount, unless ?mawb=, another ?inquiry= or a Duplicate says
  // otherwise (those all win over a stale draft).
  useEffect(() => {
    if (!searchParams.get('mawb') && !duplicatePrefill) {
      const draft = readEntryDraft()
      // a win being entered continues from its own draft; any other draft gives way to it
      if (draft && (!inquiryIdParam || draft.values.inquiry_id === Number(inquiryIdParam))) {
        if (inquiryIdParam) prefilledInquiry.current = Number(inquiryIdParam)
        form.reset(draftValues(draft.values))
        setLabelsState(draft.labels)
        setConfirmedMawbNo(draft.mawbNo)
        setShowRestoredBanner(draft.values.hawb_no !== '')
      }
    }
    setDraftReady(true)
    // Intentionally runs once: this is a one-time restore-on-mount, not a sync effect.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useSaveEntryDraft({ mawbNo: confirmedMawbNo, values, labels }, draftReady)

  // Active step: whichever section currently has focus wins; otherwise the section
  // closest to the top of the viewport as the user scrolls.
  useEffect(() => {
    const sections: [EntryStepKey, HTMLElement | null][] = [
      ['mawb', mawbSectionRef.current],
      ['shipment', shipmentSectionRef.current],
      ['charges', chargesSectionRef.current],
    ]
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries.filter((e) => e.isIntersecting)
        if (visible.length === 0) return
        const topMost = visible.reduce((a, b) =>
          a.boundingClientRect.top < b.boundingClientRect.top ? a : b,
        )
        const match = sections.find(([, el]) => el === topMost.target)
        if (match) setActiveStep(match[0])
      },
      { rootMargin: '-96px 0px -55% 0px', threshold: 0 },
    )
    for (const [, el] of sections) if (el) observer.observe(el)
    return () => observer.disconnect()
  }, [mawbPanelKey])

  useEffect(() => {
    function onFocusIn(e: FocusEvent) {
      const target = e.target as Node
      if (mawbSectionRef.current?.contains(target)) setActiveStep('mawb')
      else if (shipmentSectionRef.current?.contains(target)) setActiveStep('shipment')
      else if (chargesSectionRef.current?.contains(target)) setActiveStep('charges')
    }
    window.addEventListener('focusin', onFocusIn)
    return () => window.removeEventListener('focusin', onFocusIn)
  }, [])

  /** `keepDetails`: the "+ Add another HAWB" button — save, then start the next HAWB on the same
   * MAWB with the shipment details of this one (console pieces usually share them). */
  async function save(andNewMawb: boolean, keepDetails = false) {
    if (!confirmedMawbNo) return
    const valid = await form.trigger()
    if (!valid) return

    setDuplicateHawbNo(null)
    try {
      const savedHawbNo = form.getValues('hawb_no').trim().toUpperCase()
      const result = await createHawb.mutateAsync(buildHawbIn(confirmedMawbNo, form.getValues()))
      toast.success('HAWB saved')
      // the code was saved with the HAWB; the next HAWB on this consignee must find it
      void queryClient.invalidateQueries({ queryKey: ['masters', 'parties'] })
      setSavedWarnings(result.warnings)
      clearEntryDraft()
      if (inquiryIdParam) setSearchParams({}, { replace: true }) // one inquiry makes one HAWB
      setJustSavedHawbNo(savedHawbNo)
      window.setTimeout(() => setJustSavedHawbNo(null), 2000)

      const kept = form.getValues()
      form.reset(emptyHawbForm)
      if (keepDetails) {
        for (const key of KEPT_FOR_NEXT_HAWB) form.setValue(key, kept[key] as never)
      } else {
        setLabelsState({})
      }
      if (andNewMawb) {
        setConfirmedMawbNo(null)
        setMawbPanelKey((k) => k + 1)
        window.setTimeout(() => document.getElementById('mawb_no')?.focus(), 50)
      } else {
        // RHF's setFocus needs the DOM to finish reconciling after reset() first, or it
        // silently no-ops and the browser leaves focus wherever it happened to be.
        window.setTimeout(() => document.getElementById('hawb_no')?.focus(), 50)
      }
    } catch (error) {
      if (error instanceof ApiError && error.code === 'HAWB_DUPLICATE') {
        setDuplicateHawbNo(form.getValues('hawb_no').trim().toUpperCase())
      } else {
        toast.error(error instanceof ApiError ? error.message : 'Something went wrong')
      }
    }
  }

  // Kept fresh via a ref so the window listener is only attached once (values change on
  // every keystroke, which would otherwise thrash add/removeEventListener).
  const saveRef = useRef(save)
  saveRef.current = save
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (!(e.ctrlKey || e.metaKey) || e.key !== 'Enter') return
      // No conflict with cmdk's own Enter handling inside a combobox: it only binds plain
      // Enter, never a modified one.
      e.preventDefault()
      saveRef.current(e.shiftKey)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  function goToStep(key: EntryStepKey) {
    if (key === 'save') return
    const ref = { mawb: mawbSectionRef, shipment: shipmentSectionRef, charges: chargesSectionRef }[key]
    ref.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    window.setTimeout(() => document.getElementById(SECTION_FOCUS_ID[key])?.focus(), 350)
  }

  function discardDraft() {
    clearEntryDraft()
    if (inquiryIdParam) setSearchParams({}, { replace: true })
    form.reset(emptyHawbForm)
    setLabelsState({})
    setConfirmedMawbNo(null)
    setMawbPanelKey((k) => k + 1)
    setShowRestoredBanner(false)
  }

  const disabled = !confirmedMawbNo
  const hawbNoValid = NEW_HAWB_NO.test(values.hawb_no.trim().toUpperCase())
  const shipmentDone =
    hawbNoValid &&
    values.shipper_id !== null &&
    values.consignee_id !== null &&
    values.destination_airport_id !== null &&
    values.service !== null &&
    values.booking_date !== '' &&
    values.dimensions.every(lineIsComplete)
  const chargesDone =
    !disabled &&
    CHARGE_KEYS.every((key) => !form.formState.errors[key]) &&
    preview.data !== undefined

  const steps: EntryStep[] = [
    { key: 'mawb', label: 'MAWB', done: !!confirmedMawbNo },
    { key: 'shipment', label: 'Shipment', done: shipmentDone },
    { key: 'charges', label: 'Charges', done: chargesDone },
    { key: 'save', label: 'Save', done: false },
  ]

  return (
    <MotionConfig reducedMotion="user">
      <FormProvider {...form}>
        <EntryLabelsContext.Provider value={{ labels, setLabel }}>
          <div className="p-6">
            <h1 className="mb-1 text-xl font-semibold text-text">Entry</h1>

            <EntryStepper
              steps={steps}
              active={activeStep}
              onStepClick={goToStep}
              onSave={() => save(false)}
              saveDisabled={disabled || createHawb.isPending}
            />

            {linked && (
              <div role="status" className="mb-4 rounded-md bg-green-50 px-3 py-2 text-sm text-green-800">
                {linked.hawb_no ? (
                  <>Inquiry #{linked.id} is already entered as HAWB {linked.hawb_no}.</>
                ) : (
                  <>
                    <p>
                      Filled in from inquiry #{linked.id}. Change the rate if it is different now.
                      {stillNeeded.length > 0 && <> Still needed: <strong>{stillNeeded.join(', ')}</strong>.</>}
                    </p>
                    {unmatched.length > 0 && (
                      <p className="mt-1">
                        Not saved yet under this exact name, so pick or add it below. {unmatched.join(' · ')}
                      </p>
                    )}
                  </>
                )}
              </div>
            )}

            {showRestoredBanner && (
              <div className="mb-4 flex items-center justify-between rounded-md bg-blue-50 px-3 py-2 text-sm text-blue-800">
                <span>Draft restored from your last session.</span>
                <button type="button" onClick={discardDraft} className="font-medium underline">
                  Discard
                </button>
              </div>
            )}

            {savedWarnings.length > 0 && (
              <ul className="mb-4 space-y-1 rounded-md bg-yellow-50 p-3 text-sm text-yellow-800">
                {savedWarnings.map((w, i) => (
                  <li key={i}>{w.message}</li>
                ))}
              </ul>
            )}

            <div className="grid grid-cols-3 gap-4">
              <div className="col-span-2 space-y-4">
                <MawbPanel
                  key={mawbPanelKey}
                  ref={mawbSectionRef}
                  confirmedMawbNo={confirmedMawbNo}
                  onConfirmed={(no) => {
                    setConfirmedMawbNo(no)
                    window.setTimeout(() => document.getElementById('booking_date')?.focus(), 50)
                  }}
                  onCleared={() => setConfirmedMawbNo(null)}
                  active={activeStep === 'mawb'}
                  justSavedHawbNo={justSavedHawbNo}
                  quotedAirline={linked && !linked.hawb_no ? linked.airline : null}
                />
                <fieldset disabled={disabled} className="space-y-4 disabled:opacity-50">
                  <ShipmentPanel
                    bookingDateLocked={flightDate !== null}
                    inquiryPostal={inquiryPostal}
                    ref={shipmentSectionRef}
                    weights={preview.data?.hawb ?? null}
                    duplicateHawbNo={duplicateHawbNo}
                    active={activeStep === 'shipment'}
                    onAddAnother={() => save(false, true)}
                    addAnotherDisabled={createHawb.isPending}
                  />
                  <ChargesPanel
                    ref={chargesSectionRef}
                    previewMawbFee={preview.data?.hawb.mawb_fee ?? null}
                    previewCharges={preview.data?.hawb ?? null}
                    active={activeStep === 'charges'}
                  />
                </fieldset>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={disabled || createHawb.isPending}
                    onClick={() => save(false)}
                    className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50"
                  >
                    Save
                  </button>
                  <button
                    type="button"
                    disabled={disabled || createHawb.isPending}
                    onClick={() => save(true)}
                    className="rounded-md border border-border px-4 py-2 text-sm font-medium text-text disabled:opacity-50"
                  >
                    Save &amp; new MAWB
                  </button>
                  <span className="text-xs text-text-muted">Ctrl+Enter to save</span>
                </div>
              </div>

              <div className="sticky top-20 self-start">
                <PreviewError error={preview.error} />
                <SummaryPanel
                  preview={preview.data}
                  loading={preview.isFetching}
                  sellingRate={values.selling_rate}
                />
              </div>
            </div>
          </div>
        </EntryLabelsContext.Provider>
      </FormProvider>
    </MotionConfig>
  )
}
