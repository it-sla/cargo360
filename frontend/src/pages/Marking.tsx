import { useQuery } from '@tanstack/react-query'
import { Download } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import { api } from '../api/client'
import { downloadMarking, type Marking as Label } from '../api/useHawbs'
import { Button } from '../components/ui/Button'
import { Card } from '../components/ui/Card'

const EMPTY: Label = { consignee: '', carrier: '', flight: '', mawb: '', hawb: '', destination: '' }
const FIELDS: { key: keyof Label; label: string; hint: string; max: number }[] = [
  { key: 'consignee', label: 'Consignee', hint: 'Top line of the label', max: 300 },
  { key: 'carrier', label: 'Carrier', hint: 'Etihad', max: 100 },
  { key: 'flight', label: 'Flight #', hint: 'EY', max: 100 },
  { key: 'mawb', label: 'MAWB # / pieces', hint: '123 - 1234 5678 / 6', max: 100 },
  { key: 'hawb', label: 'HAWB # / pieces', hint: '123 456 789T / 6', max: 100 },
  { key: 'destination', label: 'Destination', hint: 'JFK', max: 100 },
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
  const [edits, setEdits] = useState<Label | null>(null) // null = show what was found
  const [busy, setBusy] = useState(false)

  const found = useQuery({
    queryKey: ['marking', hawb],
    queryFn: () => api.get<Label>('/marking', { hawb_no: hawb }),
    enabled: hawb !== '',
    retry: false,
    refetchOnWindowFocus: false, // a refetch must not wipe what staff typed
  })
  const label = edits ?? found.data ?? EMPTY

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
          {FIELDS.map((f) => (
            <label key={f.key} className="mb-2 block text-xs font-medium text-text-muted">
              {f.label}
              <input
                value={label[f.key]}
                maxLength={f.max}
                placeholder={f.hint}
                onChange={(e) => setEdits({ ...label, [f.key]: e.target.value })}
                className={`mt-1 ${INPUT}`}
              />
            </label>
          ))}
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
