import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from './client'
import type { Service, ServiceChargeDefaultIn, ServiceChargeDefaultOut } from './types'

export function useChargeDefaults() {
  return useQuery({
    queryKey: ['charge-defaults'],
    queryFn: () => api.get<ServiceChargeDefaultOut[]>('/charge-defaults'),
  })
}

export function useUpdateChargeDefault() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ service, body }: { service: Service; body: ServiceChargeDefaultIn }) =>
      api.put<ServiceChargeDefaultOut>(`/charge-defaults/${service}`, body),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['charge-defaults'] }),
  })
}
