import { Upload } from 'lucide-react'
import { useRef, useState } from 'react'
import { toast } from 'sonner'
import { ApiError } from '../api/client'
import type { ImportReportOut } from '../api/types'
import { useImportWorkbook } from '../api/useImport'
import { SubNav } from '../components/SubNav'
import { ADMIN_TABS } from '../lib/subNavTabs'
import { Badge } from '../components/ui/Badge'
import { Button } from '../components/ui/Button'
import { Card } from '../components/ui/Card'

const COUNT_LABELS: [keyof ImportReportOut['counts'], string][] = [
  ['hawbs_created', 'HAWBs created'],
  ['hawbs_updated', 'HAWBs updated (re-import)'],
  ['hawbs_skipped_in_app', 'HAWBs skipped (edited in app)'],
  ['mawbs_created', 'MAWBs created'],
  ['hawbs_skipped_existing', 'HAWBs skipped (already existed)'],
  ['rows_skipped_blank', 'Rows skipped (blank)'],
  ['inquiries_created', 'Inquiries created'],
  ['inquiries_skipped_existing', 'Inquiries skipped (duplicate)'],
  ['inquiries_skipped_other_year', 'Inquiries skipped (other year)'],
  ['targets_upserted', 'Targets upserted'],
  ['customers_created', 'Customers created'],
  ['parties_created', 'Parties created'],
  ['airports_created', 'Airports created'],
  ['products_created', 'Products created'],
  ['aes_created', 'AEs created'],
  ['issues_recorded', 'Rows sent to Data quality'],
]

function ReportTable<T extends object>({
  title,
  rows,
  columns,
}: {
  title: string
  rows: T[]
  columns: (keyof T & string)[]
}) {
  if (rows.length === 0) return null
  return (
    <Card className="overflow-auto">
      <div className="border-b border-border px-3 py-2 text-sm font-semibold text-text">
        {title} ({rows.length})
      </div>
      <table className="w-full border-collapse text-sm">
        <thead>
          <tr className="border-b border-border bg-surface-muted text-left text-text-muted">
            {columns.map((c) => (
              <th key={c} className="px-3 py-2 font-medium capitalize">
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={i} className="border-b border-border last:border-0">
              {columns.map((c) => (
                <td key={c} className="px-3 py-1.5">
                  {String(row[c] ?? '')}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  )
}

/** /admin/import (05-frontend.md §8): file picker -> dry run -> report -> commit. */
export function Import() {
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [file, setFile] = useState<File | null>(null)
  const [importInquiries, setImportInquiries] = useState(true)
  const [skipErrors, setSkipErrors] = useState(false)
  const [report, setReport] = useState<ImportReportOut | null>(null)
  const uploadWorkbook = useImportWorkbook()

  async function runDryRun() {
    if (!file) return
    try {
      const result = await uploadWorkbook.mutateAsync({ file, dryRun: true, importInquiries })
      setReport(result)
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : 'Could not read this file')
    }
  }

  async function commit() {
    if (!file) return
    try {
      const result = await uploadWorkbook.mutateAsync({
        file,
        dryRun: false,
        importInquiries,
        skipErrors,
      })
      setReport(result)
      toast.success('Import committed')
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : 'Could not commit the import')
    }
  }

  const hasErrors = (report?.errors.length ?? 0) > 0 && !skipErrors

  return (
    <div className="p-6">
      <SubNav items={ADMIN_TABS} />
      <h1 className="mb-4 text-xl font-semibold text-text">Workbook import</h1>

      <Card className="mb-4 flex items-center gap-3 p-4">
        <input
          ref={fileInputRef}
          type="file"
          accept=".xlsx"
          onChange={(e) => {
            setFile(e.target.files?.[0] ?? null)
            setReport(null)
          }}
          className="text-sm"
        />
        <label className="flex items-center gap-1.5 text-sm text-text-muted">
          <input
            type="checkbox"
            checked={importInquiries}
            onChange={(e) => setImportInquiries(e.target.checked)}
            className="h-4 w-4 cursor-pointer rounded border-border accent-accent"
          />
          Import inquiries sheet
        </label>
        <label className="flex items-center gap-1.5 text-sm text-text-muted">
          <input
            type="checkbox"
            checked={skipErrors}
            onChange={(e) => setSkipErrors(e.target.checked)}
            className="h-4 w-4 cursor-pointer rounded border-border accent-accent"
          />
          Commit valid rows; send errors to Data quality
        </label>
        <Button
          variant="secondary"
          onClick={runDryRun}
          disabled={!file}
          loading={uploadWorkbook.isPending}
        >
          <Upload size={14} aria-hidden="true" />
          Dry run
        </Button>
        {report && (
          <Button onClick={commit} disabled={hasErrors} loading={uploadWorkbook.isPending}>
            Commit import
          </Button>
        )}
        {report && !report.dry_run && <Badge variant="success">Committed</Badge>}
        {report?.detected_year && <Badge variant="accent">Detected year: {report.detected_year}</Badge>}
      </Card>

      {report && (
        <div className="space-y-4">
          <Card className="grid grid-cols-2 gap-3 p-4 md:grid-cols-4">
            {COUNT_LABELS.map(([key, label]) => (
              <div key={key}>
                <div className="text-xs text-text-muted">{label}</div>
                <div className="text-lg font-semibold">{report.counts[key]}</div>
              </div>
            ))}
          </Card>

          {Object.keys(report.checks).length > 0 && (
            <Card className="flex gap-6 p-4 text-sm">
              {Object.entries(report.checks).map(([k, v]) => (
                <div key={k}>
                  <span className="text-text-muted">{k}: </span>
                  <span className="font-medium">{v}</span>
                </div>
              ))}
            </Card>
          )}

          <ReportTable
            title="Errors"
            rows={report.errors}
            columns={['sheet', 'row', 'code', 'message']}
          />
          <ReportTable
            title="Warnings"
            rows={report.warnings}
            columns={['sheet', 'row', 'code', 'message']}
          />
          <ReportTable title="Fixes" rows={report.fixes} columns={['sheet', 'row', 'field', 'from', 'to']} />
          <ReportTable
            title="Changes (re-import overwrote these fields)"
            rows={report.changes}
            columns={['hawb_no', 'field', 'from', 'to']}
          />
        </div>
      )}
    </div>
  )
}
