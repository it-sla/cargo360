import { CircleX, Plus, RotateCcw, StickyNote } from 'lucide-react'
import { useState } from 'react'
import { FormProvider, useForm, useWatch } from 'react-hook-form'
import { useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { ApiError } from '../api/client'
import {
  useCreateInquiry,
  useInquiryCounts,
  useInquiryList,
  useMarkInquiryLost,
  useMoveInquiry,
  usePatchInquiry,
  useReopenInquiry,
} from '../api/useInquiries'
import { useMasterList } from '../api/useMasters'
import type {
  AccountExecutiveOut,
  AirportOut,
  Direction,
  FreightTerm,
  InquiryIn,
  InquiryOut,
  Service,
  WonType,
} from '../api/types'
import { useAuth } from '../auth/useAuth'
import { canWrite } from '../lib/permissions'
import { DimensionsEditor } from '../components/entry/DimensionsEditor'
import { PipelineBoard } from '../components/inquiries/PipelineBoard'
import { MasterCombobox } from '../components/MasterCombobox'
import { SavedQuotes } from '../components/quotes/SavedQuotes'
import { Badge, type BadgeProps } from '../components/ui/Badge'
import { Button } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { Dialog } from '../components/ui/Dialog'
import { Field } from '../components/ui/Field'
import { formatDateDisplay, formatKg, formatMoney } from '../lib/format'
import { emptyDimensionLine, lineIsComplete, POSTAL_CODE, type DimensionLineValues, type HawbFormValues } from '../lib/hawbSchema'
import { useDebouncedValue } from '../lib/useDebouncedValue'

const STATUS_BADGE: Record<string, BadgeProps['variant']> = {
  INQUIRY: 'neutral',
  PIPELINE: 'accent',
  WON: 'success',
  LOST: 'neutral',
}

type Stage = 'all' | 'INQUIRY' | 'PIPELINE' | 'WON' | 'needs_entry' | 'LOST'
const STAGES: { key: Stage; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'INQUIRY', label: 'New inquiries' },
  { key: 'PIPELINE', label: 'Pipeline' },
  { key: 'WON', label: 'Won' },
  { key: 'needs_entry', label: 'Needs entry' },
  { key: 'LOST', label: 'Lost' },
]

const PAGE_SIZE = 50
const MASTER_PAGE = { active: 'true' as const, page_size: 200 }
const SELECT_CLASS =
  'h-9 rounded-[var(--radius-control)] border border-border bg-surface px-2.5 text-sm text-text transition-colors hover:border-slate-400'

interface FormValues {
  inquiry_date: string
  direction: Direction
  ae_id: number | null
  customer_id: number | null
  shipper_text: string
  consignee_text: string
  won_type: WonType
  destination_airport_id: number | null
  product_id: number | null
  chargeable_kg: string
  pieces: string
  service: Service | ''
  incoterm: 'DDP' | 'DDU' | ''
  consignee_postal: string
  freight_term: FreightTerm
  offered_rate: string
  remarks: string
}

const emptyForm: FormValues = {
  inquiry_date: new Date().toISOString().slice(0, 10),
  direction: 'EXPORT',
  ae_id: null,
  customer_id: null,
  shipper_text: '',
  consignee_text: '',
  won_type: 'LOCAL',
  destination_airport_id: null,
  product_id: null,
  chargeable_kg: '',
  pieces: '',
  service: '',
  incoterm: '',
  consignee_postal: '',
  freight_term: 'PP',
  offered_rate: '',
  remarks: '',
}

