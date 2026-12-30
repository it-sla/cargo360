import { z } from 'zod'

/** Mirrors docs/02-business-rules.md §5. The backend is the real authority — these are
 * client-side checks for immediate feedback, not a substitute for its validation. */

const money = z
  .string()
  .refine((v) => v === '' || /^\d{1,10}(\.\d{1,2})?$/.test(v), 'Must be a non-negative amount, max 2 decimals')

const todayPlus30 = () => {
  const d = new Date()
  d.setDate(d.getDate() + 30)
  return d.toISOString().slice(0, 10)
}

/** 02-business-rules.md §5.1: the customer delivers to the airport themselves, so pick-up,
 * document prep and export customs clearance are never charged for these two services. */
export function isAirportOrigin(service: string | null): boolean {
  return service === 'ATD' || service === 'ATA'
}

/** New HAWB numbers (Q62): 10 characters — 10 digits, or 9 digits followed by T. */
export const NEW_HAWB_NO = /^([0-9]{10}|[0-9]{9}T)$/
/** Postal code (Q62): a plain entry with light checks — 3-10 letters/digits, spaces or hyphens. */
export const POSTAL_CODE = /^[A-Za-z0-9][A-Za-z0-9 -]{1,8}[A-Za-z0-9]$/

/** One dimension line (Q62): `pieces` boxes of L × B × H cm weighing `actual_kg` together. */
const dimensionLine = z.object({
  pieces: z.string(),
  length_cm: z.string(),
  breadth_cm: z.string(),
  height_cm: z.string(),
  actual_kg: z.string(),
})
export type DimensionLineValues = z.infer<typeof dimensionLine>
export const emptyDimensionLine: DimensionLineValues = {
  pieces: '1',
  length_cm: '',
  breadth_cm: '',
  height_cm: '',
  actual_kg: '',
}

export const positive = (v: string, max = 8) =>
  new RegExp(`^\\d{1,${max}}(\\.\\d{1,2})?$`).test(v) && Number(v) > 0

/** A line is complete when every box is a valid positive number (pieces: whole, at least 1). */
export function lineIsComplete(l: DimensionLineValues): boolean {
  return (
    /^[1-9]\d*$/.test(l.pieces) &&
    positive(l.length_cm, 6) && // the API takes at most 8 digits in all, 2 of them decimals
    positive(l.breadth_cm, 6) &&
    positive(l.height_cm, 6) &&
    positive(l.actual_kg)
  )
}

/** `strictHawbNo` is true on the Entry screen (new HAWBs) and false on the detail screen,
 * where the number is read-only and old numbers don't follow the new 10-character rule. */
