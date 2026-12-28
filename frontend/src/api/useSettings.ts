import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from './client'
import type { SettingOut, SettingPatch } from './types'

export function useSettings() {
  return useQuery({
    queryKey: ['settings'],
    queryFn: () => api.get<SettingOut[]>('/settings'),
  })
}

export function usePatchSetting() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ key, body }: { key: string; body: SettingPatch }) =>
      api.patch<SettingOut>(`/settings/${key}`, body),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['settings'] }),
  })
}
