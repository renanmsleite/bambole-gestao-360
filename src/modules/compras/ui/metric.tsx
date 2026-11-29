import { Info } from "lucide-react";
import { cn } from "@/lib/utils";

/** Indicador que pode estar indisponível: mostra o motivo em vez de um zero falso. */
export function Metric({ label, value, reason, hint, tone }: { label: string; value: string | null; reason?: string; hint?: string; tone?: "danger" | "success" }) {
  return (
    <div className="rounded-lg border border-border bg-surface p-4">
      <p className="text-[12px] font-medium text-muted">{label}</p>
      {value === null ? (
        <p className="mt-1.5 flex items-start gap-1.5 text-[13px] text-subtle"><Info className="mt-0.5 size-3.5 shrink-0" /><span>Indisponível{reason ? `: ${reason}` : ""}</span></p>
      ) : (
        <p className={cn("mt-1.5 text-lg font-semibold tracking-tight tabular", tone === "danger" && "text-danger", tone === "success" && "text-success")}>{value}</p>
      )}
      {hint && value !== null && <p className="mt-1 text-[12px] text-subtle">{hint}</p>}
    </div>
  );
}
