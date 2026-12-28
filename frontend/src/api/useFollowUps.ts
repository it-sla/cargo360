import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from './client'
import type { FollowUpOut } from './types'

/** ADR-042 / 04-api.md §4.12: Admin → Analyst follow-ups. */
export function useFollowUps(resolved: boolean) {
  return useQuery({
    queryKey: ['follow-ups', resolved],
    queryFn: () => api.get<FollowUpOut[]>('/follow-ups', { resolved }),
  })
}

function useFollowUpMutation<V>(fn: (vars: V) => Promise<FollowUpOut>) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: fn,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['follow-ups'] }),
  })
}

export const useAddFollowUp = () =>
  useFollowUpMutation((body: { hawb_no: string | null; issue: string }) =>
    api.post<FollowUpOut>('/follow-ups', body),
  )

export const useSaveFollowUpNote = () =>
  useFollowUpMutation(({ id, note }: { id: number; note: string }) =>
    api.patch<FollowUpOut>(`/follow-ups/${id}`, { note }),
  )

export const useResolveFollowUp = () =>
  useFollowUpMutation((id: number) => api.post<FollowUpOut>(`/follow-ups/${id}/resolve`))
