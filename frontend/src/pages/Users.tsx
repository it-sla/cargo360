import { Plus } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import { ApiError } from '../api/client'
import type { Role, UserOut } from '../api/types'
import { useCreateUser, usePatchUser, useUsers } from '../api/useUsers'
import { SubNav } from '../components/SubNav'
import { ADMIN_TABS } from '../lib/subNavTabs'
import { Button } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { Dialog } from '../components/ui/Dialog'
import { Field } from '../components/ui/Field'

const ROLES: Role[] = ['ADMIN', 'STAFF', 'VIEWER']

function AddUserForm({ onCreated }: { onCreated: () => void }) {
  const create = useCreateUser()
  const [username, setUsername] = useState('')
  const [fullName, setFullName] = useState('')
  const [role, setRole] = useState<Role>('STAFF')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    try {
      await create.mutateAsync({ username, full_name: fullName, role, password })
      toast.success('User created')
      onCreated()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not create this user')
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-3">
      <Field label="Username" required htmlFor="new_username">
        <input
          id="new_username"
          required
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          className="w-full rounded-md border border-border px-3 py-2 text-sm"
        />
      </Field>
      <Field label="Full name" required htmlFor="new_full_name">
        <input
          id="new_full_name"
          required
          value={fullName}
          onChange={(e) => setFullName(e.target.value)}
          className="w-full rounded-md border border-border px-3 py-2 text-sm"
        />
      </Field>
      <Field label="Role" htmlFor="new_role">
        <select
          id="new_role"
          value={role}
          onChange={(e) => setRole(e.target.value as Role)}
          className="w-full rounded-md border border-border px-3 py-2 text-sm"
        >
          {ROLES.map((r) => (
            <option key={r} value={r}>
              {r}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Password" required htmlFor="new_password">
        <input
          id="new_password"
          type="password"
          required
          minLength={8}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className="w-full rounded-md border border-border px-3 py-2 text-sm"
        />
      </Field>
      {error && <p className="text-sm text-destructive">{error}</p>}
      <Button type="submit" loading={create.isPending}>
        Add user
      </Button>
    </form>
  )
}

/** /admin/users (05-frontend.md §8): list, add, edit role, reset password, deactivate. */
export function Users() {
  const { data } = useUsers()
  const patch = usePatchUser()
  const [addOpen, setAddOpen] = useState(false)
  const [resetFor, setResetFor] = useState<UserOut | null>(null)
  const [newPassword, setNewPassword] = useState('')

  const users = data?.items ?? []

  async function changeRole(user: UserOut, role: Role) {
    try {
      await patch.mutateAsync({ id: user.id, body: { role } })
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : 'Could not change this role')
    }
  }

  async function toggleActive(user: UserOut) {
    try {
      await patch.mutateAsync({ id: user.id, body: { is_active: !user.is_active } })
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : 'Could not update this user')
    }
  }

  async function resetPassword() {
    if (!resetFor) return
    try {
      await patch.mutateAsync({ id: resetFor.id, body: { password: newPassword } })
      toast.success(`Password reset for ${resetFor.username}`)
      setResetFor(null)
      setNewPassword('')
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : 'Could not reset this password')
    }
  }

  return (
    <div className="p-6">
      <SubNav items={ADMIN_TABS} />
      <div className="mb-4 flex items-center justify-between">
        <h1 className="text-xl font-semibold text-text">Users</h1>
        <Button onClick={() => setAddOpen(true)}>
          <Plus size={14} aria-hidden="true" />
          Add user
        </Button>
      </div>

      <Card className="overflow-auto">
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr className="border-b border-border bg-surface-muted text-left text-text-muted">
              <th className="px-3 py-2.5 font-medium">Username</th>
              <th className="px-3 py-2.5 font-medium">Full name</th>
              <th className="px-3 py-2.5 font-medium">Role</th>
              <th className="px-3 py-2.5 font-medium">Active</th>
              <th className="px-3 py-2.5 font-medium" />
            </tr>
          </thead>
          <tbody>
            {users.map((u, i) => (
              <tr
                key={u.id}
                className={`border-b border-border last:border-0 ${i % 2 === 1 ? 'bg-surface-muted/50' : ''}`}
              >
                <td className="px-3 py-2 font-medium">{u.username}</td>
                <td className="px-3 py-2">{u.full_name}</td>
                <td className="px-3 py-1">
                  <select
                    value={u.role}
                    onChange={(e) => changeRole(u, e.target.value as Role)}
                    className="h-8 rounded-[var(--radius-control)] border border-border px-2 text-sm"
                  >
                    {ROLES.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </td>
                <td className="px-3 py-2">
                  <input
                    type="checkbox"
                    checked={u.is_active}
                    onChange={() => toggleActive(u)}
                    className="h-4 w-4 cursor-pointer rounded border-border accent-accent"
                  />
                </td>
                <td className="px-3 py-2">
                  <Button variant="ghost" size="sm" onClick={() => setResetFor(u)}>
                    Reset password
                  </Button>
                </td>
              </tr>
            ))}
            {users.length === 0 && (
              <tr>
                <td colSpan={5} className="px-3 py-10 text-center text-text-muted">
                  No users
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </Card>

      <Dialog open={addOpen} onOpenChange={setAddOpen} title="Add user">
        <AddUserForm onCreated={() => setAddOpen(false)} />
      </Dialog>

      <Dialog
        open={resetFor !== null}
        onOpenChange={(open) => {
          if (!open) {
            setResetFor(null)
            setNewPassword('')
          }
        }}
        title={`Reset password for ${resetFor?.username ?? ''}`}
      >
        <div className="space-y-3">
          <Field label="New password" required htmlFor="reset_password">
            <input
              id="reset_password"
              type="password"
              minLength={8}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="w-full rounded-md border border-border px-3 py-2 text-sm"
            />
          </Field>
          <Button onClick={resetPassword} disabled={newPassword.length < 8} loading={patch.isPending}>
            Reset password
          </Button>
        </div>
      </Dialog>
    </div>
  )
}
