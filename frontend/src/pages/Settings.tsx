import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { ApiError } from '../api/client'
import { usePatchSetting, useSettings } from '../api/useSettings'
import { SubNav } from '../components/SubNav'
import { ADMIN_TABS } from '../lib/subNavTabs'
import { Button } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { Field } from '../components/ui/Field'

/** /admin/settings (05-frontend.md §8): margin_floor_pct is the only editable value in the UI,
 * even though 04-api.md §4.8 / 03-data-model.md §3.12 define more settings keys. */
export function Settings() {
  const { data } = useSettings()
  const patch = usePatchSetting()
  const [value, setValue] = useState('')

  const current = data?.find((s) => s.key === 'margin_floor_pct')?.value ?? ''

  useEffect(() => {
    setValue(current)
  }, [current])

  async function save() {
    try {
      await patch.mutateAsync({ key: 'margin_floor_pct', body: { value } })
      toast.success('Settings saved')
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : 'Could not save this setting')
    }
  }

  return (
    <div className="p-6">
      <SubNav items={ADMIN_TABS} />
      <h1 className="mb-4 text-xl font-semibold text-text">Settings</h1>
      <Card className="max-w-sm p-4">
        <Field label="Margin floor %" htmlFor="margin_floor_pct">
          <div className="flex items-center gap-2">
            <input
              id="margin_floor_pct"
              inputMode="decimal"
              value={value}
              onChange={(e) => setValue(e.target.value)}
              className="w-full rounded-md border border-border px-3 py-2 text-sm"
            />
            <Button onClick={save} loading={patch.isPending} disabled={value === current}>
              Save
            </Button>
          </div>
        </Field>
        <p className="mt-2 text-xs text-text-muted">
          Below this margin, a HAWB shows a LOW_MARGIN warning.
        </p>
      </Card>
    </div>
  )
}
