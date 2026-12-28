import { useState } from 'react'
import { masterConfig, type MasterResource } from '../lib/masters'
import { useDebouncedValue } from '../lib/useDebouncedValue'
import { useMasterList } from '../api/useMasters'
import { AddMasterForm } from './AddMasterForm'
import { Combobox, type ComboboxItem } from './ui/Combobox'
import { Dialog } from './ui/Dialog'

interface Props {
  resource: MasterResource
  value: number | null
  selectedLabel: string | null
  onChange: (item: ComboboxItem | null) => void
  placeholder?: string
}

interface Named {
  id: number
  [key: string]: unknown
}

/** The field used on the Entry screen (S2-04) to pick a customer/shipper/etc. */
export function MasterCombobox({ resource, value, selectedLabel, onChange, placeholder }: Props) {
  const config = masterConfig(resource)!
  const [query, setQuery] = useState('')
  const [addOpen, setAddOpen] = useState(false)
  const debouncedQuery = useDebouncedValue(query, 250)

  const { data, isFetching } = useMasterList(resource, { q: debouncedQuery, active: 'true' })
  const toItem = (row: Named): ComboboxItem => ({ id: row.id, label: String(row[config.nameKey]) })
  const items = (data?.items as Named[] | undefined)?.map(toItem) ?? []

  return (
    <>
      <Combobox
        value={value}
        selectedLabel={selectedLabel}
        items={items}
        query={query}
        onQueryChange={setQuery}
        onChange={onChange}
        onAddNew={() => setAddOpen(true)}
        placeholder={placeholder ?? `Search ${config.label.toLowerCase()}…`}
        loading={isFetching}
      />
      <Dialog open={addOpen} onOpenChange={setAddOpen} title={`Add ${config.singular}`}>
        <AddMasterForm
          config={config}
          onCreated={(item) => {
            setAddOpen(false)
            onChange(toItem(item as unknown as Named))
          }}
        />
      </Dialog>
    </>
  )
}
