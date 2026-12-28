import * as RadixDialog from '@radix-ui/react-dialog'
import { X } from 'lucide-react'
import type { ReactNode } from 'react'

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  children: ReactNode
  /** Wider dialog for long forms. */
  size?: 'md' | 'lg'
}

export function Dialog({ open, onOpenChange, title, children, size = 'md' }: Props) {
  return (
    <RadixDialog.Root open={open} onOpenChange={onOpenChange}>
      <RadixDialog.Portal>
        <RadixDialog.Overlay className="fixed inset-0 z-40 bg-slate-900/50" />
        <RadixDialog.Content className={`fixed top-1/2 left-1/2 z-50 max-h-[90vh] w-[calc(100%-2rem)] ${size === 'lg' ? 'max-w-2xl' : 'max-w-md'} overflow-y-auto -translate-x-1/2 -translate-y-1/2 rounded-[var(--radius-card)] border border-border bg-surface p-6 shadow-lg`}>
          <div className="sticky -top-6 z-10 -mx-6 -mt-6 mb-4 flex items-center justify-between bg-surface px-6 pt-6 pb-3">
            <RadixDialog.Title className="text-lg font-semibold text-text">
              {title}
            </RadixDialog.Title>
            <RadixDialog.Close className="cursor-pointer rounded-md p-1 text-text-muted transition-colors hover:bg-surface-muted hover:text-text">
              <X size={18} />
            </RadixDialog.Close>
          </div>
          {children}
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  )
}
