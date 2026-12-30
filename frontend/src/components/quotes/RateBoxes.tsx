import { Field } from '../ui/Field'

/** Boxes shared by the Calculator tab and the inquiry form, so both offer the same choices. */
export const ZONES = [
  ['NORMAL', 'Normal'],
  ['B1', 'B1'],
  ['B2', 'B2'],
  ['B3', 'B3'],
]
const SURCHARGES = [
  ['residential', 'Residential', '$160'],
  ['lift_gate', 'Lift gate', '$150'],
  ['forwarding', 'Forwarding', '$0.10/kg'],
]
const DECIMAL = /^\d{1,6}(\.\d{0,2})?$/
export const badDecimal = (v: string) =>
  v !== '' && !DECIMAL.test(v) ? 'Numbers only, 2 decimals at most' : undefined
export const calcInput =
  'h-10 w-full rounded-md border border-border px-3 text-sm tabular-nums disabled:cursor-not-allowed disabled:opacity-60'

/** A radio group drawn as one row of buttons: every choice is visible, one click to change. */
export function Segmented(props: {
  legend: string
  name: string
  options: string[][]
  value: string
  onChange: (v: string) => void
  disabled?: boolean
}) {
  return (
    <fieldset disabled={props.disabled} className="disabled:opacity-50">
      <legend className="mb-1 text-sm font-medium text-text">{props.legend}</legend>
      <div className="flex rounded-md border border-border p-0.5">
        {props.options.map(([code, label]) => (
          <label key={code} className="flex-1">
            <input
              type="radio"
              name={props.name}
              value={code}
              checked={props.value === code}
              onChange={() => props.onChange(code)}
              className="peer sr-only"
            />
            <span className="flex h-9 cursor-pointer items-center justify-center rounded px-2 text-sm text-text-muted transition-colors duration-150 hover:text-text peer-checked:bg-primary peer-checked:font-medium peer-checked:text-primary-foreground peer-focus-visible:outline-2 peer-focus-visible:outline-accent">
              {label}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}

export function CountrySelect({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <Field label="Destination country" htmlFor="calc_country">
      <select id="calc_country" className={calcInput} value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="US">USA</option>
      </select>
    </Field>
  )
}

export function MoneyBox(props: { label: string; id: string; value: string; onChange: (v: string) => void }) {
  return (
    <Field label={props.label} htmlFor={props.id} error={badDecimal(props.value)}>
      <input
        id={props.id}
        inputMode="decimal"
        placeholder="0.00"
        autoComplete="off"
        className={calcInput}
        value={props.value}
        onChange={(e) => props.onChange(e.target.value)}
      />
    </Field>
  )
}

export function SurchargeTicks({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  return (
    <fieldset className="grid gap-2 sm:grid-cols-3">
      <legend className="sr-only">Surcharges</legend>
      {SURCHARGES.map(([code, label, price]) => (
        <label
          key={code}
          className="flex cursor-pointer items-start gap-2 rounded-md border border-border p-3 text-sm text-text transition-colors duration-150 has-checked:border-accent"
        >
          <input
            type="checkbox"
            className="mt-0.5 size-4 accent-accent"
            checked={value.includes(code)}
            onChange={(e) => onChange(e.target.checked ? [...value, code] : value.filter((c) => c !== code))}
          />
          <span>
            {label}
            <span className="block text-xs text-text-muted">{price}</span>
          </span>
        </label>
      ))}
    </fieldset>
  )
}
