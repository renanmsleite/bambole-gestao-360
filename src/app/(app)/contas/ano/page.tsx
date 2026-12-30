import type { Metadata } from "next";
import * as React from "react";
import { getSession } from "@/lib/session";
import { formatMonthLabel, formatNumber, todayISO } from "@/lib/format";
import { yearParam } from "@/lib/finance/store";
import { storeAccounts, storeGroups } from "@/modules/loja/queries";
import { YearNav } from "@/modules/loja/ui/bits";
import { ScrollNow } from "@/modules/loja/ui/scroll-now";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Contas do ano" };
const fmt = (n: number) => formatNumber(Math.round(n * 100) / 100);

export default async function AccountsYearPage({ searchParams }: { searchParams: Promise<{ ano?: string }> }) {
  const s = await getSession();
  const year = yearParam((await searchParams).ano, todayISO());
  const [groups, cells] = await Promise.all([storeGroups(s.org.id), storeAccounts(s.org.id, s.unitId, `${year}-01-01`, `${year}-12-31`)]);
  const months = Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, "0")}`);
  const sum = (ids: (string | null)[], m?: string) => cells.filter((c) => ids.includes(c.category_id) && (!m || c.month === m)).reduce((a, c) => ({ paid: a.paid + c.paid, open: a.open + c.open }), { paid: 0, open: 0 });
  const valueCells = (ids: (string | null)[], bold?: boolean) => [...months, undefined].map((m) => {
    const v = sum(ids, m);
    return <td key={m ?? "t"} className={cn("whitespace-nowrap px-2.5 py-1.5 text-right tabular", (bold || !m) && "font-semibold")}>
      {v.paid ? fmt(v.paid) : v.open ? "" : <span className="text-subtle">—</span>}{v.open > 0 && <span className="block text-[11px] font-normal text-warning">{fmt(v.open)} a pagar</span>}</td>;
  });
  const first = "sticky left-0 z-10 max-w-44 px-3 py-1.5 text-left sm:max-w-72";
  const used = groups.map((g) => ({ ...g, lines: g.lines.filter((l) => (l.active && g.id) || cells.some((c) => c.category_id === l.id)), loose: g.id === null && cells.some((c) => c.category_id === null) })).filter((g) => g.id || g.lines.length || g.loose);
  const all = [...new Set(cells.map((c) => c.category_id))];
  return (
    <div>
      <div className="mb-4"><YearNav path="/contas/ano" year={year} /></div>
      <ScrollNow>
        <table className="w-full text-[13px]">
          <thead className="text-[12px] text-muted"><tr className="bg-surface-2"><th className={cn(first, "bg-surface-2 font-medium")}>Valores em R$</th>{months.map((m) => <th key={m} data-now={m === todayISO().slice(0, 7) || undefined} className="px-2.5 py-2 text-right font-medium">{formatMonthLabel(`${m}-01`).slice(0, 3)}</th>)}<th className="px-2.5 py-2 text-right font-medium">Ano</th></tr></thead>
          <tbody className="divide-y divide-border bg-surface">
            {used.map((g) => (
              <React.Fragment key={g.id ?? "outras"}>
                <tr><th colSpan={14} className="bg-surface-2/60 px-3 pb-1.5 pt-3 text-left text-[13px] font-semibold"><span className="sticky left-3">{g.name}</span></th></tr>
                {g.lines.map((l) => <tr key={l.id}><th className={cn(first, "bg-surface font-normal")}>{l.name}</th>{valueCells([l.id])}</tr>)}
                {g.loose && <tr><th className={cn(first, "bg-surface font-normal text-muted")}>Sem conta escolhida</th>{valueCells([null])}</tr>}
                <tr><th className={cn(first, "bg-surface font-semibold")}>Total</th>{valueCells([...g.lines.map((l) => l.id), ...(g.loose ? [null] : [])], true)}</tr>
              </React.Fragment>
            ))}
          </tbody>
          <tfoot><tr className="border-t-2 border-border-strong bg-surface-2"><th className={cn(first, "bg-surface-2 font-semibold")}>Total de saídas</th>{valueCells(all, true)}</tr></tfoot>
        </table>
      </ScrollNow>
      <p className="mt-3 text-[12px] text-subtle">Valores pagos no mês em que o dinheiro saiu. Em amarelo, o que ainda vence.</p>
    </div>
  );
}
