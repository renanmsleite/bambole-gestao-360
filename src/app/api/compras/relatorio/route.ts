import { NextResponse, type NextRequest } from "next/server";
import { getSession } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { can } from "@/lib/permissions";
import { todayISO } from "@/lib/format";
import { PO_STATUS, type SupplierMetricsResult } from "@/lib/purchasing/types";
import { brDate as br, sheetResponse, type Cell, type Sheet } from "@/lib/sheet-response";

export const runtime = "nodejs";
const one = <T,>(x: T | T[] | null | undefined) => (Array.isArray(x) ? x[0] : x) ?? null;
const n = (x: unknown) => (x === null || x === undefined ? null : Number(x));
const isoOr = (v: string | null, d: string) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : d);

async function build(tipo: string, sp: URLSearchParams, orgId: string, canFin: boolean): Promise<Sheet | null> {
  const supabase = await createClient();
  const today = todayISO();
  const de = isoOr(sp.get("de"), `${today.slice(0, 4)}-01-01`), ate = isoOr(sp.get("ate"), today);
  if (tipo === "pedidos") {
    const { data } = await supabase.from("purchase_orders").select("code, order_date, status, expected_delivery_date, subtotal, discount_amount, freight, total, payment_days, payment_base, approved_at, suppliers(name), collections(name)")
      .eq("org_id", orgId).gte("order_date", de).lte("order_date", ate).order("order_date").limit(20000);
    return { name: "Pedidos de compra", headers: ["Pedido", "Data", "Fornecedor", "Coleção", "Status", "Entrega prevista", "Subtotal", "Desconto", "Frete", "Total", "Prazos (dias)", "Base do prazo", "Aprovado em"],
      rows: (data ?? []).map((p) => [p.code, br(p.order_date), one(p.suppliers as unknown as { name: string })?.name ?? "", one(p.collections as unknown as { name: string })?.name ?? "", PO_STATUS[p.status]?.label ?? p.status,
        br(p.expected_delivery_date), n(p.subtotal), n(p.discount_amount), n(p.freight), n(p.total), (p.payment_days ?? []).join("/"), p.payment_base === "entrega" ? "Entrega" : "Pedido", p.approved_at ? br(p.approved_at.slice(0, 10)) : ""]),
      money: [6, 7, 8, 9] };
  }
  if (tipo === "itens") {
    const { data } = await supabase.from("purchase_order_items").select("description, sku, size, color, quantity, received_qty, unit_cost, discount_pct, net_unit_cost, total, retail_price, brands(name), purchase_orders!inner(code, order_date, status, suppliers(name))")
      .eq("org_id", orgId).gte("purchase_orders.order_date", de).lte("purchase_orders.order_date", ate).neq("purchase_orders.status", "cancelado").limit(50000);
    return { name: "Itens por tamanho", headers: ["Pedido", "Data", "Fornecedor", "Marca", "Produto", "SKU", "Tamanho", "Cor", "Qtd", "Recebida", "Custo unit.", "Desc. %", "Custo líquido", "Total", "Preço de venda", "Markup"],
      rows: (data ?? []).map((i) => { const po = one(i.purchase_orders as unknown as { code: string; order_date: string; suppliers: unknown }); const net = Number(i.net_unit_cost);
        return [po?.code ?? "", br(po?.order_date ?? null), one(po?.suppliers as { name: string } | null)?.name ?? "", one(i.brands as unknown as { name: string })?.name ?? "", i.description, i.sku, i.size, i.color,
          i.quantity, i.received_qty, n(i.unit_cost), n(i.discount_pct), net, n(i.total), n(i.retail_price), i.retail_price && net > 0 ? Math.round((Number(i.retail_price) / net) * 100) / 100 : null] as Cell[]; }),
      money: [10, 12, 13, 14] };
  }
  if (tipo === "fornecedores") {
    const { data } = await supabase.rpc("get_supplier_metrics", { p_org: orgId, p_from: de, p_to: ate, p_supplier: null });
    const m = data as SupplierMetricsResult | null;
    return { name: "Indicadores por fornecedor", headers: ["Fornecedor", "Total comprado", "Pedidos pendentes", "Total vendido", "Margem de contribuição", "MC %", "Participação no faturamento %", "Estoque a custo", "Capital investido",
      "Giro (x/ano)", "Cobertura (dias)", "Rentabilidade %", "Prazo médio pgto (dias)", "Em aberto", "Vencido", "Indicadores indisponíveis"],
      rows: (m?.suppliers ?? []).map((s) => [s.name, n(s.total_comprado), n(s.pedidos_pendentes), n(s.total_vendido), n(s.margem_contribuicao), n(s.margem_contribuicao_pct), n(s.participacao_faturamento), n(s.estoque_custo),
        n(s.capital_investido), n(s.giro_estoque), n(s.cobertura_dias), n(s.rentabilidade_pct), n(s.prazo_medio_pagamento), n(s.valor_em_aberto), n(s.valor_vencido), Object.values(s.indisponivel ?? {}).join(" | ")]),
      money: [1, 2, 3, 4, 7, 8, 13, 14], pct: [5, 6, 11] };
  }
  if (tipo === "obrigacoes") {
    if (!canFin) return null;
    const { data } = await supabase.from("v_financial_entries").select("due_date, supplier_name, description, purchase_order_code, installment_number, installment_total, amount, open_amount, display_status")
      .eq("org_id", orgId).eq("kind", "pagar").not("supplier_id", "is", null).in("status", ["pendente", "parcial"]).order("due_date").limit(20000);
    return { name: "Obrigações com fornecedores", headers: ["Vencimento", "Fornecedor", "Descrição", "Pedido", "Parcela", "Valor", "Em aberto", "Status"],
      rows: (data ?? []).map((r) => [br(r.due_date), r.supplier_name, r.description, r.purchase_order_code, r.installment_total ? `${r.installment_number}/${r.installment_total}` : "", n(r.amount), n(r.open_amount), r.display_status]), money: [5, 6] };
  }
  if (tipo === "entregas") {
    const { data } = await supabase.from("deliveries").select("delivery_date, invoice_number, invoice_amount, received_value, status, purchase_orders(code, expected_delivery_date, suppliers(name))")
      .eq("org_id", orgId).gte("delivery_date", de).lte("delivery_date", ate).order("delivery_date").limit(20000);
    return { name: "Entregas", headers: ["Data", "Pedido", "Fornecedor", "Previsão", "Atraso (dias)", "NF", "Valor NF", "Valor recebido", "Conferência"],
      rows: (data ?? []).map((d) => { const po = one(d.purchase_orders as unknown as { code: string; expected_delivery_date: string | null; suppliers: unknown });
        const late = po?.expected_delivery_date ? Math.round((Date.parse(d.delivery_date) - Date.parse(po.expected_delivery_date)) / 864e5) : null;
        return [br(d.delivery_date), po?.code ?? "", one(po?.suppliers as { name: string } | null)?.name ?? "", br(po?.expected_delivery_date ?? null), late, d.invoice_number, n(d.invoice_amount), n(d.received_value), d.status === "com_divergencia" ? "Divergência" : "Conferida"] as Cell[]; }),
      money: [6, 7] };
  }
  return null;
}

export async function GET(req: NextRequest) {
  const s = await getSession();
  const sp = req.nextUrl.searchParams;
  if (!can(s.permissions, "compras", "export")) return NextResponse.json({ error: "Sem permissão para exportar." }, { status: 403 });
  const sheet = await build(sp.get("tipo") ?? "", sp, s.org.id, can(s.permissions, "financeiro"));
  if (!sheet) return NextResponse.json({ error: "Relatório inválido ou sem permissão." }, { status: 400 });
  return sheetResponse(sheet, sp.get("formato") === "csv" ? "csv" : "xlsx", s.org.name);
}
