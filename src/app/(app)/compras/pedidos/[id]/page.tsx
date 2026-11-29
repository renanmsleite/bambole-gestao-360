import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getSession } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { can } from "@/lib/permissions";
import { formatBRL, formatDate, formatDateTime } from "@/lib/format";
import { PO_STATUS } from "@/lib/purchasing/types";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { SectionTitle } from "@/modules/central/kpi";
import { getPurchasingOptions } from "@/modules/compras/actions";
import { PoEditor, type PoDraft } from "@/modules/compras/ui/po-editor";
import { PoActions } from "@/modules/compras/ui/po-actions";
import { DeliveryButton } from "@/modules/compras/ui/delivery-dialog";
import { StatusBadge } from "@/modules/financeiro/ui/status";

export const metadata: Metadata = { title: "Pedido de compra" };
const one = <T,>(x: T | T[] | null | undefined) => (Array.isArray(x) ? x[0] : x) ?? null;

export default async function OrderPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ editar?: string }> }) {
  const { id } = await params;
  const { editar } = await searchParams;
  const s = await getSession();
  const supabase = await createClient();
  const { data: po } = await supabase.from("purchase_orders").select("*, suppliers(name, min_order), sales_reps(name), collections(name), units(name)").eq("id", id).maybeSingle();
  if (!po) notFound();
  const [{ data: items }, { data: deliveries }, entries] = await Promise.all([
    supabase.from("purchase_order_items").select("*, brands(name)").eq("po_id", id).order("description").order("size"),
    supabase.from("deliveries").select("id, delivery_date, invoice_number, invoice_amount, received_value, status, notes, created_at").eq("po_id", id).order("delivery_date"),
    can(s.permissions, "financeiro") ? supabase.from("v_financial_entries").select("id, description, due_date, amount, open_amount, display_status").eq("purchase_order_id", id).order("installment_number") : Promise.resolve({ data: null }),
  ]);
  const editable = ["rascunho", "aguardando_aprovacao"].includes(po.status);
  const canEdit = can(s.permissions, "compras", "edit");
  const sup = one(po.suppliers as { name: string; min_order: number | null });
  const list = items ?? [];
  const pieces = list.reduce((a, i) => a + i.quantity, 0);
  const received = list.reduce((a, i) => a + i.received_qty, 0);
  const retail = list.reduce((a, i) => a + i.quantity * Number(i.retail_price ?? 0), 0);

  if (editable && canEdit && editar === "1") {
    const options = await getPurchasingOptions();
    const draft: PoDraft = { id: po.id, supplier_id: po.supplier_id, rep_id: po.rep_id ?? "", collection_id: po.collection_id ?? "", unit_id: po.unit_id ?? "",
      order_date: po.order_date, expected_delivery_date: po.expected_delivery_date ?? "", discount_amount: String(po.discount_amount).replace(".", ","),
      freight: String(po.freight).replace(".", ","), payment_days: (po.payment_days ?? []).join(", "), payment_base: po.payment_base, payment_method: po.payment_method ?? "boleto",
      notes: po.notes ?? "", items: list.map((i, k) => ({ key: k + 1, brand_id: i.brand_id ?? "", sku: i.sku ?? "", description: i.description, color: i.color ?? "", size: i.size ?? "",
        quantity: String(i.quantity), unit_cost: String(i.unit_cost).replace(".", ","), discount_pct: String(i.discount_pct).replace(".", ","), retail_price: i.retail_price === null ? "" : String(i.retail_price).replace(".", ",") })) };
    return (
      <div>
        <Link href={`/compras/pedidos/${id}`} className="text-[13px] text-muted hover:underline">‹ Voltar ao pedido</Link>
        <h2 className="mb-4 mt-1 text-lg font-semibold">Editar pedido {po.code}</h2>
        <PoEditor options={options} initial={draft} />
      </div>
    );
  }

  return (
    <div>
      <Link href="/compras/pedidos" className="text-[13px] text-muted hover:underline">‹ Pedidos</Link>
      <div className="mb-4 mt-1 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="text-lg font-semibold">Pedido {po.code} <Badge variant={PO_STATUS[po.status]?.v}>{PO_STATUS[po.status]?.label}</Badge></h2>
          <p className="text-[13px] text-muted">
            <Link href={`/compras/fornecedores/${po.supplier_id}`} className="underline">{sup?.name}</Link>
            {one(po.sales_reps as { name: string } | null)?.name ? ` · rep. ${one(po.sales_reps as { name: string })!.name}` : ""}
            {one(po.collections as { name: string } | null)?.name ? ` · ${one(po.collections as { name: string })!.name}` : ""}
            {` · pedido em ${formatDate(po.order_date)} · entrega prevista ${formatDate(po.expected_delivery_date)}`}
          </p>
          {po.approved_at && <p className="text-[12px] text-subtle">Aprovado em {formatDateTime(po.approved_at)}</p>}
          {po.cancelled_reason && <p className="text-[12px] text-danger">Cancelado: {po.cancelled_reason}</p>}
        </div>
        <div className="flex flex-wrap gap-2">
          {editable && canEdit && <Link href={`/compras/pedidos/${id}?editar=1`} className="inline-flex h-8 items-center rounded-md border border-border-strong px-3 text-[13px] hover:bg-surface-2">Editar</Link>}
          {["aprovado", "parcialmente_recebido"].includes(po.status) && can(s.permissions, "compras", "create") && (
            <DeliveryButton poId={id} code={po.code} items={list.map((i) => ({ id: i.id, description: i.description, size: i.size, color: i.color, quantity: i.quantity, received_qty: i.received_qty, net_unit_cost: Number(i.net_unit_cost), linked: Boolean(i.product_id) }))} />
          )}
          <PoActions id={id} code={po.code} status={po.status} total={Number(po.total)} parcels={Math.max((po.payment_days ?? []).length, 1)}
            canEdit={canEdit} canApprove={can(s.permissions, "compras.aprovacao", "edit")} />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        {[["Peças", `${pieces}`, received ? `${received} recebidas` : undefined], ["Subtotal", formatBRL(po.subtotal)], ["Desconto + frete", `−${formatBRL(po.discount_amount)} / +${formatBRL(po.freight)}`],
          ["Total", formatBRL(po.total)], ["Markup potencial", retail > 0 ? `${(retail / Number(po.subtotal)).toFixed(2).replace(".", ",")}x` : "—", retail > 0 ? `venda ${formatBRL(retail)}` : "informe preços de venda"]].map(([l, v, h]) => (
          <div key={l} className="rounded-lg border border-border bg-surface p-4"><p className="text-[12px] text-muted">{l}</p><p className="mt-1 text-lg font-semibold tabular">{v}</p>{h && <p className="text-[12px] text-subtle">{h}</p>}</div>
        ))}
      </div>

      <SectionTitle>Itens</SectionTitle>
      <div className="overflow-x-auto rounded-lg border border-border">
        <table className="w-full text-sm">
          <thead className="bg-surface-2/60 text-left text-[12px] text-muted"><tr><th className="px-3 py-2.5 font-medium">Marca</th><th className="px-3 py-2.5 font-medium">Descrição</th><th className="px-3 py-2.5 font-medium">Ref.</th><th className="px-3 py-2.5 font-medium">Cor</th><th className="px-3 py-2.5 font-medium">Tam.</th><th className="px-3 py-2.5 text-right font-medium">Qtd.</th><th className="px-3 py-2.5 text-right font-medium">Recebido</th><th className="px-3 py-2.5 text-right font-medium">Custo un.</th><th className="px-3 py-2.5 text-right font-medium">Desc.</th><th className="px-3 py-2.5 text-right font-medium">Preço venda</th><th className="px-3 py-2.5 text-right font-medium">Total</th></tr></thead>
          <tbody className="divide-y divide-border bg-surface">
            {list.map((i) => (
              <tr key={i.id}><td className="px-3 py-2">{one(i.brands as { name: string } | null)?.name ?? "—"}</td><td className="px-3 py-2">{i.description}</td><td className="px-3 py-2 text-muted">{i.sku ?? "—"}</td><td className="px-3 py-2">{i.color ?? "—"}</td><td className="px-3 py-2">{i.size ?? "—"}</td>
                <td className="px-3 py-2 text-right tabular">{i.quantity}</td><td className={`px-3 py-2 text-right tabular ${i.received_qty < i.quantity && po.status !== "rascunho" ? "text-warning" : ""}`}>{i.received_qty}</td>
                <td className="px-3 py-2 text-right tabular">{formatBRL(i.unit_cost)}</td><td className="px-3 py-2 text-right tabular">{Number(i.discount_pct) ? `${String(i.discount_pct).replace(".", ",")}%` : "—"}</td>
                <td className="px-3 py-2 text-right tabular">{i.retail_price ? formatBRL(i.retail_price) : "—"}</td><td className="px-3 py-2 text-right font-medium tabular">{formatBRL(i.total)}</td></tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="mt-6 grid gap-3 lg:grid-cols-2">
        <Card>
          <CardHeader><div><CardTitle>Compromissos financeiros</CardTitle><CardDescription>Prazos {(po.payment_days ?? []).join("/") || "à vista"} dias a partir {po.payment_base === "entrega" ? "da entrega" : "do pedido"}</CardDescription></div></CardHeader>
          <CardContent className="pt-2">
            {entries.data === null ? <p className="text-[13px] text-muted">Sem permissão para ver o financeiro.</p>
              : (entries.data ?? []).length === 0 ? <p className="text-[13px] text-muted">{editable ? "As contas a pagar serão geradas na aprovação." : "Nenhum lançamento."}</p>
              : <ul className="divide-y divide-border">{(entries.data ?? []).map((e) => <li key={e.id} className="flex items-center gap-2 py-2 text-[13px]"><span className="tabular text-muted">{formatDate(e.due_date)}</span><span className="flex-1 truncate">{e.description}</span><StatusBadge status={e.display_status} /><span className="tabular">{formatBRL(e.amount)}</span></li>)}</ul>}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Entregas</CardTitle></CardHeader>
          <CardContent className="pt-2">
            {(deliveries ?? []).length === 0 ? <p className="text-[13px] text-muted">Nenhuma entrega registrada.</p> : (
              <ul className="divide-y divide-border">{(deliveries ?? []).map((d) => (
                <li key={d.id} className="py-2 text-[13px]"><div className="flex justify-between"><span>{formatDate(d.delivery_date)}{d.invoice_number ? ` · NF ${d.invoice_number}` : ""}</span>
                  <Badge variant={d.status === "com_divergencia" ? "danger" : "success"}>{d.status === "com_divergencia" ? "Divergência com a NF" : "Conferida"}</Badge></div>
                  <p className="text-subtle">Recebido {formatBRL(d.received_value)}{d.invoice_amount !== null ? ` · NF ${formatBRL(d.invoice_amount)}` : ""}{d.notes ? ` · ${d.notes}` : ""}</p></li>
              ))}</ul>
            )}
          </CardContent>
        </Card>
      </div>
      {po.notes && <Card className="mt-3"><CardHeader><CardTitle>Observações</CardTitle></CardHeader><CardContent className="whitespace-pre-wrap text-sm">{po.notes}</CardContent></Card>}
    </div>
  );
}
