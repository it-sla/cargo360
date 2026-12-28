import { useState } from 'react'
import { useParams } from 'react-router-dom'
import { toast } from 'sonner'
import { Plus } from 'lucide-react'
import { ApiError } from '../api/client'
import { usePatchMaster, useMasterList } from '../api/useMasters'
import { AddMasterForm } from '../components/AddMasterForm'
import { SubNav } from '../components/SubNav'
import { Button } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { Dialog } from '../components/ui/Dialog'
import { useDebouncedValue } from '../lib/useDebouncedValue'
import { MASTERS, masterConfig, type MasterResource } from '../lib/masters'
import { useAuth } from '../auth/useAuth'
import { canWrite } from '../lib/permissions'

const MASTERS_TABS = MASTERS.map((m) => ({ to: `/masters/${m.resource}`, label: m.label }))

type ActiveFilter = 'true' | 'false' | 'all'
type Row = Record<string, unknown> & { id: number; is_active: boolean }

/** One generic table page for all six master resources (05-frontend.md §8). */
export function Masters() {
  const { resource } = useParams<{ resource: string }>()
  const config = masterConfig(resource ?? '')
  const { user } = useAuth()
  const canEdit = canWrite(user)

  const [query, setQuery] = useState('')
  const [activeFilter, setActiveFilter] = useState<ActiveFilter>('true')
  const [addOpen, setAddOpen] = useState(false)
  const debouncedQuery = useDebouncedValue(query, 250)

  const { data } = useMasterList((resource ?? '') as MasterResource, {
    q: debouncedQuery,
    active: activeFilter,
  })
  const patch = usePatchMaster((resource ?? '') as MasterResource)

  if (!config) {
    return (
      <div className="p-6">
        <SubNav items={MASTERS_TABS} />
        <p className="text-sm text-red-600">Unknown master resource: {resource}</p>
      </div>
    )
  }

  const rows = (data?.items as Row[] | undefined) ?? []

  async function toggleActive(row: Row) {
    try {
      await patch.mutateAsync({ id: row.id, body: { is_active: !row.is_active } })
    } catch {
      toast.error('Could not update this row')
    }
  }

  async function saveField(row: Row, key: string, value: string) {
    if (value === row[key]) return
    try {
      await patch.mutateAsync({ id: row.id, body: { [key]: value } })
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : 'Could not save this field')
    }
  }

  return (
    <div className="p-6">
      <SubNav items={MASTERS_TABS} />
      <div className="mb-4 flex items-center justify-between">
        <h1 className="text-xl font-semibold text-text">{config.label}</h1>
        {canEdit && (
          <Button onClick={() => setAddOpen(true)}>
            <Plus size={14} />
            Add {config.singular}
          </Button>
        )}
      </div>

      <div className="mb-4 flex items-center gap-3">
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search…"
          className="h-9 w-64 rounded-[var(--radius-control)] border border-border px-3 text-sm transition-colors focus:border-accent"
        />
        <select
          value={activeFilter}
          onChange={(e) => setActiveFilter(e.target.value as ActiveFilter)}
          className="h-9 rounded-[var(--radius-control)] border border-border px-2.5 text-sm"
        >
          <option value="true">Active</option>
          <option value="false">Inactive</option>
          <option value="all">All</option>
        </select>
      </div>

      <Card className="overflow-auto">
      <table className="w-full border-collapse text-sm">
        <thead>
          <tr className="border-b border-border bg-surface-muted text-left text-text-muted">
            {config.fields.map((field) => (
              <th key={field.key} className="px-3 py-2.5 font-medium">
                {field.label}
              </th>
            ))}
            <th className="px-3 py-2.5 font-medium">Active</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={row.id} className={`border-b border-border last:border-0 ${i % 2 === 1 ? 'bg-surface-muted/50' : ''}`}>
              {config.fields.map((field) => (
                <td key={field.key} className="px-3 py-1">
                  <input
                    defaultValue={String(row[field.key] ?? '')}
                    disabled={!canEdit}
                    onBlur={(e) => saveField(row, field.key, e.target.value)}
                    className="w-full rounded-[var(--radius-control)] px-2 py-1 transition-colors disabled:bg-transparent enabled:hover:bg-surface-muted enabled:focus:border enabled:focus:border-accent enabled:focus:bg-surface"
                  />
                </td>
              ))}
              <td className="px-3 py-1">
                <input
                  type="checkbox"
                  checked={row.is_active}
                  disabled={!canEdit}
                  onChange={() => toggleActive(row)}
                  className="h-4 w-4 cursor-pointer rounded border-border accent-accent disabled:cursor-not-allowed"
                />
              </td>
            </tr>
          ))}
          {rows.length === 0 && (
            <tr>
              <td colSpan={config.fields.length + 1} className="px-3 py-10 text-center text-text-muted">
                No results
              </td>
            </tr>
          )}
        </tbody>
      </table>
      </Card>

      <Dialog open={addOpen} onOpenChange={setAddOpen} title={`Add ${config.singular}`}>
        <AddMasterForm config={config} onCreated={() => setAddOpen(false)} />
      </Dialog>
    </div>
  )
}
