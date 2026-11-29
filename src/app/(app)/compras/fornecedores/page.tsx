import type { Metadata } from "next";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { todayISO } from "@/lib/format";
import { loadSupplierDirectory, loadSupplierMetrics } from "@/modules/compras/queries";
import { SuppliersView } from "@/modules/compras/ui/suppliers-view";

export const metadata: Metadata = { title: "Fornecedores" };

export default async function SuppliersPage() {
  const s = await getSession();
  const today = todayISO();
  const from = new Date(Date.UTC(+today.slice(0, 4) - 1, +today.slice(5, 7) - 1, +today.slice(8, 10) + 1)).toISOString().slice(0, 10);
  const [dir, metrics] = await Promise.all([loadSupplierDirectory(s.org.id), loadSupplierMetrics(s.org.id, from, today)]);
  return (
    <SuppliersView
      rows={dir.suppliers.map((x) => ({ id: x.id, name: x.name, legal_name: x.legal_name, document: x.document, city: x.city, active: x.active,
        regional_exclusivity: x.regional_exclusivity, brands: x.brand_ids.map((b: string) => dir.brandName.get(b) ?? "").filter(Boolean), reps: x.rep_ids.map((r: string) => dir.repName.get(r) ?? "").filter(Boolean) }))}
      metrics={Object.fromEntries((metrics?.suppliers ?? []).map((m) => [m.supplier_id, m]))}
      brands={dir.brands.filter((b) => b.active)} reps={dir.reps.filter((r) => r.active)} canCreate={can(s.permissions, "compras", "create")} />
  );
}
