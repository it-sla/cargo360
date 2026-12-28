import { zodResolver } from '@hookform/resolvers/zod'
import { useEffect, useState } from 'react'
import { FormProvider, useForm } from 'react-hook-form'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { toast } from 'sonner'
import { ApiError } from '../api/client'
import type { HawbOut, HawbPatch, PreviewIn } from '../api/types'
import { useDeleteHawb, useHawb, usePatchHawb, usePreview } from '../api/useHawbs'
import { useLookupMawb } from '../api/useMawbs'
import { useAuth } from '../auth/useAuth'
import { canWrite } from '../lib/permissions'
import { Badge } from '../components/ui/Badge'
import { Button } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { ChargesPanel } from '../components/entry/ChargesPanel'
import { EntryLabelsContext } from '../components/entry/EntryLabelsContext'
import { ShipmentPanel } from '../components/entry/ShipmentPanel'
import { PreviewError } from '../components/entry/PreviewError'
import { SummaryPanel } from '../components/entry/SummaryPanel'
import {
  emptyDimensionLine,
  emptyHawbForm,
  hawbEditSchema,
  lineIsComplete,
  type HawbFormValues,
} from '../lib/hawbSchema'
import { formatMoney } from '../lib/format'

function money(value: string): string {
  return value === '' ? '0.00' : value
}

