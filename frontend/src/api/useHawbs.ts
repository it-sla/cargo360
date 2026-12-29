import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useDebouncedValue } from '../lib/useDebouncedValue'
import { api, getToken } from './client'
import type { HawbIn, HawbOut, HawbPatch, Page, PreviewIn, PreviewOut, WithWarnings } from './types'

export interface HawbListParams {
  q?: string
  date_from?: string
  date_to?: string
  customer_id?: number
  destination_airport_id?: number
  country_code?: string
  airline_id?: number
  ae_id?: number
  product_id?: number
  direction?: string
  freight_term?: string
  service?: string
  is_legacy?: boolean
  profit_negative?: boolean
  sort?: string
  page?: number
  page_size?: number
  [key: string]: string | number | boolean | undefined
}

export function useHawbList(params: HawbListParams) {
  return useQuery({
    queryKey: ['hawbs', params],
    queryFn: () => api.get<Page<HawbOut>>('/hawbs', params),
    placeholderData: (previous) => previous,
  })
}

export function useHawb(hawbNo: string | null) {
  return useQuery({
    queryKey: ['hawbs', 'detail', hawbNo],
    queryFn: () => api.get<HawbOut>(`/hawbs/${hawbNo}`),
    enabled: hawbNo !== null,
  })
}

export function usePatchHawb() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ hawbNo, body }: { hawbNo: string; body: HawbPatch }) =>
      api.patch<WithWarnings<HawbOut>>(`/hawbs/${hawbNo}`, body),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['mawbs'] })
      queryClient.invalidateQueries({ queryKey: ['hawbs'] })
    },
  })
}

export function useDeleteHawb() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (hawbNo: string) => api.delete<void>(`/hawbs/${hawbNo}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['mawbs'] })
      queryClient.invalidateQueries({ queryKey: ['hawbs'] })
    },
  })
}

/** The .xlsx endpoints are binary downloads behind auth, so they can't be a plain <a href>
 * — fetch with the token header and save the blob (05-frontend.md §4). */
async function downloadXlsx(
  path: string,
  query: URLSearchParams,
  filename: string,
  body?: unknown,
): Promise<void> {
  const base = import.meta.env.VITE_API_BASE_URL ?? '/api/v1'
  const qs = query.toString()
  const response = await fetch(`${base}${path}${qs ? `?${qs}` : ''}`, {
    method: body ? 'POST' : 'GET',
    headers: {
      Authorization: `Bearer ${getToken()}`,
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  })
  if (!response.ok) throw new Error('Export failed')
  const blob = await response.blob()
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}

export async function downloadHawbsExport(params: HawbListParams): Promise<void> {
  const query = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && key !== 'page' && key !== 'page_size') query.set(key, String(value))
  }
  await downloadXlsx('/hawbs/export.xlsx', query, 'hawbs.xlsx')
}

export interface Marking {
  consignee: string
  carrier: string
  flight: string
  mawb: string
  hawb: string
  destination: string
}

/** "Acme Co, NY" on 29 Dec 2026 → "Acme Co, NY 2026-12-29.xlsx" (the day it is downloaded). */
export function markingFileName(consignee: string, today = new Date()): string {
  // Windows rejects these characters in file names.
  const name = consignee.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80)
  const date = [today.getFullYear(), today.getMonth() + 1, today.getDate()]
    .map((n) => String(n).padStart(2, '0'))
    .join('-')
  return `${name || 'Marking'} ${date}.xlsx`
}

export async function downloadMarking(label: Marking): Promise<void> {
  await downloadXlsx('/marking/export.xlsx', new URLSearchParams(), markingFileName(label.consignee), label)
}

/** GET /hawbs/billing.xlsx — the billing detail report (ADR-039). Dates are yyyy-mm-dd. */
export async function downloadBillingReport(dateFrom: string, dateTo: string): Promise<void> {
  const query = new URLSearchParams({ date_from: dateFrom, date_to: dateTo })
  await downloadXlsx('/hawbs/billing.xlsx', query, `billing-${dateFrom}-to-${dateTo}.xlsx`)
}

export function useCreateHawb() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (body: HawbIn) => api.post<WithWarnings<HawbOut>>('/hawbs', body),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['inquiries'] }) // a linked one is now Won
      queryClient.invalidateQueries({ queryKey: ['mawbs'] })
      queryClient.invalidateQueries({ queryKey: ['hawbs'] })
    },
  })
}

/** Debounces `input` 300ms (05-frontend.md §3) and calls POST /calc/preview once it is
 * non-null. The caller decides when preview inputs are complete enough to be worth sending. */
export function usePreview(input: PreviewIn | null) {
  const debounced = useDebouncedValue(input, 300)
  const query = useQuery({
    queryKey: ['preview', debounced],
    queryFn: () => api.post<PreviewOut>('/calc/preview', debounced),
    enabled: debounced !== null,
    // Keeps the previous HAWB's numbers on screen while the next debounce settles, but must
    // not leak forward once the form is reset and there is nothing left to preview.
    placeholderData: (previous) => (debounced === null ? undefined : previous),
  })
  return { ...query, data: debounced === null ? undefined : query.data }
}
