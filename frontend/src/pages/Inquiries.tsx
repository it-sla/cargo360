import { CircleX, Pencil, Plus, RotateCcw, StickyNote } from 'lucide-react'
import { useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import { ApiError } from '../api/client'
import {
  useInquiryCounts,
  useInquiryList,
  useMarkInquiryLost,
  useMoveInquiry,
  useReopenInquiry,
} from '../api/useInquiries'
import { useMasterList } from '../api/useMasters'
import type {
  AccountExecutiveOut,
  AirportOut,
  InquiryOut,
} from '../api/types'
import { useAuth } from '../auth/useAuth'
import { canWrite } from '../lib/permissions'
import { InquiryEditor } from '../components/inquiries/InquiryEditor'
import { PipelineBoard } from '../components/inquiries/PipelineBoard'
import { Badge, type BadgeProps } from '../components/ui/Badge'
import { Button } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { Dialog } from '../components/ui/Dialog'
import { formatDateDisplay, formatKg, formatMoney } from '../lib/format'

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
  // ?edit=new or ?edit=<id> shows the full-page form over this list, so its filters are kept
  const [searchParams, setSearchParams] = useSearchParams()
  const editParam = canEdit ? searchParams.get('edit') : null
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

  function openEdit(inquiry: InquiryOut) {
    if (canEdit) setSearchParams({ edit: String(inquiry.id) })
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
    <>
    {editParam && (
      <InquiryEditor
        key={editParam}
        id={editParam === 'new' ? null : Number(editParam)}
        onClose={() => setSearchParams({}, { replace: true })}
      />
    )}
    <div className="p-6" hidden={editParam !== null}>
      <div className="mb-4 flex items-center justify-between">
        <h1 className="text-xl font-semibold text-text">{pipeline ? 'Pipeline' : 'Inquiries'}</h1>
        {canEdit && !pipeline && (
          <Button onClick={() => setSearchParams({ edit: 'new' })}>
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
            <col style={{ width: '14%' }} />
            <col style={{ width: '8%' }} />
            <col style={{ width: '8%' }} />
            <col style={{ width: '10%' }} />
            <col style={{ width: '8%' }} />
            <col style={{ width: '12%' }} />
            <col style={{ width: '5%' }} />
            {canEdit && <col style={{ width: '27%' }} />}
          </colgroup>
          <thead>
            <tr className="border-b border-border bg-surface-muted text-left text-text-muted">
              <th className="px-2 py-2 font-medium">Date / AE</th>
              <th className="px-2 py-2 font-medium">Shipper / Consignee</th>
              <th className="px-2 py-2 font-medium">Dest. / Airline</th>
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
                <td className="px-2 py-1.5">
                  <span className="block truncate">{inquiry.destination_airport?.code ?? '—'}</span>
                  <span className="block truncate text-text-muted" title={inquiry.airline?.name}>{inquiry.airline?.iata_code ?? '—'}</span>
                </td>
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
                    <div className="flex flex-wrap items-center gap-1">
                    <button
                      type="button"
                      title="Edit inquiry"
                      aria-label="Edit inquiry"
                      className="rounded-md p-1.5 text-text-muted hover:bg-surface-muted hover:text-text"
                      onClick={() => openEdit(inquiry)}
                    >
                      <Pencil size={15} />
                    </button>
                    {inquiry.status === 'WON' && !inquiry.hawb_no && (
                      <div className="contents">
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
                      <div className="contents">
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
                    </div>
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
    </>
  )
}
