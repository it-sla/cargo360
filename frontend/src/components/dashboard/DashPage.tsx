import { formatDateDisplay } from '../../lib/format'
import type { ReactNode } from 'react'
import type { MetricRow } from '../../api/types'
import { useReportFilters } from '../../lib/reportFilters'
import { FinancialSummary } from './FinancialSummary'
import { Loader2 } from 'lucide-react'
import { FilterBar } from './FilterBar'

/** Dashboard page layout (ADR-028): title + subtitle left, filters and
 * page actions right, then the three-state load / error / ready body. */
export function DashPage({
  title,
  subtitle,
  isLoading,
  error,
  actions,
  totals,
  comparison,
  hideUps,
  retry,
  children,
}: {
  title: string
  subtitle?: string
  isLoading?: boolean
  error?: unknown
  actions?: ReactNode
  totals?: MetricRow
  comparison?: string
  hideUps?: boolean
  retry?: () => unknown
  children: ReactNode
}) {
  const [filters] = useReportFilters()
  return (
    <div
      className="mx-auto w-full max-w-[1600px] flex-1 space-y-4 overflow-y-auto p-4 sm:p-6 lg:p-8"
    >
      <div className="flex flex-col justify-between gap-4 xl:flex-row xl:items-start">
        <div className="xl:shrink-0">
          <h1 className="dash-title text-xl font-semibold tracking-tight sm:text-2xl">{title}</h1>
          {totals && <p className="mt-1 text-xs text-muted-foreground">
            {filters.date_from && formatDateDisplay(filters.date_from)} – {filters.date_to && formatDateDisplay(filters.date_to)} · {filters.freight_term ?? 'PP + IFC'} · USD
          </p>}
          {subtitle && <p className="mt-1 text-xs font-medium text-muted-foreground sm:text-sm">{subtitle}</p>}
        </div>
        <FilterBar actions={actions} />
      </div>
      {error ? (
        <div role="alert" className="p-4 text-sm">
          Could not load {title}.
          {retry && <button className="ml-3 rounded border border-border px-3 py-2" onClick={() => retry()}>Retry</button>}
        </div>
      ) : isLoading ? (
        <div className="flex items-center justify-center py-16">
          <Loader2 className="animate-spin text-primary" size={32} aria-label="Loading" />
        </div>
      ) : (
        <div className="dash-land space-y-4">
          {totals && <FinancialSummary row={totals} comparison={comparison} hideUps={hideUps} />}
          {children}
        </div>
      )}
    </div>
  )
}
