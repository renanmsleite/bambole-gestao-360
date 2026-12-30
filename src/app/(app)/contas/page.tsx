import type { Metadata } from "next";
import Link from "next/link";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { formatBRL, todayISO } from "@/lib/format";
import { monthDays, monthParam } from "@/lib/finance/store";
import { storeAccounts, storeGroups } from "@/modules/loja/queries";
import { Money, MonthNav } from "@/modules/loja/ui/bits";
import { LineButton, NewBillButton } from "@/modules/loja/ui/controls";
import { Stat } from "@/modules/cockpit/blocks";

export const metadata: Metadata = { title: "Contas da loja" };

export default async function AccountsMonthPage({ searchParams }: { searchParams: Promise<{ mes?: string }> }) {
  const s = await getSession();
  const today = todayISO(), ym = monthParam((await searchParams).mes, today), days = monthDays(ym);
  const [groups, cells] = await Promise.all([storeGroups(s.org.id), storeAccounts(s.org.id, s.unitId, days[0]!, days.at(-1)!)]);
  const by = new Map(cells.map((c) => [c.category_id, c]));
  const paid = cells.reduce((a, c) => a + c.paid, 0), open = cells.reduce((a, c) => a + c.open, 0);
  const create = can(s.permissions, "financeiro", "create"), edit = can(s.permissions, "financeiro", "edit");
  const due = ym === today.slice(0, 7) ? today : days[0]!;
  const loose = by.get(null);
  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2"><MonthNav path="/contas" ym={ym} />{create && <NewBillButton label="Nova conta" defaults={{ due_date: due }} />}</div>
      <div className="mb-4 grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-3">
        <Stat label="Pago no mês" value={formatBRL(paid)} empty={paid ? null : "Nada pago"} />
        <Stat label="Falta pagar no mês" value={formatBRL(open)} empty={open ? null : "Nada em aberto"} tone="warning" />
        <div className="col-span-2 lg:col-span-1"><Stat label="Total do mês" value={formatBRL(paid + open)} empty={paid + open ? null : "Sem lançamentos"} /></div>
      </div>
      <div className="grid items-start gap-3 sm:gap-4 xl:grid-cols-2">
        {groups.map((g) => {
          const lines = g.lines.filter((l) => l.active ? g.id !== null || by.has(l.id) : by.has(l.id));
          const extra = g.id === null ? loose : undefined;
          if (g.id === null && !lines.length && !extra) return null;
          const tp = lines.reduce((a, l) => a + (by.get(l.id)?.paid ?? 0), extra?.paid ?? 0), to = lines.reduce((a, l) => a + (by.get(l.id)?.open ?? 0), extra?.open ?? 0);
          return (
            <section key={g.id ?? "outras"} className="overflow-hidden rounded-lg border border-border bg-surface">
              <div className="flex min-h-11 items-center justify-between gap-2 border-b border-border bg-surface-2/60 py-1 pl-4 pr-2">
                <h2 className="text-sm font-semibold">{g.name}</h2>{create && g.id && <LineButton groupId={g.id} groupName={g.name} />}
              </div>
              <table className="w-full table-fixed text-sm">
                <thead className="text-[12px] text-muted"><tr><th className="px-4 py-1.5 text-left font-medium">Conta</th><th className="w-24 px-1 py-1.5 text-right font-medium sm:w-28">Pago</th>
                  <th className="w-24 px-1 py-1.5 text-right font-medium sm:w-28">A pagar</th><th className="w-10 sm:w-20"><span className="sr-only">Ações</span></th></tr></thead>
                <tbody className="divide-y divide-border">
                  {lines.map((l) => {
                    const c = by.get(l.id);
                    return (
                      <tr key={l.id}>
                        <td className="px-4 py-1.5"><Link href={`/contas/lancamentos?categoria=${l.id}&status=todos`} className="hover:underline">{l.name}</Link></td>
                        <td className="px-1 py-1.5 text-right text-[13px]"><Money v={c?.paid ?? null} /></td><td className="px-1 py-1.5 text-right text-[13px]"><Money v={c?.open ?? null} className={c?.open ? "text-warning" : ""} /></td>
                        <td className="px-1 py-0.5 text-right"><span className="flex justify-end">
                          {edit && <span className="hidden sm:block"><LineButton groupId={g.id} groupName={g.name} line={l} /></span>}
                          {create && l.active && <NewBillButton icon label={`Lançar ${l.name}`} title={l.name} defaults={{ category_id: l.id, description: l.name, due_date: due }} />}</span></td>
                      </tr>);
                  })}
                  {extra && <tr><td className="px-4 py-2 text-muted">Lançamentos sem conta escolhida</td><td className="px-1 text-right text-[13px]"><Money v={extra.paid} /></td><td className="px-1 text-right text-[13px]"><Money v={extra.open} /></td><td /></tr>}
                </tbody>
                <tfoot className="border-t-2 border-border-strong font-semibold"><tr><td className="px-4 py-2">Total</td><td className="px-1 text-right text-[13px]"><Money v={tp} /></td><td className="px-1 text-right text-[13px]"><Money v={to} /></td><td /></tr></tfoot>
              </table>
            </section>
          );
        })}
      </div>
      <p className="mt-3 text-[12px] text-subtle">Pago conta no mês em que o dinheiro saiu. A pagar conta no mês do vencimento.</p>
    </div>
  );
}
