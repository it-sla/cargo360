import { useEffect } from 'react'
import { useFormContext } from 'react-hook-form'
import { useMasterList } from '../../api/useMasters'
import type { HawbFormValues } from '../../lib/hawbSchema'
import { Field } from '../ui/Field'

/** The consignee's postal code (Q62): required on every HAWB. Pre-filled from the chosen
 * consignee when it already has one; whatever is typed is saved onto the party on Save.
 * A code given on the linked inquiry is newer than the stored one, so it wins (Q71). */
export function ConsigneePostal({ inquiryPostal, required = true }: { inquiryPostal?: string | null; required?: boolean }) {
  const {
    register,
    watch,
    setValue,
    formState: { errors },
  } = useFormContext<HawbFormValues>()
  const id = watch('consignee_id')
  // looked up by id, so it is found however many parties have a similar name
  const { data } = useMasterList('parties', { id, active: 'all' }, !!id) // 0 = a typed name that is not saved yet
  const stored = (data?.items as { id: number; postal_code: string | null }[] | undefined)?.find(
    (p) => p.id === id,
  )?.postal_code

  // A new consignee never inherits the previous one's postal code (it would be saved onto the
  // wrong party): clear it when the consignee changes, then fill in the stored one.
  useEffect(() => {
    setValue('consignee_postal', inquiryPostal || stored || '')
    // Re-runs when a different consignee is picked or its stored code arrives.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, stored, inquiryPostal])

  return (
    <Field label="Consignee postal code" required={required} error={errors.consignee_postal?.message} htmlFor="consignee_postal">
      <input
        id="consignee_postal"
        className="w-full rounded-md border border-border px-3 py-2 text-sm uppercase"
        {...register('consignee_postal')}
      />
    </Field>
  )
}
