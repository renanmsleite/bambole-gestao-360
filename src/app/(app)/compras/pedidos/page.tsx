import type { Metadata } from "next";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { formatBRL, todayISO } from "@/lib/format";
import { Kpi } from "@/modules/central/kpi";
import { loadOrders } from "@/modules/compras/queries";
import { OrdersView } from "@/modules/compras/ui/orders-view";

export const metadata: Metadata = { title: "Pedidos de compra" };

export default async function OrdersPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const s = await getSession();
  const { status } = await searchParams;
  const today = todayISO();
  const [rows, all] = await Promise.all([loadOrders(s.org.id, { status }), loadOrders(s.org.id)]);
  const sum = (f: (o: (typeof all)[number]) => boolean) => all.filter(f).reduce((a, o) => a + o.total, 0);
  return (
    <div>
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Aguardando aprovação" value={formatBRL(sum((o) => o.status === "aguardando_aprovacao"))} hint={`${all.filter((o) => o.status === "aguardando_aprovacao").length} pedido(s)`} />
        <Kpi label="Aprovados a receber" value={formatBRL(sum((o) => ["aprovado", "parcialmente_recebido"].includes(o.status)))} />
        <Kpi label="Entregas atrasadas" value={String(all.filter((o) => o.expected_delivery_date && o.expected_delivery_date < today && ["aprovado", "parcialmente_recebido"].includes(o.status)).length)} href="/compras/entregas" />
        <Kpi label="Comprado no ano" value={formatBRL(sum((o) => ["aprovado", "parcialmente_recebido", "recebido"].includes(o.status) && o.order_date >= today.slice(0, 4) + "-01-01"))} />
      </div>
      <OrdersView rows={rows} canCreate={can(s.permissions, "compras", "create")} today={today} />
    </div>
  );
}
