import { createContext, useContext } from 'react'

export interface EntryLabels {
  labels: Record<string, string | null>
  setLabel: (name: string, label: string | null) => void
}

/** Lets ComboboxField's displayed text live in Entry.tsx, so a form.reset() or a restored
 * draft can put the right label back without each combobox owning its own local state. */
export const EntryLabelsContext = createContext<EntryLabels | null>(null)

export function useEntryLabels(): EntryLabels {
  const context = useContext(EntryLabelsContext)
  if (!context) throw new Error('useEntryLabels must be used within EntryLabelsContext.Provider')
  return context
}
