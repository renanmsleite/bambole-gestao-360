import type { Metadata } from "next";
import * as React from "react";
import Link from "next/link";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { formatBRL, formatMonthLabel, formatPercent, todayISO } from "@/lib/format";
import { EmptyState } from "@/components/ui/empty-state";
import { buildBalance, buildResult, yearParam, type ResultLine } from "@/lib/finance/store";
import { costSources, storeAccounts, storeBalance, storeGroups } from "@/modules/loja/queries";
import { PageHeader, YearNav } from "@/modules/loja/ui/bits";
import { ScrollNow } from "@/modules/loja/ui/scroll-now";
import { ResultTabs } from "@/modules/loja/ui/result-tabs";
import { Stat } from "@/modules/cockpit/blocks";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Resultado" };
const n0 = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 });

export default async function ResultPage({ searchParams }: { searchParams: Promise<{ ano?: string }> }) {
  const s = await getSession();
  if (!can(s.permissions, "financeiro")) return <EmptyState title="Sem acesso ao financeiro" />;
  const today = todayISO(), year = yearParam((await searchParams).ano, today), current = today.slice(0, 7);
  const [rows, groups, cells] = await Promise.all([storeBalance(s.org.id, s.unitId, year), storeGroups(s.org.id), storeAccounts(s.org.id, s.unitId, `${year}-01-01`, `${year}-12-31`)]);
  const b = buildBalance(rows), all = b.months;
  // Resultado só dos meses com vendas: mês sem venda lançada não vira prejuízo
  const ms = all.filter((m) => m.hasSales), idle = all.filter((m) => !m.hasSales && m.paid > 0);
  const nav = <YearNav path="/resultado" year={year} />;
  if (!ms.length) return <div><PageHeader title="Resultado" aside={nav} /><ResultTabs /><EmptyState title={`Sem vendas lançadas em ${year}`} description="O resultado aparece quando houver vendas e contas pagas no ano." /></div>;
  const r = buildResult(ms.map((m) => m.month), ms.map((m) => m.net), ms.map((m) => m.other_in), costSources(groups), cells);
  const sum = (v: number[]) => v.reduce((a, x) => a + x, 0), income = sum(r.income);
  const first = "sticky left-0 z-10 min-w-40 max-w-44 px-3 py-2 text-left sm:min-w-64";
  const cellsOf = (v: number[], sign = 1, tone = false) => [...v, sum(v)].map((x, i) => (
    <td key={i} className={cn("whitespace-nowrap px-3 py-2 text-right tabular", i === v.length && "bg-surface-2/60 font-semibold", tone && (x < 0 ? "text-danger" : "text-success"))}>{Math.abs(x) < 0.005 ? <span className="text-subtle">—</span> : n0.format(x * sign)}</td>));
  const pct = (v: number[]) => <td className="px-3 py-2 text-right text-[12px] tabular text-muted">{income ? formatPercent(sum(v) / income) : "—"}</td>;
  const detail = (ls: ResultLine[]) => ls.map((l) => <tr key={l.name}><th className={cn(first, "bg-surface font-normal text-muted")}>(−) {l.name}</th>{cellsOf(l.values, -1)}{pct(l.values)}</tr>);
  const total = (label: string, v: number[], tone = true, big = false) => <tr className={cn("font-semibold", big && "text-[15px]")}><th className={cn(first, "bg-surface")}>{label}</th>{cellsOf(v, 1, tone)}{pct(v)}</tr>;
  const goods = sum(r.goods.flatMap((l) => l.values)), exp = sum(r.expenses.flatMap((l) => l.values));
  return (
    <div>
      <PageHeader title="Resultado" description="Para onde vai o dinheiro das vendas. Valores em R$, sem centavos." aside={nav} />
      <ResultTabs />
      <div className="mb-4 grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-4">
        <Stat label="Entradas líquidas" value={formatBRL(income)} hint={`${ms.length} ${ms.length === 1 ? "mês" : "meses"} com vendas`} />
        <Stat label="Mercadoria paga" value={formatBRL(goods)} hint={income ? `${formatPercent(goods / income)} das entradas` : undefined} />
        <Stat label="Despesas da operação" value={formatBRL(exp)} hint={income ? `${formatPercent(exp / income)} das entradas` : undefined} />
        <Stat label="Resultado da operação" value={formatBRL(sum(r.operating))} tone={sum(r.operating) < 0 ? "danger" : "success"} hint="Antes de melhorias e investimentos" />
      </div>
      {idle.length > 0 && <p className="mb-4 rounded-lg border border-warning/30 bg-warning/6 px-4 py-2.5 text-[13px]"><b>Fora desta conta, por falta de vendas lançadas:</b> {idle.map((m) => formatMonthLabel(`${m.month}-01`)).join(", ")}, com {formatBRL(sum(idle.map((m) => m.paid)))} em saídas pagas.</p>}
      <ScrollNow>
        <table className="w-full text-[13px]">
          <thead className="text-[12px] text-muted"><tr className="bg-surface-2"><th className={cn(first, "bg-surface-2 font-medium")}>{year}</th>{ms.map((m, i) => <th key={m.month} data-now={i === ms.length - 1 || undefined} className="px-3 py-2 text-right font-medium">{formatMonthLabel(`${m.month}-01`).slice(0, 3)}{m.month === current && "*"}</th>)}
            <th className="px-3 py-2 text-right font-medium">Total</th><th className="px-3 py-2 text-right font-medium">% das entradas</th></tr></thead>
          <tbody className="divide-y divide-border bg-surface">
            {total("Entradas líquidas", r.income, false)}
            {detail([...r.taxes, ...r.goods])}
            {total("Margem depois da mercadoria", r.margin)}
            {detail(r.expenses)}
            {total("Resultado da operação", r.operating)}
            {detail([...r.invest, ...r.finance])}
            {total("Lucro / prejuízo", r.final, true, true)}
          </tbody>
        </table>
      </ScrollNow>
      <p className="mt-3 text-[12px] text-subtle">Conta pelo dinheiro que entrou e saiu em cada mês. A mercadoria entra quando o boleto é pago, não quando a peça é vendida; o custo por peça fica na Tray. O detalhe de cada grupo está em <Link href="/contas/ano" className="underline">Contas da loja</Link>.</p>
    </div>
  );
}