function toForm(inquiry: InquiryOut): FormValues {
  return {
    inquiry_date: inquiry.inquiry_date,
    direction: inquiry.direction,
    ae_id: inquiry.ae?.id ?? null,
    customer_id: inquiry.customer?.id ?? null,
    shipper_text: inquiry.shipper_text ?? '',
    consignee_text: inquiry.consignee_text ?? '',
    won_type: inquiry.won_type,
    destination_airport_id: inquiry.destination_airport?.id ?? null,
    product_id: inquiry.product?.id ?? null,
    chargeable_kg: inquiry.chargeable_kg ?? '',
    pieces: inquiry.pieces !== null ? String(inquiry.pieces) : '',
    service: inquiry.service ?? '',
    incoterm: inquiry.incoterm ?? '',
    consignee_postal: inquiry.consignee_postal ?? '',
    freight_term: inquiry.freight_term ?? 'PP',
    offered_rate: inquiry.offered_rate ?? '',
    remarks: inquiry.remarks ?? '',
  }
}

/** Lines with nothing but the default piece count are blank: the box sizes are optional. */
const lineIsUsed = (l: DimensionLineValues) => !!(l.length_cm || l.breadth_cm || l.height_cm || l.actual_kg)

function toPayload(values: FormValues, lines: DimensionLineValues[]): InquiryIn {
  return {
    inquiry_date: values.inquiry_date,
    direction: values.direction,
    ae_id: values.ae_id,
    customer_id: values.customer_id,
    shipper_text: values.shipper_text || null,
    consignee_text: values.consignee_text || null,
    won_type: values.won_type,
    destination_airport_id: values.destination_airport_id,
    product_id: values.product_id,
    chargeable_kg: values.chargeable_kg || null,
    pieces: values.pieces ? Number(values.pieces) : null,
    service: values.service || null,
    incoterm: values.freight_term === 'PP' ? values.incoterm || null : null,
    consignee_postal: values.consignee_postal.trim() || null,
    dimensions: lines.length ? lines.map((l) => ({ ...l, pieces: Number(l.pieces) })) : null,
    freight_term: values.freight_term,
    offered_rate: values.offered_rate || null,
    remarks: values.remarks || null,
  }
}

/** Free text with the saved names as suggestions: an exact match is filled in on Entry. */
function PartyNameInput({ id, value, placeholder, onChange }: {
  id: string
  value: string
  placeholder: string
  onChange: (v: string) => void
}) {
  const q = useDebouncedValue(value, 250)
  const { data } = useMasterList('parties', { q, active: 'true' }, q.trim().length >= 2)
  const names = (data?.items as { id: number; name: string }[] | undefined) ?? []
  return (
    <>
      <input
        id={id}
        list={`${id}-names`}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        autoComplete="off"
        className="w-full rounded-md border border-border px-3 py-2 text-sm"
      />
      <datalist id={`${id}-names`}>
        {names.map((n) => <option key={n.id} value={n.name} />)}
      </datalist>
    </>
  )
}

