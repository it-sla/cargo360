import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from './client'
import type { NotificationsOut } from './types'

const KEY = ['notifications']

export function useNotifications(category?: string) {
  return useQuery({
    queryKey: [...KEY, category ?? 'all'],
    queryFn: () => api.get<NotificationsOut>('/notifications', category ? { category } : {}),
    refetchInterval: 60_000,
  })
}

/** Every mutation refreshes the list so the unread badge stays right. */
function useRefreshing<V>(fn: (v: V) => Promise<unknown>) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: fn,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: KEY }),
  })
}

export const useMarkSeen = () =>
  useRefreshing((keys: string[]) => api.post('/notifications/seen', { keys }))
export const useMarkAllSeen = () => useRefreshing(() => api.post('/notifications/seen-all'))
export const useSnooze = () =>
  useRefreshing((v: { key: string; days: number | null }) => api.post('/notifications/snooze', v))
