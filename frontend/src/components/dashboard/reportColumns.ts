import type { MetricRow } from '../../api/types'
import { formatMoney } from '../../lib/format'

/** One extra column a report adds on top of the standard metric columns (06 §2). */
export interface ExtraColumn {
  header: string
  render: (row: MetricRow) => string
}

/** Profit in the comparison period for the same row (06 §3 `previous_period`); shown as-is, not computed (R4). */
export const PREVIOUS_PROFIT_COLUMN: ExtraColumn = {
  header: 'Prev. GRATE profit',
  render: (row) => (row.previous_period ? formatMoney(row.previous_period.profit) : '—'),
}