/** The add/edit form (05-frontend.md §7's quick-add field list, used both ways). */
function InquiryForm({
  editing,
  onDone,
}: {
  editing: InquiryOut | null
  onDone: () => void
}) {
  const [values, setValues] = useState<FormValues>(editing ? toForm(editing) : emptyForm)
  const [labels, setLabels] = useState<Record<string, string | null>>(
    editing
      ? {
          ae_id: editing.ae?.initials ?? null,
          customer_id: editing.customer?.name ?? null,
          destination_airport_id: editing.destination_airport?.code ?? null,
          product_id: editing.product?.name ?? null,
        }
      : {},
  )
  const [error, setError] = useState<string | null>(null)
  const create = useCreateInquiry()
  const patch = usePatchInquiry()
  const pending = create.isPending || patch.isPending
  // Only `dimensions` of this form is used, so the Entry screen's editor can be reused as is.
  const dimsForm = useForm<HawbFormValues>({
    defaultValues: {
      dimensions: editing?.dimensions?.map((l) => ({ ...l, pieces: String(l.pieces) })) ?? [{ ...emptyDimensionLine }],
    },
  })
  const hasSizes = (useWatch({ control: dimsForm.control, name: 'dimensions' }) ?? []).some(lineIsUsed)

  function set<K extends keyof FormValues>(key: K, value: FormValues[K]) {
    setValues((v) => ({ ...v, [key]: value }))
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    const lines = dimsForm.getValues('dimensions').filter(lineIsUsed)
    if (!lines.every(lineIsComplete)) {
      setError('Fill every box of each size line (pieces, L, B, H and actual kg), or clear the line.')
      return
    }
    if (values.consignee_postal.trim() && !POSTAL_CODE.test(values.consignee_postal.trim())) {
      setError('Postal code: 3 to 10 letters, digits, spaces or hyphens.')
      return
    }
    try {
      if (editing) {
        await patch.mutateAsync({ id: editing.id, body: toPayload(values, lines) })
        toast.success('Inquiry updated')
      } else {
        await create.mutateAsync(toPayload(values, lines))
        toast.success('Inquiry added')
      }
      onDone()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong')
    }
  }

  return (
    <form onSubmit={submit} className="grid grid-cols-2 gap-3">
      <div className="contents">
        <Field label="Date" required htmlFor="inquiry_date">
          <input
            id="inquiry_date"
            type="date"
            required
            value={values.inquiry_date}
            onChange={(e) => set('inquiry_date', e.target.value)}
            className="w-full rounded-md border border-border px-3 py-2 text-sm"
          />
        </Field>
        <Field label="Shipment mode" htmlFor="direction">
          <select
            id="direction"
            value={values.direction}
            onChange={(e) => set('direction', e.target.value as Direction)}
            className="w-full rounded-md border border-border px-3 py-2 text-sm"
          >
            <option value="EXPORT">Export</option>
            <option value="IMPORT">Import</option>
          </select>
        </Field>
      </div>

      <Field label="AE">
        <MasterCombobox
          resource="account-executives"
          value={values.ae_id}
          selectedLabel={labels.ae_id ?? null}
          onChange={(item) => {
            set('ae_id', item?.id ?? null)
            setLabels((l) => ({ ...l, ae_id: item?.label ?? null }))
          }}
        />
      </Field>

      <Field label="Shipper (customer)" htmlFor="shipper_text">
        <PartyNameInput id="shipper_text" value={values.shipper_text} placeholder="Shipper name" onChange={(v) => set('shipper_text', v)} />
      </Field>
      <Field label="Consignee" htmlFor="consignee_text">
        <PartyNameInput id="consignee_text" value={values.consignee_text} placeholder="Consignee name / address" onChange={(v) => set('consignee_text', v)} />
      </Field>

      <Field label="Consignee postal code" htmlFor="consignee_postal">
        <input
          id="consignee_postal"
          value={values.consignee_postal}
          onChange={(e) => set('consignee_postal', e.target.value)}
          className="w-full rounded-md border border-border px-3 py-2 text-sm uppercase"
        />
      </Field>

      <Field label="Destination / Origin airport">
        <MasterCombobox
          resource="airports"
          value={values.destination_airport_id}
          selectedLabel={labels.destination_airport_id ?? null}
          onChange={(item) => {
            set('destination_airport_id', item?.id ?? null)
            setLabels((l) => ({ ...l, destination_airport_id: item?.label ?? null }))
          }}
        />
      </Field>

      <Field label="Product">
        <MasterCombobox
          resource="products"
          value={values.product_id}
          selectedLabel={labels.product_id ?? null}
          onChange={(item) => {
            set('product_id', item?.id ?? null)
            setLabels((l) => ({ ...l, product_id: item?.label ?? null }))
          }}
        />
      </Field>

      <div className="contents">
        <Field label="Chargeable Weight (Kg)" htmlFor="chargeable_kg">
          <input
            id="chargeable_kg"
            inputMode="decimal"
            value={hasSizes ? '' : values.chargeable_kg}
            disabled={hasSizes}
            placeholder={hasSizes ? 'From box sizes' : undefined}
            onChange={(e) => set('chargeable_kg', e.target.value)}
            className="w-full rounded-md border border-border px-3 py-2 text-sm"
          />
        </Field>
        <Field label="Volume (Pcs)" htmlFor="pieces">
          <input
            id="pieces"
            inputMode="numeric"
            value={hasSizes ? '' : values.pieces}
            disabled={hasSizes}
            placeholder={hasSizes ? 'From box sizes' : undefined}
            onChange={(e) => set('pieces', e.target.value)}
            className="w-full rounded-md border border-border px-3 py-2 text-sm"
          />
        </Field>
      </div>

      <div className="contents">
        <Field label="Service" htmlFor="service">
          <select
            id="service"
            value={values.service}
            onChange={(e) => set('service', e.target.value as Service | '')}
            className="w-full rounded-md border border-border px-3 py-2 text-sm"
          >
            <option value="">—</option>
            <option value="DTD">DTD</option>
            <option value="DTA">DTA</option>
            <option value="ATD">ATD</option>
            <option value="ATA">ATA</option>
          </select>
        </Field>
        <Field label="Freight term" htmlFor="freight_term">
          <select
            id="freight_term"
            value={values.freight_term}
            onChange={(e) => set('freight_term', e.target.value as FreightTerm)}
            className="w-full rounded-md border border-border px-3 py-2 text-sm"
          >
            <option value="PP">PP</option>
            <option value="FC">FC</option>
            <option value="IFC">IFC</option>
          </select>
        </Field>
      </div>

      <div className="contents">
        {values.freight_term === 'PP' && (
          <Field label="Incoterm" htmlFor="incoterm">
            <select
              id="incoterm"
              value={values.incoterm}
              onChange={(e) => set('incoterm', e.target.value as FormValues['incoterm'])}
              className="w-full rounded-md border border-border px-3 py-2 text-sm"
            >
              <option value="">—</option>
              <option value="DDP">DDP</option>
              <option value="DDU">DDU</option>
            </select>
          </Field>
        )}
        <Field label="Locally / Nominated" htmlFor="won_type">
          <select
            id="won_type"
            value={values.won_type}
            onChange={(e) => set('won_type', e.target.value as WonType)}
            className="w-full rounded-md border border-border px-3 py-2 text-sm"
          >
            <option value="LOCAL">Locally</option>
            <option value="NOMINATED">Nominated</option>
          </select>
        </Field>
        <Field label="Offered price per kg (USD)" htmlFor="offered_rate">
          <input
            id="offered_rate"
            inputMode="decimal"
            value={values.offered_rate}
            onChange={(e) => set('offered_rate', e.target.value)}
            className="w-full rounded-md border border-border px-3 py-2 text-sm"
          />
        </Field>
      </div>

      <div className="col-span-2">
        <FormProvider {...dimsForm}>
          <DimensionsEditor required={false} weights={null} />
        </FormProvider>
        <p className="mt-1 text-xs text-text-muted">Optional. Fills in Entry if this inquiry is won.</p>
      </div>

      <div className="col-span-2">
        <Field label="Remarks" htmlFor="remarks">
          <textarea
            id="remarks"
            rows={2}
            value={values.remarks}
            onChange={(e) => set('remarks', e.target.value)}
            className="w-full rounded-md border border-border px-3 py-2 text-sm"
          />
        </Field>
      </div>

      {editing && (
        <div className="col-span-2">
          <p className="mb-1 text-sm font-medium text-text">Saved quotes</p>
          <SavedQuotes inquiryId={editing.id} />
        </div>
      )}

      <div className="sticky -bottom-6 z-10 col-span-2 -mx-6 -mb-6 space-y-2 border-t border-border bg-surface px-6 py-3">
        {error && <p className="text-sm text-destructive">{error}</p>}
        <Button type="submit" loading={pending} className="w-full">
          {editing ? 'Save changes' : 'Add inquiry'}
        </Button>
      </div>
    </form>
  )
}

