"use client";
import * as React from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatBRL, formatBRLCompact, formatDate, formatMonthLabel } from "@/lib/format";
import { cn } from "@/lib/utils";
import { StatusBadge } from "./status";

export interface CalendarItem { id: string; kind: "pagar" | "receber"; description: string; due_date: string; open_amount: number; amount: number; display_status: string }

/** Calendário financeiro mensal: vencimentos por dia (a pagar x a receber). */
export function FinanceCalendar({ month, items, today, prevHref, nextHref }: { month: string; items: CalendarItem[]; today: string; prevHref: string; nextHref: string }) {
  const [selected, setSelected] = React.useState<string | null>(null);
  const [y, m] = month.split("-").map(Number);
  const first = new Date(Date.UTC(y!, m! - 1, 1));
  const days = new Date(Date.UTC(y!, m!, 0)).getUTCDate();
  const lead = (first.getUTCDay() + 6) % 7; // segunda-feira primeiro
  const byDay = new Map<string, CalendarItem[]>();
  for (const it of items) byDay.set(it.due_date, [...(byDay.get(it.due_date) ?? []), it]);
  const iso = (d: number) => `${month}-${String(d).padStart(2, "0")}`;
  const sum = (list: CalendarItem[], k: "pagar" | "receber") => list.filter((i) => i.kind === k && i.display_status !== "paga").reduce((a, i) => a + i.open_amount, 0);
  const sel = selected ? byDay.get(selected) ?? [] : [];

  return (
    <div>
      <div className="mb-3 flex items-center justify-between">
        <p className="text-sm font-medium">{formatMonthLabel(`${month}-01`, "long")}</p>
        <div className="flex gap-1">
          <Button asChild variant="outline" size="icon" className="size-8"><Link href={prevHref} aria-label="Mês anterior"><ChevronLeft /></Link></Button>
          <Button asChild variant="outline" size="icon" className="size-8"><Link href={nextHref} aria-label="Próximo mês"><ChevronRight /></Link></Button>
        </div>
      </div>
      <div className="grid grid-cols-7 gap-px overflow-hidden rounded-lg border border-border bg-border text-[12px]">
        {["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"].map((d) => <div key={d} className="bg-surface-2 px-2 py-1.5 text-center font-medium text-muted">{d}</div>)}
        {Array.from({ length: lead }, (_, i) => <div key={`l${i}`} className="min-h-20 bg-surface/50" />)}
        {Array.from({ length: days }, (_, i) => {
          const d = iso(i + 1);
          const list = byDay.get(d) ?? [];
          const out = sum(list, "pagar"), inn = sum(list, "receber");
          const overdue = list.some((x) => x.display_status === "vencida");
          return (
            <button key={d} onClick={() => setSelected(d)} aria-label={`${formatDate(d)}: a pagar ${formatBRL(out)}, a receber ${formatBRL(inn)}`}
              className={cn("min-h-20 bg-surface p-1.5 text-left align-top hover:bg-surface-2", selected === d && "ring-2 ring-inset ring-ring", d === today && "bg-accent/30")}>
              <span className={cn("text-[11px]", d === today ? "font-semibold" : "text-muted")}>{i + 1}</span>
              {out > 0 && <p className={cn("mt-1 truncate tabular", overdue ? "text-danger" : "text-foreground")}>−{formatBRLCompact(out)}</p>}
              {inn > 0 && <p className="truncate tabular text-success">+{formatBRLCompact(inn)}</p>}
            </button>
          );
        })}
      </div>
      {selected && (
        <div className="mt-3 rounded-lg border border-border p-3">
          <p className="mb-2 text-sm font-medium">{formatDate(selected)}</p>
          {sel.length === 0 ? <p className="text-[13px] text-muted">Nenhum vencimento.</p> : (
            <ul className="divide-y divide-border">
              {sel.map((i) => (
                <li key={i.id} className="flex items-center gap-3 py-2 text-sm">
                  <span className="flex-1 truncate">{i.description}</span>
                  <StatusBadge status={i.display_status} kind={i.kind} />
                  <span className={cn("tabular font-medium", i.kind === "receber" && "text-success")}>{i.kind === "pagar" ? "−" : "+"}{formatBRL(i.display_status === "paga" ? i.amount : i.open_amount)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
