import { useEffect, useState, type ReactNode } from 'react'
import { api, clearToken, getToken, setToken, UNAUTHORIZED_EVENT } from '../api/client'
import type { UserOut } from '../api/types'
import { AuthContext } from './useAuth'

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<UserOut | null>(null)
  const [loading, setLoading] = useState(() => getToken() !== null)

  useEffect(() => {
    if (!getToken()) return
    api
      .get<UserOut>('/auth/me')
      .then(setUser)
      .catch(() => {}) // client already cleared the token and fired UNAUTHORIZED_EVENT
      .finally(() => setLoading(false))
  }, [])

  useEffect(() => {
    const onUnauthorized = () => setUser(null)
    window.addEventListener(UNAUTHORIZED_EVENT, onUnauthorized)
    return () => window.removeEventListener(UNAUTHORIZED_EVENT, onUnauthorized)
  }, [])

  async function login(username: string, password: string) {
    const result = await api.post<{ access_token: string; user: UserOut }>('/auth/login', {
      username,
      password,
    })
    setToken(result.access_token)
    setUser(result.user)
    return result.user
  }

  function logout() {
    clearToken()
    setUser(null)
  }

  return (
    <AuthContext.Provider value={{ user, loading, login, logout }}>
      {children}
    </AuthContext.Provider>
  )
}
