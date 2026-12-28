import { useSearchParams } from 'react-router-dom'
import { useByCountry, useByDestination } from '../../api/useReports'
import { Chart } from '../../components/dashboard/Chart'
import { DashPage } from '../../components/dashboard/DashPage'
import { TerritoryTabs } from '../../components/dashboard/TerritoryTabs'
import { DashSection } from '../../components/dashboard/DashSection'
import { ExportExcelButton } from '../../components/dashboard/ExportExcelButton'
import { PREVIOUS_PROFIT_COLUMN } from '../../components/dashboard/reportColumns'
import { MetricTable } from '../../components/dashboard/MetricTable'
import { Card } from '../../viewer/ui/card'
import { categoryOption } from '../../lib/chartOptions'
import { formatMoney } from '../../lib/format'
import { useReportFilters } from '../../lib/reportFilters'
import { useTheme } from '../../lib/theme'

type Mode = 'country' | 'airport'

/** Territory Performance: country/airport toggle, profit bar, metric table (06 §6). */
export function DestinationsReport() {
  const [filters, setFilter] = useReportFilters()
  const dark = useTheme().theme === 'dark'
  const [params, setParams] = useSearchParams()
  const mode = params.get('group') === 'country' ? 'country' : 'airport'
  function setMode(next: Mode) {
    const copy = new URLSearchParams(params)
    if (next === 'country') copy.set('group', 'country')
    else copy.delete('group')
    setParams(copy)
  }
  const byCountry = useByCountry(filters)
  const byAirport = useByDestination(filters)
  const active = mode === 'country' ? byCountry : byAirport
  const rows = active.data?.rows ?? []

  const toggle = (
    <div className="flex gap-1 rounded-md border border-border p-0.5 text-sm">
      {(['airport', 'country'] as Mode[]).map((m) => (
        <button
          key={m}
          type="button"
          aria-pressed={mode === m}
          onClick={() => setMode(m)}
          className={`rounded px-3 py-1 capitalize ${mode === m ? 'bg-primary text-primary-foreground' : 'text-muted-foreground'}`}
        >
          {m}
        </button>
      ))}
    </div>
  )

  return (
    <DashPage totals={active.data?.totals} title="Destination performance" isLoading={active.isLoading} error={active.error} actions={toggle}>
      <TerritoryTabs />
      <DashSection title="Performance Drivers">
        <Card className="mb-4 p-4">
          <Chart
            height={Math.max(260, rows.slice(0, 15).length * 28)}
            option={categoryOption({
              labels: rows.slice(0, 15).map((r) => r.label),
              dark,
              horizontal: true,
              fmt: (v) => formatMoney(v.toFixed(2)),
              series: [{ name: 'Profit', data: rows.slice(0, 15).map((r) => Number(r.profit)) }],
            })}
          />
        </Card>
      </DashSection>
      <DashSection title="Detailed results">
        <div className="mb-2 flex justify-end">
          <ExportExcelButton filename="destinations.xlsx" rows={rows} />
        </div>
        <MetricTable rows={rows} totals={active.data?.totals} extraColumns={[PREVIOUS_PROFIT_COLUMN]} onRowClick={(r) => r.id != null && setFilter({ destination_airport_id: r.id })} />
      </DashSection>
    </DashPage>
  )
}
