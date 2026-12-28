import { useFieldArray, useFormContext } from 'react-hook-form'
import type { HawbFormValues } from '../../lib/hawbSchema'
import { emptyDimensionLine } from '../../lib/hawbSchema'

export interface Weights {
  actual_kg: string | null
  volumetric_kg: string | null
  chargeable_kg: string
}

const box = 'w-full rounded-md border border-border px-2 py-1.5 text-sm'

/** Dimension lines (Q62): pieces, L × B × H in cm and the actual kg of each line. The system
 * sums the volumetric weight (L×B×H×pieces ÷ 6000) and the actual weight over all lines and
 * bills the higher total — shown here from `/calc/preview`, never computed in the browser. */
export function DimensionsEditor({
  weights,
  required = true,
}: {
  weights: Weights | null
  required?: boolean
}) {
  const {
    register,
    control,
    formState: { errors },
  } = useFormContext<HawbFormValues>()
  const { fields, append, remove } = useFieldArray({ control, name: 'dimensions' })
  const error = errors.dimensions?.message ?? errors.dimensions?.root?.message

  return (
    <div>
      <p className="mb-1 text-sm font-medium text-text">
        Dimensions {required && <span className="text-red-600">*</span>}
      </p>
      {/* narrow screens scroll the lines sideways instead of squeezing the boxes */}
      <div className="overflow-x-auto">
      <div className="min-w-[26rem]">
      <div className="grid grid-cols-[4rem_1fr_1fr_1fr_1fr_2rem] gap-2 text-xs text-text-muted">
        <span>Pieces</span>
        <span>L (cm)</span>
        <span>B (cm)</span>
        <span>H (cm)</span>
        <span>Actual kg</span>
        <span />
      </div>
      {fields.map((f, i) => (
        <div key={f.id} className="mt-1 grid grid-cols-[4rem_1fr_1fr_1fr_1fr_2rem] items-center gap-2">
          <input aria-label={`Line ${i + 1} pieces`} inputMode="numeric" className={box} {...register(`dimensions.${i}.pieces`)} />
          <input aria-label={`Line ${i + 1} length`} inputMode="decimal" className={box} {...register(`dimensions.${i}.length_cm`)} />
          <input aria-label={`Line ${i + 1} breadth`} inputMode="decimal" className={box} {...register(`dimensions.${i}.breadth_cm`)} />
          <input aria-label={`Line ${i + 1} height`} inputMode="decimal" className={box} {...register(`dimensions.${i}.height_cm`)} />
          <input aria-label={`Line ${i + 1} actual kg`} inputMode="decimal" className={box} {...register(`dimensions.${i}.actual_kg`)} />
          <button
            type="button"
            aria-label={`Remove line ${i + 1}`}
            disabled={fields.length === 1}
            onClick={() => remove(i)}
            className="flex size-8 items-center justify-center text-text-muted hover:text-red-600 disabled:opacity-30"
          >
            ✕
          </button>
        </div>
      ))}
      </div>
      </div>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => append({ ...emptyDimensionLine })}
          className="text-sm font-medium text-primary"
        >
          + Add line
        </button>
        {weights && (
          <p className="text-xs text-text-muted">
            Actual {weights.actual_kg ?? '—'} kg · Volumetric {weights.volumetric_kg ?? '—'} kg ·{' '}
            <span className="font-semibold text-text">Chargeable {weights.chargeable_kg} kg</span>
          </p>
        )}
      </div>
      {error && <p className="mt-1 text-sm text-red-600">{error}</p>}
    </div>
  )
}
