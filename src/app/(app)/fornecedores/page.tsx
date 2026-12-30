import type { Metadata } from "next";
import Link from "next/link";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { formatBRL, formatDate, formatMonthLabel, formatPercent, todayISO } from "@/lib/format";
import { SupplierIcon } from "@/components/supplier-icon";
import { EmptyState } from "@/components/ui/empty-state";
import { monthDays, shiftMonth } from "@/lib/finance/store";
import { defaultPurchaseLine, supplierMonths, supplierNav, supplierTotals } from "@/modules/loja/queries";
import { Money, PageHeader } from "@/modules/loja/ui/bits";
import { NewBillButton, SupplierButton } from "@/modules/loja/ui/controls";
import { Stat } from "@/modules/cockpit/blocks";

export const metadata: Metadata = { title: "Fornecedores" };

export default async function SuppliersPage() {
  const s = await getSession();
  if (!can(s.permissions, "financeiro")) return <EmptyState title="Sem acesso ao financeiro" />;
  const today = todayISO(), ym = today.slice(0, 7), first = shiftMonth(ym, -11), end = shiftMonth(ym, 11);
  const [cells, all, line, nav] = await Promise.all([supplierMonths(s.org.id, s.unitId, `${first}-01`, monthDays(end).at(-1)!),
    supplierTotals(s.org.id, s.unitId, today), defaultPurchaseLine(s.org.id), supplierNav(s.org.id)]);
  const tone = new Map(nav.map((x) => [x.id, x.tone]));
  const list = all.filter((x) => x.active || x.open_count > 0 || x.paid > 0);
  const t = list.reduce((a, x) => ({ paid: a.paid + x.paid, overdue: a.overdue + x.overdue, upcoming: a.upcoming + x.upcoming }), { paid: 0, overdue: 0, upcoming: 0 });
  const open = cells.filter((c) => c.open > 0), openMonths = [...new Set(open.map((c) => c.month))].sort();
  const bought = (id: string) => cells.filter((c) => c.supplier_id === id).reduce((a, c) => a + c.paid, 0);
  const year = cells.reduce((a, c) => a + c.paid, 0), ranked = list.map((x) => ({ ...x, year: bought(x.id) })).sort((a, b) => b.year - a.year || b.upcoming - a.upcoming || a.name.localeCompare(b.name));
  const owed = ranked.filter((x) => open.some((c) => c.supplier_id === x.id));
  const sum = (m?: string, id?: string) => open.filter((c) => (!m || c.month === m) && (!id || c.supplier_id === id)).reduce((a, c) => a + c.open, 0);
  const create = can(s.permissions, "financeiro", "create");
  return (
    <div>
      <PageHeader title="Fornecedores" description="O que já foi pago, o que vence e os boletos de cada marca." aside={create && <><SupplierButton /><NewBillButton label="Novo boleto" title="Novo boleto de fornecedor" defaults={{ category_id: line }} /></>} />
      <div className="mb-4 grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-3">
        <Stat label="A vencer" value={formatBRL(t.upcoming)} empty={t.upcoming ? null : "Nada a vencer"} />
        <Stat label="Vencido" value={formatBRL(t.overdue)} empty={t.overdue ? null : "Nada vencido"} tone="danger" />
        <div className="col-span-2 lg:col-span-1"><Stat label="Já pago" value={formatBRL(t.paid)} empty={t.paid ? null : "Sem lançamentos"} /></div>
      </div>
      {openMonths.length > 0 && (
        <section className="mb-4">
          <h2 className="mb-2 text-sm font-semibold">Parcelas em aberto por mês</h2>
          <div className="relative overflow-x-auto rounded-lg border border-border">
            <table className="w-full text-[13px]">
              <thead className="text-[12px] text-muted"><tr className="bg-surface-2"><th className="sticky left-0 z-10 max-w-40 bg-surface-2 px-3 py-2 text-left font-medium">Fornecedor</th>
                {openMonths.map((m) => <th key={m} className="px-3 py-2 text-right font-medium">{formatMonthLabel(`${m}-01`)}</th>)}<th className="px-3 py-2 text-right font-medium">Total</th></tr></thead>
              <tbody className="divide-y divide-border bg-surface">{owed.map((x) => (
                <tr key={x.id}><th className="sticky left-0 z-10 max-w-40 bg-surface px-3 py-2 text-left font-normal sm:max-w-none"><Link href={`/fornecedores/${x.id}`} className="hover:underline">{x.name}</Link></th>
                  {openMonths.map((m) => <td key={m} className="px-3 py-2 text-right"><Money v={sum(m, x.id)} /></td>)}<td className="px-3 py-2 text-right font-semibold"><Money v={sum(undefined, x.id)} /></td></tr>))}</tbody>
              <tfoot><tr className="border-t-2 border-border-strong bg-surface-2 font-semibold"><th className="sticky left-0 z-10 bg-surface-2 px-3 py-2 text-left">Total</th>
                {openMonths.map((m) => <td key={m} className="px-3 py-2 text-right"><Money v={sum(m)} /></td>)}<td className="px-3 py-2 text-right"><Money v={sum()} /></td></tr></tfoot>
            </table>
          </div>
        </section>
      )}
      {list.length === 0 ? <EmptyState title="Nenhum fornecedor cadastrado" description="Crie o primeiro em “Novo fornecedor”." /> : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {ranked.map((x) => (
            <Link key={x.id} href={`/fornecedores/${x.id}`} className="rounded-lg border border-border bg-surface p-4 transition-colors hover:border-border-strong">
              <h2 className="flex items-center gap-2.5 font-semibold"><SupplierIcon name={x.name} tone={tone.get(x.id) ?? 0} className="size-9 text-[13px]" />{x.name}</h2>
              <p className="mt-2 text-[12px] text-muted">{x.next_due ? `Próximo: ${formatDate(x.next_due)}, ${formatBRL(x.next_amount)}` : x.overdue ? "Sem próximos vencimentos" : "Nenhum boleto em aberto"}</p>
              <dl className="mt-3 grid gap-1 text-[13px]">
                <div className="flex justify-between"><dt className="text-muted">A vencer</dt><dd><Money v={x.upcoming} className="font-medium" /></dd></div>
                <div className="flex justify-between"><dt className="text-muted">Vencido</dt><dd><Money v={x.overdue} className={x.overdue ? "font-medium text-danger" : ""} /></dd></div>
                <div className="flex justify-between"><dt className="text-muted">Já pago</dt><dd><Money v={x.paid} /></dd></div>
                {year > 0 && x.year > 0 && <div className="flex justify-between"><dt className="text-muted">Parte das compras em 12 meses</dt><dd className="tabular">{formatPercent(x.year / year)}</dd></div>}
              </dl>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
