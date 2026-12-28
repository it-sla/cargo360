import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from './client'
import type { MawbIn, MawbLookup, MawbOut, MawbPatch, Page, WithWarnings } from './types'

export interface MawbListParams {
  q?: string
  date_from?: string
  date_to?: string
  airline_id?: number
  console?: boolean
  page?: number
  page_size?: number
  [key: string]: string | number | boolean | undefined
}

export function useMawbList(params: MawbListParams) {
  return useQuery({
    queryKey: ['mawbs', 'list', params],
    queryFn: () => api.get<Page<MawbOut>>('/mawbs', params),
    placeholderData: (previous) => previous,
  })
}

export function useLookupMawb() {
  return useMutation({
    mutationFn: (mawbNo: string) => api.get<MawbLookup>(`/mawbs/lookup/${mawbNo}`),
  })
}

export function useCreateMawb() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (body: MawbIn) => api.post<MawbOut>('/mawbs', body),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['mawbs'] }),
  })
}

export function usePatchMawb() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ mawbNo, body }: { mawbNo: string; body: MawbPatch }) =>
      api.patch<WithWarnings<MawbOut>>(`/mawbs/${mawbNo}`, body),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['mawbs'] })
      queryClient.invalidateQueries({ queryKey: ['hawbs'] })
    },
  })
}
