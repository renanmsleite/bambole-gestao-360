import Link from "next/link";
import { ArrowDownRight, ArrowUpRight, Info } from "lucide-react";
import { cn } from "@/lib/utils";

/** KPI com comparação. `reason` aparece no lugar do valor quando o indicador está indisponível. */
export function CompareKpi({ label, value, change, changeLabel, reason, hint, invert, href, tone }: {
  label: string; value: string | null; change?: number | null; changeLabel?: string; reason?: string; hint?: string;
  invert?: boolean; href?: string; tone?: "danger" | "success";
}) {
  const good = change === null || change === undefined ? null : invert ? change < 0 : change > 0;
  const body = (
    <div className={cn("h-full rounded-lg border border-border bg-surface p-4", href && "transition-colors hover:border-border-strong")}>
      <p className="text-[12px] font-medium text-muted">{label}</p>
      {value === null ? (
        <p className="mt-1.5 flex items-start gap-1.5 text-[13px] text-subtle"><Info className="mt-0.5 size-3.5 shrink-0" /><span>Indisponível{reason ? `: ${reason}` : ""}</span></p>
      ) : (
        <p className={cn("mt-1.5 text-xl font-semibold tracking-tight tabular", tone === "danger" && "text-danger", tone === "success" && "text-success")}>{value}</p>
      )}
      {value !== null && (change !== undefined || hint) && (
        <p className="mt-1 flex flex-wrap items-center gap-1 text-[12px] text-subtle">
          {change !== undefined && (change === null
            ? <span>sem base de comparação</span>
            : <span className={cn("inline-flex items-center font-medium", good ? "text-success" : change === 0 ? "" : "text-danger")}>
                {change > 0 ? <ArrowUpRight className="size-3.5" /> : change < 0 ? <ArrowDownRight className="size-3.5" /> : null}
                {`${change > 0 ? "+" : ""}${(change * 100).toFixed(1).replace(".", ",")}%`}
              </span>)}
          {changeLabel && change !== undefined && <span>{changeLabel}</span>}
          {hint && <span>{change !== undefined ? "· " : ""}{hint}</span>}
        </p>
      )}
    </div>
  );
  return href ? <Link href={href} className="block h-full">{body}</Link> : body;
}
