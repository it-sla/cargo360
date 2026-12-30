import * as Popover from '@radix-ui/react-popover'
import { Command } from 'cmdk'
import { Check, ChevronDown, Plus } from 'lucide-react'
import { useState } from 'react'
import { cn } from '../../lib/cn'

export interface ComboboxItem {
  id: number
  label: string
}

interface Props {
  value: number | null
  selectedLabel: string | null
  items: ComboboxItem[]
  query: string
  onQueryChange: (query: string) => void
  onChange: (item: ComboboxItem | null) => void
  onAddNew?: () => void
  placeholder?: string
  loading?: boolean
}

/** Searchable combobox: debounced search is the caller's job (see useDebouncedValue). */
export function Combobox({
  value,
  selectedLabel,
  items,
  query,
  onQueryChange,
  onChange,
  onAddNew,
  placeholder = 'Search…',
  loading,
}: Props) {
  const [open, setOpen] = useState(false)

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild>
        <button
          type="button"
          className="flex h-9 w-full cursor-pointer items-center justify-between rounded-[var(--radius-control)] border border-border px-3 text-left text-sm transition-colors hover:border-slate-400"
        >
          <span title={selectedLabel ?? undefined} className={cn('min-w-0 truncate', !selectedLabel && 'text-text-muted')}>
            {selectedLabel ?? placeholder}
          </span>
          <ChevronDown size={16} className="shrink-0 text-text-muted" />
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="start"
          sideOffset={4}
          className="z-50 w-[--radix-popover-trigger-width] rounded-md border border-border bg-surface shadow-md"
        >
          <Command shouldFilter={false}>
            <Command.Input
              value={query}
              onValueChange={onQueryChange}
              placeholder={placeholder}
              className="w-full border-b border-border px-3 py-2 text-sm outline-none"
            />
            <Command.List className="max-h-60 overflow-auto p-1">
              {loading && <div className="px-3 py-2 text-sm text-text-muted">Searching…</div>}
              {!loading && items.length === 0 && (
                <Command.Empty className="px-3 py-2 text-sm text-text-muted">
                  No results
                </Command.Empty>
              )}
              {items.map((item) => (
                <Command.Item
                  key={item.id}
                  value={String(item.id)}
                  onSelect={() => {
                    onChange(item)
                    setOpen(false)
                  }}
                  className="flex cursor-pointer items-center justify-between rounded px-3 py-2 text-sm data-[selected=true]:bg-surface-muted"
                >
                  {item.label}
                  {value === item.id && <Check size={14} />}
                </Command.Item>
              ))}
            </Command.List>
            {onAddNew && (
              <button
                type="button"
                onClick={() => {
                  setOpen(false)
                  onAddNew()
                }}
                className="flex w-full items-center gap-2 border-t border-border px-3 py-2 text-left text-sm text-text hover:bg-surface-muted"
              >
                <Plus size={14} /> Add new
              </button>
            )}
          </Command>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  )
}
