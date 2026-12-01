import type { Metadata } from "next";
import Link from "next/link";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { formatBRL, formatDateTime } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { STATUS_GROUP_LABEL } from "@/modules/ecommerce/nav";
import { SyncButton } from "@/modules/ecommerce/ui/controls";

export const metadata: Metadata = { title: "Pedidos online" };
type O = { id: string; external_id: string; status: string; status_group: string; ordered_at: string; customer_name: string | null; customer_city: string | null; customer_state: string | null;
  total: number; payment_method: string | null; tracking_code: string | null; stock_applied: boolean; ecommerce_order_items: { product_id: string | null; quantity: number }[] };

export default async function OrdersPage({ searchParams }: { searchParams: Promise<{ g?: string; q?: string }> }) {
  const sp = await searchParams;
  const s = await getSession();
  const supabase = await createClient();
  let q = supabase.from("ecommerce_orders").select("id, external_id, status, status_group, ordered_at, customer_name, customer_city, customer_state, total, payment_method, tracking_code, stock_applied, ecommerce_order_items(product_id, quantity)")
    .eq("org_id", s.org.id).order("ordered_at", { ascending: false }).limit(300);
  if (sp.g && STATUS_GROUP_LABEL[sp.g]) q = q.eq("status_group", sp.g);
  if (sp.q) q = q.or(`external_id.eq.${sp.q.replace(/[^\w-]/g, "")},customer_name.ilike.%${sp.q.replace(/[%,()]/g, "")}%`);
  const [{ data }, conn] = await Promise.all([q, supabase.from("ecommerce_connections").select("status, last_order_sync_at").eq("org_id", s.org.id).maybeSingle()]);
  const rows = (data ?? []) as unknown as O[];
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1 text-[12px]">{[["", "Todos"], ...Object.entries(STATUS_GROUP_LABEL)].map(([k, l]) => <Link key={k} href={k ? `?g=${k}` : "?"} className={`rounded-full border px-3 py-1 ${(sp.g ?? "") === k ? "border-primary bg-primary/10" : "border-border"}`}>{l}</Link>)}</div>
        <div className="flex gap-2"><form><input name="q" defaultValue={sp.q} placeholder="Nº ou cliente" aria-label="Buscar pedido" className="h-8 w-44 rounded-md border border-border bg-surface px-2 text-[13px]" /></form>
          {can(s.permissions, "ecommerce.integracoes", "edit") && <SyncButton kind="pedidos" label="Sincronizar pedidos" disabled={conn.data?.status !== "conectado"} />}</div>
      </div>
      {rows.length === 0 ? <EmptyState title="Nenhum pedido" description={conn.data?.status === "conectado" ? "Sincronize os pedidos ou aguarde as notificações da Tray." : "Os pedidos chegam da Tray depois que a loja for conectada (Integrações)."} /> : (
        <Card><CardContent className="overflow-x-auto p-0"><table className="w-full text-[13px]"><thead className="border-b border-border text-left text-[12px] text-muted"><tr>
          <th className="px-3 py-2">Pedido</th><th className="px-3 py-2">Data</th><th className="px-3 py-2">Cliente</th><th className="px-3 py-2">Pagamento</th><th className="px-3 py-2">Situação</th><th className="px-3 py-2">Estoque</th><th className="px-3 py-2 text-right">Total</th></tr></thead>
          <tbody className="divide-y divide-border">{rows.map((o) => { const unmapped = o.ecommerce_order_items.filter((i) => !i.product_id).length; return (
            <tr key={o.id} className="hover:bg-surface-2/50"><td className="px-3 py-2"><Link href={`/ecommerce/pedidos/${o.id}`} className="font-medium hover:underline">#{o.external_id}</Link></td>
              <td className="px-3 py-2 text-[12px]">{formatDateTime(o.ordered_at)}</td><td className="px-3 py-2">{o.customer_name ?? "—"}<span className="block text-[11px] text-muted">{[o.customer_city, o.customer_state].filter(Boolean).join("/")}</span></td>
              <td className="px-3 py-2 text-[12px]">{o.payment_method ?? "—"}</td>
              <td className="px-3 py-2"><Badge variant={o.status_group === "cancelado" ? "danger" : o.status_group === "aguardando" ? "warning" : o.status_group === "outro" ? "outline" : "success"}>{o.status}</Badge></td>
              <td className="px-3 py-2 text-[12px]">{o.stock_applied ? "baixado" : "—"}{unmapped ? <span className="block text-warning">{unmapped} item(ns) sem vínculo</span> : null}</td>
              <td className="px-3 py-2 text-right tabular">{formatBRL(o.total)}</td></tr>); })}</tbody></table></CardContent></Card>)}
      <p className="text-[11px] text-muted">A situação vem da Tray. O estoque da unidade configurada é baixado quando o pedido entra em um status pago/enviado e estornado se for cancelado depois. Itens sem vínculo (produto da Tray sem correspondência no estoque) não movimentam estoque: vincule em Produtos ou importe o catálogo.</p>
    </div>
  );
}
