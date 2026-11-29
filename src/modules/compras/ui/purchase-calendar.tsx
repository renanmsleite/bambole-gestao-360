"use client";
import * as React from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatDate, formatMonthLabel } from "@/lib/format";
import { cn } from "@/lib/utils";

export type CalKind = "lancamento" | "janela" | "pedido" | "entrega" | "pagamento";
export interface CalEvent { date: string; kind: CalKind; label: string; href?: string }
const KIND: Record<CalKind, { label: string; dot: string }> = {
  lancamento: { label: "Lançamento de coleção", dot: "bg-[var(--chart-5)]" }, janela: { label: "Janela de compra", dot: "bg-[var(--chart-3)]" },
  pedido: { label: "Pedido", dot: "bg-[var(--chart-4)]" }, entrega: { label: "Entrega prevista", dot: "bg-[var(--chart-2)]" }, pagamento: { label: "Pagamento", dot: "bg-[var(--chart-1)]" },
};

/** Calendário de compras: lançamentos, janelas de compra, pedidos, entregas e pagamentos. */
export function PurchaseCalendar({ month, events, today, prevHref, nextHref }: { month: string; events: CalEvent[]; today: string; prevHref: string; nextHref: string }) {
  const [sel, setSel] = React.useState<string | null>(null);
  const [y, m] = month.split("-").map(Number);
  const days = new Date(Date.UTC(y!, m!, 0)).getUTCDate();
  const lead = (new Date(Date.UTC(y!, m! - 1, 1)).getUTCDay() + 6) % 7;
  const by = new Map<string, CalEvent[]>();
  for (const e of events) by.set(e.date, [...(by.get(e.date) ?? []), e]);
  const iso = (d: number) => `${month}-${String(d).padStart(2, "0")}`;
  const list = sel ? by.get(sel) ?? [] : [];
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-medium">{formatMonthLabel(`${month}-01`, "long")}</p>
        <div className="flex flex-wrap items-center gap-3 text-[11px] text-muted">
          {Object.entries(KIND).map(([k, v]) => <span key={k} className="flex items-center gap-1"><span className={cn("size-2 rounded-full", v.dot)} />{v.label}</span>)}
          <div className="flex gap-1">
            <Button asChild variant="outline" size="icon" className="size-8"><Link href={prevHref} aria-label="Mês anterior"><ChevronLeft /></Link></Button>
            <Button asChild variant="outline" size="icon" className="size-8"><Link href={nextHref} aria-label="Próximo mês"><ChevronRight /></Link></Button>
          </div>
        </div>
      </div>
      <div className="grid grid-cols-7 gap-px overflow-hidden rounded-lg border border-border bg-border text-[12px]">
        {["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"].map((d) => <div key={d} className="bg-surface-2 px-2 py-1.5 text-center font-medium text-muted">{d}</div>)}
        {Array.from({ length: lead }, (_, i) => <div key={`l${i}`} className="min-h-24 bg-surface/50" />)}
        {Array.from({ length: days }, (_, i) => {
          const d = iso(i + 1); const ev = by.get(d) ?? [];
          return (
            <button key={d} onClick={() => setSel(d)} aria-label={`${formatDate(d)}: ${ev.length} evento(s)`}
              className={cn("min-h-24 bg-surface p-1.5 text-left align-top hover:bg-surface-2", sel === d && "ring-2 ring-inset ring-ring", d === today && "bg-accent/30")}>
              <span className={cn("text-[11px]", d === today ? "font-semibold" : "text-muted")}>{i + 1}</span>
              <div className="mt-1 space-y-0.5">
                {ev.slice(0, 3).map((e, k) => <p key={k} className="flex items-center gap-1 truncate text-[11px]"><span className={cn("size-1.5 shrink-0 rounded-full", KIND[e.kind].dot)} />{e.label}</p>)}
                {ev.length > 3 && <p className="text-[11px] text-subtle">+{ev.length - 3}</p>}
              </div>
            </button>
          );
        })}
      </div>
      {sel && (
        <div className="mt-3 rounded-lg border border-border p-3">
          <p className="mb-2 text-sm font-medium">{formatDate(sel)}</p>
          {list.length === 0 ? <p className="text-[13px] text-muted">Nada neste dia.</p> : (
            <ul className="space-y-1.5">{list.map((e, k) => (
              <li key={k} className="flex items-center gap-2 text-sm"><span className={cn("size-2 rounded-full", KIND[e.kind].dot)} /><span className="text-[12px] text-muted">{KIND[e.kind].label}</span>
                {e.href ? <Link href={e.href} className="hover:underline">{e.label}</Link> : <span>{e.label}</span>}</li>
            ))}</ul>
          )}
        </div>
      )}
    </div>
  );
}
