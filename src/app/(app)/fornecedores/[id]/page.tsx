import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { formatBRL, formatDate, todayISO } from "@/lib/format";
import { EmptyState } from "@/components/ui/empty-state";
import { PAGE_SIZE, parseEntryFilters, queryEntries } from "@/modules/financeiro/queries";
import { EntriesView } from "@/modules/financeiro/ui/entries-view";
import { defaultPurchaseLine, storeGroups, supplierTotals } from "@/modules/loja/queries";
import { PageHeader } from "@/modules/loja/ui/bits";
import { SupplierButton } from "@/modules/loja/ui/controls";

export const metadata: Metadata = { title: "Fornecedor" };

export default async function SupplierPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const s = await getSession();
  const P = s.permissions;
  if (!can(P, "financeiro")) return <EmptyState title="Sem acesso ao financeiro" />;
  const { id } = await params;
  const x = (await supplierTotals(s.org.id, s.unitId, todayISO())).find((r) => r.id === id);
  if (!x) notFound();
  const f = parseEntryFilters("pagar", { status: "todos", ...(await searchParams), fornecedor: id });
  const [{ rows, count, totals }, line, groups] = await Promise.all([queryEntries(s.org.id, s.unitId, f), defaultPurchaseLine(s.org.id), storeGroups(s.org.id)]);
  return (
    <div>
      <Link href="/fornecedores" className="text-[13px] text-muted hover:text-foreground">← Fornecedores</Link>
      <div className="mt-2"><PageHeader title={x.name} aside={can(P, "financeiro", "edit") && <SupplierButton supplier={x} />}
        description={[`Já pago ${formatBRL(x.paid)}`, `a vencer ${formatBRL(x.upcoming)}`, x.overdue > 0 && `vencido ${formatBRL(x.overdue)}`, x.next_due && `próximo em ${formatDate(x.next_due)}`].filter(Boolean).join(" · ")} /></div>
      <EntriesView kind="pagar" supplierMode orgId={s.org.id} rows={rows} count={count} page={f.page} pageSize={PAGE_SIZE} totals={totals} suppliers={[]} categories={groups.flatMap((g) => g.lines).filter((l) => l.active)}
        defaults={{ supplier_id: id, category_id: line, description: `Boleto ${x.name}` }}
        perms={{ create: can(P, "financeiro", "create"), edit: can(P, "financeiro", "edit"), delete: can(P, "financeiro", "delete"), export: false, import: false, renegotiate: false }} />
    </div>
  );
}
