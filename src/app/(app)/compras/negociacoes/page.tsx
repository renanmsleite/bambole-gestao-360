import type { Metadata } from "next";
import { getSession } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { can } from "@/lib/permissions";
import { formatBRL } from "@/lib/format";
import { Kpi } from "@/modules/central/kpi";
import { NegotiationsView } from "@/modules/compras/ui/negotiations-view";

export const metadata: Metadata = { title: "Negociações" };

export default async function NegotiationsPage({ searchParams }: { searchParams: Promise<{ fornecedor?: string }> }) {
  const s = await getSession();
  const { fornecedor } = await searchParams;
  const supabase = await createClient();
  const [negs, sups, pos] = await Promise.all([
    supabase.from("negotiations").select("*, suppliers(name)").eq("org_id", s.org.id).order("started_on", { ascending: false }).limit(1000),
    supabase.from("suppliers").select("id, name").eq("org_id", s.org.id).eq("active", true).order("name"),
    supabase.from("purchase_orders").select("id, code, supplier_id").eq("org_id", s.org.id).neq("status", "cancelado").order("order_date", { ascending: false }).limit(500),
  ]);
  const rows = (negs.data ?? []).map((n) => ({ ...n, savings: n.savings === null ? null : Number(n.savings), supplier: ((Array.isArray(n.suppliers) ? n.suppliers[0] : n.suppliers) as { name: string } | null)?.name ?? "—" }))
    .filter((n) => !fornecedor || n.supplier_id === fornecedor);
  const year = new Date().getFullYear().toString();
  return (
    <div>
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Em aberto" value={String(rows.filter((n) => !n.status.startsWith("fechada")).length)} />
        <Kpi label="Acordos fechados" value={String(rows.filter((n) => n.status === "fechada_com_acordo").length)} />
        <Kpi label="Economia registrada no ano" value={formatBRL(rows.filter((n) => n.started_on.startsWith(year)).reduce((a, n) => a + (n.savings ?? 0), 0))} tone="success" />
        <Kpi label="Taxa de sucesso" value={(() => { const c = rows.filter((n) => n.status.startsWith("fechada")); return c.length ? `${Math.round((c.filter((n) => n.status === "fechada_com_acordo").length / c.length) * 100)}%` : "—"; })()} />
      </div>
      <NegotiationsView rows={rows} suppliers={sups.data ?? []} orders={pos.data ?? []} canEdit={can(s.permissions, "compras", "create")} presetSupplier={fornecedor} />
    </div>
  );
}
