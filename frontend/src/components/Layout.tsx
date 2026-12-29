import {
  Calculator,
  Tag,
  Database,
  FileSpreadsheet,
  Filter,
  LayoutDashboard,
  MessageSquareText,
  Package,
  PlaneTakeoff,
  PlusCircle,
  Moon,
  ShieldCheck,
  Sun,
} from 'lucide-react'
import type { ComponentType } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '../auth/useAuth'
import type { Role } from '../api/types'
import { cn } from '../lib/cn'
import { ADMIN_ROLES, ANALYTICS_ROLES, MASTERS_ROLES, OPERATIONS_ROLES } from '../lib/permissions'
import { ThemeProvider, useTheme } from '../lib/theme'
import { Button } from './ui/Button'
import { AppShell } from '../viewer/app-shell'

interface NavGroup {
  label: string
  to: string
  icon: ComponentType<{ size?: number }>
  roles?: Role[]
  /** Stay highlighted on any sibling sub-page reached via that page's SubNav tabs (e.g.
   * /admin/settings should still show "Admin" active, even though the link itself goes to
   * /admin/users). */
  matchPrefix?: string
}

/** Sidebar groups from 05-frontend.md §1/§33. Admin only shown to ADMIN. Each item pairs an
 * icon with a text label (ui-ux-pro-max §9: nav-label-icon). */
const NAV_GROUPS: NavGroup[] = [
  { label: 'Entry', to: '/entry', icon: PlusCircle, roles: OPERATIONS_ROLES },
  { label: 'Shipments', to: '/shipments', icon: Package, roles: OPERATIONS_ROLES },
  { label: 'MAWBs', to: '/mawbs', icon: PlaneTakeoff, roles: OPERATIONS_ROLES },
  { label: 'Inquiries', to: '/inquiries', icon: MessageSquareText, roles: OPERATIONS_ROLES },
  { label: 'Pipeline', to: '/pipeline', icon: Filter, roles: OPERATIONS_ROLES },
  { label: 'Marking', to: '/marking', icon: Tag, roles: OPERATIONS_ROLES },
  { label: 'Calculator', to: '/calculator', icon: Calculator, roles: OPERATIONS_ROLES },
  { label: 'Reports', to: '/reports', icon: FileSpreadsheet, roles: OPERATIONS_ROLES },
  {
    label: 'Dashboard',
    to: '/dashboard',
    icon: LayoutDashboard,
    roles: ANALYTICS_ROLES,
    matchPrefix: '/dashboard',
  },
  {
    label: 'Masters',
    to: '/masters/customers',
    icon: Database,
    roles: MASTERS_ROLES,
    matchPrefix: '/masters',
  },
  { label: 'Admin', to: '/admin/users', icon: ShieldCheck, roles: ADMIN_ROLES, matchPrefix: '/admin' },
]

function initials(fullName: string): string {
  const parts = fullName.trim().split(/\s+/)
  return ((parts[0]?.[0] ?? '') + (parts[1]?.[0] ?? '')).toUpperCase()
}

/** Light / dark switch (remembered in the browser; first visit follows the system setting). */
function ThemeToggle() {
  const { theme, toggle } = useTheme()
  const dark = theme === 'dark'
  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'}
      title={dark ? 'Switch to light mode' : 'Switch to dark mode'}
      className="flex h-8 w-8 items-center justify-center rounded-md border border-border text-text hover:bg-surface-muted"
    >
      {dark ? <Sun size={16} /> : <Moon size={16} />}
    </button>
  )
}

export function Layout() {
  const { user, logout } = useAuth()
  const location = useLocation()
  if (!user) return null

  const visibleGroups = NAV_GROUPS.filter((group) => !group.roles || group.roles.includes(user.role))

  // VIEWER gets the dashboard-template shell (ADR-028); every other role keeps this layout.
  if (user.role === 'VIEWER') {
    return (
      <ThemeProvider enabled>
        <AppShell />
      </ThemeProvider>
    )
  }

  return (
    <ThemeProvider enabled>
    <div className="staff-ui flex min-h-screen bg-surface-muted">
      <aside className="w-56 shrink-0 border-r border-border bg-surface">
        <div className="flex flex-col items-center gap-1 px-4 py-4">
          <img src="/shangrila-logo.png" alt="Shangri La Tours" width={1024} height={341} className="h-auto w-full rounded" />
          <span className="text-base font-semibold text-text">Cargo360</span>
        </div>
        <nav className="flex flex-col gap-0.5 px-2">
          {visibleGroups.map((group) => {
            const active = group.matchPrefix
              ? location.pathname.startsWith(group.matchPrefix)
              : location.pathname === group.to
            return (
              <NavLink
                key={group.to}
                to={group.to}
                className={cn(
                  'flex items-center gap-2.5 rounded-[var(--radius-control)] border-l-2 border-transparent px-3 py-2 text-sm font-medium text-text-muted transition-colors duration-150 hover:bg-surface-muted hover:text-text',
                  active && 'border-accent bg-blue-50 text-accent hover:bg-blue-50 hover:text-accent',
                )}
              >
                <group.icon size={17} />
                {group.label}
              </NavLink>
            )
          })}
        </nav>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center justify-end gap-3 border-b border-border bg-surface px-6 py-2.5">
          <ThemeToggle />
          <div className="flex items-center gap-2">
            <div className="flex h-7 w-7 items-center justify-center rounded-full bg-surface-muted text-xs font-semibold text-text">
              {initials(user.full_name)}
            </div>
            <span className="text-sm text-text">
              {user.full_name} <span className="text-text-muted">· {user.role}</span>
            </span>
          </div>
          <Button variant="secondary" size="sm" onClick={logout}>
            Logout
          </Button>
        </header>
        <main className="flex-1">
          <Outlet />
        </main>
      </div>
    </div>
    </ThemeProvider>
  )
}
