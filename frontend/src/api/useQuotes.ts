import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useDebouncedValue } from '../lib/useDebouncedValue'
import { api } from './client'
import type { Page } from './types'

export interface QuoteInputs {
  /** The lane, KTM to here; missing on quotes saved before lanes. */
  destination?: string | null
  term: string
  zone: string
  chargeable_kg: string | null
  dimensions: {
    pieces: number
    length_cm: string
    breadth_cm: string
    height_cm: string
    actual_kg: string
  }[]
  af_per_kg: string
  margin_per_kg: string
  surcharges: string[]
}

export interface SavedQuote {
  id: number
  inquiry_id: number
  inquiry_status: string
  customer_name: string | null
  country: string
  inputs: QuoteInputs
  lines: { code: string; label: string; amount: string; per_kg: string }[]
  chargeable_kg: string
  total: string
  per_kg: string
  created_at: string
  created_by: string
}

export interface UsQuote {
  lines: SavedQuote['lines']
  totals: { amount: string; margin: string; total: string; per_kg: string }
  chargeable_kg: string
  actual_kg: string | null
  volumetric_kg: string | null
}

/** Live quote for what is in the calculator boxes; null while they are not ready. `stale` means
 * `data` is not yet the answer for the current boxes. */
export function useUsQuote(body: object | null) {
  const debounced = useDebouncedValue(body, 300)
  const query = useQuery({
    queryKey: ['us-quote', debounced],
    queryFn: () => api.post<UsQuote>('/calc/us', debounced),
    enabled: debounced !== null,
    placeholderData: (previous) => previous,
  })
  return {
    query,
    data: body && !query.error ? query.data : undefined,
    stale: query.isFetching || JSON.stringify(body) !== JSON.stringify(debounced),
  }
}

export function useQuoteList(params: { inquiry_id?: number; q?: string; page?: number }) {
  return useQuery({
    queryKey: ['quotes', params],
    queryFn: () => api.get<Page<SavedQuote>>('/quotes', { ...params, page_size: 20 }),
    placeholderData: (previous) => previous,
  })
}

export function useSaveQuote() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (body: {
      country: string
      quote: object
      inquiry_id?: number
      customer_name?: string
    }) => api.post<SavedQuote>('/quotes', body),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['quotes'] })
      queryClient.invalidateQueries({ queryKey: ['inquiries'] })
    },
  })
}
