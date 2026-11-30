import type { Metadata } from "next";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { EmptyState } from "@/components/ui/empty-state";
import { loadMetrics, loadStockOptions } from "@/modules/estoque/queries";
import { ProductList } from "@/modules/estoque/ui/product-list";
import { UnitFilter } from "@/modules/estoque/ui/unit-filter";

export const metadata: Metadata = { title: "Produtos" };

export default async function ProductsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const s = await getSession();
  const [rows, options] = await Promise.all([loadMetrics(s.org.id, sp.unidade ?? null), loadStockOptions(s.org.id)]);
  if (!rows) return <EmptyState title="Não foi possível carregar os produtos" />;
  return (
    <div className="grid gap-3">
      <UnitFilter units={options.units} value={sp.unidade ?? null} />
      <ProductList rows={rows} options={options} canCreate={can(s.permissions, "estoque", "create")} costs={can(s.permissions, "estoque.custos")}
        initial={{ abc: sp.abc, modelo: sp.modelo, marca: sp.marca, idade: sp.idade, situacao: sp.situacao }} />
    </div>
  );
}
