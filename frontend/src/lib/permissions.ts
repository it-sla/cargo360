import type { Role, UserOut } from '../api/types'

/** ADMIN/STAFF create and edit MAWBs, HAWBs, inquiries, masters (05-frontend §14). */
export function canWrite(user: UserOut | null | undefined): boolean {
  return user?.role === 'ADMIN' || user?.role === 'STAFF'
}

/** STAFF only: Entry, Shipments, MAWBs, Inquiries (ADR-023). */
export const OPERATIONS_ROLES: Role[] = ['STAFF']

/** ADMIN and STAFF see Masters (ADR-023). */
export const MASTERS_ROLES: Role[] = ['ADMIN', 'STAFF']

/** VIEWER only: Dashboard + reports (ADR-023 — ADMIN no longer included). */
export const ANALYTICS_ROLES: Role[] = ['VIEWER']

/** ADMIN only: Users, Targets, Charge defaults, Settings, Import (ADR-023). */
export const ADMIN_ROLES: Role[] = ['ADMIN']

/** Where a role lands after login, or is bounced to when a route it can't see is requested. */
export function homePath(user: UserOut | null | undefined): string {
  if (user?.role === 'STAFF') return '/entry'
  if (user?.role === 'ADMIN') return '/admin/users'
  return '/dashboard'
}
