import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { toast } from 'sonner'
import { ApiError } from '../api/client'
import type { FollowUpOut } from '../api/types'
import {
  useAddFollowUp,
  useFollowUps,
  useResolveFollowUp,
  useSaveFollowUpNote,
} from '../api/useFollowUps'
import { SubNav } from '../components/SubNav'
import { Badge } from '../components/ui/Badge'
import { Button } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { ADMIN_TABS } from '../lib/subNavTabs'

const inputClass = 'rounded border border-border bg-surface px-2 py-1 text-sm'

function failed(error: unknown) {
  toast.error(error instanceof ApiError ? error.message : 'Could not save')
}

function FollowUpRow({ item }: { item: FollowUpOut }) {
  const [note, setNote] = useState(item.note ?? '')
  const save = useSaveFollowUpNote()
  const resolve = useResolveFollowUp()
  const open = item.resolved_at === null
  const changed = note !== (item.note ?? '')

  return (
    <tr className="border-b border-border align-top last:border-0">
      <td className="px-3 py-2 font-medium whitespace-nowrap">
        {item.hawb_no ? (
          <Link to={`/shipments/${item.hawb_no}`} className="text-accent hover:underline">
            {item.hawb_no}
          </Link>
        ) : (
          '—'
        )}
      </td>
      <td className="max-w-[420px] px-3 py-2">{item.issue}</td>
      <td className="px-3 py-2">
        {open ? (
          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            rows={2}
            placeholder="Analyst's answer…"
            aria-label={`Answer / note for ${item.hawb_no ?? 'follow-up'}`}
            className={`${inputClass} w-72`}
          />
        ) : (
          <span className="text-text-muted">{item.note || '—'}</span>
        )}
      </td>
      <td className="px-3 py-2 whitespace-nowrap">
        {open ? (
          <Badge variant="warning">Open</Badge>
        ) : (
          <Badge variant="success">Resolved {item.resolved_at!.slice(0, 10)}</Badge>
        )}
      </td>
      <td className="px-3 py-2">
        {open && (
          <div className="flex gap-2">
            <Button
              size="sm"
              variant="secondary"
              disabled={!changed}
              loading={save.isPending}
              onClick={() =>
                save.mutate({ id: item.id, note }, { onSuccess: () => toast.success('Note saved'), onError: failed })
              }
            >
              Save note
            </Button>
            <Button
              size="sm"
              loading={resolve.isPending}
              onClick={() =>
                resolve.mutate(item.id, { onSuccess: () => toast.success('Marked resolved'), onError: failed })
              }
            >
              Resolve
            </Button>
          </div>
        )}
      </td>
    </tr>
  )
}

function AddForm() {
  const [hawbNo, setHawbNo] = useState('')
  const [issue, setIssue] = useState('')
  const add = useAddFollowUp()

  function submit(e: FormEvent) {
    e.preventDefault()
    add.mutate(
      { hawb_no: hawbNo.trim() || null, issue: issue.trim() },
      {
        onSuccess: () => {
          setHawbNo('')
          setIssue('')
          toast.success('Follow-up added')
        },
        onError: failed,
      },
    )
  }

  return (
    <Card className="mb-4 p-4">
      <form onSubmit={submit} className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-sm text-text-muted">
          HAWB (optional)
          <input
            value={hawbNo}
            onChange={(e) => setHawbNo(e.target.value)}
            maxLength={20}
            className={`${inputClass} w-36`}
          />
        </label>
        <label className="flex min-w-[280px] flex-1 flex-col gap-1 text-sm text-text-muted">
          What to ask
          <input value={issue} onChange={(e) => setIssue(e.target.value)} className={inputClass} />
        </label>
        <Button type="submit" disabled={!issue.trim()} loading={add.isPending}>
          Add
        </Button>
      </form>
    </Card>
  )
}

/** /admin/follow-ups (ADR-042): HAWBs to ask the analyst about. Corrections are made on the
 * HAWB itself; this page only tracks the question and her answer. */
export function FollowUps() {
  const [resolved, setResolved] = useState(false)
  const items = useFollowUps(resolved)
  const rows = items.data ?? []

  return (
    <div className="p-6">
      <SubNav items={ADMIN_TABS} />
      <h1 className="mb-4 text-xl font-semibold text-text">Analyst follow-ups</h1>
      <AddForm />
      <div className="mb-3 flex gap-2" role="group" aria-label="Show">
        <Button size="sm" variant={resolved ? 'secondary' : 'primary'} onClick={() => setResolved(false)}>
          Open
        </Button>
        <Button size="sm" variant={resolved ? 'primary' : 'secondary'} onClick={() => setResolved(true)}>
          Resolved
        </Button>
      </div>
      {rows.length === 0 ? (
        <Card className="p-4 text-sm text-text-muted">
          {items.isLoading ? 'Loading…' : resolved ? 'Nothing resolved yet.' : 'No open follow-ups.'}
        </Card>
      ) : (
        <Card className="overflow-auto">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="border-b border-border bg-surface-muted text-left text-text-muted">
                {['HAWB', 'Issue', 'Answer / note', 'Status', ''].map((h) => (
                  <th key={h} className="px-3 py-2 font-medium">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((item) => (
                <FollowUpRow key={item.id} item={item} />
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  )
}
