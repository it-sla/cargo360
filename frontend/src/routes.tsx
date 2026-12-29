import type { RouteObject } from 'react-router-dom'
import { Navigate } from 'react-router-dom'
import { Layout } from './components/Layout'
import { ChargeDefaults } from './pages/ChargeDefaults'
import { Dashboard } from './pages/Dashboard'
import { OverviewDetails } from './pages/OverviewDetails'
import { Entry } from './pages/Entry'
import { Calculator } from './pages/Calculator'
import { Marking } from './pages/Marking'
import { DataQuality } from './pages/DataQuality'
import { FollowUps } from './pages/FollowUps'
import { Import } from './pages/Import'
import { Inquiries } from './pages/Inquiries'
import { Login } from './pages/Login'
import { Masters } from './pages/Masters'
import { MawbDetail } from './pages/MawbDetail'
import { MergeCustomers } from './pages/MergeCustomers'
import { Mawbs } from './pages/Mawbs'
import { Reports } from './pages/Reports'
import { Settings } from './pages/Settings'
import { ShipmentDetail } from './pages/ShipmentDetail'
import { Shipments } from './pages/Shipments'
import { Users } from './pages/Users'
import { AesReport } from './pages/reports/AesReport'
import { AirlineDetail, AirlinesReport } from './pages/reports/AirlinesReport'
import { ShipmentsDrill } from './pages/reports/ShipmentsDrill'
import { CustomerDirectory, CustomerProfile } from './pages/reports/CustomerDirectory'
import { CustomersReport } from './pages/reports/CustomersReport'
import { DestinationsReport } from './pages/reports/DestinationsReport'
import { LanesReport } from './pages/reports/LanesReport'
import { OperationsReport } from './pages/reports/OperationsReport'
import { ProductsReport } from './pages/reports/ProductsReport'
import { Alerts } from './pages/Alerts'
import { PipelineReport } from './pages/reports/PipelineReport'
import { TrendReport } from './pages/reports/TrendReport'
import { Targets } from './pages/Targets'
import { RequireRole } from './auth/RequireRole'
import { HomeRedirect } from './auth/HomeRedirect'
import { ADMIN_ROLES, ANALYTICS_ROLES, MASTERS_ROLES, OPERATIONS_ROLES } from './lib/permissions'

const OPERATIONS = OPERATIONS_ROLES
const MASTERS = MASTERS_ROLES
const ADMIN = ADMIN_ROLES
const ANALYTICS = ANALYTICS_ROLES

