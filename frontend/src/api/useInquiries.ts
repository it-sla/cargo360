import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useDebouncedValue } from '../lib/useDebouncedValue'
import { api } from './client'
import type { InquiryCounts, InquiryDetail, InquiryIn, InquiryOut, InquiryPatch, LostIn, Page, PipelineBoardOut, SellingIn, SellingOut } from './types'

export interface InquiryListParams {
  status?: string
  ae_id?: number
  date_from?: string
  date_to?: string
  destination_airport_id?: number
  q?: string
  needs_entry?: string
  [key: string]: string | number | undefined
}

function invalidate(queryClient: ReturnType<typeof useQueryClient>) {
  queryClient.invalidateQueries({ queryKey: ['inquiries'] })
  queryClient.invalidateQueries({ queryKey: ['quotes'] }) // the inquiry form saves quotes too
}

export function useInquiryList(params: InquiryListParams) {
  return useQuery({
    queryKey: ['inquiries', params],
    queryFn: () => api.get<Page<InquiryOut>>('/inquiries', params),
    placeholderData: (previous) => previous,
  })
}

export function useInquiryCounts(params: InquiryListParams) {
  return useQuery({
    queryKey: ['inquiries', 'counts', params],
    queryFn: () => api.get<InquiryCounts>('/inquiries/counts', params),
    placeholderData: (previous) => previous,
  })
}

export function usePipelineBoard(params: InquiryListParams) {
  return useQuery({
    queryKey: ['inquiries', 'pipeline', params],
    queryFn: () => api.get<PipelineBoardOut>('/inquiries/pipeline', params),
    placeholderData: (previous) => previous,
  })
}

export function useInquiry(id: number | null) {
  return useQuery({
    queryKey: ['inquiries', id],
    queryFn: () => api.get<InquiryDetail>(`/inquiries/${id}`),
    enabled: id !== null,
  })
}

/** Live weight and selling total for the inquiry form; null while there is nothing to work out. */
export function useSelling(input: SellingIn | null) {
  const debounced = useDebouncedValue(input, 300)
  const query = useQuery({
    queryKey: ['selling', debounced],
    queryFn: () => api.post<SellingOut>('/calc/selling', debounced),
    enabled: debounced !== null,
    placeholderData: (previous) => (debounced === null ? undefined : previous),
  })
  return { ...query, data: input === null || debounced === null ? undefined : query.data }
}

export function useCreateInquiry() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (body: InquiryIn) => api.post<InquiryOut>('/inquiries', body),
    onSuccess: () => invalidate(queryClient),
  })
}

export function usePatchInquiry() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, body }: { id: number; body: InquiryPatch }) =>
      api.patch<InquiryOut>(`/inquiries/${id}`, body),
    onSuccess: () => invalidate(queryClient),
  })
}

export function useMarkInquiryLost() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, body }: { id: number; body: LostIn }) =>
      api.post<InquiryOut>(`/inquiries/${id}/lost`, body),
    onSuccess: () => invalidate(queryClient),
  })
}

export function useReopenInquiry() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: number) => api.post<InquiryOut>(`/inquiries/${id}/reopen`),
    onSuccess: () => invalidate(queryClient),
  })
}

/** INQUIRY → PIPELINE, or INQUIRY/PIPELINE → WON. */
export function useMoveInquiry() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, to }: { id: number; to: 'pipeline' | 'won' }) =>
      api.post<InquiryOut>(`/inquiries/${id}/${to}`),
    onSuccess: () => invalidate(queryClient),
  })
}
