import type { Marking } from '../api/useHawbs'

/** What staff type: numbers and pieces apart. The label joins them in the Excel's format. */
export interface MarkingForm {
  consignee: string
  carrier: string
  flight: string
  mawb_no: string
  mawb_pieces: string
  hawb_no: string
  hawb_pieces: string
  destination: string
}

/** Letters and digits only, with a dash after the first three. */
export function dashed(value: string): string {
  const raw = value.replace(/[^0-9a-z]/gi, '').toUpperCase().slice(0, 11)
  return raw.length > 3 ? `${raw.slice(0, 3)}-${raw.slice(3)}` : raw
}

const join = (number: string, pieces: string) => (pieces ? `${number} / ${pieces}` : number)

/** "123-12345678" prints as "123 - 1234 5678", "123-4567890T" as "123 456 7890T". */
export function toLabel({ mawb_no, mawb_pieces, hawb_no, hawb_pieces, ...rest }: MarkingForm): Marking {
  const mawb = mawb_no.replace(/^(\w{3})-(\w{4})(\w+)$/, '$1 - $2 $3').replace(/^(\w{3})-/, '$1 - ')
  const hawb = hawb_no.replace(/^(\w{3})-(\w{3})(\w+)$/, '$1 $2 $3').replace('-', ' ')
  return { ...rest, mawb: join(mawb, mawb_pieces), hawb: join(hawb, hawb_pieces) }
}

export function toForm({ mawb, hawb, ...rest }: Marking): MarkingForm {
  const [mawbNo, mawbPieces = ''] = mawb.split('/')
  const [hawbNo, hawbPieces = ''] = hawb.split('/')
  return {
    ...rest,
    mawb_no: dashed(mawbNo),
    mawb_pieces: mawbPieces.trim(),
    hawb_no: dashed(hawbNo),
    hawb_pieces: hawbPieces.trim(),
  }
}
