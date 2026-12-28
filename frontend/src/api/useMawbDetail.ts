import { useQuery } from '@tanstack/react-query'
import { api } from './client'
import type { MawbDetail } from './types'

export function useMawbDetail(mawbNo: string | null) {
  return useQuery({
    queryKey: ['mawbs', 'detail', mawbNo],
    queryFn: () => api.get<MawbDetail>(`/mawbs/${mawbNo}`),
    enabled: mawbNo !== null,
  })
}
