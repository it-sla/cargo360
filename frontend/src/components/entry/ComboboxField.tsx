import { Controller, useFormContext } from 'react-hook-form'
import { MasterCombobox } from '../MasterCombobox'
import { Field } from '../ui/Field'
import type { MasterResource } from '../../lib/masters'
import type { HawbFormValues } from '../../lib/hawbSchema'
import { useEntryLabels } from './EntryLabelsContext'

interface Props {
  name: keyof HawbFormValues
  resource: MasterResource
  label: string
  required?: boolean
}

/** Binds a MasterCombobox (S2-03) to a numeric id field on the Entry form. The displayed
 * label lives in EntryLabelsContext (not local state) so it can be reset or restored
 * alongside the form values. */
export function ComboboxField({ name, resource, label, required }: Props) {
  const { control } = useFormContext<HawbFormValues>()
  const { labels, setLabel } = useEntryLabels()

  return (
    <Controller
      name={name}
      control={control}
      render={({ field, fieldState }) => (
        <Field label={label} required={required} error={fieldState.error?.message}>
          <MasterCombobox
            resource={resource}
            value={typeof field.value === 'number' ? field.value : null}
            selectedLabel={labels[name] ?? null}
            onChange={(item) => {
              field.onChange(item?.id ?? null)
              setLabel(name, item?.label ?? null)
            }}
          />
        </Field>
      )}
    />
  )
}
