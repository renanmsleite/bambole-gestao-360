import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { PAYMENT_METHODS } from "@/lib/schemas";
import { formatBRL, formatDate, formatDateTime } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { SectionTitle } from "@/modules/central/kpi";
import { StatusBadge } from "@/modules/financeiro/ui/status";
import { CancelSaleButton, ReturnButton, UseCreditLink } from "@/modules/comercial/ui/sale-actions";

export const metadata: Metadata = { title: "Venda" };
const PM = Object.fromEntries(PAYMENT_METHODS) as Record<string, string>;
const one = <T,>(x: T | T[] | null | undefined) => (Array.isArray(x) ? x[0] : x) ?? null;

export default async function SaleDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const s = await getSession();
  const supabase = await createClient();
  const { data: sale } = await supabase.from("sales").select(`*, sales_channels(name), sellers(name), customers(name, phone), campaigns(name), units(name)`)
    .eq("id", id).eq("org_id", s.org.id).maybeSingle();
  if (!sale) notFound();
  const canFin = can(s.permissions, "financeiro");
  const [items, returns, retItems, entries, credits] = await Promise.all([
    supabase.from("sale_items").select("id, description, size, color, sku, category, quantity, returned_qty, unit_price, list_price, unit_cost, product_id, brands(name)").eq("sale_id", id).order("id"),
    supabase.from("sale_returns").select("id, kind, return_date, reason, value, refund_amount, refund_method, credit_amount, notes, created_at").eq("sale_id", id).order("created_at"),
    supabase.from("sale_return_items").select("return_id, sale_item_id, quantity, value, restock").eq("org_id", s.org.id),
    canFin ? supabase.from("v_financial_entries").select("id, kind, description, due_date, amount, fee_amount, open_amount, display_status, sale_id, sale_return_id")
      .eq("org_id", s.org.id).eq("sale_id", id).order("due_date") : Promise.resolve({ data: [] }),
    supabase.rpc("open_store_credits", { p_org: s.org.id }),
  ]);
  const retIds = new Set((returns.data ?? []).map((r) => r.id));
  const refundEntries = canFin && retIds.size ? (await supabase.from("v_financial_entries").select("id, kind, description, due_date, amount, fee_amount, open_amount, display_status, sale_id, sale_return_id")
    .eq("org_id", s.org.id).in("sale_return_id", [...retIds])).data ?? [] : [];
  const allEntries = [...(entries.data ?? []), ...refundEntries] as { id: string; kind: string; description: string; due_date: string; amount: number; fee_amount: number; open_amount: number; display_status: string }[];
  const tz = "America/Sao_Paulo";
  const saleDate = new Date(sale.sold_at).toLocaleDateString("sv-SE", { timeZone: tz });
  const { data: cbRows } = await supabase.from("loyalty_ledger").select("amount").eq("sale_id", id).eq("kind", "cashback_credito");
  const cbEarned = (cbRows ?? []).reduce((a, r) => a + Number(r.amount), 0);
  const factor = Number(sale.subtotal) > 0 ? (Number(sale.subtotal) - Number(sale.discount)) / Number(sale.subtotal) : 0;
  const paid = allEntries.filter((e) => e.kind === "receber").reduce((a, e) => a + (Number(e.amount) - Number(e.open_amount)), 0);
  const prof = !sale.salesperson_id && sale.seller_id
    ? (await supabase.from("profiles").select("full_name, email").eq("id", sale.seller_id).maybeSingle()).data : null;
  const cust = one(sale.customers as unknown as { name: string; phone: string | null } | null);
  const itemRows = (items.data ?? []).map((i) => ({ ...i, unit_price: Number(i.unit_price), list_price: i.list_price === null ? null : Number(i.list_price), unit_cost: i.unit_cost === null ? null : Number(i.unit_cost) }));
  const creditBalance = new Map(((credits.data ?? []) as { return_id: string; balance: number }[]).map((c) => [c.return_id, Number(c.balance)]));
  const canReturn = sale.status === "concluida" && can(s.permissions, "comercial.devolucoes", "create");
  const canCancel = sale.status === "concluida" && (returns.data ?? []).length === 0 && can(s.permissions, "comercial.devolucoes", "edit");
  return (
    <div>
      <Link href="/comercial/vendas" className="mb-3 inline-flex items-center gap-1 text-[13px] text-muted hover:text-foreground"><ArrowLeft className="size-3.5" />Vendas</Link>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Venda de {sale.time_known ? formatDateTime(sale.sold_at) : formatDate(saleDate)} <span className="text-[13px] font-normal text-subtle">#{sale.id.slice(0, 8)}</span></h2>
          <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted">
            {sale.status === "cancelada" ? <Badge variant="default">Cancelada</Badge> : <Badge variant="success">Concluída</Badge>}
            {sale.source !== "manual" && <Badge variant="outline">Importada do ERP{sale.external_id ? ` · ${sale.external_id}` : ""}</Badge>}
            {!sale.finance_generated && <Badge variant="outline">Sem lançamento no financeiro</Badge>}
          </p>
        </div>
        <div className="flex gap-2">
          {canReturn && <ReturnButton saleId={sale.id} factor={factor} stockApplied={sale.stock_applied} saleDate={saleDate}
            items={itemRows.map((i) => ({ id: i.id, description: i.description, size: i.size, quantity: i.quantity, returned_qty: i.returned_qty, unit_price: i.unit_price, has_product: Boolean(i.product_id) }))} />}
          {canCancel && <CancelSaleButton saleId={sale.id} paid={paid} />}
        </div>
      </div>
      {sale.status === "cancelada" && <p className="mt-3 rounded-md border border-border bg-surface-2 px-3 py-2 text-sm">Cancelada em {formatDateTime(sale.cancelled_at)}{sale.cancelled_reason ? `: ${sale.cancelled_reason}` : ""}</p>}

      <div className="mt-4 grid gap-3 lg:grid-cols-[1fr_340px]">
        <Card>
          <CardHeader><CardTitle>Itens</CardTitle></CardHeader>
          <CardContent className="overflow-x-auto pt-2">
            <table className="w-full text-sm">
              <thead className="text-left text-[12px] text-muted"><tr><th className="py-2 font-medium">Produto</th><th className="py-2 font-medium">Marca</th><th className="py-2 text-right font-medium">Qtd.</th>
                <th className="py-2 text-right font-medium">Preço</th><th className="py-2 text-right font-medium">Tabela</th><th className="py-2 text-right font-medium">Custo</th><th className="py-2 text-right font-medium">Total</th></tr></thead>
              <tbody className="divide-y divide-border">
                {itemRows.map((i) => (
                  <tr key={i.id}>
                    <td className="py-2">{i.description}<span className="block text-[11px] text-subtle">{[i.category, i.size && `tam. ${i.size}`, i.color, i.sku].filter(Boolean).join(" · ")}</span>
                      {i.returned_qty > 0 && <span className="text-[11px] text-warning">{i.returned_qty} devolvida(s)</span>}</td>
                    <td className="py-2">{one(i.brands as unknown as { name: string })?.name ?? "—"}</td>
                    <td className="py-2 text-right tabular">{i.quantity}</td>
                    <td className="py-2 text-right tabular">{formatBRL(i.unit_price)}</td>
                    <td className="py-2 text-right tabular text-muted">{i.list_price !== null ? formatBRL(i.list_price) : "—"}</td>
                    <td className="py-2 text-right tabular text-muted">{i.unit_cost !== null ? formatBRL(i.unit_cost) : "—"}</td>
                    <td className="py-2 text-right tabular">{formatBRL(i.quantity * i.unit_price)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="text-sm">
                <tr><td colSpan={6} className="pt-3 text-right text-muted">Subtotal</td><td className="pt-3 text-right tabular">{formatBRL(sale.subtotal)}</td></tr>
                {Number(sale.discount) - Number(sale.cashback_used ?? 0) > 0 && <tr><td colSpan={6} className="text-right text-muted">Desconto</td><td className="text-right tabular">{formatBRL(-(Number(sale.discount) - Number(sale.cashback_used ?? 0)))}</td></tr>}
                {Number(sale.cashback_used ?? 0) > 0 && <tr><td colSpan={6} className="text-right text-muted">Pago com cashback</td><td className="text-right tabular">{formatBRL(-Number(sale.cashback_used))}</td></tr>}
                {cbEarned > 0 && <tr><td colSpan={6} className="text-right text-muted">Cashback gerado para o cliente</td><td className="text-right tabular">{formatBRL(cbEarned)}</td></tr>}
                {Number(sale.credit_used) > 0 && <tr><td colSpan={6} className="text-right text-muted">Pago com vale-troca</td><td className="text-right tabular">{formatBRL(-Number(sale.credit_used))}</td></tr>}
                <tr><td colSpan={6} className="text-right font-semibold">Total</td><td className="text-right font-semibold tabular">{formatBRL(sale.total)}</td></tr>
              </tfoot>
            </table>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Dados da venda</CardTitle></CardHeader>
          <CardContent className="space-y-2 pt-2 text-sm">
            {[["Unidade", one(sale.units as unknown as { name: string })?.name],
              ["Canal", one(sale.sales_channels as unknown as { name: string })?.name],
              ["Vendedor(a)", one(sale.sellers as unknown as { name: string })?.name ?? prof?.full_name ?? prof?.email],
              ["Cliente", cust ? `${cust.name}${cust.phone ? ` · ${cust.phone}` : ""}` : null],
              ["Campanha", one(sale.campaigns as unknown as { name: string })?.name],
              ["Pagamento", `${PM[sale.payment_method] ?? sale.payment_method}${sale.installments > 1 ? ` em ${sale.installments}x` : ""}`],
              ["Observações", sale.notes]].map(([l, v]) => (
              <p key={l} className="flex justify-between gap-3"><span className="text-muted">{l}</span><span className="text-right">{v || "—"}</span></p>
            ))}
          </CardContent>
        </Card>
      </div>

      {(returns.data ?? []).length > 0 && (
        <>
          <SectionTitle>Devoluções e trocas</SectionTitle>
          <div className="space-y-2">
            {(returns.data ?? []).map((r) => (
              <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-surface p-3 text-sm">
                <div>
                  <p className="font-medium">{r.kind === "troca" ? "Troca" : "Devolução"} em {formatDate(r.return_date)} · {formatBRL(r.value)}</p>
                  <p className="text-[12px] text-muted">{r.reason ?? "Sem motivo"} · {(retItems.data ?? []).filter((x) => x.return_id === r.id).map((x) => `${x.quantity}× ${itemRows.find((i) => i.id === x.sale_item_id)?.description ?? "item"}${x.restock ? "" : " (não voltou ao estoque)"}`).join(", ")}</p>
                  <p className="text-[12px] text-muted">{Number(r.refund_amount) > 0 ? `Reembolso ${formatBRL(r.refund_amount)} (${PM[r.refund_method ?? ""] ?? r.refund_method})` : "Sem reembolso"}{Number(r.credit_amount) > 0 ? ` · vale ${formatBRL(r.credit_amount)}, saldo ${formatBRL(creditBalance.get(r.id) ?? 0)}` : ""}</p>
                </div>
                {can(s.permissions, "comercial", "create") && <UseCreditLink returnId={r.id} balance={creditBalance.get(r.id) ?? 0} />}
              </div>
            ))}
          </div>
        </>
      )}

      {canFin && (
        <>
          <SectionTitle>Financeiro</SectionTitle>
          {allEntries.length === 0 ? <p className="text-[13px] text-muted">{sale.finance_generated ? "Venda sem valor a receber (total zero ou paga com vale)." : "Venda importada sem gerar lançamentos no financeiro."}</p> : (
            <div className="overflow-x-auto rounded-lg border border-border">
              <table className="w-full text-sm">
                <thead className="bg-surface-2/60 text-left text-[12px] text-muted"><tr><th className="px-3 py-2 font-medium">Vencimento</th><th className="px-3 py-2 font-medium">Lançamento</th><th className="px-3 py-2 text-right font-medium">Valor</th><th className="px-3 py-2 text-right font-medium">Taxa</th><th className="px-3 py-2 font-medium">Status</th></tr></thead>
                <tbody className="divide-y divide-border bg-surface">
                  {allEntries.map((e) => (
                    <tr key={e.id}><td className="px-3 py-2 tabular">{formatDate(e.due_date)}</td><td className="px-3 py-2">{e.kind === "pagar" ? "↑ " : "↓ "}{e.description}</td>
                      <td className="px-3 py-2 text-right tabular">{formatBRL(e.amount)}</td><td className="px-3 py-2 text-right tabular text-muted">{Number(e.fee_amount) ? formatBRL(e.fee_amount) : "—"}</td>
                      <td className="px-3 py-2"><StatusBadge status={e.display_status} /></td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  );
}
