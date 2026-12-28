import { AlertCircle, Eye, EyeOff } from 'lucide-react'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { useLocation, useNavigate } from 'react-router-dom'
import { ApiError } from '../api/client'
import { useAuth } from '../auth/useAuth'
import { Button } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { homePath } from '../lib/permissions'

interface FormValues {
  username: string
  password: string
}

// Dev-only quick-login buttons, filled from the developer's own frontend/.env (git-ignored).
// import.meta.env.DEV is false in a production build, so this whole block is stripped out.
interface QuickLogin {
  label: string
  username: string
  password: string
}

function quickLogins(): QuickLogin[] {
  if (!import.meta.env.DEV) return []
  const candidates = [
    { label: 'Admin', username: import.meta.env.VITE_DEV_ADMIN_USERNAME, password: import.meta.env.VITE_DEV_ADMIN_PASSWORD },
    { label: 'Staff', username: import.meta.env.VITE_DEV_STAFF_USERNAME, password: import.meta.env.VITE_DEV_STAFF_PASSWORD },
    { label: 'Viewer', username: import.meta.env.VITE_DEV_VIEWER_USERNAME, password: import.meta.env.VITE_DEV_VIEWER_PASSWORD },
  ]
  return candidates.filter((c): c is QuickLogin => Boolean(c.username && c.password))
}

const QUICK_LOGINS = quickLogins()
const INPUT_CLASS =
  'mt-1 w-full rounded-[var(--radius-control)] border border-border px-3 py-2 text-sm transition-colors focus:border-accent'

export function Login() {
  const { login } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [serverError, setServerError] = useState<string | null>(null)
  const [showPassword, setShowPassword] = useState(false)
  const {
    register,
    handleSubmit,
    formState: { isSubmitting },
  } = useForm<FormValues>()

  async function signIn(username: string, password: string) {
    setServerError(null)
    try {
      const user = await login(username, password)
      const from = (location.state as { from?: string } | null)?.from
      navigate(from ?? homePath(user), { replace: true })
    } catch (error) {
      setServerError(error instanceof ApiError ? error.message : 'Something went wrong')
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-surface-muted">
      <Card className="w-full max-w-sm p-8">
        <div className="mb-6 flex flex-col items-center text-center">
          <img src="/shangrila-logo.png" alt="Shangri La Tours" width={1024} height={341} className="mb-3 h-auto w-56 rounded" />
          <h1 className="text-xl font-semibold text-text">Cargo360</h1>
          <p className="mt-1 text-sm text-text-muted">Sign in to continue</p>
        </div>

        <form onSubmit={handleSubmit((values) => signIn(values.username, values.password))} className="space-y-4">
          <div>
            <label htmlFor="username" className="block text-sm font-medium text-text">
              Username
            </label>
            <input
              id="username"
              autoComplete="username"
              className={INPUT_CLASS}
              {...register('username', { required: true })}
            />
          </div>

          <div>
            <label htmlFor="password" className="block text-sm font-medium text-text">
              Password
            </label>
            <div className="relative mt-1">
              <input
                id="password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                className={`${INPUT_CLASS} mt-0 pr-9`}
                {...register('password', { required: true })}
              />
              <button
                type="button"
                onClick={() => setShowPassword((s) => !s)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute inset-y-0 right-0 flex w-9 cursor-pointer items-center justify-center text-text-muted hover:text-text"
              >
                {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </div>

          {serverError && (
            <p className="flex items-center gap-1.5 text-sm text-destructive">
              <AlertCircle size={14} className="shrink-0" />
              {serverError}
            </p>
          )}

          <Button type="submit" loading={isSubmitting} className="w-full">
            {isSubmitting ? 'Signing in…' : 'Sign in'}
          </Button>

          {QUICK_LOGINS.length > 0 && (
            <div className="border-t border-dashed border-border pt-4">
              <p className="mb-2 text-xs font-medium tracking-wide text-text-muted uppercase">
                Dev quick login
              </p>
              <div className="flex gap-2">
                {QUICK_LOGINS.map(({ label, username, password }) => (
                  <Button
                    key={label}
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={isSubmitting}
                    onClick={() => signIn(username, password)}
                    className="flex-1"
                  >
                    {label}
                  </Button>
                ))}
              </div>
            </div>
          )}
        </form>
      </Card>
    </div>
  )
}
