import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { ApiError } from '../api/client'
import { useCreateMaster } from '../api/useMasters'
import type { MasterConfig, MasterInUnion, MasterOutUnion } from '../lib/masters'
import { Button } from './ui/Button'

interface Props {
  config: MasterConfig
  onCreated: (item: MasterOutUnion) => void
}

/** Add-new form used both standalone (Masters page) and inside a Combobox's dialog. */
export function AddMasterForm({ config, onCreated }: Props) {
  const create = useCreateMaster(config.resource)
  const [formError, setFormError] = useState<string | null>(null)
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<Record<string, string>>()

  async function onSubmit(values: Record<string, string>) {
    setFormError(null)
    try {
      const item = await create.mutateAsync(values as unknown as MasterInUnion)
      onCreated(item)
    } catch (error) {
      if (error instanceof ApiError && error.field) {
        setError(error.field, { message: error.message })
      } else if (error instanceof ApiError) {
        setFormError(error.message)
      } else {
        setFormError('Something went wrong')
      }
    }
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-3">
      {config.fields.map((field) => (
        <div key={field.key}>
          <label htmlFor={field.key} className="block text-sm font-medium text-text">
            {field.label}
            {field.required && ' *'}
          </label>
          <input
            id={field.key}
            className="mt-1 w-full rounded-[var(--radius-control)] border border-border px-3 py-2 text-sm transition-colors focus:border-accent"
            {...register(field.key, { required: field.required })}
          />
          {errors[field.key] && (
            <p className="mt-1 text-sm text-destructive">{errors[field.key]?.message?.toString()}</p>
          )}
        </div>
      ))}
      {formError && <p className="text-sm text-destructive">{formError}</p>}
      <Button type="submit" loading={isSubmitting} className="w-full">
        {isSubmitting ? 'Saving…' : 'Add'}
      </Button>
    </form>
  )
}
