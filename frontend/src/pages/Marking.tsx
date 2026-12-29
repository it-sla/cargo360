import { useQuery } from '@tanstack/react-query'
import { Download } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import { api } from '../api/client'
import { downloadMarking, type Marking as Label } from '../api/useHawbs'
import { Button } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { dashed, toForm, toLabel, type MarkingForm } from '../lib/marking'

const EMPTY: MarkingForm = {
  consignee: '',
  carrier: '',
  flight: '',
  mawb_no: '',
  mawb_pieces: '',
  hawb_no: '',
  hawb_pieces: '',
  destination: '',
}
type Field = { key: keyof MarkingForm; label: string; hint: string; max: number; wide?: boolean }
const FIELDS: Field[] = [
  { key: 'consignee', label: 'Consignee', hint: 'Top line of the label', max: 300, wide: true },
  { key: 'carrier', label: 'Carrier', hint: 'Etihad', max: 100, wide: true },
  { key: 'flight', label: 'Flight #', hint: 'EY', max: 100, wide: true },
  { key: 'mawb_no', label: 'MAWB #', hint: '123-12345678', max: 20 },
  { key: 'mawb_pieces', label: 'Pieces', hint: '6', max: 5 },
  { key: 'hawb_no', label: 'HAWB #', hint: '123-4567890T', max: 20 },
  { key: 'hawb_pieces', label: 'Pieces', hint: '6', max: 5 },
  { key: 'destination', label: 'Destination', hint: 'JFK', max: 100, wide: true },
]
const INPUT =
  'h-9 w-full rounded-[var(--radius-control)] border border-border bg-surface px-2.5 text-sm text-text'

/** One cell of the preview. Black on white in both themes: it shows the printed sheet. */
function Cell({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={`flex min-h-12 min-w-0 items-center justify-center border-r border-b border-black px-2 py-1 text-center break-words ${className}`}
    >
      {children}
    </div>
  )
}

/** /marking: the shipment marking label, filled from a HAWB and editable before download. */
export function Marking() {
  const [params, setParams] = useSearchParams()
  const hawb = params.get('hawb') ?? ''
  const [search, setSearch] = useState(hawb)
  const [edits, setEdits] = useState<MarkingForm | null>(null) // null = show what was found
  const [busy, setBusy] = useState(false)

  const found = useQuery({
    queryKey: ['marking', hawb],
    queryFn: () => api.get<Label>('/marking', { hawb_no: hawb }),
    enabled: hawb !== '',
    retry: false,
    refetchOnWindowFocus: false, // a refetch must not wipe what staff typed
  })
  const form = edits ?? (found.data ? toForm(found.data) : EMPTY)
  const label = toLabel(form)

  function type(key: keyof MarkingForm, input: HTMLInputElement) {
    let value = input.value
    if (key === 'mawb_pieces' || key === 'hawb_pieces') value = value.replace(/\D/g, '')
    if (key === 'mawb_no' || key === 'hawb_no') {
      value = dashed(value)
      // Keep the cursor where it was when a number is corrected in the middle.
      const before = input.value.slice(0, input.selectionStart ?? 0).replace(/[^0-9a-z]/gi, '').length
      const caret = before + (before > 3 ? 1 : 0)
      requestAnimationFrame(() => input.setSelectionRange(caret, caret))
    }
    setEdits({ ...form, [key]: value })
  }

  async function download() {
    setBusy(true)
    try {
      await downloadMarking(label)
    } catch {
      toast.error('Could not create the file')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="p-6">
      <h1 className="mb-4 text-xl font-semibold text-text">Marking</h1>
      <div className="grid gap-4 lg:grid-cols-[20rem_minmax(0,36rem)]">
        <Card className="self-start p-4">
          <form
            className="mb-1 flex gap-2"
            onSubmit={(e) => {
              e.preventDefault()
              const next = search.trim()
              setEdits(null)
              if (next === hawb && next) void found.refetch()
              else setParams(next ? { hawb: next } : {})
            }}
          >
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="HAWB number"
              aria-label="HAWB number"
              className={INPUT}
            />
            <Button type="submit" variant="secondary" size="sm">
              Fill
            </Button>
          </form>
          <p role="status" className="mb-3 min-h-5 text-xs text-destructive">
            {found.isError ? 'No shipment with this HAWB number.' : ''}
          </p>
          <div className="grid grid-cols-[minmax(0,1fr)_5rem] gap-x-2">
            {FIELDS.map((f) => (
              <label
                key={f.key}
                className={`mb-2 block text-xs font-medium text-text-muted ${f.wide ? 'col-span-2' : ''}`}
              >
                {f.label}
                <input
                  value={form[f.key]}
                  maxLength={f.max}
                  placeholder={f.hint}
                  aria-label={f.label === 'Pieces' ? `${f.key.slice(0, 4).toUpperCase()} pieces` : undefined}
                  inputMode={f.wide ? undefined : f.key === 'hawb_no' ? 'text' : 'numeric'}
                  onChange={(e) => type(f.key, e.target)}
                  className={`mt-1 ${INPUT}`}
                />
              </label>
            ))}
          </div>
          <Button className="mt-2 w-full" onClick={download} disabled={busy}>
            <Download size={14} aria-hidden="true" />
            {busy ? 'Creating…' : 'Download Excel'}
          </Button>
        </Card>

        <div aria-label="Label preview" className="self-start rounded-lg border border-border bg-white p-4 text-black">
          {[0, 1].map((copy) => (
            <div key={copy} className="mb-6 grid grid-cols-4 border-t border-l border-black last:mb-0">
              <Cell className="col-span-4 text-3xl font-bold">{label.consignee}</Cell>
              <Cell>Carrier</Cell>
              <Cell>{label.carrier}</Cell>
              <Cell>Flight #</Cell>
              <Cell>{label.flight}</Cell>
              <Cell className="text-xl whitespace-nowrap">MAWB #</Cell>
              <Cell className="col-span-3 text-xl font-bold">{label.mawb}</Cell>
              <Cell className="text-xl whitespace-nowrap">HAWB #</Cell>
              <Cell className="col-span-3 text-xl font-bold">{label.hawb}</Cell>
              <Cell className="col-span-2 text-xl">ORIGIN</Cell>
              <Cell className="col-span-2 text-xl">DESTINATION</Cell>
              <Cell className="col-span-2 text-xl font-bold">KTM</Cell>
              <Cell className="col-span-2 text-xl font-bold">{label.destination}</Cell>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
