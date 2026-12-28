import { ApiError } from '../../api/client'

/** The live summary keeps the last good numbers when a preview fails, so say so out loud. */
export function PreviewError({ error }: { error: unknown }) {
  if (!error) return null
  const message = error instanceof ApiError ? error.message : 'The live preview could not be loaded'
  return (
    <p role="alert" className="mb-2 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
      Preview failed: {message}. The numbers below may be out of date.
    </p>
  )
}
