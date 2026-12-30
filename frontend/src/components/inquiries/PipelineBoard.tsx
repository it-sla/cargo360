import { ChevronRight, CircleX } from 'lucide-react'
import { useState } from 'react'
import type { InquiryOut, PipelineAge } from '../../api/types'
import { usePipelineBoard, type InquiryListParams } from '../../api/useInquiries'
import { formatDateDisplay, formatKg, formatMoney } from '../../lib/format'
import { Badge, type BadgeProps } from '../ui/Badge'
import { Button } from '../ui/Button'
import { Card } from '../ui/Card'

const AGES: { key: PipelineAge; label: string; hint: string; variant: BadgeProps['variant'] }[] = [
  { key: 'd0_7', label: '0–7 days', hint: 'Just asked', variant: 'success' },
  { key: 'd8_30', label: '8–30 days', hint: 'Follow up', variant: 'accent' },
  { key: 'd31_90', label: '31–90 days', hint: 'Waiting long', variant: 'warning' },
  { key: 'd90_plus', label: 'Over 90 days', hint: 'Probably cold', variant: 'destructive' },
]
const variantOf = (days: number) => AGES[days <= 7 ? 0 : days <= 30 ? 1 : days <= 90 ? 2 : 3].variant
const daysText = (n: number) => (n === 0 ? 'Today' : n === 1 ? '1 day' : `${n} days`)

const SORTS = {
  newest: { label: 'Newest inquiry first', by: (g: Group) => [g.newest_days] },
  oldest: { label: 'Longest waiting first', by: (g: Group) => [-g.oldest_days] },
  count: { label: 'Most inquiries first', by: (g: Group) => [-g.count, g.newest_days] },
  name: { label: 'Customer A–Z', by: (g: Group) => [(g.customer ?? '\uffff').toLowerCase()] },
}
type Group = NonNullable<ReturnType<typeof usePipelineBoard>['data']>['groups'][number]

function compare(a: (string | number)[], b: (string | number)[]) {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] < b[i] ? -1 : 1
  return 0
}

