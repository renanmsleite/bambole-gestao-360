import type { Metadata } from "next";
import Link from "next/link";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { formatBRL, formatDate, formatDateTime } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EcomFormButton, type EcomField } from "@/modules/ecommerce/ui/form";
import { IdAction } from "@/modules/ecommerce/ui/controls";

export const metadata: Metadata = { title: "Envios" };
type O = { id: string; external_id: string; customer_name: string | null; customer_city: string | null; customer_state: string | null; ordered_at: string; shipment_method: string | null; shipping_charged: number;
  shipping_cost: number | null; tracking_code: string | null; tracking_url: string | null; shipped_at: string | null; tracking_pushed_at: string | null; status: string };
const FIELDS: EcomField[] = [{ name: "shipping_cost", label: "Custo real do frete (R$)", type: "money" }, { name: "tracking_code", label: "Código de rastreio" }, { name: "tracking_url", label: "Link de rastreio" }, { name: "shipped_at", label: "Data de postagem", type: "date" }];

export default async function ShippingPage() {
  const s = await getSession();
  const supabase = await createClient();
  const sel = "id, external_id, customer_name, customer_city, customer_state, ordered_at, shipment_method, shipping_charged, shipping_cost, tracking_code, tracking_url, shipped_at, tracking_pushed_at, status";
  const [toShip, shipped] = await Promise.all([
    supabase.from("ecommerce_orders").select(sel).eq("org_id", s.org.id).eq("status_group", "pago").order("ordered_at").limit(200),
    supabase.from("ecommerce_orders").select(sel).eq("org_id", s.org.id).eq("status_group", "enviado").order("ordered_at", { ascending: false }).limit(100)]);
  const P = s.permissions, edit = can(P, "ecommerce", "edit"), integ = can(P, "ecommerce.integracoes", "edit");
  const sent = (shipped.data ?? []) as O[];
  const withCost = sent.filter((o) => o.shipping_cost !== null);
  const diff = withCost.reduce((a, o) => a + Number(o.shipping_charged) - Number(o.shipping_cost), 0);
  const table = (rows: O[]) => (
    <table className="w-full text-[13px]"><thead className="text-left text-[12px] text-muted"><tr><th className="py-1">Pedido</th><th>Destino</th><th>Modalidade</th><th className="text-right">Cobrado</th><th className="text-right">Custo real</th><th>Rastreio</th><th /></tr></thead>
      <tbody className="divide-y divide-border">{rows.map((o) => <tr key={o.id}><td className="py-1.5"><Link href={`/ecommerce/pedidos/${o.id}`} className="hover:underline">#{o.external_id}</Link><span className="block text-[11px] text-muted">{formatDateTime(o.ordered_at)}</span></td>
        <td>{o.customer_name ?? "—"}<span className="block text-[11px] text-muted">{[o.customer_city, o.customer_state].filter(Boolean).join("/")}</span></td><td className="text-[12px]">{o.shipment_method ?? "—"}</td>
        <td className="text-right tabular">{formatBRL(o.shipping_charged)}</td><td className={`text-right tabular ${o.shipping_cost === null ? "text-warning" : ""}`}>{o.shipping_cost !== null ? formatBRL(o.shipping_cost) : "—"}</td>
        <td className="text-[12px]">{o.tracking_code ?? "—"}{o.shipped_at && <span className="block text-muted">postado {formatDate(o.shipped_at)}</span>}{o.tracking_pushed_at && <span className="block text-success">enviado à Tray</span>}</td>
        <td className="text-right">{edit && <EcomFormButton action="shipping" title={`Envio do pedido #${o.external_id}`} columns={1} fields={FIELDS} row={o as unknown as Record<string, unknown> & { id: string }} trigger={<Button size="sm" variant="ghost">Editar</Button>} />}
          {integ && o.tracking_code && !o.tracking_pushed_at && <IdAction action="pushTracking" id={o.id} label="Enviar rastreio" variant="ghost" />}</td></tr>)}</tbody></table>);
  return (
    <div className="grid gap-3">
      <Card><CardHeader><CardTitle>Pagos, aguardando envio ({(toShip.data ?? []).length})</CardTitle></CardHeader>
        <CardContent className="overflow-x-auto pt-0">{(toShip.data ?? []).length === 0 ? <p className="text-[13px] text-muted">Nada para enviar.</p> : table(toShip.data as O[])}</CardContent></Card>
      <Card><CardHeader><CardTitle>Enviados recentes</CardTitle><span className="text-[12px] text-muted">{withCost.length ? `Frete cobrado − custo real em ${withCost.length} pedido(s): ${formatBRL(diff)}` : "Informe o custo real para comparar com o frete cobrado"}</span></CardHeader>
        <CardContent className="overflow-x-auto pt-0">{sent.length === 0 ? <p className="text-[13px] text-muted">Nenhum pedido enviado.</p> : table(sent)}</CardContent></Card>
      <p className="text-[11px] text-muted">A etiqueta e a cotação continuam no Tray Envios ou na transportadora. Aqui fica o controle: custo real (para a rentabilidade) e rastreio, que pode ser enviado à Tray para aparecer no pedido do cliente.</p>
    </div>
  );
}
