import { useEffect } from 'react'
import { useDebouncedValue } from './useDebouncedValue'
import type { HawbFormValues } from './hawbSchema'

const STORAGE_KEY = 'cargo360_entry_draft'

export interface EntryDraft {
  mawbNo: string | null
  values: HawbFormValues
  labels: Record<string, string | null>
}

/** localStorage is a per-viewer convenience here, not a source of truth — every read/write
 * is wrapped so a private window or blocked storage just means no draft, not a crash. */
export function readEntryDraft(): EntryDraft | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    return raw ? (JSON.parse(raw) as EntryDraft) : null
  } catch {
    return null
  }
}

export function clearEntryDraft(): void {
  try {
    localStorage.removeItem(STORAGE_KEY)
  } catch {
    // best-effort
  }
}

// Only a draft with no MAWB and nothing typed is dropped. A confirmed MAWB alone is kept so a
// reload or a trip to another page brings the user back to the same MAWB (session memory).
function isEmptyDraft(draft: EntryDraft): boolean {
  return draft.mawbNo === null && draft.values.hawb_no === ''
}

/** Saves the current draft to localStorage 500ms after typing stops. Does nothing while
 * `enabled` is false (e.g. right after a save, or before the initial restore has settled). */
export function useSaveEntryDraft(draft: EntryDraft, enabled: boolean): void {
  const debounced = useDebouncedValue(draft, 500)
  useEffect(() => {
    if (!enabled) return
    try {
      if (isEmptyDraft(debounced)) {
        localStorage.removeItem(STORAGE_KEY)
      } else {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(debounced))
      }
    } catch {
      // best-effort
    }
  }, [debounced, enabled])
}
