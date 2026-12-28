import { NavLink, useLocation } from 'react-router-dom'
import { cn } from '../lib/cn'

export interface SubNavItem {
  to: string
  label: string
}

interface Props {
  items: SubNavItem[]
  /** Dashboard/report tabs keep the current filter query string across tabs (06 §6). */
  keepSearch?: boolean
}

/** A tab row for a sidebar group's sub-pages (Masters, Admin, Dashboard) — the sidebar itself
 * stays exactly as 05-frontend.md §2 lists it; this is how the pages it links to expose their
 * siblings. Same active-state visual language as the sidebar in Layout.tsx. */
export function SubNav({ items, keepSearch }: Props) {
  const location = useLocation()

  return (
    <nav className="mb-4 flex items-center gap-1 border-b border-border">
      {items.map((item) => (
        <NavLink
          key={item.to}
          to={keepSearch ? `${item.to}${location.search}` : item.to}
          end
          className={({ isActive }) =>
            cn(
              'border-b-2 border-transparent px-3 py-2 text-sm font-medium text-text-muted transition-colors duration-150 hover:text-text',
              isActive && 'border-accent text-accent',
            )
          }
        >
          {item.label}
        </NavLink>
      ))}
    </nav>
  )
}
