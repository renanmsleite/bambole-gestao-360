import type { Metadata } from "next";
import Link from "next/link";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { formatBRL, formatDate, todayISO } from "@/lib/format";
import { EmptyState } from "@/components/ui/empty-state";
import { defaultPurchaseLine, supplierTotals } from "@/modules/loja/queries";
import { Money, PageHeader } from "@/modules/loja/ui/bits";
import { NewBillButton, SupplierButton } from "@/modules/loja/ui/controls";
import { Stat } from "@/modules/cockpit/blocks";

export const metadata: Metadata = { title: "Fornecedores" };

export default async function SuppliersPage() {
  const s = await getSession();
  if (!can(s.permissions, "financeiro")) return <EmptyState title="Sem acesso ao financeiro" />;
  const [all, line] = await Promise.all([supplierTotals(s.org.id, s.unitId, todayISO()), defaultPurchaseLine(s.org.id)]);
  const list = all.filter((x) => x.active || x.open_count > 0 || x.paid > 0);
  const t = list.reduce((a, x) => ({ paid: a.paid + x.paid, overdue: a.overdue + x.overdue, upcoming: a.upcoming + x.upcoming }), { paid: 0, overdue: 0, upcoming: 0 });
  const create = can(s.permissions, "financeiro", "create");
  return (
    <div>
      <PageHeader title="Fornecedores" description="O que já foi pago, o que vence e os boletos de cada marca." aside={create && <><SupplierButton /><NewBillButton label="Novo boleto" title="Novo boleto de fornecedor" defaults={{ category_id: line }} /></>} />
      <div className="mb-4 grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-3">
        <Stat label="A vencer" value={formatBRL(t.upcoming)} empty={t.upcoming ? null : "Nada a vencer"} />
        <Stat label="Vencido" value={formatBRL(t.overdue)} empty={t.overdue ? null : "Nada vencido"} tone="danger" />
        <div className="col-span-2 lg:col-span-1"><Stat label="Já pago" value={formatBRL(t.paid)} empty={t.paid ? null : "Sem lançamentos"} /></div>
      </div>
      {list.length === 0 ? <EmptyState title="Nenhum fornecedor cadastrado" description="Crie o primeiro em “Novo fornecedor”." /> : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {list.map((x) => (
            <Link key={x.id} href={`/fornecedores/${x.id}`} className="rounded-lg border border-border bg-surface p-4 transition-colors hover:border-border-strong">
              <h2 className="font-semibold">{x.name}</h2>
              <p className="mt-0.5 text-[12px] text-muted">{x.next_due ? `Próximo: ${formatDate(x.next_due)}, ${formatBRL(x.next_amount)}` : x.overdue ? "Sem próximos vencimentos" : "Nenhum boleto em aberto"}</p>
              <dl className="mt-3 grid gap-1 text-[13px]">
                <div className="flex justify-between"><dt className="text-muted">A vencer</dt><dd><Money v={x.upcoming} className="font-medium" /></dd></div>
                <div className="flex justify-between"><dt className="text-muted">Vencido</dt><dd><Money v={x.overdue} className={x.overdue ? "font-medium text-danger" : ""} /></dd></div>
                <div className="flex justify-between"><dt className="text-muted">Já pago</dt><dd><Money v={x.paid} /></dd></div>
              </dl>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