export function makeHawbSchema(strictHawbNo: boolean) {
  return z
    .object({
      hawb_no: z
        .string()
        .trim()
        .toUpperCase()
        .regex(
          strictHawbNo ? NEW_HAWB_NO : /^[0-9A-Z]{6,20}$/,
          strictHawbNo ? '10 digits, or 9 digits followed by T' : 'Uppercase letters/digits, 6-20 characters',
        ),
      booking_date: z
        .string()
        .min(1, 'Required')
        .refine((v) => v <= todayPlus30(), 'Cannot be more than 30 days in the future'),
      direction: z.enum(['EXPORT', 'IMPORT']),
      freight_term: z.enum(['PP', 'FC', 'IFC']),
      incoterm: z.enum(['DDP', 'DDU']).nullable(),
      // Nullable so an unselected <select> ("—") is representable; required via .refine below.
      service: z.enum(['DTD', 'DTA', 'ATD', 'ATA']).nullable(),
      won_type: z.enum(['LOCAL', 'NOMINATED']),
      // The shipper is the customer (Q62): there is no separate customer field.
      shipper_id: z.number({ error: 'Required' }).nullable(),
      consignee_id: z.number({ error: 'Required' }).nullable(),
      /** The consignee's postal code (Q62): required; saved onto the party if it changed. */
      consignee_postal: z.string().trim(),
      destination_airport_id: z.number({ error: 'Required' }).nullable(),
      product_id: z.number().nullable(),
      ae_id: z.number().nullable(),
      /** An old imported row has no dimension lines: weight, pieces and af are typed instead. */
      manual: z.boolean(),
      dimensions: z.array(dimensionLine),
      chargeable_kg: z.string(),
      pieces: z.string(),
      af: money,
      selling_rate: money,
      fuel: money,
      mawb_fee_overridden: z.boolean(),
      mawb_fee: money,
      inquiry_id: z.number().nullable(),
      remarks: z.string(),
      delivered_on: z.string(),
    })
    .refine((data) => data.delivered_on === '' || data.delivered_on >= data.booking_date, {
      message: 'Cannot be before the booking date',
      path: ['delivered_on'],
    })
    .refine((data) => data.shipper_id !== null, { message: 'Required', path: ['shipper_id'] })
    .refine((data) => data.consignee_id !== null, { message: 'Required', path: ['consignee_id'] })
    .refine((data) => data.destination_airport_id !== null, {
      message: 'Required',
      path: ['destination_airport_id'],
    })
    .refine((data) => data.service !== null, { message: 'Required', path: ['service'] })
    .refine((data) => data.freight_term !== 'PP' || data.incoterm !== null || data.manual, {
      message: 'Choose DDP or DDU',
      path: ['incoterm'],
    })
    .refine((data) => !data.mawb_fee_overridden || data.mawb_fee !== '', {
      message: 'Required when overridden',
      path: ['mawb_fee'],
    })
    .superRefine((data, ctx) => {
      // New HAWBs must have it; on the detail screen an old consignee may still lack one.
      if ((strictHawbNo || data.consignee_postal !== '') && !POSTAL_CODE.test(data.consignee_postal)) {
        ctx.addIssue({
          code: 'custom',
          message: 'Required — 3 to 10 letters, digits, spaces or hyphens',
          path: ['consignee_postal'],
        })
      }
      if (data.af === '') {
        ctx.addIssue({ code: 'custom', message: 'Required', path: ['af'] })
      }
      if (data.manual) {
        if (!positive(data.chargeable_kg)) {
          ctx.addIssue({ code: 'custom', message: 'Must be greater than 0', path: ['chargeable_kg'] })
        }
        if (data.pieces !== '' && !/^\d+$/.test(data.pieces)) {
          ctx.addIssue({ code: 'custom', message: 'Must be a whole number', path: ['pieces'] })
        }
        return
      }
      if (data.dimensions.length === 0 || !data.dimensions.every(lineIsComplete)) {
        ctx.addIssue({
          code: 'custom',
          message: 'Fill every dimension line (pieces, L, B, H and actual kg)',
          path: ['dimensions'],
        })
      }
      if (!positive(data.selling_rate, 6)) {
        ctx.addIssue({ code: 'custom', message: 'Required — must be greater than 0', path: ['selling_rate'] })
      }
    })
}

export const hawbFormSchema = makeHawbSchema(true)
export const hawbEditSchema = makeHawbSchema(false)

export type HawbFormValues = z.infer<typeof hawbFormSchema>

export const emptyHawbForm: HawbFormValues = {
  hawb_no: '',
  booking_date: new Date().toISOString().slice(0, 10),
  direction: 'EXPORT',
  freight_term: 'PP',
  incoterm: null,
  service: null,
  won_type: 'LOCAL',
  shipper_id: null,
  consignee_id: null,
  consignee_postal: '',
  destination_airport_id: null,
  product_id: null,
  ae_id: null,
  manual: false,
  dimensions: [{ ...emptyDimensionLine }],
  chargeable_kg: '',
  pieces: '',
  af: '',
  selling_rate: '',
  fuel: '',
  mawb_fee_overridden: false,
  mawb_fee: '',
  inquiry_id: null,
  remarks: '',
  delivered_on: '',
}
