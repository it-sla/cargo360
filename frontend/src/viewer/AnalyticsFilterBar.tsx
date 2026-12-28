import React, { useState, useRef, useEffect } from 'react';
import { Calendar, Check, ChevronDown, X } from 'lucide-react';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import { TIMEFRAME_GROUPS as CARGO_GROUPS, TIMEFRAME_LABELS as CARGO_LABELS } from '../lib/timeframe';

/**
 * Shared filter primitives for every Business Analytics page (Executive Overview,
 * Business Analytics, Geography, Operations, Customer Analytics, AE Performance).
 * One canonical timeframe preset list, one canonical segment list, one date-range
 * popover — instead of five divergent copies with different option sets and bugs.
 */

export const TIMEFRAME_GROUPS = CARGO_GROUPS.map((g) => ({
  label: g.label,
  options: g.options.map((o) => ({ value: o.id, label: o.label })),
}));

export const TIMEFRAME_LABELS = CARGO_LABELS;

export const COMPARE_MODE_OPTIONS = [
  { value: 'yoy', label: 'vs Same Period Last Year' },
  { value: 'pop', label: 'vs Previous Period' },
];

// Local calendar date, not toISOString() — that normalizes to UTC first, which shifts
// the date back a day for any timezone ahead of UTC (e.g. Nepal, UTC+5:45). A "today"
// or "N days ago" default must reflect the browser's own calendar day.
function localIso(d: Date) { return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }
const TODAY_ISO = localIso(new Date());
function isoDaysAgo(n: number) { const d = new Date(); d.setDate(d.getDate() - n); return localIso(d); }
export function fmtShortDate(iso: string) {
  if (!iso) return '';
  const d = new Date(`${iso}T00:00:00`);
  return isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

// Theme tokens only (bg-card, border-border, muted...) so every control follows the dashboard's
// light/dark theme instead of hard-coded slate/blue.
const TRIGGER = 'h-9 bg-card border border-border rounded-full text-xs font-semibold text-foreground hover:bg-muted transition-colors shadow-sm outline-none focus-visible:ring-2 focus-visible:ring-foreground/20';
const PANEL = 'viewer-ui z-50 bg-popover text-popover-foreground border border-border rounded-xl shadow-xl';
const GROUP_LABEL = 'text-[10px] font-semibold uppercase tracking-wider text-muted-foreground';
const OPTION = 'px-2.5 py-1.5 rounded-md text-xs font-medium text-left transition-colors outline-none';
const OPTION_IDLE = 'text-foreground/80 hover:bg-muted hover:text-foreground focus-visible:bg-muted';
const OPTION_ON = 'bg-foreground text-background';

type SelectOption = { value: string; label: string } | { optgroup: true; label: string; options: { value: string; label: string }[] };

/** Generic themed dropdown used for AE / segment / country / origin / destination / compare-mode filters. */
export function FilterSelect({ label, value, onChange, options, placeholder, icon: Icon }: {
  value: string; onChange: (e: React.ChangeEvent<HTMLSelectElement>) => void;
  label?: string; options: (string | SelectOption)[]; placeholder?: string; icon?: React.ComponentType<{ size?: number; className?: string }>;
}) {
  return (
    <div className="relative">
      {Icon && <Icon size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none" />}
      <select
        aria-label={label ?? placeholder}
        value={value}
        onChange={onChange}
        // color-scheme makes the browser's own option list dark in dark mode (it can't be styled further).
        className={`${TRIGGER} ${Icon ? 'pl-8' : 'pl-3'} max-w-[min(17rem,80vw)] pr-8 py-0 cursor-pointer appearance-none [color-scheme:light] dark:[color-scheme:dark]`}
      >
        {placeholder && <option value="">{placeholder}</option>}
        {options.map((opt) => typeof opt === 'string'
          ? <option key={opt} value={opt}>{opt}</option>
          : 'optgroup' in opt ? (
              <optgroup key={opt.label} label={opt.label}>
                {opt.options.map((sub) => <option key={sub.value} value={sub.value}>{sub.label}</option>)}
              </optgroup>
            ) : (
              <option key={opt.value} value={opt.value}>{opt.label}</option>
            )
        )}
      </select>
      <ChevronDown size={14} className="absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none text-muted-foreground" />
    </div>
  );
}

/** Year-over-year / period-over-period toggle as a themed menu: a native <select> list is
 * drawn by the OS and can't match the dashboard. */
export function CompareModeSelect({ value, onChange, icon: Icon }: {
  value: string; onChange: (value: string) => void;
  icon?: React.ComponentType<{ size?: number; className?: string }>;
}) {
  const current = COMPARE_MODE_OPTIONS.find((o) => o.value === value) ?? COMPARE_MODE_OPTIONS[0];
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger className={`${TRIGGER} ${Icon ? 'pl-8' : 'pl-3'} pr-2.5 relative flex items-center gap-2 data-[state=open]:bg-muted`}>
        {Icon && <Icon size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />}
        {current.label}
        <ChevronDown size={14} className="text-muted-foreground" />
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content align="start" sideOffset={6} className={`${PANEL} min-w-[var(--radix-dropdown-menu-trigger-width)] p-1`}>
          <DropdownMenu.RadioGroup value={current.value} onValueChange={onChange}>
            {COMPARE_MODE_OPTIONS.map((o) => (
              <DropdownMenu.RadioItem key={o.value} value={o.value}
                className={`${OPTION} flex items-center justify-between gap-3 cursor-pointer data-[highlighted]:bg-muted data-[highlighted]:text-foreground ${o.value === current.value ? 'text-foreground' : 'text-foreground/80'}`}>
                {o.label}
                <DropdownMenu.ItemIndicator><Check size={13} /></DropdownMenu.ItemIndicator>
              </DropdownMenu.RadioItem>
            ))}
          </DropdownMenu.RadioGroup>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

/**
 * Timeframe + custom date-range popover. One implementation shared by every analytics
 * page instead of five divergent copies. Panel position is clamped to the viewport
 * (rather than `absolute right-0`) so it doesn't spill past the sidebar/edge on narrow panes.
 */
export function DateRangeControl({ timeframe, dateFrom, dateTo, bounds, onPreset, onCustom, defaultPreset = 'this_month' }: {
  timeframe: string; dateFrom: string; dateTo: string; bounds?: { c_start: string; c_end: string };
  onPreset: (v: string) => void; onCustom: (f: string, t: string) => void; defaultPreset?: string;
}) {
  const [open, setOpen] = useState(false);
  const isCustom = timeframe === 'custom';
  const isFiltered = timeframe !== defaultPreset;
  const [showCustom, setShowCustom] = useState(isCustom);
  const [draftFrom, setDraftFrom] = useState(dateFrom || isoDaysAgo(29));
  const [draftTo, setDraftTo] = useState(dateTo || TODAY_ISO);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelId = React.useId();
  const resetLabel = 'Reset to ' + (TIMEFRAME_LABELS[defaultPreset] ?? defaultPreset).toLowerCase();
  const closePanel = () => {
    setOpen(false);
    triggerRef.current?.focus();
  };
  const [pos, setPos] = useState<{ top: number; left: number; maxHeight: number } | null>(null);

  const PANEL_WIDTH = 300;
  const MARGIN = 8;
  const reposition = () => {
    const r = triggerRef.current?.getBoundingClientRect();
    if (!r) return;
    const left = Math.min(Math.max(r.right - PANEL_WIDTH, MARGIN), window.innerWidth - PANEL_WIDTH - MARGIN);
    const top = r.bottom + 8;
    const maxHeight = Math.max(160, window.innerHeight - top - MARGIN);
    setPos({ top, left: Math.max(left, MARGIN), maxHeight });
  };
  useEffect(() => {
    if (!open) return;
    reposition();
    window.addEventListener('resize', reposition);
    window.addEventListener('scroll', reposition, true);
    return () => { window.removeEventListener('resize', reposition); window.removeEventListener('scroll', reposition, true); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const label = isCustom
    ? (dateFrom && dateTo ? `${fmtShortDate(dateFrom)} – ${fmtShortDate(dateTo)}` : 'Custom Range')
    : (TIMEFRAME_LABELS[timeframe] || timeframe);
  const resolved = bounds?.c_start && bounds?.c_end ? `${fmtShortDate(bounds.c_start)} – ${fmtShortDate(bounds.c_end)}` : '';

  return (
    <div className="relative" onKeyDown={(e) => {
      if (open && e.key === 'Escape') {
        e.preventDefault();
        closePanel();
      }
    }} onBlur={(e) => {
      if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) setOpen(false);
    }}>
      <button
        ref={triggerRef}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => { if (open) { setOpen(false); return; } setShowCustom(isCustom); setDraftFrom(dateFrom || isoDaysAgo(29)); setDraftTo(dateTo || TODAY_ISO); setOpen(true); }}
        className={`${TRIGGER} h-auto min-h-9 py-1 pl-8 ${isFiltered ? 'pr-8' : 'pr-3'} flex flex-col items-start justify-center relative min-w-[190px] ${open ? 'bg-muted' : ''}`}
      >
        <Calendar size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none" />
        <span className="text-xs font-semibold text-foreground leading-tight whitespace-nowrap">{label}</span>
        {resolved && !isCustom && <span className="text-[10px] text-muted-foreground font-medium leading-tight whitespace-nowrap">{resolved}</span>}
      </button>
      {isFiltered && (
        <button
          onClick={(e) => { e.stopPropagation(); closePanel(); onPreset(defaultPreset); }}
          title={resetLabel}
          aria-label={resetLabel}
          className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
        >
          <X size={13} />
        </button>
      )}
      {open && pos && (
        <>
          <div className="fixed inset-0 z-40" onClick={closePanel} />
          <div
            id={panelId}
            role="group"
            aria-label="Reporting period"
            style={{ position: 'fixed', top: pos.top, left: pos.left, width: PANEL_WIDTH, maxHeight: pos.maxHeight }}
            className={`${PANEL} p-2 space-y-3 overflow-y-auto`}
          >
            {TIMEFRAME_GROUPS.map(g => (
              <div key={g.label}>
                <div className={`${GROUP_LABEL} mb-1 px-2.5 pt-1`}>{g.label}</div>
                <div className="grid grid-cols-2 gap-0.5">
                  {g.options.map(o => (
                    <button key={o.value} onClick={() => { onPreset(o.value); closePanel(); }}
                      className={`${OPTION} ${timeframe === o.value ? OPTION_ON : OPTION_IDLE}`}>
                      {o.label}
                    </button>
                  ))}
                </div>
              </div>
            ))}
            <div className="border-t border-border pt-2">
              {isFiltered && (
                <button onClick={() => { onPreset(defaultPreset); closePanel(); }}
                  className={`${OPTION} w-full mb-1 flex items-center gap-1.5 text-red-600 dark:text-red-400 hover:bg-red-500/10`}>
                  <X size={12} /> {resetLabel}
                </button>
              )}
              <button onClick={() => setShowCustom(true)}
                className={`${OPTION} w-full ${isCustom ? OPTION_ON : OPTION_IDLE}`}>
                Custom Range{isCustom && dateFrom && dateTo ? `: ${fmtShortDate(dateFrom)} – ${fmtShortDate(dateTo)}` : ''}
              </button>
              {showCustom && (
                <div className="mt-1.5 space-y-2 bg-muted/50 rounded-lg p-2.5 border border-border">
                  <div className="flex items-center gap-2">
                    <div className="flex-1">
                      <label htmlFor={panelId + "-From"} className={`${GROUP_LABEL} block mb-1`}>From</label>
                      <input id={panelId + "-From"} type="date" value={draftFrom} max={draftTo || TODAY_ISO} onChange={e => setDraftFrom(e.target.value)}
                        className="w-full h-8 px-2 bg-background border border-border rounded-md text-xs font-medium text-foreground outline-none focus:ring-2 focus:ring-foreground/20 [color-scheme:light] dark:[color-scheme:dark]" />
                    </div>
                    <div className="flex-1">
                      <label htmlFor={panelId + "-To"} className={`${GROUP_LABEL} block mb-1`}>To</label>
                      <input id={panelId + "-To"} type="date" value={draftTo} min={draftFrom} max={TODAY_ISO} onChange={e => setDraftTo(e.target.value)}
                        className="w-full h-8 px-2 bg-background border border-border rounded-md text-xs font-medium text-foreground outline-none focus:ring-2 focus:ring-foreground/20 [color-scheme:light] dark:[color-scheme:dark]" />
                    </div>
                  </div>
                  <button onClick={() => { if (!draftFrom || !draftTo) return; const f = draftFrom <= draftTo ? draftFrom : draftTo; const t = draftFrom <= draftTo ? draftTo : draftFrom; onCustom(f, t); closePanel(); }}
                    disabled={!draftFrom || !draftTo}
                    className="w-full h-8 bg-foreground text-background text-xs font-semibold rounded-md disabled:opacity-40 hover:opacity-90 transition-opacity">
                    Apply Range
                  </button>
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