/** Every path in 05-frontend.md §2 is now backed by a real page. */
export const routes: RouteObject[] = [
  { path: '/login', element: <Login /> },
  {
    element: (
      <RequireRole>
        <Layout />
      </RequireRole>
    ),
    children: [
      { path: '/', element: <HomeRedirect /> },
      {
        path: '/calculator',
        element: (
          <RequireRole roles={OPERATIONS}>
            <Calculator />
          </RequireRole>
        ),
      },
      {
        path: '/marking',
        element: (
          <RequireRole roles={OPERATIONS}>
            <Marking />
          </RequireRole>
        ),
      },
      {
        path: '/entry',
        element: (
          <RequireRole roles={OPERATIONS}>
            <Entry />
          </RequireRole>
        ),
      },
      {
        path: '/shipments',
        element: (
          <RequireRole roles={OPERATIONS}>
            <Shipments />
          </RequireRole>
        ),
      },
      {
        path: '/shipments/:hawbNo',
        element: (
          <RequireRole roles={OPERATIONS}>
            <ShipmentDetail />
          </RequireRole>
        ),
      },
      {
        path: '/mawbs',
        element: (
          <RequireRole roles={OPERATIONS}>
            <Mawbs />
          </RequireRole>
        ),
      },
      {
        path: '/mawbs/:mawbNo',
        element: (
          <RequireRole roles={OPERATIONS}>
            <MawbDetail />
          </RequireRole>
        ),
      },
      {
        path: '/inquiries',
        element: (
          <RequireRole roles={OPERATIONS}>
            <Inquiries key="inquiries" />
          </RequireRole>
        ),
      },
      {
        path: '/pipeline',
        element: (
          <RequireRole roles={OPERATIONS}>
            <Inquiries key="pipeline" pipeline />
          </RequireRole>
        ),
      },
      {
        path: '/reports',
        element: (
          <RequireRole roles={OPERATIONS}>
            <Reports />
          </RequireRole>
        ),
      },
      {
        path: '/dashboard',
        element: (
          <RequireRole roles={ANALYTICS}>
            <Dashboard />
          </RequireRole>
        ),
      },
      {
        path: '/dashboard/overview-details',
        element: (
          <RequireRole roles={ANALYTICS}>
            <OverviewDetails />
          </RequireRole>
        ),
      },
      {
        path: '/dashboard/destinations',
        element: (
          <RequireRole roles={ANALYTICS}>
            <DestinationsReport />
          </RequireRole>
        ),
      },
      {
        path: '/dashboard/lanes',
        element: (
          <RequireRole roles={ANALYTICS}>
            <LanesReport />
          </RequireRole>
        ),
      },
      {
        path: '/dashboard/customer-directory',
        element: (
          <RequireRole roles={ANALYTICS}>
            <CustomerDirectory />
          </RequireRole>
        ),
      },
      {
        path: '/dashboard/customer-directory/:id',
        element: (
          <RequireRole roles={ANALYTICS}>
            <CustomerProfile />
          </RequireRole>
        ),
      },
      {
        path: '/dashboard/customers',
        element: (
          <RequireRole roles={ANALYTICS}>
            <CustomersReport />
          </RequireRole>
        ),
      },
      {
        path: '/dashboard/shipments/:kind/:value',
        element: (
          <RequireRole roles={ANALYTICS}>
            <ShipmentsDrill />
          </RequireRole>
        ),
      },
      {
        path: '/dashboard/airlines/:id',
        element: (
          <RequireRole roles={ANALYTICS}>
            <AirlineDetail />
          </RequireRole>
        ),
      },
      {
        path: '/dashboard/airlines',
        element: (
          <RequireRole roles={ANALYTICS}>
            <AirlinesReport />
          </RequireRole>
        ),
      },
      {
        path: '/dashboard/trend',
        element: (
          <RequireRole roles={ANALYTICS}>
            <TrendReport />
          </RequireRole>
        ),
      },
      {
        path: '/dashboard/aes',
        element: (
          <RequireRole roles={ANALYTICS}>
            <AesReport />
          </RequireRole>
        ),
      },
      {
        path: '/dashboard/products',
        element: (
          <RequireRole roles={ANALYTICS}>
            <ProductsReport />
          </RequireRole>
        ),
      },
      // Consolidation Analysis was merged into Operational Performance (ADR-038); old links land there.
      { path: '/dashboard/consoles', element: <Navigate to="/dashboard/operations" replace /> },
      {
        path: '/dashboard/operations',
        element: (
          <RequireRole roles={ANALYTICS}>
            <OperationsReport />
          </RequireRole>
        ),
      },
      {
        path: '/dashboard/alerts',
        element: (
          <RequireRole roles={ANALYTICS}>
            <Alerts />
          </RequireRole>
        ),
      },
      {
        path: '/dashboard/pipeline',
        element: (
          <RequireRole roles={ANALYTICS}>
            <PipelineReport />
          </RequireRole>
        ),
      },
      // Masters is ADMIN+STAFF only (ADR-023); edit controls are further gated inside the page.
      {
        path: '/masters/:resource',
        element: (
          <RequireRole roles={MASTERS}>
            <Masters />
          </RequireRole>
        ),
      },
      {
        path: '/admin/users',
        element: (
          <RequireRole roles={ADMIN}>
            <Users />
          </RequireRole>
        ),
      },
      {
        path: '/admin/targets',
        element: (
          <RequireRole roles={ADMIN}>
            <Targets />
          </RequireRole>
        ),
      },
      {
        path: '/admin/charges',
        element: (
          <RequireRole roles={ADMIN}>
            <ChargeDefaults />
          </RequireRole>
        ),
      },
      {
        path: '/admin/settings',
        element: (
          <RequireRole roles={ADMIN}>
            <Settings />
          </RequireRole>
        ),
      },
      {
        path: '/admin/import',
        element: (
          <RequireRole roles={ADMIN}>
            <Import />
          </RequireRole>
        ),
      },
      {
        path: '/admin/data-quality',
        element: (
          <RequireRole roles={ADMIN}>
            <DataQuality />
          </RequireRole>
        ),
      },
      {
        path: '/admin/follow-ups',
        element: (
          <RequireRole roles={ADMIN}>
            <FollowUps />
          </RequireRole>
        ),
      },
      {
        path: '/admin/merge-customers',
        element: (
          <RequireRole roles={ADMIN}>
            <MergeCustomers />
          </RequireRole>
        ),
      },
    ],
  },
]
