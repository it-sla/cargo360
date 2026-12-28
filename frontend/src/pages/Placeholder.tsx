interface Props {
  title: string
}

/** Stand-in for pages built in later Sprint 2 tasks. */
export function Placeholder({ title }: Props) {
  return (
    <div className="flex min-h-[60vh] items-center justify-center">
      <div className="text-center">
        <h1 className="text-2xl font-semibold text-text">{title}</h1>
        <p className="mt-2 text-text-muted">Cargo360 — coming soon</p>
      </div>
    </div>
  )
}
