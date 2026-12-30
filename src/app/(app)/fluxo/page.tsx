import type { Metadata } from "next";
import Link from "next/link";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { formatBRL, formatMonthLabel, todayISO } from "@/lib/format";
import { EmptyState } from "@/components/ui/empty-state";
import { buildForecast, isRecurring, monthDays, shiftMonth } from "@/lib/finance/store";
import { costSources, financeChecks, recentAverages, storeAccounts, storeGroups } from "@/modules/loja/queries";
import { Money, PageHeader } from "@/modules/loja/ui/bits";
import { ResultTabs } from "@/modules/loja/ui/result-tabs";
import { Stat } from "@/modules/cockpit/blocks";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Fluxo de caixa" };

export default async function CashFlowPage() {
  const s = await getSession();
  if (!can(s.permissions, "financeiro")) return <EmptyState title="Sem acesso ao financeiro" />;
  const ym = todayISO().slice(0, 7), months = Array.from({ length: 6 }, (_, i) => shiftMonth(ym, i + 1));
  const [groups, cells, checks] = await Promise.all([storeGroups(s.org.id), storeAccounts(s.org.id, s.unitId, "2020-01-01", monthDays(shiftMonth(ym, 60)).at(-1)!), financeChecks(s.org.id)]);
  const avg = await recentAverages(s.org.id, s.unitId, ym, groups);
  const dre = new Map(costSources(groups).flatMap((x) => x.category_ids.map((id) => [id, x.dre] as const)));
  const open = cells.filter((c) => c.open > 0).map((c) => { const d = dre.get(c.category_id) ?? "outros"; return { month: c.month, open: c.open, recurring: isRecurring(d), goods: d === "custo_mercadoria" }; });
  const f = buildForecast(months, open, avg.recurring, avg.sales);
  const sum = (v: { open: number }[]) => v.reduce((a, x) => a + x.open, 0);
  const now = sum(open.filter((x) => x.month === ym)), late = sum(open.filter((x) => x.month < ym)), after = sum(open.filter((x) => x.month > months.at(-1)!));
  const peak = f.reduce((a, x) => (x.out > a.out ? x : a), f[0]!), check = checks.filter((c) => c.kind !== "sem_conta" && months.includes(c.due_date.slice(0, 7)) && c.status !== "pago");
  const td = "whitespace-nowrap px-3 py-2.5 text-right", base = avg.months.map((m) => formatMonthLabel(`${m}-01`)).join(", ");
  return (
    <div>
      <PageHeader title="Fluxo de caixa" description="O que a loja tem para pagar nos próximos meses e quanto precisa vender." />
      <ResultTabs />
      <div className="mb-4 grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-4">
        <Stat label={`Falta pagar em ${formatMonthLabel(`${ym}-01`, "long").split(" ")[0]!.toLowerCase()}`} value={formatBRL(now)} empty={now ? null : "Nada em aberto"} tone="warning" href={`/contas?mes=${ym}`} hint={late ? `Mais ${formatBRL(late)} de meses anteriores` : undefined} />
        <Stat label="Lançado para os próximos 6 meses" value={formatBRL(f.reduce((a, x) => a + x.goods + x.bills, 0))} empty={f.some((x) => x.goods + x.bills) ? null : "Nada lançado"} hint={after ? `Depois disso: ${formatBRL(after)}` : undefined} />
        <Stat label="Mês mais pesado" value={formatBRL(peak.out)} empty={peak.out ? null : "Sem dado"} hint={formatMonthLabel(`${peak.month}-01`, "long")} />
        <Stat label="Venda média por mês" value={formatBRL(avg.sales)} empty={avg.sales === null ? "Sem vendas lançadas" : null} hint={base} />
      </div>
      {check.length > 0 && <p className="mb-4 rounded-lg border border-warning/30 bg-warning/6 px-4 py-2.5 text-[13px]">Há {formatBRL(check.reduce((a, c) => a + c.amount, 0))} nestes meses que parecem lançados por engano. <Link href="/conferencia" className="font-medium underline">Conferir</Link></p>}
      <div className="relative overflow-x-auto rounded-lg border border-border">
        <table className="w-full text-sm">
          <thead className="text-[12px] text-muted"><tr className="bg-surface-2"><th className="px-3 py-2.5 text-left font-medium">Mês</th><th className={td}>Total a pagar</th><th className={td}>Mercadoria</th><th className={td}>Outras contas</th>
            <th className={td}>Estimado</th><th className={td}>Vender por dia</th><th className={td}>Previsão de sobra</th></tr></thead>
          <tbody className="divide-y divide-border bg-surface">
            {f.map((x) => (
              <tr key={x.month}><th className="whitespace-nowrap px-3 py-2.5 text-left font-normal"><Link href={`/contas?mes=${x.month}`} className="hover:underline">{formatMonthLabel(`${x.month}-01`, "long")}</Link></th>
                <td className={cn(td, "font-semibold")}><Money v={x.out} /></td><td className={td}><Money v={x.goods} /></td><td className={td}><Money v={x.bills} /></td><td className={cn(td, "italic text-muted")}><Money v={x.estimated} /></td>
                <td className={td}><Money v={x.out / monthDays(x.month).length} /></td><td className={cn(td, "font-medium", x.balance !== null && (x.balance < 0 ? "text-danger" : "text-success"))}>{x.balance === null ? "—" : formatBRL(x.balance)}</td></tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-[12px] text-subtle">É uma previsão. “Estimado” completa o que ainda não foi lançado de despesas fixas, equipe, marketing, gráfica e impostos, pela média {base ? `de ${base}` : "dos últimos meses"}. Compras novas de mercadoria não entram até o boleto ser lançado. “Vender por dia” divide o total pelos dias corridos do mês. “Previsão de sobra” considera a venda média.</p>
    </div>
  );
}
