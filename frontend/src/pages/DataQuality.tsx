import { useState } from 'react'
import { toast } from 'sonner'
import { ApiError } from '../api/client'
import type { ImportIssueOut } from '../api/types'
import { useImportIssues, useResolveImportIssue } from '../api/useImport'
import { RepeatedNames } from '../components/RepeatedNames'
import { SubNav } from '../components/SubNav'
import { Badge } from '../components/ui/Badge'
import { Button } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { ADMIN_TABS } from '../lib/subNavTabs'

/** Raw cells are keyed by the workbook's own header text (spacing varies by year). */
function cell(issue: ImportIssueOut, header: string): string {
  const key = Object.keys(issue.raw).find((k) => k.trim().toLowerCase() === header.toLowerCase())
  const value = key ? issue.raw[key] : null
  return value === null || value === undefined ? '' : String(value).slice(0, header === 'Date' ? 10 : 40)
}

function IssueRow({ issue }: { issue: ImportIssueOut }) {
  const [mawbNo, setMawbNo] = useState(cell(issue, 'MAWB'))
  const resolve = useResolveImportIssue()

  async function run(target: string | null) {
    try {
      await resolve.mutateAsync({ id: issue.id, mawbNo: target })
      toast.success(target === null ? 'Dismissed' : `${issue.hawb_no} imported`)
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : 'Could not update this row')
    }
  }

  return (
    <tr className="border-b border-border last:border-0">
      <td className="px-3 py-1.5">{issue.source_file}</td>
      <td className="px-3 py-1.5">{issue.excel_row}</td>
      <td className="px-3 py-1.5">
        <Badge variant="destructive">{issue.code}</Badge>
        <div className="text-xs text-text-muted">{issue.message}</div>
      </td>
      <td className="max-w-[260px] px-3 py-1.5 text-xs text-text-muted">
        {issue.remarks ?? '—'}
      </td>
      <td className="px-3 py-1.5 font-medium">{issue.hawb_no}</td>
      <td className="px-3 py-1.5">{cell(issue, 'Date')}</td>
      <td className="px-3 py-1.5">{cell(issue, 'SHIPPER')}</td>
      <td className="px-3 py-1.5">{cell(issue, 'Chargeable Weight (Kg)')}</td>
      <td className="px-3 py-1.5">
        <input
          value={mawbNo}
          onChange={(e) => setMawbNo(e.target.value)}
          placeholder="160-12345678"
          aria-label={`Corrected MAWB for ${issue.hawb_no}`}
          className="w-36 rounded border border-border bg-surface px-2 py-1 text-sm"
        />
      </td>
      <td className="flex gap-2 px-3 py-1.5">
        <Button
          size="sm"
          onClick={() => run(mawbNo.trim())}
          disabled={!/^\d{3}-\d{8}$/.test(mawbNo.trim())}
          loading={resolve.isPending}
        >
          Retry
        </Button>
        <Button size="sm" variant="secondary" onClick={() => run(null)} loading={resolve.isPending}>
          Dismiss
        </Button>
      </td>
    </tr>
  )
}

/** /admin/data-quality (07-excel-import.md §8): rows an import parked, fixed by hand here. */
export function DataQuality() {
  const issues = useImportIssues()
  const rows = issues.data ?? []

  return (
    <div className="p-6">
      <SubNav items={ADMIN_TABS} />
      <h1 className="mb-4 text-xl font-semibold text-text">Data quality</h1>
      {rows.length === 0 ? (
        <Card className="p-4 text-sm text-text-muted">
          {issues.isLoading ? 'Loading…' : 'No open issues. Rows the importer could not load appear here.'}
        </Card>
      ) : (
        <Card className="overflow-auto">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="border-b border-border bg-surface-muted text-left text-text-muted">
                {['File', 'Row', 'Problem', 'Remarks', 'HAWB', 'Date', 'Shipper', 'Kg', 'Corrected MAWB', ''].map(
                  (h) => (
                    <th key={h} className="px-3 py-2 font-medium">
                      {h}
                    </th>
                  ),
                )}
              </tr>
            </thead>
            <tbody>
              {rows.map((issue) => (
                <IssueRow key={issue.id} issue={issue} />
              ))}
            </tbody>
          </table>
        </Card>
      )}
      <RepeatedNames />
    </div>
  )
}
