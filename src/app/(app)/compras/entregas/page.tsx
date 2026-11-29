import type { Metadata } from "next";
import Link from "next/link";
import { getSession } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { can } from "@/lib/permissions";
import { formatBRL, formatDate, todayISO } from "@/lib/format";
import { PO_STATUS } from "@/lib/purchasing/types";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { Kpi, SectionTitle } from "@/modules/central/kpi";
import { DeliveryButton } from "@/modules/compras/ui/delivery-dialog";

export const metadata: Metadata = { title: "Entregas" };
const one = <T,>(x: T | T[] | null) => (Array.isArray(x) ? x[0] : x) ?? null;

export default async function DeliveriesPage() {
  const s = await getSession();
  const today = todayISO();
  const supabase = await createClient();
  const [pending, history] = await Promise.all([
    supabase.from("purchase_orders").select("id, code, status, expected_delivery_date, total, suppliers(name), purchase_order_items(id, description, size, color, quantity, received_qty, net_unit_cost, product_id)")
      .eq("org_id", s.org.id).in("status", ["aprovado", "parcialmente_recebido"]).order("expected_delivery_date", { ascending: true, nullsFirst: false }),
    supabase.from("deliveries").select("id, delivery_date, invoice_number, invoice_amount, received_value, status, purchase_orders(id, code, suppliers(name))").eq("org_id", s.org.id).order("delivery_date", { ascending: false }).limit(50),
  ]);
  const rows = (pending.data ?? []).map((p) => {
    const items = (p.purchase_order_items ?? []) as { id: string; description: string; size: string | null; color: string | null; quantity: number; received_qty: number; net_unit_cost: number; product_id: string | null }[];
    return { ...p, supplier: one(p.suppliers as unknown as { name: string } | null)?.name ?? "—", items,
      pendingPieces: items.reduce((a, i) => a + i.quantity - i.received_qty, 0), pendingValue: items.reduce((a, i) => a + (i.quantity - i.received_qty) * Number(i.net_unit_cost), 0),
      late: Boolean(p.expected_delivery_date && p.expected_delivery_date < today) };
  });
  const next7 = new Date(Date.parse(today + "T12:00:00Z") + 7 * 864e5).toISOString().slice(0, 10);
  const canReceive = can(s.permissions, "compras", "create");
  return (
    <div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Pedidos a receber" value={String(rows.length)} />
        <Kpi label="Valor a receber (custo)" value={formatBRL(rows.reduce((a, r) => a + r.pendingValue, 0))} hint={`${rows.reduce((a, r) => a + r.pendingPieces, 0)} peças`} />
        <Kpi label="Atrasadas" value={String(rows.filter((r) => r.late).length)} tone={rows.some((r) => r.late) ? "danger" : undefined} />
        <Kpi label="Chegam em 7 dias" value={String(rows.filter((r) => r.expected_delivery_date && r.expected_delivery_date >= today && r.expected_delivery_date <= next7).length)} />
      </div>
      <SectionTitle>A receber</SectionTitle>
      {rows.length === 0 ? <EmptyState compact title="Nenhum pedido aprovado aguardando entrega" /> : (
        <div className="overflow-x-auto rounded-lg border border-border">
          <table className="w-full text-sm">
            <thead className="bg-surface-2/60 text-left text-[12px] text-muted"><tr><th className="px-3 py-2.5 font-medium">Previsão</th><th className="px-3 py-2.5 font-medium">Pedido</th><th className="px-3 py-2.5 font-medium">Fornecedor</th><th className="px-3 py-2.5 text-right font-medium">Peças pendentes</th><th className="px-3 py-2.5 text-right font-medium">Valor pendente</th><th className="px-3 py-2.5 font-medium">Status</th><th /></tr></thead>
            <tbody className="divide-y divide-border bg-surface">
              {rows.map((r) => (
                <tr key={r.id} className={r.late ? "bg-danger/[0.03]" : ""}>
                  <td className={`px-3 py-2.5 tabular ${r.late ? "text-danger" : ""}`}>{formatDate(r.expected_delivery_date)}{r.late && <span className="block text-[11px]">atrasada</span>}</td>
                  <td className="px-3 py-2.5"><Link href={`/compras/pedidos/${r.id}`} className="font-medium hover:underline">{r.code}</Link></td>
                  <td className="px-3 py-2.5">{r.supplier}</td>
                  <td className="px-3 py-2.5 text-right tabular">{r.pendingPieces}</td>
                  <td className="px-3 py-2.5 text-right tabular">{formatBRL(r.pendingValue)}</td>
                  <td className="px-3 py-2.5"><Badge variant={PO_STATUS[r.status]?.v}>{PO_STATUS[r.status]?.label}</Badge></td>
                  <td className="px-3 py-2.5 text-right">{canReceive && <DeliveryButton poId={r.id} code={r.code} items={r.items.map((i) => ({ ...i, net_unit_cost: Number(i.net_unit_cost), linked: Boolean(i.product_id) }))} />}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <SectionTitle>Entregas recebidas</SectionTitle>
      {(history.data ?? []).length === 0 ? <EmptyState compact title="Nenhuma entrega registrada" /> : (
        <div className="overflow-x-auto rounded-lg border border-border">
          <table className="w-full text-sm">
            <thead className="bg-surface-2/60 text-left text-[12px] text-muted"><tr><th className="px-3 py-2.5 font-medium">Data</th><th className="px-3 py-2.5 font-medium">Pedido</th><th className="px-3 py-2.5 font-medium">Fornecedor</th><th className="px-3 py-2.5 font-medium">NF</th><th className="px-3 py-2.5 text-right font-medium">Recebido</th><th className="px-3 py-2.5 text-right font-medium">Valor NF</th><th className="px-3 py-2.5 font-medium">Conferência</th></tr></thead>
            <tbody className="divide-y divide-border bg-surface">
              {(history.data ?? []).map((d) => {
                const po = one(d.purchase_orders as unknown as { id: string; code: string; suppliers: { name: string } | { name: string }[] } | null);
                return (
                  <tr key={d.id}><td className="px-3 py-2.5 tabular">{formatDate(d.delivery_date)}</td>
                    <td className="px-3 py-2.5">{po && <Link href={`/compras/pedidos/${po.id}`} className="hover:underline">{po.code}</Link>}</td>
                    <td className="px-3 py-2.5">{po ? one(po.suppliers)?.name : "—"}</td><td className="px-3 py-2.5">{d.invoice_number ?? "—"}</td>
                    <td className="px-3 py-2.5 text-right tabular">{formatBRL(d.received_value)}</td><td className="px-3 py-2.5 text-right tabular">{d.invoice_amount !== null ? formatBRL(d.invoice_amount) : "—"}</td>
                    <td className="px-3 py-2.5"><Badge variant={d.status === "com_divergencia" ? "danger" : "success"}>{d.status === "com_divergencia" ? "Divergência" : "Conferida"}</Badge></td></tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
