import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from './client'
import type { Page, UserCreate, UserOut, UserPatch } from './types'

export function useUsers() {
  return useQuery({
    queryKey: ['users'],
    queryFn: () => api.get<Page<UserOut>>('/users', { page_size: 200 }),
  })
}

export function useCreateUser() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (body: UserCreate) => api.post<UserOut>('/users', body),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['users'] }),
  })
}

export function usePatchUser() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, body }: { id: number; body: UserPatch }) =>
      api.patch<UserOut>(`/users/${id}`, body),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['users'] }),
  })
}
