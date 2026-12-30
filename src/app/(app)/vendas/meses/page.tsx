import type { Metadata } from "next";
import { getSession } from "@/lib/session";
import { formatBRL, formatMonthLabel, formatPercent, todayISO } from "@/lib/format";
import { EmptyState } from "@/components/ui/empty-state";
import { Stat } from "@/modules/cockpit/blocks";
import { balanceMonths } from "@/modules/loja/queries";
import { Change, Money } from "@/modules/loja/ui/bits";

export const metadata: Metadata = { title: "Vendas por mês" };

export default async function SalesMonthsPage() {
  const s = await getSession();
  const today = todayISO(), ym = today.slice(0, 7), year = Number(ym.slice(0, 4));
  const all = await balanceMonths(s.org.id, s.unitId, [year - 2, year - 1, year]);
  const years = [year - 2, year - 1, year].filter((y) => all.some((m) => m.hasSales && m.month.startsWith(String(y))));
  if (!years.length) return <EmptyState title="Nenhuma venda lançada" description="Lance as vendas em Dia a dia." />;
  const at = (y: number, m: string) => all.find((x) => x.month === `${y}-${m}` && x.hasSales);
  // Compara os mesmos meses, já fechados e com vendas nos dois anos
  const same = all.filter((m) => m.month < ym && m.month.startsWith(String(year)) && m.hasSales && at(year - 1, m.month.slice(5)));
  const now = same.reduce((a, m) => a + m.net, 0), before = same.reduce((a, m) => a + at(year - 1, m.month.slice(5))!.net, 0);
  const closed = all.filter((m) => m.hasSales && m.month < ym), best = closed.reduce((a, m) => (m.net > (a?.net ?? 0) ? m : a), closed[0]);
  const last12 = closed.slice(-12);
  const total = (y: number) => all.filter((m) => m.month.startsWith(String(y))).reduce((a, m) => a + m.net, 0);
  return (
    <div>
      <div className="mb-4 grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-4">
        <Stat label={`Vendas líquidas em ${year}`} value={formatBRL(total(year))} empty={total(year) ? null : "Sem dado"} />
        <Stat label={`Sobre ${year - 1}, nos mesmos meses`} value={before ? `${now >= before ? "+" : ""}${formatPercent(now / before - 1)}` : null} empty={before ? null : "Sem base"} tone={now >= before ? "success" : "danger"}
          hint={before ? `${same.length} ${same.length === 1 ? "mês comparado" : "meses comparados"}` : undefined} />
        <Stat label="Média por mês" value={formatBRL(last12.reduce((a, m) => a + m.net, 0) / (last12.length || 1))} empty={last12.length ? null : "Sem dado"} hint={`Últimos ${last12.length} meses fechados`} />
        <Stat label="Melhor mês" value={formatBRL(best?.net)} empty={best ? null : "Sem dado"} hint={best && formatMonthLabel(`${best.month}-01`, "long")} />
      </div>
      <div className="relative overflow-x-auto rounded-lg border border-border">
        <table className="w-full text-sm">
          <thead className="text-[12px] text-muted"><tr className="bg-surface-2"><th className="px-3 py-2.5 text-left font-medium">Vendas líquidas</th>
            {years.map((y, i) => <th key={y} colSpan={i ? 2 : 1} className="px-3 py-2.5 text-right font-medium">{y}{i > 0 && ` e variação sobre ${y - 1}`}</th>)}</tr></thead>
          <tbody className="divide-y divide-border bg-surface">
            {Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, "0")).map((m) => (
              <tr key={m}><th className="px-3 py-2 text-left font-normal">{formatMonthLabel(`2000-${m}-01`, "long").split(" ")[0]}</th>
                {years.map((y, i) => { const x = at(y, m), p = i ? at(y - 1, m) : undefined; return [
                  <td key={y} className="px-3 py-2 text-right"><Money v={x?.net ?? null} />{x && x.month === ym && <span className="block text-[11px] text-subtle">em andamento</span>}</td>,
                  i > 0 && <td key={`${y}v`} className="w-24 px-3 py-2 text-right text-[13px]"><Change v={x && p && x.month < ym ? x.net / p.net - 1 : null} /></td>]; })}</tr>
            ))}
          </tbody>
          <tfoot><tr className="border-t-2 border-border-strong bg-surface-2/60 font-semibold"><td className="px-3 py-2.5">Total</td>{years.map((y, i) => [<td key={y} className="px-3 py-2.5 text-right"><Money v={total(y)} /></td>, i > 0 && <td key={`${y}v`} />])}</tr></tfoot>
        </table>
      </div>
      <p className="mt-3 text-[12px] text-subtle">Valores depois das taxas das maquininhas, somando o dinheiro.</p>
    </div>
  );
}
