import { useState } from 'react'
import { toast } from 'sonner'
import { ApiError } from '../api/client'
import type { CustomerNameRow } from '../api/types'
import { useDuplicateGroups, useMergeCustomer } from '../api/useMasters'
import { Button } from './ui/Button'
import { Card } from './ui/Card'
import { Dialog } from './ui/Dialog'

/** One set of look-alike names: pick the correct one, tick the others that are the same
 * company. Nothing is ticked in advance, so a merge is always a deliberate choice. */
function Group({ rows }: { rows: CustomerNameRow[] }) {
  const [keepId, setKeepId] = useState(rows[0].id)
  const [ticked, setTicked] = useState<number[]>([])
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  const merge = useMergeCustomer()

  const keep = rows.find((r) => r.id === keepId) ?? rows[0]
  const away = rows.filter((r) => r.id !== keep.id && ticked.includes(r.id))

  async function run() {
    setBusy(true)
    try {
      // ponytail: one request per name; each merge is atomic on its own.
      for (const r of away) await merge.mutateAsync({ keepId: keep.id, mergeId: r.id })
      toast.success(`Merged ${away.length} name(s) into "${keep.name}"`)
      setTicked([])
      setConfirm(false)
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : 'Could not merge these names')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card className="p-3">
      <table className="w-full text-sm">
        <thead className="text-left text-xs text-text-muted">
          <tr>
            <th className="w-12 font-medium">Keep</th>
            <th className="w-14 font-medium">Merge</th>
            <th className="font-medium">Customer name</th>
            <th className="text-right font-medium">Shipments</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} className="border-t border-border">
              <td className="py-1.5">
                <input type="radio" name={`keep-${rows[0].id}-${rows[1].id}`} className="h-4 w-4 accent-primary"
                  aria-label={`Keep ${r.name}`} checked={keep.id === r.id} onChange={() => setKeepId(r.id)} />
              </td>
              <td>
                <input type="checkbox" className="h-4 w-4 accent-primary" aria-label={`Merge ${r.name}`}
                  disabled={keep.id === r.id} checked={keep.id !== r.id && ticked.includes(r.id)}
                  onChange={(e) => setTicked(e.target.checked ? [...ticked, r.id] : ticked.filter((id) => id !== r.id))} />
              </td>
              <td className="pr-2 text-text [overflow-wrap:anywhere]">{r.name}</td>
              <td className="text-right tabular-nums">{r.shipments}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <Button type="button" size="sm" className="mt-2" disabled={!away.length} onClick={() => setConfirm(true)}>
        Merge {away.length || ''} into kept name
      </Button>
      <Dialog open={confirm} onOpenChange={(open) => !busy && setConfirm(open)} title="Confirm merge">
        <div className="space-y-3 text-sm text-text">
          <p>
            Shipments and inquiries of <strong>{away.map((r) => r.name).join(', ')}</strong> move
            to <strong>{keep.name}</strong>. This cannot be undone from here.
          </p>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" disabled={busy} onClick={() => setConfirm(false)}>Cancel</Button>
            <Button type="button" disabled={busy} onClick={run}>{busy ? 'Merging…' : 'Merge'}</Button>
          </div>
        </div>
      </Dialog>
    </Card>
  )
}

function Section({ title, note, groups }: { title: string; note: string; groups: CustomerNameRow[][] }) {
  return (
    <section className="mt-6">
      <h2 className="text-base font-semibold text-text">{title} ({groups.length})</h2>
      <p className="mb-3 text-sm text-text-muted">{note}</p>
      <div className="grid items-start gap-3 xl:grid-cols-2">
        {groups.map((g) => <Group key={g.map((r) => r.id).join('-')} rows={g} />)}
      </div>
    </section>
  )
}

/** Likely repeated customer names, on the Data quality page (ADR-029). */
export function RepeatedNames() {
  const { data, isError, refetch } = useDuplicateGroups()
  if (!data) {
    return (
      <p className="mt-6 text-sm text-text-muted" role={isError ? 'alert' : 'status'}>
        {isError ? <>Could not check customer names. <button type="button" className="underline" onClick={() => refetch()}>Retry</button></> : 'Checking customer names…'}
      </p>
    )
  }
  return (
    <>
      <Section title="Repeated customer names" groups={data.groups}
        note="Likely spellings of one company. A group can still hold a different company, so tick only the true repeats." />
      <Section title="Please check" groups={data.check}
        note="Looser matches, often a c/o entry. Many are different companies." />
    </>
  )
}
