import type { ReactNode } from 'react'

interface Props {
  label: string
  required?: boolean
  error?: string
  children: ReactNode
  htmlFor?: string
}

export function Field({ label, required, error, children, htmlFor }: Props) {
  return (
    <div>
      <label htmlFor={htmlFor} className="block text-sm font-medium text-text">
        {label}
        {required && <span className="text-destructive"> *</span>}
      </label>
      <div className="mt-1">{children}</div>
      {error && <p className="mt-1 text-sm text-destructive">{error}</p>}
    </div>
  )
}
