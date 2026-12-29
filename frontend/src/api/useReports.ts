import { useQuery } from '@tanstack/react-query'
import { api } from './client'
import type {
  CustomerMixOut,
  AirlineShipmentsOut,
  CustomerShipmentsOut,
  CustomerWeightMixOut,
  WeightRow,
  CustomerMoversOut,
  InquiryTrendRow,
  InsightCardOut,
  LostReasonRow,
  QuoteVsActualRow,
  SearchResult,
  KpisOut,
  PipelineOut,
  ReportFilterParams,
  ReportShipmentRow,
  ReportResponse,
} from './types'

function useReport(path: string, params: ReportFilterParams) {
  return useQuery({
    queryKey: ['reports', path, params],
    queryFn: () => api.get<ReportResponse>(`/reports/${path}`, params),
  })
}

export function useKpis(params: ReportFilterParams) {
  return useQuery({
    queryKey: ['reports', 'kpis', params],
    queryFn: () => api.get<KpisOut>('/reports/kpis', params),
  })
}

export function useByWeightRange(params: ReportFilterParams) {
  return useQuery({
    queryKey: ['reports', 'by-weight-range', params],
    queryFn: () => api.get<{ rows: WeightRow[]; totals: WeightRow }>('/reports/by-weight-range', params),
  })
}

export function useCustomerWeightMix(params: ReportFilterParams) {
  return useQuery({
    queryKey: ['reports', 'customer-weight-mix', params],
    queryFn: () => api.get<CustomerWeightMixOut>('/reports/customer-weight-mix', params),
  })
}

export function usePipeline(params: ReportFilterParams) {
  return useQuery({
    queryKey: ['reports', 'pipeline', params],
    queryFn: () => api.get<PipelineOut>('/reports/pipeline', params),
  })
}

export const useByCountry = (params: ReportFilterParams) => useReport('by-country', params)
export const useByDestination = (params: ReportFilterParams) => useReport('by-destination', params)
export const useByLane = (params: ReportFilterParams) => useReport('by-lane', params)
export const useByCustomer = (params: ReportFilterParams) => useReport('by-customer', params)
export const useByAirline = (params: ReportFilterParams) => useReport('by-airline', params)
/** by-month rows come back in the `sort` order (default -profit); a month series is always read
 * chronologically, so every caller gets them sorted by key ("2026-01" < "2026-02"). */
export const useByMonth = (params: ReportFilterParams) =>
  useQuery({
    queryKey: ['reports', 'by-month', params],
    queryFn: () => api.get<ReportResponse>('/reports/by-month', params),
    select: (d) => ({ ...d, rows: [...d.rows].sort((a, b) => a.key.localeCompare(b.key)) }),
  })
export const useByAe = (params: ReportFilterParams) => useReport('by-ae', params)
export const useByProduct = (params: ReportFilterParams) => useReport('by-product', params)
export const useConsoles = (params: ReportFilterParams) => useReport('consoles', params)

function useGet<T>(path: string, params: ReportFilterParams = {}) {
  return useQuery({
    queryKey: ['reports', path, params],
    queryFn: () => api.get<T>(`/reports/${path}`, params),
  })
}

// Insights are current business-wide alerts, independent of report filters.
export const useInsights = () => useGet<InsightCardOut[]>('insights')

export const useByService = (p: ReportFilterParams) => useReport('by-service', p)
export const useByFreightTerm = (p: ReportFilterParams) => useReport('by-freight-term', p)
export const useByWonType = (p: ReportFilterParams) => useReport('by-won-type', p)
export const useByDirection = (p: ReportFilterParams) => useReport('by-direction', p)
export const useAirlineShipments = (p: ReportFilterParams) =>
  useGet<AirlineShipmentsOut>('airline-shipments', p)
export const useReportShipments = (p: ReportFilterParams) =>
  useGet<{ rows: ReportShipmentRow[]; total: number }>('shipments', p)
export const useCustomerShipments = (p: ReportFilterParams) =>
  useGet<CustomerShipmentsOut>('customer-shipments', p)
export const useCustomerMix = (p: ReportFilterParams) => useGet<CustomerMixOut>('customer-mix', p)
export const useLostReasons = (p: ReportFilterParams) =>
  useGet<{ rows: LostReasonRow[] }>('lost-reasons', p)
export const useInquiryTrend = (p: ReportFilterParams) =>
  useGet<{ rows: InquiryTrendRow[] }>('inquiry-trend', p)
export const useQuoteVsActual = (p: ReportFilterParams) =>
  useGet<{ rows: QuoteVsActualRow[] }>('quote-vs-actual', p)

export function useSearch(q: string) {
  return useQuery({
    queryKey: ['reports', 'search', q],
    queryFn: () => api.get<SearchResult[]>('/reports/search', { q }),
    enabled: q.trim().length > 0,
  })
}

export interface FilterOptions {
  aes: { id: number; label: string }[]
  products: { id: number; label: string }[]
  customers: { id: number; label: string }[]
  airlines: { id: number; label: string }[]
  airports: { id: number; label: string }[]
}

export const useFilterOptions = () => useGet<FilterOptions>('filter-options')

export const useCustomerMovers = (p: ReportFilterParams) =>
  useGet<CustomerMoversOut>('customer-movers', p)
