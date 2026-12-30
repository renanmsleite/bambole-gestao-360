import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { formatBRL, formatMonthLabel, formatPercent } from "@/lib/format";
import { shiftMonth } from "@/lib/finance/store";
import { cn } from "@/lib/utils";

export function PageHeader({ title, description, aside }: { title: string; description?: string; aside?: React.ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div><h1 className="text-[22px] font-bold tracking-tight sm:text-[25px]">{title}</h1>{description && <p className="mt-1 text-sm text-muted">{description}</p>}</div>
      {aside && <div className="flex flex-wrap items-center gap-2">{aside}</div>}
    </div>
  );
}

const arrow = "flex size-9 items-center justify-center rounded-md border border-border-strong bg-surface hover:bg-surface-2";
function Stepper({ prev, next, label, prevLabel, nextLabel }: { prev: string; next: string; label: string; prevLabel: string; nextLabel: string }) {
  return (
    <div className="flex items-center gap-1">
      <Link href={prev} className={arrow} aria-label={prevLabel}><ChevronLeft className="size-4" /></Link>
      <span className="min-w-36 text-center text-sm font-medium">{label}</span>
      <Link href={next} className={arrow} aria-label={nextLabel}><ChevronRight className="size-4" /></Link>
    </div>
  );
}
export const MonthNav = ({ path, ym }: { path: string; ym: string }) => (
  <Stepper prev={`${path}?mes=${shiftMonth(ym, -1)}`} next={`${path}?mes=${shiftMonth(ym, 1)}`} label={formatMonthLabel(`${ym}-01`, "long")} prevLabel="Mês anterior" nextLabel="Próximo mês" />
);
export const YearNav = ({ path, year }: { path: string; year: number }) => (
  <Stepper prev={`${path}?ano=${year - 1}`} next={`${path}?ano=${year + 1}`} label={String(year)} prevLabel="Ano anterior" nextLabel="Próximo ano" />
);

/** Valor em reais; sem lançamento aparece "—", nunca zero. */
export function Money({ v, className }: { v: number | null; className?: string }) {
  return <span className={cn("whitespace-nowrap tabular", !v && "text-subtle", className)}>{v ? formatBRL(v) : "—"}</span>;
}

/** Variação percentual com sinal; sem base de comparação aparece "—". */
export function Change({ v }: { v: number | null }) {
  if (v === null) return <span className="text-subtle">—</span>;
  return <span className={cn("whitespace-nowrap tabular", v < 0 ? "text-danger" : "text-success")}>{v > 0 ? "+" : ""}{formatPercent(v)}</span>;
}
