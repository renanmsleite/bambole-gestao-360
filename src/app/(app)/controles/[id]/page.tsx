import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { formatBRL, formatDate, formatMonthLabel, todayISO } from "@/lib/format";
import { monthDays, monthParam } from "@/lib/finance/store";
import { EmptyState } from "@/components/ui/empty-state";
import { Stat } from "@/modules/cockpit/blocks";
import { Change, Money, MonthNav, PageHeader } from "@/modules/loja/ui/bits";
import { notebookDays, notebookMonths, notebooks } from "@/modules/controles/queries";
import { NotebookDayButton } from "@/modules/controles/day-button";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Controle de vendas" };
const wd = new Intl.DateTimeFormat("pt-BR", { weekday: "short", timeZone: "UTC" });

/** Controle de vendas à parte: dia a dia e mês a mês. Não entra em nenhuma conta da loja. */
export default async function NotebookPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ mes?: string }> }) {
  const s = await getSession(), P = s.permissions;
  if (!can(P, "controles")) return <EmptyState title="Sem acesso a este controle" description="Peça a um proprietário para liberar o acesso em Configurações › Permissões." />;
  const { id } = await params, today = todayISO(), ym = monthParam((await searchParams).mes, today);
  const book = (await notebooks(s.org.id)).find((x) => x.id === id);
  if (!book) notFound();
  const [days, months] = await Promise.all([notebookDays(id, ym), notebookMonths(id)]);
  const by = new Map(days.map((x) => [x.day, x])), at = new Map(months.map((m) => [m.month, m]));
  const sold = days.filter((x) => x.amount > 0), total = days.reduce((a, x) => a + x.amount, 0), best = sold.reduce<(typeof sold)[number] | null>((a, x) => (!a || x.amount > a.amount ? x : a), null);
  const create = can(P, "controles", "create"), edit = can(P, "controles", "edit"), del = can(P, "controles", "delete"), none = days.length ? null : "Sem dado";
  const years = [...new Set(months.map((m) => m.month.slice(0, 4)))].sort().reverse();
  const last = (m: string) => at.get(`${Number(m.slice(0, 4)) - 1}${m.slice(4)}`);
  // Só compara com o mesmo mês do ano anterior quando os dois têm os dias completos ou quase
  const change = (m: { month: string; total: number; days: number }) => { const p = last(m.month); return p && p.total > 0 && m.month < today.slice(0, 7) && Math.min(m.days, p.days) >= 24 ? m.total / p.total - 1 : null; };
  return (
    <div>
      <PageHeader title={book.name} description="Controle à parte: não entra nas vendas, no balanço nem no resultado da loja." aside={create && !by.has(today) && <NotebookDayButton notebook={id} label="Lançar hoje" variant="default" day={today} />} />
      <div className="mb-4"><MonthNav path={`/controles/${id}`} ym={ym} /></div>
      <div className="mb-4 grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-4">
        <Stat label="Total do mês" value={formatBRL(total)} empty={none} tone="success" />
        <Stat label="Dias com venda" value={sold.length} empty={none} />
        <Stat label="Média por dia" value={formatBRL(sold.length ? total / sold.length : 0)} empty={sold.length ? null : "Sem dado"} />
        <Stat label="Melhor dia" value={formatBRL(best?.amount ?? 0)} empty={best ? null : "Sem dado"} hint={best && formatDate(best.day)} />
      </div>
      <div className="grid items-start gap-4 xl:grid-cols-2">
        <section className="overflow-hidden rounded-lg border border-border">
          <h2 className="border-b border-border bg-surface px-3 py-2.5 text-sm font-bold">Dia a dia de {formatMonthLabel(`${ym}-01`, "long").toLowerCase()}</h2>
          <table className="w-full text-sm">
            <thead className="bg-surface-2/60 text-[12px] text-muted"><tr><th className="px-3 py-2.5 text-left font-medium">Dia</th><th className="px-3 py-2.5 text-right font-medium">Vendido</th><th className="px-2"><span className="sr-only">Ações</span></th></tr></thead>
            <tbody className="divide-y divide-border bg-surface">
              {monthDays(ym).map((d) => { const x = by.get(d); return (
                <tr key={d} className={cn(d === today && "bg-accent/25")}>
                  <td className="px-3 py-1.5"><b className="font-medium tabular">{d.slice(8)}</b> <span className="text-[12px] text-muted">{wd.format(new Date(`${d}T00:00:00Z`)).replace(".", "")}</span>{x?.notes && <span className="ml-2 text-[12px] text-subtle">{x.notes}</span>}</td>
                  <td className="px-3 py-1.5 text-right font-medium">{x && !x.amount ? <span className="tabular text-subtle">{formatBRL(0)}</span> : <Money v={x?.amount ?? null} />}</td>
                  <td className="h-10 w-20 px-2 py-1 text-right">{x ? edit && <NotebookDayButton notebook={id} label="Editar" item={x} canDelete={del} /> : create && d <= today && <NotebookDayButton notebook={id} label="Lançar" day={d} />}</td>
                </tr>); })}
            </tbody>
            <tfoot className="border-t-2 border-border-strong bg-surface-2/60 font-semibold"><tr><td className="px-3 py-2.5">Total</td><td className="px-3 py-2.5 text-right"><Money v={total} /></td><td /></tr></tfoot>
          </table>
        </section>
        <section className="overflow-hidden rounded-lg border border-border">
          <h2 className="border-b border-border bg-surface px-3 py-2.5 text-sm font-bold">Mês a mês</h2>
          {!years.length ? <p className="bg-surface px-3 py-6 text-center text-sm text-muted">Nenhum dia lançado ainda.</p> : (
            <table className="w-full text-sm">
              <thead className="bg-surface-2/60 text-[12px] text-muted"><tr><th className="px-3 py-2.5 text-left font-medium">Mês</th><th className="px-3 py-2.5 text-right font-medium">Dias</th><th className="px-3 py-2.5 text-right font-medium">Total</th><th className="hidden px-3 py-2.5 text-right font-medium min-[440px]:table-cell">Sobre o ano anterior</th></tr></thead>
              {years.map((y) => { const list = months.filter((m) => m.month.startsWith(y)).reverse(); return (
                <tbody key={y} className="divide-y divide-border bg-surface">
                  <tr className="border-t border-border bg-surface-2/60 font-semibold"><th className="px-3 py-2 text-left">{y}</th><td className="px-3 py-2 text-right tabular">{list.reduce((a, m) => a + m.days, 0)}</td><td className="px-3 py-2 text-right"><Money v={list.reduce((a, m) => a + m.total, 0)} /></td><td className="hidden min-[440px]:table-cell" /></tr>
                  {list.map((m) => (
                    <tr key={m.month} className={cn(m.month === ym && "bg-accent/25")}>
                      <th className="px-3 py-1 text-left font-normal"><Link href={`/controles/${id}?mes=${m.month}`} className="inline-flex min-h-8 items-center underline-offset-2 hover:underline">{formatMonthLabel(`${m.month}-01`, "long").split(" ")[0]}</Link></th>
                      <td className="px-3 py-1 text-right tabular text-muted">{m.days}</td><td className="px-3 py-1 text-right font-medium"><Money v={m.total} /></td>
                      <td className="hidden px-3 py-1 text-right text-[13px] min-[440px]:table-cell"><Change v={change(m)} /></td>
                    </tr>))}
                </tbody>); })}
            </table>
          )}
        </section>
      </div>
    </div>
  );
}
