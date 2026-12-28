import React from 'react';
import { Card } from './ui/card';
import { ArrowUpRight, ArrowDownRight, type LucideProps } from 'lucide-react';
import { cn } from './lib/utils';

type LucideIcon = React.ForwardRefExoticComponent<LucideProps & React.RefAttributes<SVGSVGElement>>;

interface KpiCardTarget {
  actual: number;
  target: number;
  label?: string; // defaults to 'Target'
  format?: (n: number) => string; // defaults to toLocaleString()
}

interface KpiCardProps {
  title: string;
  value: string | number;
  icon: LucideIcon;
  trend?: number; // percentage, positive or negative
  trendLabel?: string;
  subValue?: string;
  sparkline?: React.ReactNode;
  target?: KpiCardTarget | KpiCardTarget[]; // Target vs Actual for the current period
  // Cargo360 (R4): money attainment is computed by the backend, so the page passes the finished %.
  targetPct?: { pct: number; label: string };
  hint?: string; // muted footer line when there is no trend
  className?: string;
  onClick?: () => void;
}

export function KpiCard({
  title,
  value,
  icon: Icon,
  trend,
  subValue,
  sparkline,
  target,
  targetPct,
  hint,
  className,
  onClick
}: KpiCardProps) {
  const isPositive = trend !== undefined && trend >= 0;
  // ponytail: regex detects free-text values (company names) vs numeric/currency
  const isTextValue = typeof value === 'string' && !/^[\$€£¥₹\d,.\-+%\s]+$/.test(value);

  return (
    <Card 
      onClick={onClick}
      className={cn(
        "p-4 rounded-lg border border-border bg-card flex flex-col justify-between relative overflow-hidden group shadow-none",
        onClick ? "cursor-pointer hover:bg-muted hover:-translate-y-0.5 hover:shadow-xl" : "",
        className
      )}
    >
      <div className="flex justify-between items-start mb-1 relative z-10 gap-1.5">
        <div className="text-sm font-medium text-muted-foreground leading-tight group-hover:text-foreground transition-colors flex-1 min-w-0 break-words">{title}</div>
        <Icon size={14} className="text-muted-foreground group-hover:text-foreground  shrink-0 mt-0.5" />
      </div>
      
      <div className="flex items-baseline gap-2 mb-2 relative z-10 min-w-0">
        <div
          className={cn(
            "font-semibold text-card-foreground tracking-tight tabular-nums min-w-0 w-full",
            // Numbers must never silently lose a digit to the card's overflow-hidden: a smaller
            // size fits almost everything on one line, and [overflow-wrap:anywhere] makes an
            // oversized value wrap (visible, if ugly) rather than clip (invisible, misleading).
            isTextValue
              ? "text-base font-bold leading-snug break-words"
              : "text-xl leading-tight [overflow-wrap:anywhere]"
          )}
          title={String(value)}
        >
          {value}
        </div>
        {subValue && (
          <span className="text-xs font-semibold text-muted-foreground">{subValue}</span>
        )}
      </div>

      {/* Target attainment — a pill badge, same convention as the trend badge below and
          AE Performance's attainment column, rather than a progress bar. */}
      {target && (Array.isArray(target) ? target : [target]).filter(t => t.target > 0).map((t, i) => {
        const fmt = t.format ?? ((n: number) => n.toLocaleString());
        const pct = Math.round((t.actual / t.target) * 100);
        const tone = pct >= 100 ? 'text-success bg-success/10' : pct >= 70 ? 'text-warning bg-warning/10' : 'text-danger bg-danger/10';
        return (
          <div key={i} className="flex items-center justify-between gap-2 mb-2 relative z-10">
            <span className="text-[10px] font-semibold text-muted-foreground">{t.label ?? 'Target'} {fmt(t.target)}</span>
            <span className={cn('inline-flex items-center rounded px-1.5 py-0.5 text-[10px] font-bold shrink-0', tone)}>{pct}%</span>
          </div>
        );
      })}

      {targetPct && (() => {
        const pct = Math.round(targetPct.pct);
        const tone = pct >= 100 ? 'text-success bg-success/10' : pct >= 70 ? 'text-warning bg-warning/10' : 'text-danger bg-danger/10';
        return (
          <div className="flex items-center justify-between gap-2 mb-2 relative z-10">
            <span className="text-[10px] font-semibold text-muted-foreground">{targetPct.label}</span>
            <span className={cn('inline-flex items-center rounded px-1.5 py-0.5 text-[10px] font-bold shrink-0', tone)}>{pct}%</span>
          </div>
        );
      })()}

      <div className="mt-auto pt-3 border-t border-border flex items-center justify-between relative z-10">
        {trend !== undefined ? (
          <div className={cn("inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-bold", isPositive ? "text-success bg-success/10" : "text-danger bg-danger/10")}>
            {isPositive ? <ArrowUpRight size={14} /> : <ArrowDownRight size={14} />}
            {Math.abs(trend)}%
          </div>
        ) : (
          <div className="h-[26px] flex items-center text-[11px] font-semibold text-muted-foreground">{hint}</div>
        )}
      </div>

      {sparkline && (
        <div className="absolute bottom-0 right-0 left-0 h-12 opacity-50 -z-0 pointer-events-none">
          {sparkline}
        </div>
      )}
    </Card>
  );
}
