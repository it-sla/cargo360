import { createContext, useContext } from 'react'
import type { UserOut } from '../api/types'

export interface AuthContextValue {
  user: UserOut | null
  /** True until the initial /auth/me check (for a token already in storage) finishes. */
  loading: boolean
  login: (username: string, password: string) => Promise<UserOut>
  logout: () => void
}

export const AuthContext = createContext<AuthContextValue | null>(null)

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext)
  if (!context) throw new Error('useAuth must be used within AuthProvider')
  return context
}
