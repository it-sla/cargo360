import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ApiError, api, getToken } from './client'
import type { ImportIssueOut, ImportReportOut } from './types'

/** POST /import/workbook is multipart, so it bypasses the JSON `api` client (05-frontend.md
 * §8, 04-api.md §4.9). */
async function uploadWorkbook(
  file: File,
  dryRun: boolean,
  importInquiries: boolean,
  skipErrors: boolean,
): Promise<ImportReportOut> {
  const base = import.meta.env.VITE_API_BASE_URL ?? '/api/v1'
  const form = new FormData()
  form.append('file', file)
  const response = await fetch(
    `${base}/import/workbook?dry_run=${dryRun}&import_inquiries=${importInquiries}&skip_errors=${skipErrors}`,
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${getToken()}` },
      body: form,
    },
  )
  const data = await response.json()
  if (!response.ok) {
    const error = data?.error ?? { code: 'UNKNOWN', message: response.statusText, field: null }
    throw new ApiError(response.status, error.code, error.message, error.field ?? null)
  }
  return data as ImportReportOut
}

export function useImportWorkbook() {
  return useMutation({
    mutationFn: ({
      file,
      dryRun,
      importInquiries,
      skipErrors = false,
    }: {
      file: File
      dryRun: boolean
      importInquiries: boolean
      skipErrors?: boolean
    }) => uploadWorkbook(file, dryRun, importInquiries, skipErrors),
  })
}

export function useImportIssues() {
  return useQuery({
    queryKey: ['import-issues'],
    queryFn: () => api.get<ImportIssueOut[]>('/import-issues'),
  })
}

export function useResolveImportIssue() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, mawbNo }: { id: number; mawbNo: string | null }) =>
      mawbNo === null
        ? api.post<ImportIssueOut>(`/import-issues/${id}/dismiss`)
        : api.post<ImportIssueOut>(`/import-issues/${id}/retry`, { mawb_no: mawbNo }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['import-issues'] }),
  })
}
