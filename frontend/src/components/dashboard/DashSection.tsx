import type { ReactNode } from 'react'

/** A titled dashboard section. Pages keep the ADR-031 order (summary, trends, drivers, detail);
 * the headings are no longer numbered (developer request, 2026-11-05). */
export function DashSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mb-4 space-y-2">
      <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{title}</h2>
      {children}
    </section>
  )
}
