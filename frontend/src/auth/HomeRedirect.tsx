import { Navigate } from 'react-router-dom'
import { homePath } from '../lib/permissions'
import { useAuth } from './useAuth'

/** `/` redirects to each role's landing page (STAFF -> /entry, everyone else -> /dashboard). */
export function HomeRedirect() {
  const { user } = useAuth()
  return <Navigate to={homePath(user)} replace />
}
