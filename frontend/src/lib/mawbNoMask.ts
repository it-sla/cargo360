export const MAWB_NO_PATTERN = /^\d{3}-\d{8}$/

/** Auto-inserts the dash as the user types digits: "16010000001" -> "160-10000001". */
export function formatMawbNoInput(value: string): string {
  const digits = value.replace(/\D/g, '').slice(0, 11)
  return digits.length <= 3 ? digits : `${digits.slice(0, 3)}-${digits.slice(3)}`
}
