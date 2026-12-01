import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { formatBRL, formatDate, formatDateTime, toNumber } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { STATUS_GROUP_LABEL } from "@/modules/ecommerce/nav";
import { EcomFormButton } from "@/modules/ecommerce/ui/form";
import { IdAction } from "@/modules/ecommerce/ui/controls";

export const metadata: Metadata = { title: "Pedido online" };

export default async function OrderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const s = await getSession();
  const supabase = await createClient();
  const { data: o } = await supabase.from("ecommerce_orders").select("*, ecommerce_order_items(id, name, sku, quantity, price, cost_price, product_id, external_variant_id, products(name))").eq("id", id).eq("org_id", s.org.id).maybeSingle();
  if (!o) notFound();
  type I = { id: string; name: string; sku: string | null; quantity: number; price: number; cost_price: number | null; product_id: string | null; external_variant_id: string | null; products: { name: string } | null };
  const items = (o.ecommerce_order_items ?? []) as I[];
  const cmv = items.reduce((a, i) => a + (i.cost_price ? i.quantity * toNumber(i.cost_price) : 0), 0);
  const missingCost = items.some((i) => i.cost_price === null);
  const profit = toNumber(o.total) - cmv - toNumber(o.shipping_cost) - toNumber(o.payment_fee);
  const P = s.permissions;
  return (
    <div className="grid max-w-4xl gap-3">
      <Link href="/ecommerce/pedidos" className="text-[12px] text-muted hover:underline">← Pedidos</Link>
      <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-lg font-semibold">Pedido #{o.external_id} <Badge variant={o.status_group === "cancelado" ? "danger" : "success"}>{o.status}</Badge></h2>
        <span className="text-[12px] text-muted">{formatDateTime(o.ordered_at)} · {STATUS_GROUP_LABEL[o.status_group]} · sincronizado {formatDateTime(o.synced_at)}</span></div>
      <div className="grid gap-3 md:grid-cols-3">
        <Card><CardHeader><CardTitle>Cliente</CardTitle></CardHeader><CardContent className="grid gap-0.5 pt-2 text-[13px]">
          <span>{o.customer_name ?? "—"}</span><span className="text-muted">{o.customer_email ?? ""}</span><span className="text-muted">{[o.customer_city, o.customer_state].filter(Boolean).join("/")}</span>
          <span className="mt-1 text-[11px] text-muted">CPF, telefone e endereço completo ficam só na Tray (minimização de dados).</span></CardContent></Card>
        <Card><CardHeader><CardTitle>Pagamento</CardTitle></CardHeader><CardContent className="grid gap-0.5 pt-2 text-[13px]">
          <span>{o.payment_method ?? "—"}{o.installments ? ` · ${o.installments}x` : ""}</span>{o.coupon_code && <span>Cupom {o.coupon_code}</span>}
          <span className="text-muted">Taxa estimada: {o.payment_fee !== null ? formatBRL(o.payment_fee) : "configure em Integrações"}</span></CardContent></Card>
        <Card><CardHeader><CardTitle>Envio</CardTitle>
          {can(P, "ecommerce", "edit") && <EcomFormButton action="shipping" title="Dados de envio" columns={1} row={o as unknown as Record<string, unknown> & { id: string }}
            fields={[{ name: "shipping_cost", label: "Custo real do frete (R$)", type: "money", hint: "O que a loja pagou à transportadora (base da rentabilidade)." }, { name: "tracking_code", label: "Código de rastreio" },
              { name: "tracking_url", label: "Link de rastreio" }, { name: "shipped_at", label: "Data de postagem", type: "date" }]} trigger={<Button size="sm" variant="ghost">Editar</Button>} />}</CardHeader>
          <CardContent className="grid gap-0.5 pt-2 text-[13px]"><span>{o.shipment_method ?? "—"}</span><span className="text-muted">Cobrado: {formatBRL(o.shipping_charged)} · Custo real: {o.shipping_cost !== null ? formatBRL(o.shipping_cost) : "não informado"}</span>
            <span>{o.tracking_code ? `Rastreio ${o.tracking_code}` : "Sem rastreio"}{o.shipped_at ? ` · postado ${formatDate(o.shipped_at)}` : ""}</span>
            {can(P, "ecommerce.integracoes", "edit") && (o.tracking_code || o.tracking_url) && <div className="mt-1"><IdAction action="pushTracking" id={o.id} label={o.tracking_pushed_at ? "Reenviar rastreio à Tray" : "Enviar rastreio à Tray"} /></div>}</CardContent></Card>
      </div>
      <Card><CardHeader><CardTitle>Itens</CardTitle></CardHeader><CardContent className="overflow-x-auto pt-0">
        <table className="w-full text-[13px]"><thead className="text-left text-[12px] text-muted"><tr><th className="py-1">Item</th><th>Qtd.</th><th>Preço</th><th>Custo</th><th>Produto no estoque</th></tr></thead>
          <tbody className="divide-y divide-border">{items.map((i) => <tr key={i.id}><td className="py-1.5">{i.name}<span className="block text-[11px] text-muted">{[i.sku, i.external_variant_id && `variação ${i.external_variant_id}`].filter(Boolean).join(" · ")}</span></td>
            <td className="tabular">{i.quantity}</td><td className="tabular">{formatBRL(i.price)}</td><td className="tabular">{i.cost_price !== null ? formatBRL(i.cost_price) : <span className="text-warning">sem custo</span>}</td>
            <td>{i.products?.name ?? <span className="text-warning">sem vínculo</span>}</td></tr>)}</tbody></table>
        <div className="mt-3 grid gap-0.5 text-right text-[13px]">
          <span>Subtotal {formatBRL(o.subtotal)} · Desconto −{formatBRL(o.discount)} · Frete {formatBRL(o.shipping_charged)}</span><span className="text-base font-semibold">Total {formatBRL(o.total)}</span>
          <span className="text-[12px] text-muted">Lucro bruto estimado: {formatBRL(profit)}{missingCost || o.shipping_cost === null || o.payment_fee === null ? " (parcial: faltam custos)" : ""}</span></div>
        <p className="mt-2 text-[11px] text-muted">Estoque: {o.stock_applied ? `baixado em ${formatDateTime(o.stock_applied_at)}` : "não baixado (pedido não pago, cancelado ou unidade de estoque não definida)"}.</p>
      </CardContent></Card>
    </div>
  );
}
