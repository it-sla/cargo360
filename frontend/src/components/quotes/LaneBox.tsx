import { toast } from 'sonner'
import { ApiError } from '../../api/client'
import { useCreateMaster, useMasterList } from '../../api/useMasters'
import type { AirportOut } from '../../api/types'
import { Field } from '../ui/Field'
import { calcInput } from './RateBoxes'

export type LaneState = 'empty' | 'ok' | 'not-ready'

/** Finds the one saved airport for a typed code, so LAX is never stored in two spellings. */
export function useLane(code: string) {
  const list = useMasterList('airports', { q: code, active: 'all', page_size: 100 }, code.length === 3)
  const airport =
    code.length === 3 && !list.isPlaceholderData
      ? (list.data?.items as AirportOut[] | undefined)?.find((a) => a.code === code)
      : undefined
  const state: LaneState =
    code === '' ? 'empty' : airport?.is_active && code !== 'KTM' ? 'ok' : 'not-ready'
  return { airport, state, loading: list.isFetching, error: list.error, refetch: list.refetch }
}

/** The lane: always from KTM, to a 3-letter airport code. Small letters turn into capitals. */
export function LaneBox({ value, onChange, lane }: {
  value: string
  onChange: (code: string) => void
  lane: ReturnType<typeof useLane>
}) {
  const create = useCreateMaster('airports')
  const { airport, loading, error } = lane

  async function add() {
    try {
      await create.mutateAsync({ code: value })
      toast.success(`${value} added`)
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : `Could not add ${value}`)
    }
  }

  return (
    <Field label="Lane" htmlFor="calc_lane">
      <div className="flex items-center gap-2">
        <span className="shrink-0 text-sm text-text-muted">KTM →</span>
        <input
          id="calc_lane"
          className={calcInput}
          placeholder="LAX"
          autoComplete="off"
          aria-describedby="calc_lane_note"
          value={value}
          onChange={(e) => onChange(e.target.value.replace(/[^a-z]/gi, '').slice(0, 3).toUpperCase())}
        />
      </div>
      <div id="calc_lane_note" role="status" className="mt-1 text-xs text-text-muted">
        {value === '' ? (
          'Optional. 3-letter airport code.'
        ) : value.length < 3 ? (
          'Type all 3 letters.'
        ) : value === 'KTM' ? (
          <span className="text-destructive">The lane starts at KTM. Type the destination.</span>
        ) : airport ? (
          !airport.is_active ? (
            <span className="text-destructive">{value} is switched off in Masters.</span>
          ) : airport.country_code && airport.country_code !== 'US' ? (
            <span className="text-destructive">{value} is not in the USA. These prices are for the USA.</span>
          ) : (
            airport.city ?? `KTM → ${value}`
          )
        ) : loading ? (
          'Checking…'
        ) : error ? (
          <button type="button" className="underline" onClick={() => lane.refetch()}>Could not check {value}. Try again</button>
        ) : (
          <>
            {value} is not saved yet. Check the spelling, or{' '}
            <button type="button" className="font-medium text-text underline" disabled={create.isPending} onClick={add}>
              add {value}
            </button>
          </>
        )}
      </div>
    </Field>
  )
}