/** /inquiries (05-frontend.md §7, ADR-058): Inquiry → Pipeline → Won/Lost. Won is set at once and
 * opens /entry?inquiry=<id> pre-filled; until that HAWB is saved the row shows "Needs entry". */
export function Inquiries({ pipeline = false }: { pipeline?: boolean }) {
  // /pipeline is this same screen, opened on Pipeline and without the earlier stages
  const home: Stage = pipeline ? 'PIPELINE' : 'all'
  const stages = pipeline ? STAGES.filter((s) => s.key !== 'all' && s.key !== 'INQUIRY') : STAGES
  const { user } = useAuth()
  const canEdit = canWrite(user)
  const navigate = useNavigate()

  const [status, setStatus] = useState<Stage>(home)
  const [aeId, setAeId] = useState('')
  const [destinationId, setDestinationId] = useState('')
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<InquiryOut | null>(null)
  const [lostTarget, setLostTarget] = useState<number | null>(null)
  const [lostReason, setLostReason] = useState('')
  const [wonTarget, setWonTarget] = useState<InquiryOut | null>(null)
  const [remarksView, setRemarksView] = useState<string | null>(null)

  const filters = {
    ae_id: aeId ? Number(aeId) : undefined,
    destination_airport_id: destinationId ? Number(destinationId) : undefined,
    date_from: dateFrom || undefined,
    date_to: dateTo || undefined,
    q: search || undefined,
  }
  const { data: counts } = useInquiryCounts(filters)
  const { data } = useInquiryList({
    ...filters,
    status: status === 'all' || status === 'needs_entry' ? undefined : status,
    needs_entry: status === 'needs_entry' ? 'true' : undefined,
    page,
    page_size: PAGE_SIZE,
  })
  const markLost = useMarkInquiryLost()
  const reopen = useReopenInquiry()
  const move = useMoveInquiry()
  const { data: aes } = useMasterList('account-executives', MASTER_PAGE)
  const { data: airports } = useMasterList('airports', MASTER_PAGE)

  const aeItems = (aes?.items ?? []) as AccountExecutiveOut[]
  const airportItems = (airports?.items ?? []) as AirportOut[]
  const rows = data?.items ?? []
  const total = data?.total ?? 0
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE))

  // Any filter change goes back to page 1.
  function onFilter<T>(setter: (v: T) => void) {
    return (v: T) => {
      setter(v)
      setPage(1)
    }
  }

  function openAdd() {
    setEditing(null)
    setFormOpen(true)
  }

  function openEdit(inquiry: InquiryOut) {
    if (!canEdit) return
    setEditing(inquiry)
    setFormOpen(true)
  }

  function countOf(stage: Stage) {
    if (!counts) return undefined
    return stage === 'all' ? counts.INQUIRY + counts.PIPELINE + counts.WON + counts.LOST : counts[stage]
  }

  async function moveTo(inquiry: InquiryOut, to: 'pipeline' | 'won') {
    try {
      await move.mutateAsync({ id: inquiry.id, to })
      if (to === 'won') openEntry(inquiry)
      else toast.success('Moved to pipeline')
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : 'Could not update the inquiry')
    }
  }

  function openEntry(inquiry: InquiryOut) {
    navigate(`/entry?${new URLSearchParams({ inquiry: String(inquiry.id) }).toString()}`)
  }

  async function submitLost() {
    if (lostTarget === null || !lostReason.trim()) return
    try {
      await markLost.mutateAsync({ id: lostTarget, body: { lost_reason: lostReason.trim() } })
      setLostTarget(null)
      setLostReason('')
      toast.success('Inquiry marked lost')
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : 'Could not update the inquiry')
    }
  }

  async function doReopen(id: number) {
    try {
      await reopen.mutateAsync(id)
      toast.success('Inquiry reopened')
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : 'Could not reopen the inquiry')
    }
  }

  const hasActiveFilters = status !== home || aeId || destinationId || dateFrom || dateTo || search

  return (
    <div className="p-6">
      <div className="mb-4 flex items-center justify-between">
        <h1 className="text-xl font-semibold text-text">{pipeline ? 'Pipeline' : 'Inquiries'}</h1>
        {canEdit && !pipeline && (
          <Button onClick={openAdd}>
            <Plus size={14} aria-hidden="true" />
            Add inquiry
          </Button>
        )}
      </div>

      <div className="mb-3 flex flex-wrap gap-1.5" role="group" aria-label="Stage">
        {stages.map((stage) => (
          <button
            key={stage.key}
            type="button"
            aria-pressed={status === stage.key}
            onClick={() => onFilter(setStatus)(stage.key)}
            className="rounded-full border border-border px-3 py-1.5 text-sm text-text-muted hover:text-text aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground"
          >
            {stage.label} <span className="tabular-nums">{countOf(stage.key) ?? ''}</span>
          </button>
        ))}
      </div>

      <Card className="mb-4 p-3">
        <div className="flex flex-wrap items-center gap-2">
          <input
            value={search}
            onChange={(e) => onFilter(setSearch)(e.target.value)}
            placeholder="Search customer, shipper…"
            className={`w-56 ${SELECT_CLASS}`}
          />
          <select value={aeId} onChange={(e) => onFilter(setAeId)(e.target.value)} className={SELECT_CLASS}>
            <option value="">AE: all</option>
            {aeItems.map((ae) => (
              <option key={ae.id} value={ae.id}>
                {ae.initials}
              </option>
            ))}
          </select>
          <select
            value={destinationId}
            onChange={(e) => onFilter(setDestinationId)(e.target.value)}
            className={SELECT_CLASS}
          >
            <option value="">Destination: all</option>
            {airportItems.map((a) => (
              <option key={a.id} value={a.id}>
                {a.code}
              </option>
            ))}
          </select>
          <input
            type="date"
            value={dateFrom}
            onChange={(e) => onFilter(setDateFrom)(e.target.value)}
            className={SELECT_CLASS}
          />
          <span className="text-sm text-text-muted">to</span>
          <input
            type="date"
            value={dateTo}
            onChange={(e) => onFilter(setDateTo)(e.target.value)}
            className={SELECT_CLASS}
          />
          {hasActiveFilters && (
            <Button
              type="button"
              variant="link"
              size="sm"
              className="text-xs text-text-muted hover:text-destructive"
              onClick={() => {
                setStatus(home)
                setAeId('')
                setDestinationId('')
                setDateFrom('')
                setDateTo('')
                setSearch('')
                setPage(1)
              }}
            >
              <RotateCcw size={12} aria-hidden="true" />
              Reset
            </Button>
          )}
        </div>
      </Card>

      {pipeline && status === 'PIPELINE' ? (
        <PipelineBoard
          filters={filters}
          canEdit={canEdit}
          onOpen={openEdit}
          onWon={setWonTarget}
          onLost={(q) => setLostTarget(q.id)}
        />
      ) : (
      <>
      <Card className="overflow-hidden">
        <table className="table-fixed w-full border-collapse text-xs">
          <colgroup>
            <col style={{ width: '10%' }} />
            <col style={{ width: '16%' }} />
            <col style={{ width: '6%' }} />
            <col style={{ width: '8%' }} />
            <col style={{ width: '10%' }} />
            <col style={{ width: '8%' }} />
            <col style={{ width: '15%' }} />
            <col style={{ width: '5%' }} />
            {canEdit && <col style={{ width: '21%' }} />}
          </colgroup>
          <thead>
            <tr className="border-b border-border bg-surface-muted text-left text-text-muted">
              <th className="px-2 py-2 font-medium">Date / AE</th>
              <th className="px-2 py-2 font-medium">Shipper / Consignee</th>
              <th className="px-2 py-2 font-medium">Dest.</th>
              <th className="px-2 py-2 font-medium">Product</th>
              <th className="px-2 py-2 font-medium">Kg / Svc</th>
              <th className="px-2 py-2 font-medium">Rate</th>
              <th className="px-2 py-2 font-medium">Status</th>
              <th className="px-2 py-2 font-medium" />{/* Remarks: icon-only, no header text needed */}
              {canEdit && <th className="px-2 py-2 font-medium" />}
            </tr>
          </thead>
          <tbody>
            {rows.map((inquiry, i) => (
              <tr
                key={inquiry.id}
                onClick={() => openEdit(inquiry)}
                className={`border-b border-border last:border-0 ${canEdit ? 'cursor-pointer hover:bg-surface-muted' : ''} ${i % 2 === 1 ? 'bg-surface-muted/50' : ''}`}
              >
                <td className="px-2 py-1.5">
                  <span className="block truncate">{formatDateDisplay(inquiry.inquiry_date)}</span>
                  <span className="block text-text-muted">
                    {inquiry.ae?.initials ?? '—'}
                    {inquiry.days_open !== null && ` · ${inquiry.days_open === 0 ? 'today' : `${inquiry.days_open}d ago`}`}
                  </span>
                </td>
                <td className="px-2 py-1.5">
                  <span className="block truncate" title={inquiry.customer?.name ?? inquiry.shipper_text ?? undefined}>
                    {inquiry.customer?.name ?? inquiry.shipper_text ?? '—'}
                  </span>
                  <span className="block truncate text-text-muted" title={inquiry.consignee_text ?? undefined}>
                    {inquiry.consignee_text ?? '—'}
                  </span>
                </td>
                <td className="px-2 py-1.5 truncate">{inquiry.destination_airport?.code ?? '—'}</td>
                <td className="px-2 py-1.5 truncate" title={inquiry.product?.name ?? undefined}>{inquiry.product?.name ?? '—'}</td>
                <td className="px-2 py-1.5">
                  <span className="block tabular-nums">{inquiry.chargeable_kg ? formatKg(inquiry.chargeable_kg) : '—'}</span>
                  <span className="block text-text-muted">{inquiry.service ?? '—'}</span>
                </td>
                <td className="px-2 py-1.5 tabular-nums truncate">
                  {inquiry.offered_rate ? formatMoney(inquiry.offered_rate) : '—'}
                </td>
                <td className="px-2 py-1.5">
                  <Badge variant={STATUS_BADGE[inquiry.status]}>
                    {inquiry.status}
                    {inquiry.hawb_no && ` · ${inquiry.hawb_no}`}
                  </Badge>
                  {inquiry.status === 'WON' && !inquiry.hawb_no && (
                    <span className="mt-0.5 block font-medium text-destructive">Needs entry</span>
                  )}
                </td>
                <td className="px-2 py-1.5">
                  {inquiry.remarks ? (
                    <button
                      type="button"
                      title={inquiry.remarks}
                      aria-label="View remarks"
                      className="text-text-muted hover:text-accent"
                      onClick={(e) => {
                        e.stopPropagation()
                        setRemarksView(inquiry.remarks ?? null)
                      }}
                    >
                      <StickyNote size={15} />
                    </button>
                  ) : (
                    <span className="text-text-muted">—</span>
                  )}
                </td>
                {canEdit && (
                  <td className="px-2 py-1.5" onClick={(e) => e.stopPropagation()}>
                    {inquiry.status === 'WON' && !inquiry.hawb_no && (
                      <div className="flex items-center gap-1">
                        <Button type="button" size="sm" onClick={() => openEntry(inquiry)}>
                          Enter
                        </Button>
                        <button
                          type="button"
                          title="Not won: back to pipeline"
                          aria-label="Not won: back to pipeline"
                          className="rounded-md p-1.5 text-text-muted hover:text-text"
                          onClick={() => doReopen(inquiry.id)}
                        >
                          <RotateCcw size={15} />
                        </button>
                      </div>
                    )}
                    {(inquiry.status === 'INQUIRY' || inquiry.status === 'PIPELINE') && (
                      <div className="flex items-center gap-1">
                        {inquiry.status === 'INQUIRY' && (
                          <Button
                            type="button"
                            size="sm"
                            variant="secondary"
                            title="Waiting for the customer: move to the pipeline"
                            disabled={move.isPending}
                            onClick={() => moveTo(inquiry, 'pipeline')}
                          >
                            Pipeline
                          </Button>
                        )}
                        <Button
                          type="button"
                          size="sm"
                          title="Won: open Entry with these details filled in"
                          onClick={() => setWonTarget(inquiry)}
                        >
                          Won → Entry
                        </Button>
                        <button
                          type="button"
                          title="Mark lost"
                          aria-label="Mark lost"
                          className="rounded-md p-1.5 text-destructive hover:bg-surface-muted"
                          onClick={() => setLostTarget(inquiry.id)}
                        >
                          <CircleX size={18} />
                        </button>
                      </div>
                    )}
                    {inquiry.status === 'LOST' && (
                      <button
                        type="button"
                        title="Reopen"
                        aria-label="Reopen"
                        className="text-text-muted hover:text-text"
                        onClick={() => doReopen(inquiry.id)}
                      >
                        <RotateCcw size={15} />
                      </button>
                    )}
                  </td>
                )}
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={canEdit ? 9 : 8} className="px-3 py-10 text-center text-text-muted">
                  No inquiries
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </Card>

      <div className="mt-3 flex items-center justify-between text-sm text-text-muted">
        <span>{total} inquiries</span>
        <div className="flex items-center gap-2">
          <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
            Previous
          </Button>
          <span>
            Page {page} of {pageCount}
          </span>
          <Button
            variant="secondary"
            size="sm"
            disabled={page >= pageCount}
            onClick={() => setPage((p) => p + 1)}
          >
            Next
          </Button>
        </div>
      </div>
      </>
      )}

      <Dialog
        open={formOpen}
        onOpenChange={setFormOpen}
        size="lg"
        title={editing ? `Edit inquiry${editing.hawb_no ? ` (${editing.hawb_no})` : ''}` : 'Add inquiry'}
      >
        <InquiryForm key={editing?.id ?? "new"} editing={editing} onDone={() => setFormOpen(false)} />
      </Dialog>

      <Dialog
        open={wonTarget !== null}
        onOpenChange={(open) => !open && setWonTarget(null)}
        title="Won: go to Entry"
      >
        <div className="space-y-3">
          <p className="text-sm text-text">
            Mark this inquiry as won? Entry opens with its details filled in. If you don't have the
            MAWB yet, you can leave and finish later from “Needs entry”.
          </p>
          <div className="flex gap-2">
            <Button
              type="button"
              onClick={() => {
                if (wonTarget) void moveTo(wonTarget, 'won')
                setWonTarget(null)
              }}
            >
              Go to Entry
            </Button>
            <Button type="button" variant="secondary" onClick={() => setWonTarget(null)}>
              Cancel
            </Button>
          </div>
        </div>
      </Dialog>

      <Dialog
        open={lostTarget !== null}
        onOpenChange={(open) => !open && setLostTarget(null)}
        title="Mark inquiry lost"
      >
        <div className="space-y-3">
          <label className="block text-sm font-medium text-text">
            Reason *
            <textarea
              value={lostReason}
              onChange={(e) => setLostReason(e.target.value)}
              rows={3}
              className="mt-1 w-full rounded-[var(--radius-control)] border border-border px-3 py-2 text-sm transition-colors focus:border-accent"
            />
          </label>
          <Button
            type="button"
            variant="destructive"
            onClick={submitLost}
            disabled={!lostReason.trim()}
            loading={markLost.isPending}
          >
            Confirm lost
          </Button>
        </div>
      </Dialog>

      <Dialog
        open={remarksView !== null}
        onOpenChange={(open) => !open && setRemarksView(null)}
        title="Remarks"
      >
        <p className="text-sm text-text whitespace-pre-wrap">{remarksView}</p>
      </Dialog>
    </div>
  )
}
