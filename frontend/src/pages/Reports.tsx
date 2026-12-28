import { Download } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { downloadBillingReport } from "../api/useHawbs";
import { Button } from "../components/ui/Button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "../components/ui/Card";
import { cn } from "../lib/cn";

const INPUT_CLASS =
  "h-9 rounded-[var(--radius-control)] border border-border bg-surface px-2.5 text-sm text-text transition-colors hover:border-slate-400";

type Mode = "month" | "range";

function thisMonth(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

/** "2026-10" → ["2026-10-01", "2026-10-31"]. */
function monthBounds(month: string): [string, string] {
  const [y, m] = month.split("-").map(Number);
  const lastDay = new Date(y, m, 0).getDate();
  return [`${month}-01`, `${month}-${String(lastDay).padStart(2, "0")}`];
}

/** Staff Reports (ADR-039): pick a month or a date range, download the billing detail Excel. */
export function Reports() {
  const [mode, setMode] = useState<Mode>("month");
  const [month, setMonth] = useState(thisMonth());
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [busy, setBusy] = useState(false);

  const [dateFrom, dateTo] =
    mode === "month" ? (month ? monthBounds(month) : ["", ""]) : [from, to];
  const invalid = !dateFrom || !dateTo || dateFrom > dateTo;

  async function handleDownload() {
    setBusy(true);
    try {
      await downloadBillingReport(dateFrom, dateTo);
    } catch {
      toast.error("Could not generate the report");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="p-6">
      <h1 className="mb-4 text-xl font-semibold text-text">Reports</h1>
      <Card className="max-w-xl">
        <CardHeader>
          <CardTitle>Billing detail</CardTitle>
          <p className="mt-0.5 text-xs text-text-muted">
            Every shipment booked in the period, with all charges, as an Excel
            file.
          </p>
        </CardHeader>
        <CardContent className="space-y-4">
          <div
            role="radiogroup"
            aria-label="Period"
            className="inline-flex rounded-[var(--radius-control)] border border-border p-0.5"
          >
            {(["month", "range"] as const).map((m) => (
              <button
                key={m}
                type="button"
                role="radio"
                aria-checked={mode === m}
                onClick={() => setMode(m)}
                className={cn(
                  "rounded-[calc(var(--radius-control)-2px)] px-3 py-1 text-sm transition-colors",
                  mode === m
                    ? "bg-primary text-primary-foreground"
                    : "text-text-muted hover:text-text",
                )}
              >
                {m === "month" ? "Month" : "Date range"}
              </button>
            ))}
          </div>

          {mode === "month" ? (
            <label className="flex flex-col gap-1 text-sm text-text-muted">
              Month
              <input
                type="month"
                value={month}
                onChange={(e) => setMonth(e.target.value)}
                className={cn(INPUT_CLASS, "w-48")}
              />
            </label>
          ) : (
            <div className="flex flex-wrap items-end gap-2">
              <label className="flex flex-col gap-1 text-sm text-text-muted">
                From
                <input
                  type="date"
                  value={from}
                  onChange={(e) => setFrom(e.target.value)}
                  className={INPUT_CLASS}
                />
              </label>
              <label className="flex flex-col gap-1 text-sm text-text-muted">
                To
                <input
                  type="date"
                  value={to}
                  onChange={(e) => setTo(e.target.value)}
                  className={INPUT_CLASS}
                />
              </label>
            </div>
          )}
          {mode === "range" && from && to && from > to && (
            <p className="text-sm text-danger">
              "From" must be on or before "To".
            </p>
          )}

          <Button onClick={handleDownload} disabled={invalid || busy}>
            <Download size={14} aria-hidden="true" />
            {busy ? "Generating…" : "Download Excel"}
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
