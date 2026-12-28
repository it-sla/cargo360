import { Link, useLocation } from 'react-router-dom'

const TABS = [
  { label: 'Territory', path: '/dashboard/destinations' },
  { label: 'Geography', path: '/dashboard/lanes' },
]

/** Switches between the two pages behind the "Territory & Geography" menu item (ADR-032), keeping filters, range and compare. */
export function TerritoryTabs() {
  const { pathname, search } = useLocation()
  return (
    <nav aria-label="Territory and Geography" className="mb-4 inline-flex rounded-[var(--radius-control)] border border-border bg-muted p-0.5 text-sm">
      {TABS.map((t) => {
        const active = pathname === t.path
        return (
          <Link
            key={t.path}
            to={{ pathname: t.path, search }}
            aria-current={active ? 'page' : undefined}
            className={`rounded-[var(--radius-control)] px-3 py-1 font-medium transition-colors ${active ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'}`}
          >
            {t.label}
          </Link>
        )
      })}
    </nav>
  )
}
