import { useState } from 'react'
import { toast } from 'sonner'
import { ApiError } from '../api/client'
import { useChargeDefaults, useUpdateChargeDefault } from '../api/useChargeDefaults'
import type { Service } from '../api/types'
import { SubNav } from '../components/SubNav'
import { ADMIN_TABS } from '../lib/subNavTabs'
import { Button } from '../components/ui/Button'
import { Card } from '../components/ui/Card'

const SERVICES: Service[] = ['DTD', 'DTA', 'ATD', 'ATA']
type Field = 'pu_rate_per_kg' | 'pu_min' | 'tc_rate_per_kg' | 'tc_min' | 'c16' | 'c79' | 'c90'
const FIELDS: { key: Field; label: string }[] = [
  { key: 'pu_rate_per_kg', label: 'PU rate/kg' },
  { key: 'pu_min', label: 'PU min' },
  { key: 'tc_rate_per_kg', label: 'TC rate/kg' },
  { key: 'tc_min', label: 'TC min' },
  { key: 'c16', label: '16 — Document prep' },
  { key: 'c79', label: '79 — Airway bill prep' },
  { key: 'c90', label: '90 — Export customs' },
]

/** Admin-editable default charge amounts per service (02-business-rules.md §5.1): pu/tc are
 * `max(chargeable_kg * rate, min)`, c16/c79/c90 are flat. Entry computes a HAWB's charges
 * from these via `/calc/preview` — staff can no longer type a per-shipment value for them.
 * `fuel` is not here; it's a per-shipment input like `af`. */
export function ChargeDefaults() {
  const { data } = useChargeDefaults()
  const upsert = useUpdateChargeDefault()
  const [edits, setEdits] = useState<Record<string, Partial<Record<Field, string>>>>({})

  const byService = new Map((data ?? []).map((row) => [row.service, row]))

  function valueFor(service: Service, field: Field): string {
    return edits[service]?.[field] ?? byService.get(service)?.[field] ?? ''
  }

  function setValue(service: Service, field: Field, value: string) {
    setEdits((prev) => ({ ...prev, [service]: { ...prev[service], [field]: value } }))
  }

  async function save(service: Service) {
    const body = Object.fromEntries(
      FIELDS.map(({ key }) => [key, valueFor(service, key) || '0.00']),
    ) as Record<Field, string>
    try {
      await upsert.mutateAsync({ service, body })
      setEdits((prev) => {
        const next = { ...prev }
        delete next[service]
        return next
      })
      toast.success(`${service} charge defaults saved`)
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : 'Could not save these defaults')
    }
  }

  return (
    <div className="p-6">
      <SubNav items={ADMIN_TABS} />
      <h1 className="mb-4 text-xl font-semibold text-text">Charge defaults</h1>
      <p className="mb-4 text-sm text-text-muted">
        PU/TC = max(chargeable kg × rate, min). 16/79/90 are flat amounts. Entry computes
        every HAWB's charges from these — staff can no longer type a per-shipment value.
      </p>

      <Card className="overflow-auto">
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr className="border-b border-border bg-surface-muted text-left text-text-muted">
              <th className="px-3 py-2.5 font-medium">Service</th>
              {FIELDS.map((f) => (
                <th key={f.key} className="px-3 py-2.5 font-medium">
                  {f.label}
                </th>
              ))}
              <th className="px-3 py-2.5 font-medium" />
            </tr>
          </thead>
          <tbody>
            {SERVICES.map((service) => (
              <tr key={service} className="border-b border-border last:border-0">
                <td className="px-3 py-2 font-medium text-text">{service}</td>
                {FIELDS.map((f) => (
                  <td key={f.key} className="px-3 py-1">
                    <input
                      inputMode="decimal"
                      value={valueFor(service, f.key)}
                      onChange={(e) => setValue(service, f.key, e.target.value)}
                      className="h-8 w-24 rounded-[var(--radius-control)] border border-border px-2 text-sm transition-colors focus:border-accent"
                    />
                  </td>
                ))}
                <td className="px-3 py-1">
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() => save(service)}
                    loading={upsert.isPending}
                  >
                    Save
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  )
}
