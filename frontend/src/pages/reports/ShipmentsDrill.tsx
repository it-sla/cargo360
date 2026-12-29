import { Link, useLocation, useParams } from 'react-router-dom'
import { useReportShipments } from '../../api/useReports'
import { DashPage } from '../../components/dashboard/DashPage'
import { ShipmentList } from '../../components/dashboard/ShipmentList'
import { useReportFilters } from '../../lib/reportFilters'
import { WEIGHT_RANGES } from '../../lib/weightRanges'

/** Shipments behind a lane, weight range or console/single figure; dashboard filters still apply.
 * `value` for a lane is `<origin>-<destination>-<destination airport id>`. */
export function ShipmentsDrill() {
  const { kind = '', value = '' } = useParams()
  const [urlFilters] = useReportFilters()
  const { search } = useLocation()
  const [origin, destination, airportId] = value.split('-')

  const view =
    kind === 'lane'
      ? { title: `${origin} → ${destination}`, back: '/dashboard/lanes', backLabel: 'All lanes',
          extra: { origin, destination_airport_id: Number(airportId) } }
      : kind === 'weight'
        ? { title: WEIGHT_RANGES.find((r) => r.key === value)?.label ?? value, back: '/dashboard/operations', backLabel: 'Operations',
            extra: { weight_range: value } }
        : { title: value === 'CONSOLE' ? 'Console shipments' : 'Single shipments', back: '/dashboard/operations',
            backLabel: 'Operations', extra: { shipment_type: value } }

  return (
    <DashPage title={view.title}>
      <Link className="text-xs font-medium text-primary" to={{ pathname: view.back, search }}>← {view.backLabel}</Link>
      <ShipmentList key={`${kind}${value}${search}`} useRows={useReportShipments}
        filters={{ ...urlFilters, ...view.extra }} full />
    </DashPage>
  )
}
