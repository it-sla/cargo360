import { useLocation, Link } from 'react-router-dom'
import type { ReactNode } from 'react'
import { useByCountry, useByCustomer, useCustomerMovers } from '../api/useReports'
import { DashPage } from '../components/dashboard/DashPage'
import { MoversTable } from '../components/dashboard/MoversTable'
import { RankList } from '../components/dashboard/RankList'
import { useReportFilters } from '../lib/reportFilters'
import { formatDateDisplay } from '../lib/format'
import { Card } from '../viewer/ui/card'

interface SectionProps {
  title: string
  query: { isPending: boolean; isError: boolean; refetch: () => unknown }
  children: ReactNode
}

function Section({ title, query, children }: SectionProps) {
  return (
    <Card className="min-w-0 overflow-hidden shadow-none">
      {query.isError ? (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-2 p-4 text-sm">
          Could not load {title}.
          <button type="button" onClick={() => query.refetch()} className="rounded border border-border px-3 py-2 font-medium hover:bg-muted">
            Retry
          </button>
        </div>
      ) : query.isPending ? (
        <p role="status" className="p-4 text-sm text-muted-foreground">Loading {title}…</p>
      ) : children}
    </Card>
  )
}

export function OverviewDetails() {
  const [filters] = useReportFilters()
  const { search } = useLocation()
  const customers = useByCustomer({ ...filters, sort: '-freight_revenue' })
  const countries = useByCountry({ ...filters, sort: '-freight_revenue' })
  const movers = useCustomerMovers(filters)
  const range = filters.date_from && filters.date_to
    ? formatDateDisplay(filters.date_from) + ' – ' + formatDateDisplay(filters.date_to)
    : 'Selected dates'

  return (
    <DashPage title="Revenue Drivers" isLoading={false}
      subtitle={`${range} · ${filters.freight_term ?? 'PP + IFC'} · USD`}>
      <Section title="customer revenue changes" query={movers}>
        {movers.data && <MoversTable data={movers.data} />}
      </Section>
      <div className="grid items-start gap-4 xl:grid-cols-2">
        <Section title="top customers" query={customers}>
          <RankList rows={customers.data?.rows ?? []} kind="customer" />
        </Section>
        <Section title="top destinations" query={countries}>
          <RankList rows={countries.data?.rows ?? []} kind="country" />
        </Section>
      </div>
      <Link className="inline-flex py-2 text-sm font-medium text-primary hover:underline" to={{ pathname: '/dashboard', search }}>
        Back to Executive Overview
      </Link>
    </DashPage>
  )
}
