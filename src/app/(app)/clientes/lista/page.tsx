import type { Metadata } from "next";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { EmptyState } from "@/components/ui/empty-state";
import { loadCrmOptions, loadCustomerStats } from "@/modules/crm/queries";
import { CustomerList } from "@/modules/crm/ui/customer-list";

export const metadata: Metadata = { title: "Clientes" };

export default async function CustomersPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const s = await getSession();
  const [rows, options] = await Promise.all([loadCustomerStats(s.org.id), loadCrmOptions(s.org.id)]);
  if (!rows) return <EmptyState title="Não foi possível carregar os clientes" description="Tente novamente em instantes." />;
  return <CustomerList rows={rows} options={options} canCreate={can(s.permissions, "crm", "create")} canExport={can(s.permissions, "crm", "export")}
    initial={{ auto: sp.seg ?? null, rfm: sp.rfm ?? null, segment: sp.segmento ?? null, brand_id: sp.marca ?? null, size: sp.tamanho ?? null }} />;
}
