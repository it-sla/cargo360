import * as XLSX from 'xlsx'

/** Client-side Excel export from rows already loaded on the page (05-frontend.md §1, 06 §6). */
export function exportRowsToExcel(filename: string, rows: Record<string, unknown>[]) {
  const sheet = XLSX.utils.json_to_sheet(rows)
  const workbook = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(workbook, sheet, 'Report')
  XLSX.writeFile(workbook, filename)
}
