import { useState } from 'react'
import { toast } from 'sonner'
import { ApiError } from '../api/client'
import { useTargets, useUpsertTarget } from '../api/useTargets'
import { SubNav } from '../components/SubNav'
import { ADMIN_TABS } from '../lib/subNavTabs'
import { Button } from '../components/ui/Button'
import { Card } from '../components/ui/Card'

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
]

type Field = 'grate_target' | 'weight_target_kg'

/** 12-row grid for one year; each row saves independently (05-frontend.md §8). */
export function Targets() {
  const [year, setYear] = useState(() => new Date().getFullYear())
  const { data } = useTargets(year)
  const upsert = useUpsertTarget()
  const [edits, setEdits] = useState<Record<string, Partial<Record<Field, string>>>>({})

  const byMonth = new Map((data ?? []).map((t) => [t.month.slice(0, 7), t]))

  function valueFor(yyyyMm: string, field: Field): string {
    return edits[yyyyMm]?.[field] ?? byMonth.get(yyyyMm)?.[field] ?? ''
  }

  function setValue(yyyyMm: string, field: Field, value: string) {
    setEdits((prev) => ({ ...prev, [yyyyMm]: { ...prev[yyyyMm], [field]: value } }))
  }

  async function save(yyyyMm: string) {
    const body = {
      grate_target: valueFor(yyyyMm, 'grate_target') || '0.00',
      weight_target_kg: valueFor(yyyyMm, 'weight_target_kg') || '0.00',
    }
    try {
      await upsert.mutateAsync({ month: yyyyMm, body })
      setEdits((prev) => {
        const next = { ...prev }
        delete next[yyyyMm]
        return next
      })
      toast.success(`${yyyyMm} target saved`)
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : 'Could not save this target')
    }
  }

  return (
    <div className="p-6">
      <SubNav items={ADMIN_TABS} />
      <div className="mb-4 flex items-center justify-between">
        <h1 className="text-xl font-semibold text-text">Targets</h1>
        <input
          type="number"
          value={year}
          onChange={(e) => setYear(Number(e.target.value))}
          className="h-9 w-24 rounded-[var(--radius-control)] border border-border px-2.5 text-sm transition-colors focus:border-accent"
        />
      </div>

      <Card className="overflow-auto">
      <table className="w-full border-collapse text-sm">
        <thead>
          <tr className="border-b border-border bg-surface-muted text-left text-text-muted">
            <th className="px-3 py-2.5 font-medium">Month</th>
            <th className="px-3 py-2.5 font-medium">GRATE target</th>
            <th className="px-3 py-2.5 font-medium">Weight target (kg)</th>
            <th className="px-3 py-2.5 font-medium" />
          </tr>
        </thead>
        <tbody>
          {MONTH_NAMES.map((name, i) => {
            const yyyyMm = `${year}-${String(i + 1).padStart(2, '0')}`
            return (
              <tr key={yyyyMm} className="border-b border-border last:border-0">
                <td className="px-3 py-2 font-medium text-text">{name}</td>
                <td className="px-3 py-1">
                  <input
                    inputMode="decimal"
                    value={valueFor(yyyyMm, 'grate_target')}
                    onChange={(e) => setValue(yyyyMm, 'grate_target', e.target.value)}
                    className="h-8 w-32 rounded-[var(--radius-control)] border border-border px-2 text-sm transition-colors focus:border-accent"
                  />
                </td>
                <td className="px-3 py-1">
                  <input
                    inputMode="decimal"
                    value={valueFor(yyyyMm, 'weight_target_kg')}
                    onChange={(e) => setValue(yyyyMm, 'weight_target_kg', e.target.value)}
                    className="h-8 w-32 rounded-[var(--radius-control)] border border-border px-2 text-sm transition-colors focus:border-accent"
                  />
                </td>
                <td className="px-3 py-1">
                  <Button type="button" size="sm" variant="secondary" onClick={() => save(yyyyMm)} loading={upsert.isPending}>
                    Save
                  </Button>
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
      </Card>
    </div>
  )
}
