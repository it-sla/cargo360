import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from './client'
import type { MonthlyTargetIn, MonthlyTargetOut } from './types'

export function useTargets(year: number) {
  return useQuery({
    queryKey: ['targets', year],
    queryFn: () => api.get<MonthlyTargetOut[]>('/targets', { year }),
  })
}

export function useUpsertTarget() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ month, body }: { month: string; body: MonthlyTargetIn }) =>
      api.put<MonthlyTargetOut>(`/targets/${month}`, body),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['targets'] }),
  })
}
