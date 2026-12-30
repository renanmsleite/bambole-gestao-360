import type { Metadata } from "next";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { formatBRL, todayISO } from "@/lib/format";
import { monthDays, monthParam } from "@/lib/finance/store";
import { balanceMonths, salesOfMonth } from "@/modules/loja/queries";
import { Money, MonthNav } from "@/modules/loja/ui/bits";
import { DayButton } from "@/modules/loja/ui/day-form";
import { Stat } from "@/modules/cockpit/blocks";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Vendas do dia" };
const wd = new Intl.DateTimeFormat("pt-BR", { weekday: "short", timeZone: "UTC" });

export default async function SalesPage({ searchParams }: { searchParams: Promise<{ mes?: string }> }) {
  const s = await getSession();
  const P = s.permissions;
  const today = todayISO(), ym = monthParam((await searchParams).mes, today);
  const [sales, year] = await Promise.all([salesOfMonth(s.org.id, s.unitId, ym), balanceMonths(s.org.id, s.unitId, [Number(ym.slice(0, 4))])]);
  const month = year.find((m) => m.month === ym)!;
  const by = new Map(sales.map((x) => [x.day, x]));
  const t = sales.reduce((a, x) => ({ g: a.g + x.card_gross, n: a.n + x.card_net, c: a.c + x.cash, w: a.w + (x.worked ? 1 : 0) }), { g: 0, n: 0, c: 0, w: 0 });
  const create = can(P, "financeiro", "create"), edit = can(P, "financeiro", "edit"), del = can(P, "financeiro", "delete");
  const none = sales.length ? null : "Sem dado";
  const th = "px-3 py-2.5 text-right font-medium", td = "px-3 py-1.5 text-right";
  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2"><MonthNav path="/vendas" ym={ym} />{create && !by.has(today) && <DayButton label="Lançar hoje" variant="default" day={today} />}</div>
      {month.consolidated && (
        <p className="mb-4 rounded-lg border border-border bg-surface px-4 py-2.5 text-[13px]">Este mês tem o <b>total de {formatBRL(month.net)}</b> líquido já lançado, e é ele que vale no balanço. O dia a dia passa a valer quando a soma chegar a esse valor.</p>
      )}
      {month.singleDay && (
        <p className="mb-4 rounded-lg border border-border bg-surface px-4 py-2.5 text-[13px]">O <b>total do mês</b> foi lançado num único dia ({sales[0]?.day.slice(8)}). Para lançar o dia a dia, exclua antes esse lançamento, senão as vendas somam em dobro.</p>
      )}
      <div className="mb-4 grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-4">
        <Stat label="Total bruto" value={formatBRL(t.g + t.c)} empty={none} />
        <Stat label="Total líquido" value={formatBRL(t.n + t.c)} empty={none} tone="success" hint={`Taxas: ${formatBRL(t.g - t.n)}`} />
        <Stat label="Dias trabalhados" value={t.w} empty={month.singleDay ? "Sem dado" : none} />
        <Stat label="Média líquida por dia" value={formatBRL(t.w ? (t.n + t.c) / t.w : 0)} empty={t.w && !month.singleDay ? null : "Sem dado"} hint={t.w && !month.singleDay ? `Bruta ${formatBRL((t.g + t.c) / t.w)}` : undefined} />
      </div>
      <div className="overflow-x-auto rounded-lg border border-border">
        <table className="w-full text-sm">
          <thead className="bg-surface-2/60 text-[12px] text-muted"><tr>
            <th className="px-3 py-2.5 text-left font-medium">Dia</th><th className={cn(th, "hidden md:table-cell")}>Maquininhas bruto</th><th className={cn(th, "hidden md:table-cell")}>Maquininhas líquido</th>
            <th className={cn(th, "hidden sm:table-cell")}>Dinheiro</th><th className={cn(th, "hidden min-[440px]:table-cell")}>Total bruto</th><th className={th}>Total líquido</th><th className="px-2"><span className="sr-only">Ações</span></th></tr></thead>
          <tbody className="divide-y divide-border bg-surface">
            {monthDays(ym).map((d) => {
              const x = by.get(d), date = new Date(`${d}T00:00:00Z`);
              return (
                <tr key={d} className={cn(d === today && "bg-accent/25")}>
                  <td className="whitespace-nowrap px-3 py-1.5"><b className="font-medium tabular">{d.slice(8)}</b> <span className="text-[12px] text-muted">{wd.format(date).replace(".", "")}</span>
                    {x && !x.worked && <span className="ml-2 text-[12px] text-subtle">fechada</span>}{x?.notes && <span className="ml-2 hidden max-w-40 truncate align-bottom text-[12px] text-subtle lg:inline-block">{x.notes}</span>}</td>
                  <td className={cn(td, "hidden md:table-cell")}><Money v={x?.card_gross ?? null} /></td><td className={cn(td, "hidden md:table-cell")}><Money v={x?.card_net ?? null} /></td>
                  <td className={cn(td, "hidden sm:table-cell")}><Money v={x?.cash ?? null} /></td>
                  <td className={cn(td, "hidden min-[440px]:table-cell")}><Money v={x ? x.card_gross + x.cash : null} /></td><td className={cn(td, "font-medium")}><Money v={x ? x.card_net + x.cash : null} /></td>
                  <td className="w-20 px-2 py-1 text-right">{x ? edit && x.ids.length === 1 && <DayButton label="Editar" sale={x} canDelete={del} /> : create && d <= today && <DayButton label="Lançar" day={d} />}</td>
                </tr>
              );
            })}
          </tbody>
          <tfoot className="border-t-2 border-border-strong bg-surface-2/60 font-semibold"><tr>
            <td className="px-3 py-2.5">Total</td><td className={cn(td, "hidden md:table-cell")}><Money v={t.g} /></td><td className={cn(td, "hidden md:table-cell")}><Money v={t.n} /></td>
            <td className={cn(td, "hidden sm:table-cell")}><Money v={t.c} /></td><td className={cn(td, "hidden min-[440px]:table-cell")}><Money v={t.g + t.c} /></td><td className={td}><Money v={t.n + t.c} /></td><td /></tr></tfoot>
        </table>
      </div>
    </div>
  );
}
