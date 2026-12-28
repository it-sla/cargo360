import type { SubNavItem } from '../components/SubNav'

export const ADMIN_TABS: SubNavItem[] = [
  { to: '/admin/users', label: 'Users' },
  { to: '/admin/targets', label: 'Targets' },
  { to: '/admin/charges', label: 'Charge defaults' },
  { to: '/admin/settings', label: 'Settings' },
  { to: '/admin/import', label: 'Import' },
  { to: '/admin/data-quality', label: 'Data quality' },
  { to: '/admin/follow-ups', label: 'Analyst follow-ups' },
  { to: '/admin/merge-customers', label: 'Merge customers' },
]