/** The Pipeline stage as customers, each opening to its waiting inquiries (Q71). */
export function PipelineBoard({ filters, canEdit, onOpen, onWon, onLost }: {
  filters: InquiryListParams
  canEdit: boolean
  onOpen: (inquiry: InquiryOut) => void
  onWon: (inquiry: InquiryOut) => void
  onLost: (inquiry: InquiryOut) => void
}) {
  const [age, setAge] = useState<PipelineAge | null>(null)
  const [sort, setSort] = useState<keyof typeof SORTS>('newest')
  const { data, isError, refetch } = usePipelineBoard({ ...filters, age: age ?? undefined })
  const by = SORTS[sort].by
  const groups = [...(data?.groups ?? [])].sort((a, b) => compare(by(a), by(b)))

  if (isError) {
    return (
      <Card className="p-4 text-sm" role="alert">
        Could not load the pipeline. <Button size="sm" variant="secondary" onClick={() => refetch()}>Retry</Button>
      </Card>
    )
  }

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4" role="group" aria-label="Days waiting">
        {AGES.map((a) => (
          <button
            key={a.key}
            type="button"
            aria-pressed={age === a.key}
            onClick={() => setAge(age === a.key ? null : a.key)}
            className="rounded-lg border border-border bg-surface p-3 text-left hover:bg-surface-muted aria-pressed:border-primary aria-pressed:ring-1 aria-pressed:ring-primary"
          >
            <Badge variant={a.variant}>{a.label}</Badge>
            <span className="mt-1.5 block text-xl font-semibold tabular-nums text-text">{data?.ages[a.key] ?? '–'}</span>
            <span className="text-xs text-text-muted">{a.hint}</span>
          </button>
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-text-muted">
        <span role="status">
          {data ? `${groups.length} customers · ${data.total} inquiries · ${formatKg(data.chargeable_kg)}` : 'Loading…'}
        </span>
        <select
          aria-label="Sort customers"
          value={sort}
          onChange={(e) => setSort(e.target.value as keyof typeof SORTS)}
          className="h-9 rounded-[var(--radius-control)] border border-border bg-surface px-2.5 text-sm text-text"
        >
          {Object.entries(SORTS).map(([key, s]) => <option key={key} value={key}>{s.label}</option>)}
        </select>
      </div>

      {data && groups.length === 0 && <Card className="p-8 text-center text-sm text-text-muted">No inquiries waiting here.</Card>}

      {groups.map((g) => (
        <Card key={g.customer?.toLowerCase() ?? ''} className="overflow-hidden">
          {/* a search that leaves a few customers opens them straight away */}
          <details className="group" open={groups.length <= 3}>
            <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-4 gap-y-1 px-3 py-2.5 hover:bg-surface-muted [&::-webkit-details-marker]:hidden">
              <ChevronRight size={16} aria-hidden="true" className="shrink-0 text-text-muted transition-transform group-open:rotate-90" />
              <span className="min-w-0 flex-1 basis-48 truncate font-semibold text-text">{g.customer ?? 'No customer name'}</span>
              <span className="w-24 text-sm tabular-nums text-text-muted">{g.count === 1 ? '1 inquiry' : `${g.count} inquiries`}</span>
              <span className="w-28 text-right text-sm tabular-nums text-text-muted">{formatKg(g.chargeable_kg)}</span>
              <span className="w-52 text-right text-xs text-text-muted">
                {g.count > 1 && <>newest {daysText(g.newest_days).toLowerCase()} · longest </>}
                <Badge variant={variantOf(g.oldest_days)}>{daysText(g.oldest_days)}</Badge>
              </span>
            </summary>
            <div className="overflow-x-auto border-t border-border">
              <table className="w-full min-w-[52rem] table-fixed text-xs">
                <colgroup>
                  <col style={{ width: '11%' }} />
                  <col style={{ width: '10%' }} />
                  <col />
                  <col style={{ width: '9%' }} />
                  <col style={{ width: '11%' }} />
                  <col style={{ width: '8%' }} />
                  <col style={{ width: '5%' }} />
                  <col style={{ width: '16%' }} />
                  {canEdit && <col style={{ width: '15%' }} />}
                </colgroup>
                <thead>
                  <tr className="bg-surface-muted text-left text-text-muted">
                    {['Inquiry date', 'Waiting', 'Consignee', 'Dest. / Airline', 'Kg / Svc', 'Rate/kg', 'AE', 'Remarks'].map((h) => (
                      <th key={h} scope="col" className="px-2 py-1.5 font-medium">{h}</th>
                    ))}
                    {canEdit && <th className="px-2 py-1.5" />}
                  </tr>
                </thead>
                <tbody>
                  {g.inquiries.map((q) => (
                    <tr
                      key={q.id}
                      onClick={() => onOpen(q)}
                      className={`border-t border-border ${canEdit ? 'cursor-pointer hover:bg-surface-muted' : ''}`}
                    >
                      <td className="px-2 py-1.5">{formatDateDisplay(q.inquiry_date)}</td>
                      <td className="px-2 py-1.5"><Badge variant={variantOf(q.days_open ?? 0)}>{daysText(q.days_open ?? 0)}</Badge></td>
                      <td className="truncate px-2 py-1.5" title={q.consignee_text ?? undefined}>{q.consignee_text ?? '—'}</td>
                      <td className="px-2 py-1.5">
                        {q.destination_airport?.code ?? '—'}
                        {q.airline && <span className="block text-text-muted" title={q.airline.name}>{q.airline.iata_code}</span>}
                      </td>
                      <td className="px-2 py-1.5 tabular-nums">{q.chargeable_kg ? formatKg(q.chargeable_kg) : '—'} <span className="text-text-muted">{q.service}</span></td>
                      <td className="px-2 py-1.5 tabular-nums">{q.offered_rate ? formatMoney(q.offered_rate) : '—'}</td>
                      <td className="px-2 py-1.5">{q.ae?.initials ?? '—'}</td>
                      <td className="truncate px-2 py-1.5 text-text-muted" title={q.remarks ?? undefined}>{q.remarks ?? '—'}</td>
                      {canEdit && (
                        <td className="px-2 py-1.5" onClick={(e) => e.stopPropagation()}>
                          <div className="flex items-center justify-end gap-1">
                            <Button type="button" size="sm" title="Won: open Entry with these details filled in" onClick={() => onWon(q)}>
                              Won → Entry
                            </Button>
                            <button type="button" title="Mark lost" aria-label="Mark lost" onClick={() => onLost(q)}
                              className="rounded-md p-1.5 text-destructive hover:bg-surface-muted">
                              <CircleX size={18} />
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </Card>
      ))}
    </div>
  )
}
