import { Navigate, useLocation } from 'react-router-dom'
import type { Role } from '../api/types'
import { homePath } from '../lib/permissions'
import { useAuth } from './useAuth'

interface Props {
  roles?: Role[]
  children: React.ReactNode
}

/** Redirects to /login if signed out, or to the user's own home page if the role isn't allowed
 * (05-frontend §2) — never a fixed /dashboard, since STAFF can't see it (01-product §2). */
export function RequireRole({ roles, children }: Props) {
  const { user, loading } = useAuth()
  const location = useLocation()

  if (loading) return null
  if (!user) return <Navigate to="/login" state={{ from: location.pathname }} replace />
  if (roles && !roles.includes(user.role)) return <Navigate to={homePath(user)} replace />
  return children
}