function hawbToForm(h: HawbOut): HawbFormValues {
  const manual = h.dimensions.length === 0 // an old row: weight, pieces and af are typed
  return {
    hawb_no: h.hawb_no,
    booking_date: h.booking_date,
    direction: h.direction,
    freight_term: h.freight_term,
    incoterm: h.incoterm,
    service: h.service,
    won_type: h.won_type,
    shipper_id: h.shipper?.id ?? null,
    consignee_id: h.consignee?.id ?? null,
    consignee_postal: '', // filled in from the consignee once it loads
    destination_airport_id: h.destination_airport.id,
    product_id: h.product?.id ?? null,
    ae_id: h.ae?.id ?? null,
    manual,
    dimensions: manual
      ? [{ ...emptyDimensionLine }]
      : h.dimensions.map((d) => ({
          pieces: String(d.pieces),
          length_cm: d.length_cm,
          breadth_cm: d.breadth_cm,
          height_cm: d.height_cm,
          actual_kg: d.actual_kg,
        })),
    chargeable_kg: h.chargeable_kg,
    pieces: String(h.pieces),
    selling_rate: h.selling_rate ?? '',
    af: h.af,
    fuel: h.fuel,
    mawb_fee_overridden: h.mawb_fee_overridden,
    mawb_fee: h.mawb_fee_overridden ? h.mawb_fee : '',
    inquiry_id: h.inquiry_id,
    remarks: h.remarks ?? '',
    delivered_on: h.delivered_on ?? '',
  }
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

function buildPatch(mawbNo: string, values: HawbFormValues, original: HawbOut): HawbPatch {
  const patch: HawbPatch = {
    mawb_no: mawbNo,
    booking_date: values.booking_date,
    direction: values.direction,
    service: values.service,
    won_type: values.won_type,
    shipper_id: values.shipper_id!,
    consignee_id: values.consignee_id!,
    consignee_postal: values.consignee_postal || undefined,
    destination_airport_id: values.destination_airport_id!,
    product_id: values.product_id,
    ae_id: values.ae_id,
    fuel: money(values.fuel),
    mawb_fee_overridden: values.mawb_fee_overridden,
    mawb_fee: values.mawb_fee_overridden ? values.mawb_fee || null : null,
    remarks: values.remarks || null,
    delivered_on: values.delivered_on || null,
  }
  // An old PP row has no incoterm; sending the term untouched would demand one on every edit.
  const termChanged = values.freight_term !== original.freight_term
  if (termChanged || values.incoterm !== original.incoterm || values.incoterm !== null) {
    patch.freight_term = values.freight_term
    patch.incoterm = values.freight_term === 'PP' ? values.incoterm : null
  }
  if (values.manual) {
    patch.chargeable_kg = values.chargeable_kg
    patch.pieces = values.pieces ? Number(values.pieces) : 0
  } else {
    patch.dimensions = dimensionsOf(values)
    patch.selling_rate = values.selling_rate
  }
  patch.af = money(values.af)
  return patch
}

/** /shipments/:hawbNo (05-frontend.md §5). Reuses the Entry screen's Shipment/Charges panels
 * and form schema in edit mode; HAWB no. stays read-only and the MAWB can be changed to
 * another existing MAWB. */
export function ShipmentDetail() {
  const { hawbNo } = useParams<{ hawbNo: string }>()
  const navigate = useNavigate()
  const { user } = useAuth()
  const canEdit = canWrite(user)
  const canDelete = user?.role === 'ADMIN'

  const { data: hawb, isLoading } = useHawb(hawbNo ?? null)
  const patchHawb = usePatchHawb()
  const deleteHawb = useDeleteHawb()
  const lookupMawb = useLookupMawb()

  const [labels, setLabelsState] = useState<Record<string, string | null>>({})
  const [mawbNo, setMawbNo] = useState<string | null>(null)
  const [mawbInput, setMawbInput] = useState('')
  const [mawbChangeOpen, setMawbChangeOpen] = useState(false)
  const [mawbError, setMawbError] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)

  const setLabel = (name: string, label: string | null) =>
    setLabelsState((prev) => ({ ...prev, [name]: label }))

  const form = useForm<HawbFormValues>({
    resolver: zodResolver(hawbEditSchema),
    defaultValues: emptyHawbForm,
  })

  useEffect(() => {
    if (!hawb) return
    form.reset(hawbToForm(hawb))
    setMawbNo(hawb.mawb_no)
    setLabelsState({
      shipper_id: hawb.shipper?.name ?? null,
      consignee_id: hawb.consignee?.name ?? null,
      destination_airport_id: hawb.destination_airport.code,
      product_id: hawb.product?.name ?? null,
      ae_id: hawb.ae?.initials ?? null,
    })
    // Loads once per fetched HAWB, not on every form edit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hawb])

  const values = form.watch()
  const previewInput: PreviewIn | null = (() => {
    if (!mawbNo || !values.service) return null
    const base = {
      mawb_no: mawbNo,
      hawb_no: values.hawb_no,
      service: values.service,
      fuel: money(values.fuel),
      af: money(values.af),
      mawb_fee_overridden: values.mawb_fee_overridden,
      mawb_fee: values.mawb_fee_overridden ? values.mawb_fee || null : null,
    }
    if (values.manual) {
      return values.chargeable_kg ? { ...base, chargeable_kg: values.chargeable_kg } : null
    }
    if (!values.dimensions.every(lineIsComplete) || !(Number(values.selling_rate) > 0)) return null
    return { ...base, dimensions: dimensionsOf(values), selling_rate: values.selling_rate }
  })()
  const preview = usePreview(previewInput)

  async function handleMawbChange() {
    setMawbError(null)
    try {
      const result = await lookupMawb.mutateAsync(mawbInput)
      if (!result.exists) {
        setMawbError('No MAWB with that number exists')
        return
      }
      setMawbNo(mawbInput)
      setMawbChangeOpen(false)
    } catch (error) {
      setMawbError(error instanceof ApiError ? error.message : 'Something went wrong')
    }
  }

  async function handleSave() {
    if (!hawbNo || !mawbNo) return
    const valid = await form.trigger()
    if (!valid) return
    try {
      const v = form.getValues()
      const result = await patchHawb.mutateAsync({
        hawbNo,
        body: buildPatch(mawbNo, v, hawb!),
      })
      toast.success('HAWB saved')
      if (result.warnings.length > 0) {
        for (const w of result.warnings) toast.warning(w.message)
      }
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : 'Something went wrong')
    }
  }

  async function handleDelete() {
    if (!hawbNo) return
    try {
      await deleteHawb.mutateAsync(hawbNo)
      toast.success('HAWB deleted')
      navigate('/shipments')
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : 'Could not delete this HAWB')
    }
  }

  if (isLoading || !hawb) {
    return <div className="p-6 text-sm text-text-muted">Loading…</div>
  }

  return (
    <FormProvider {...form}>
      <EntryLabelsContext.Provider value={{ labels, setLabel }}>
        <div className="p-6">
          <div className="mb-1 flex items-center gap-2">
            <h1 className="text-xl font-semibold text-text">{hawb.hawb_no}</h1>
            {hawb.is_legacy && <Badge variant="neutral">Imported from Excel (legacy)</Badge>}
            {hawb.delivery_overdue && (
              <Badge variant="destructive" title="No delivery date more than 7 business days after booking">
                Enter delivery date
              </Badge>
            )}
          </div>
          {hawb.is_legacy && (
            <p className="mb-4 text-sm text-text-muted">
              This row was imported from the legacy workbook — PU holds the old total origin
              charge.
            </p>
          )}

          <Card className="mb-4 p-4">
            <div className="flex items-center justify-between">
              <div className="text-sm">
                <span className="text-text-muted">MAWB: </span>
                <span className="font-medium">{mawbNo}</span>
              </div>
              {canEdit && (
                <Button variant="secondary" size="sm" onClick={() => setMawbChangeOpen((o) => !o)}>
                  Change MAWB
                </Button>
              )}
            </div>
            {mawbChangeOpen && (
              <div className="mt-3 flex items-center gap-2">
                <input
                  value={mawbInput}
                  onChange={(e) => setMawbInput(e.target.value)}
                  placeholder="160-10000012"
                  className="rounded-md border border-border px-3 py-2 text-sm"
                />
                <Button size="sm" onClick={handleMawbChange} loading={lookupMawb.isPending}>
                  Confirm
                </Button>
                {mawbError && <p className="text-sm text-destructive">{mawbError}</p>}
              </div>
            )}
          </Card>

          {canEdit && (
            <p className="mb-2 text-sm">
              <Link to={`/entry?mawb=${encodeURIComponent(hawb.mawb_no)}`} className="font-medium text-primary">
                + Add another HAWB to {hawb.mawb_no}
              </Link>
            </p>
          )}

          <div className="grid grid-cols-3 gap-4">
            <div className="col-span-2 space-y-4">
              <fieldset disabled={!canEdit} className="space-y-4 disabled:opacity-50">
                <ShipmentPanel active={false} hawbNoReadOnly weights={preview.data?.hawb ?? null} />
                <ChargesPanel
                  previewMawbFee={preview.data?.hawb.mawb_fee ?? null}
                  previewCharges={preview.data?.hawb ?? null}
                  active={false}
                  legacyCharges={
                    hawb.is_legacy
                      ? {
                          pu: hawb.pu,
                          tc: hawb.tc,
                          c16: hawb.c16,
                          c79: hawb.c79,
                          c90: hawb.c90,
                        }
                      : null
                  }
                />
              </fieldset>

              {canEdit && (
                <div className="flex items-center gap-2">
                  <Button onClick={handleSave} loading={patchHawb.isPending}>
                    Save
                  </Button>
                  {canDelete &&
                    (confirmDelete ? (
                      <>
                        <span className="text-sm text-text-muted">Delete this HAWB?</span>
                        <Button variant="destructive" size="sm" onClick={handleDelete}>
                          Confirm delete
                        </Button>
                        <Button variant="ghost" size="sm" onClick={() => setConfirmDelete(false)}>
                          Cancel
                        </Button>
                      </>
                    ) : (
                      <Button variant="destructive" size="sm" onClick={() => setConfirmDelete(true)}>
                        Delete
                      </Button>
                    ))}
                </div>
              )}
            </div>

            <div className="sticky top-20 self-start space-y-4">
              <PreviewError error={preview.error} />
              <SummaryPanel
                  preview={preview.data}
                  loading={preview.isFetching}
                  sellingRate={values.selling_rate}
                />
              <Card className="p-3 text-sm">
                <div className="flex justify-between">
                  <span className="text-text-muted">Current profit</span>
                  <span className={`font-medium ${Number(hawb.profit) < 0 ? 'text-destructive' : ''}`}>
                    {formatMoney(hawb.profit)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-text-muted">Our profit</span>
                  <span className="font-medium">{hawb.our_profit ? formatMoney(hawb.our_profit) : '—'}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-text-muted">UPS share</span>
                  <span className="font-medium">{hawb.ups_share ? formatMoney(hawb.ups_share) : '—'}</span>
                </div>
              </Card>
            </div>
          </div>
        </div>
      </EntryLabelsContext.Provider>
    </FormProvider>
  )
}
