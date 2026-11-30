import type { Metadata } from "next";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { getQuickOptions } from "@/modules/shell/actions";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { SaleForm } from "@/components/forms/sale-form";

export const metadata: Metadata = { title: "Registrar venda" };

export default async function NewSalePage({ searchParams }: { searchParams: Promise<{ vale?: string }> }) {
  const s = await getSession();
  if (!can(s.permissions, "comercial", "create")) return <EmptyState title="Sem permissão para registrar vendas" />;
  const [options, { vale }] = await Promise.all([getQuickOptions(), searchParams]);
  return (
    <div className="max-w-4xl">
      <h2 className="mb-3 text-base font-semibold">Registrar venda</h2>
      <Card className="overflow-hidden"><SaleForm options={options} initialCreditId={vale} redirectTo={(id) => `/comercial/vendas/${id}`} /></Card>
    </div>
  );
}
