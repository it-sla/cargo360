import type { ReactNode } from 'react'
import { BarChart3, type LucideIcon } from 'lucide-react'
import { KpiCard as TemplateKpiCard } from '../../viewer/KpiCard'

interface Props {
  label: string
  value: string
  previousValue?: string | null
  formatter: (raw: string) => string
  trendLabel?: string
  /** Attainment pill; `pct` is already computed by the backend (R4). */
  target?: { pct: string | null; label: string }
  sparkline?: ReactNode
  icon?: LucideIcon
  hint?: string
  /** Top-border color class, e.g. `border-t-emerald-500`. */
  accent?: string
}

function pctChange(current: string, previous: string): number | null {
  const c = Number(current)
  const p = Number(previous)
  if (p === 0) return null
  return ((c - p) / Math.abs(p)) * 100
}

/** Adapter from the report pages' string-valued API to the template KpiCard (ADR-028).
 * Values arrive as exact strings (R3) and are only formatted here, never computed. */
export function KpiCard({
  label,
  value,
  previousValue,
  formatter,
  trendLabel = 'vs same period last year',
  target,
  sparkline,
  icon = BarChart3,
  hint,
  accent,
}: Props) {
  const change = previousValue != null ? pctChange(value, previousValue) : null
  return (
    <TemplateKpiCard
      title={label}
      value={formatter(value)}
      icon={icon}
      trend={change === null ? undefined : Math.round(change * 10) / 10}
      trendLabel={trendLabel}
      targetPct={target && target.pct !== null ? { pct: Number(target.pct), label: target.label } : undefined}
      sparkline={sparkline}
      hint={hint}
      className={accent ? `border-t-2 ${accent}` : undefined}
    />
  )
}
