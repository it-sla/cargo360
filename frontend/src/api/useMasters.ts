import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from './client'
import type { CustomerDuplicateCandidatesOut, CustomerDuplicateGroupsOut, CustomerMergeOut, CustomerSummaryOut, Page } from './types'
import type { MasterInUnion, MasterOutUnion, MasterResource } from '../lib/masters'

interface ListParams {
  q?: string
  active?: 'true' | 'false' | 'all'
  page?: number
  page_size?: number
  [key: string]: string | number | boolean | undefined | null
}

export function useMasterList(resource: MasterResource, params: ListParams, enabled = true) {
  return useQuery({
    enabled,
    queryKey: ['masters', resource, params],
    queryFn: () => api.get<Page<MasterOutUnion>>(`/${resource}`, params),
    placeholderData: (previous) => previous,
  })
}

export function useCreateMaster(resource: MasterResource) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (body: MasterInUnion) => api.post<MasterOutUnion>(`/${resource}`, body),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['masters', resource] }),
  })
}

export function usePatchMaster(resource: MasterResource) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, body }: { id: number; body: Partial<MasterInUnion> & { is_active?: boolean } }) =>
      api.patch<MasterOutUnion>(`/${resource}/${id}`, body),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['masters', resource] }),
  })
}

/** Just enough shipment history to review before merging — ADMIN has no general Shipments
 * access (ADR-023), so this hits the narrow `/customers/{id}/summary` endpoint, not `/hawbs`. */
export function useCustomerSummary(customerId: number | null) {
  return useQuery({
    queryKey: ['customers', customerId, 'summary'],
    queryFn: () => api.get<CustomerSummaryOut>(`/customers/${customerId}/summary`),
    enabled: customerId !== null,
  })
}

/** Likely-duplicate name pairs for the "Suggested duplicates" panel — a suggestion, not a
 * fact; the admin still reviews each pair's shipment history before merging. */
export function useDuplicateCandidates() {
  return useQuery({
    queryKey: ['customers', 'duplicate-candidates'],
    queryFn: () => api.get<CustomerDuplicateCandidatesOut>('/customers/duplicate-candidates'),
  })
}

export function useDuplicateGroups() {
  return useQuery({
    queryKey: ['customers', 'duplicate-groups'],
    queryFn: () => api.get<CustomerDuplicateGroupsOut>('/customers/duplicate-groups'),
  })
}

/** Fold a duplicate customer record into another (ADMIN only — ADR-029). Invalidates the
 * customers master list and every HAWB/inquiry list, since customer_id just moved on an
 * unknown number of rows. */
export function useMergeCustomer() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ keepId, mergeId }: { keepId: number; mergeId: number }) =>
      api.post<CustomerMergeOut>(`/customers/${keepId}/merge`, { merge_id: mergeId }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['masters', 'customers'] })
      // Prefix match: also covers ['customers', id, 'summary'] and ['customers', 'duplicate-candidates'].
      queryClient.invalidateQueries({ queryKey: ['customers'] })
    },
  })
}
