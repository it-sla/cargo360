import { useState } from 'react'
import { ArrowRight, Merge, Sparkles } from 'lucide-react'
import { toast } from 'sonner'
import { ApiError } from '../api/client'
import { useCustomerSummary, useDuplicateCandidates, useMergeCustomer } from '../api/useMasters'
import { MasterCombobox } from '../components/MasterCombobox'
import { SubNav } from '../components/SubNav'
import { Button } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { Dialog } from '../components/ui/Dialog'
import { ADMIN_TABS } from '../lib/subNavTabs'
import { formatDateDisplay, formatMoney } from '../lib/format'

interface Picked {
  id: number
  label: string
}

/** One side of the comparison: the picker plus a preview of that customer's HAWBs, so the
 * admin can see they're really the same company before merging (06/08 — ADR-029). */
function CustomerSide({
  title,
  picked,
  onChange,
}: {
  title: string
  picked: Picked | null
  onChange: (item: Picked | null) => void
}) {
  const { data } = useCustomerSummary(picked?.id ?? null)

  return (
    <Card className="flex-1 p-4">
      <h2 className="mb-2 text-sm font-semibold text-text">{title}</h2>
      <MasterCombobox
        resource="customers"
        value={picked?.id ?? null}
        selectedLabel={picked?.label ?? null}
        onChange={(item) => onChange(item ? { id: item.id, label: item.label } : null)}
        placeholder="Search customers…"
      />
      {picked && (
        <div className="mt-3 border-t border-border pt-3">
          <p className="mb-2 text-xs text-text-muted">
            {data ? `${data.shipments} shipment${data.shipments === 1 ? '' : 's'} total` : 'Loading…'}
          </p>
          <ul className="space-y-1.5 text-xs">
            {(data?.recent ?? []).map((h) => (
              <li key={h.hawb_no} className="flex items-center justify-between gap-2 text-text-muted">
                <span className="truncate">
                  {h.hawb_no} · {formatDateDisplay(h.booking_date)}
                </span>
                <span className="shrink-0 tabular-nums">{formatMoney(h.freight_revenue)}</span>
              </li>
            ))}
            {data && data.recent.length === 0 && <li className="text-text-muted">No shipments</li>}
          </ul>
        </div>
      )}
    </Card>
  )
}

/** Likely-duplicate name pairs (server-computed, ADR-029 follow-up) the admin can jump
 * straight into reviewing. A suggestion, not a fact — picking one only fills the pickers
 * above; the admin still checks the shipment preview before merging. */
function SuggestedDuplicates({ onPick }: { onPick: (a: Picked, b: Picked) => void }) {
  const { data, isLoading } = useDuplicateCandidates()
  const pairs = data?.pairs ?? []

  if (isLoading) return null
  if (pairs.length === 0) return null

  return (
    <Card className="mb-4 p-4">
      <h2 className="mb-1 flex items-center gap-1.5 text-sm font-semibold text-text">
        <Sparkles size={14} className="text-accent" aria-hidden />
        Suggested duplicates
      </h2>
      <p className="mb-3 text-xs text-text-muted">
        Names that look like the same company once generic words (Carpet, Industries, Pvt Ltd…)
        are stripped out. Review the shipment history before merging — some of these may be
        genuinely different parties.
      </p>
      <ul className="max-h-72 space-y-1.5 overflow-y-auto text-sm">
        {pairs.map((p) => (
          <li
            key={`${p.a.id}-${p.b.id}`}
            className="flex items-center justify-between gap-3 rounded-md border border-border px-3 py-2"
          >
            <span className="min-w-0 truncate text-text">
              {p.a.name} <span className="text-text-muted">↔</span> {p.b.name}
            </span>
            <div className="flex shrink-0 items-center gap-2">
              <span className="text-xs tabular-nums text-text-muted">{Math.round(p.score * 100)}%</span>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() =>
                  onPick({ id: p.a.id, label: p.a.name }, { id: p.b.id, label: p.b.name })
                }
              >
                Review
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </Card>
  )
}

/** ADMIN-only tool to fold a duplicate customer record (e.g. a name typo'd differently on a
 * later import) into the correct one — nothing here guesses a match; the admin picks both
 * sides and reviews their shipments first (developer request, ADR-029). */
export function MergeCustomers() {
  const [keep, setKeep] = useState<Picked | null>(null)
  const [mergeAway, setMergeAway] = useState<Picked | null>(null)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const merge = useMergeCustomer()

  const sameCustomer = keep && mergeAway && keep.id === mergeAway.id
  const canMerge = keep && mergeAway && !sameCustomer

  async function confirmMerge() {
    if (!keep || !mergeAway) return
    try {
      const result = await merge.mutateAsync({ keepId: keep.id, mergeId: mergeAway.id })
      toast.success(
        `Merged "${mergeAway.label}" into "${keep.label}" — ${result.hawbs_reassigned} shipment(s) and ${result.inquiries_reassigned} inquiry(ies) moved.`,
      )
      setKeep(null)
      setMergeAway(null)
      setConfirmOpen(false)
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : 'Could not merge these customers')
    }
  }

  return (
    <div className="p-6">
      <SubNav items={ADMIN_TABS} />
      <div className="mb-4">
        <h1 className="text-xl font-semibold text-text">Merge Customers</h1>
        <p className="text-sm text-text-muted">
          Fold a duplicate customer record (a renamed or mistyped company) into the correct one.
          Every shipment and inquiry moves to the kept record; the duplicate is deactivated, never
          deleted.
        </p>
      </div>

      <SuggestedDuplicates
        onPick={(a, b) => {
          setKeep(a)
          setMergeAway(b)
        }}
      />

      <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
        <CustomerSide title="Keep this one" picked={keep} onChange={setKeep} />
        <div className="flex items-center justify-center pt-8 text-text-muted lg:w-10">
          <ArrowRight size={20} className="lg:rotate-0" aria-hidden />
        </div>
        <CustomerSide title="Merge this one away" picked={mergeAway} onChange={setMergeAway} />
      </div>

      {sameCustomer && (
        <p className="mt-3 text-sm text-destructive">Pick two different customers.</p>
      )}

      <div className="mt-4">
        <Button type="button" disabled={!canMerge} onClick={() => setConfirmOpen(true)}>
          <Merge size={14} aria-hidden="true" />
          Merge
        </Button>
      </div>

      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen} title="Confirm merge">
        {keep && mergeAway && (
          <div className="space-y-3 text-sm text-text">
            <p>
              <strong>{mergeAway.label}</strong> will be deactivated. All of its shipments and
              inquiries move to <strong>{keep.label}</strong>. This cannot be undone from here.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setConfirmOpen(false)}>
                Cancel
              </Button>
              <Button type="button" onClick={confirmMerge} disabled={merge.isPending}>
                {merge.isPending ? 'Merging…' : 'Merge'}
              </Button>
            </div>
          </div>
        )}
      </Dialog>
    </div>
  )
}
