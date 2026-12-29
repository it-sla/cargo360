import type { MetricRow } from '../../api/types'
import { ExportButton } from '../../viewer/ExportButton'
import { exportXlsx } from '../../viewer/lib/exportXlsx'
import type { ExtraColumn } from './reportColumns'

interface Props {
  filename: string
  label?: string
  rows: MetricRow[]
  extraColumns?: ExtraColumn[]
}

const num = (v: string | null) => (v === null || v === '' ? null : Number(v))

/** Client-side export of the rows already loaded, with real Excel number formats. */
export function ExportExcelButton({ label, filename, rows, extraColumns = [], hideUps }: Props & { hideUps?: boolean }) {
  function handleExport() {
    const data = rows.map((row) => {
      const record: Record<string, string | number | null> = {
        Label: row.label,
        Shipments: row.shipments,
        MAWBs: row.mawbs,
        'Chargeable kg': num(row.chargeable_kg),
        'Freight Revenue': num(row.freight_revenue),
        'MAWB fee': num(row.mawb_fee),
        'GRATE Profit': num(row.profit),
        ...(hideUps ? {} : { 'UPS Share': num(row.ups_share) }),
        'STPL Profit': num(row.our_profit),
        'Margin %': row.margin_pct ? Number(row.margin_pct) / 100 : null,
      }
      for (const column of extraColumns) record[column.header] = column.render(row)
      return record
    })
    exportXlsx(filename.replace(/\.xlsx$/, ''), [
      {
        name: 'Report',
        rows: data,
        formats: {
          Shipments: 'integer',
          MAWBs: 'integer',
          'Chargeable kg': 'decimal',
          'Freight Revenue': 'currency',
          'MAWB fee': 'currency',
          'GRATE Profit': 'currency',
          'UPS Share': 'currency',
          'STPL Profit': 'currency',
          'Margin %': 'percent',
        },
      },
    ])
  }

  return <ExportButton label={label} onExport={handleExport} />
}
