import type { Metadata } from "next";
import Link from "next/link";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { EmptyState } from "@/components/ui/empty-state";
import { getPurchasingOptions } from "@/modules/compras/actions";
import { PoEditor, blankDraft } from "@/modules/compras/ui/po-editor";

export const metadata: Metadata = { title: "Novo pedido de compra" };

export default async function NewOrderPage({ searchParams }: { searchParams: Promise<{ fornecedor?: string }> }) {
  const s = await getSession();
  if (!can(s.permissions, "compras", "create")) return <EmptyState title="Sem permissão para criar pedidos" />;
  const { fornecedor } = await searchParams;
  const options = await getPurchasingOptions();
  if (options.suppliers.length === 0) return <EmptyState title="Cadastre um fornecedor primeiro" action={<Link href="/compras/fornecedores" className="text-sm underline">Ir para fornecedores</Link>} />;
  return (
    <div>
      <Link href="/compras/pedidos" className="text-[13px] text-muted hover:underline">‹ Pedidos</Link>
      <h2 className="mb-4 mt-1 text-lg font-semibold">Novo pedido de compra</h2>
      <PoEditor options={options} initial={blankDraft(options, fornecedor)} />
    </div>
  );
}
