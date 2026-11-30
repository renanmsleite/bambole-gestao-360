import { NextResponse, type NextRequest } from "next/server";
import { getSession } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { can } from "@/lib/permissions";
import { todayISO } from "@/lib/format";
import { localToISO, PAYMENT_METHODS } from "@/lib/schemas";
import { CHANNEL_KIND, DOW_LONG, type ChannelKind, type CommercialIntelligence, type SalesWindow } from "@/lib/commercial/types";
import { brDate as br, sheetsResponse, type Cell, type Sheet } from "@/lib/sheet-response";

export const runtime = "nodejs";
const PM = Object.fromEntries(PAYMENT_METHODS) as Record<string, string>;
const one = <T,>(x: T | T[] | null | undefined) => (Array.isArray(x) ? x[0] : x) ?? null;
const n = (x: unknown) => (x === null || x === undefined ? null : Number(x));
const isoOr = (v: string | null, d: string) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : d);
const addDay = (iso: string) => new Date(Date.parse(iso + "T12:00:00Z") + 864e5).toISOString().slice(0, 10);
const GRAIN: Record<string, string> = { dia: "diário", semana: "semanal", mes: "mensal" };

function windowRow(label: string, w: SalesWindow): Cell[] {
  return [label, n(w.bruto), n(w.devolucoes), n(w.faturamento), w.vendas, n(w.ticket_medio), w.pecas, n(w.pecas_por_atendimento), n(w.desconto_medio_pct),
    n(w.margem_contribuicao), n(w.margem_contribuicao_pct), w.atendimentos, n(w.taxa_conversao)];
}
const WINDOW_HEAD = ["Período", "Vendas brutas", "Devoluções", "Faturamento líquido", "Nº de vendas", "Ticket médio", "Peças", "Peças/atendimento", "Desconto médio %",
  "Margem de contribuição", "MC %", "Atendimentos", "Conversão %"];

async function build(tipo: string, sp: URLSearchParams, orgId: string, unitId: string | null): Promise<Sheet[] | null> {
  const supabase = await createClient();
  const today = todayISO();
  const de = isoOr(sp.get("de"), today.slice(0, 8) + "01"), ate = isoOr(sp.get("ate"), today);
  if (tipo === "periodo") {
    const grain = ["dia", "semana", "mes"].includes(sp.get("escala") ?? "") ? sp.get("escala")! : "dia";
    const [rep, intel, ov] = await Promise.all([
      supabase.rpc("get_commercial_report", { p_org: orgId, p_unit: unitId, p_from: de, p_to: ate, p_grain: grain }),
      supabase.rpc("get_commercial_intelligence", { p_org: orgId, p_unit: unitId, p_from: de, p_to: ate }),
      supabase.rpc("get_commercial_overview", { p_org: orgId, p_unit: unitId, p_from: de, p_to: ate }),
    ]);
    if (rep.error || intel.error || ov.error) return null;
    const rows = (rep.data as (SalesWindow & { inicio: string })[]);
    const i = intel.data as CommercialIntelligence;
    const o = ov.data as { periodo: SalesWindow; canais: { kind: ChannelKind; faturamento: number; vendas: number; ticket_medio: number | null }[] };
    const label = (r: SalesWindow & { inicio: string }) => grain === "dia" ? br(r.inicio) : grain === "semana" ? `${br(r.from)} a ${br(r.to)}` : r.inicio.slice(5, 7) + "/" + r.inicio.slice(0, 4);
    return [
      { name: `Resumo ${GRAIN[grain]}`, headers: WINDOW_HEAD, rows: [...rows.map((r) => windowRow(label(r), r)), [], windowRow(`Total ${br(de)} a ${br(ate)}`, o.periodo)],
        money: [1, 2, 3, 5, 9], pct: [8, 10, 12] },
      { name: "Por canal", headers: ["Grupo", "Faturamento líquido", "Vendas", "Ticket médio"], rows: o.canais.map((c) => [CHANNEL_KIND[c.kind], n(c.faturamento), c.vendas, n(c.ticket_medio)]), money: [1, 3] },
      { name: "Por vendedor", headers: ["Vendedor", "Faturamento", "Vendas", "Ticket", "Peças", "Peças/atendimento", "Desconto %", "Devoluções"],
        rows: i.vendedores.map((v) => [v.nome, n(v.faturamento), v.vendas, n(v.ticket), v.pecas, n(v.pa), n(v.desconto_pct), n(v.devolucoes)]), money: [1, 3, 7], pct: [6] },
      { name: "Por marca", headers: ["Marca", "Faturamento", "Peças", "Custo (CMV)", "Margem bruta", "Margem %", "Custo informado %"],
        rows: i.marcas.map((b) => [b.nome, n(b.faturamento), b.pecas, n(b.cmv), n(b.margem_bruta), n(b.margem_bruta_pct), n(b.cobertura_custo)]), money: [1, 3, 4], pct: [5, 6] },
      { name: "Por categoria", headers: ["Categoria", "Peças", "Faturamento", "Preço médio"], rows: i.categorias.map((c) => [c.nome, c.pecas, n(c.faturamento), n(c.preco_medio)]), money: [2, 3] },
      { name: "Dias da semana", headers: ["Dia", "Dias abertos", "Faturamento", "Vendas", "Média por dia"],
        rows: i.dias_semana.map((d) => [DOW_LONG[d.dow]!, d.dias_abertos, n(d.faturamento), d.vendas, n(d.media_dia)]), money: [2, 4] },
    ];
  }
  const from = localToISO(de, "00:00"), to = localToISO(addDay(ate), "00:00");
  if (tipo === "vendas") {
    let q = supabase.from("sales").select("id, sold_at, time_known, status, subtotal, discount, total, credit_used, payment_method, installments, source, external_id, cancelled_reason, sales_channels(name, kind), sellers(name), customers(name), campaigns(name), units(name), sale_items(quantity)")
      .eq("org_id", orgId).gte("sold_at", from).lt("sold_at", to).order("sold_at").limit(50000);
    if (unitId) q = q.eq("unit_id", unitId);
    const { data } = await q;
    return [{ name: "Vendas", headers: ["Data", "Hora", "Venda", "Unidade", "Canal", "Grupo", "Vendedor", "Cliente", "Campanha", "Pagamento", "Parcelas", "Peças", "Subtotal", "Desconto", "Total", "Pago com vale", "Situação", "Origem", "Documento ERP"],
      rows: (data ?? []).map((r) => { const ch = one(r.sales_channels as unknown as { name: string; kind: ChannelKind });
        const local = new Date(r.sold_at).toLocaleString("sv-SE", { timeZone: "America/Sao_Paulo" });
        return [br(local.slice(0, 10)), r.time_known ? local.slice(11, 16) : "", r.id.slice(0, 8), one(r.units as unknown as { name: string })?.name ?? "", ch?.name ?? "", ch ? CHANNEL_KIND[ch.kind] : "",
          one(r.sellers as unknown as { name: string })?.name ?? "", one(r.customers as unknown as { name: string })?.name ?? "", one(r.campaigns as unknown as { name: string })?.name ?? "",
          PM[r.payment_method] ?? r.payment_method, r.installments, ((r.sale_items ?? []) as { quantity: number }[]).reduce((a, x) => a + x.quantity, 0),
          n(r.subtotal), n(r.discount), n(r.total), n(r.credit_used), r.status === "cancelada" ? `Cancelada: ${r.cancelled_reason ?? ""}` : "Concluída", r.source === "manual" ? "Manual" : "ERP", r.external_id ?? ""] as Cell[]; }),
      money: [12, 13, 14, 15] }];
  }
  if (tipo === "itens") {
    let q = supabase.from("sale_items").select("description, sku, category, size, color, quantity, returned_qty, unit_price, list_price, unit_cost, total, brands(name), sales!inner(id, sold_at, status, unit_id, subtotal, total)")
      .eq("org_id", orgId).gte("sales.sold_at", from).lt("sales.sold_at", to).eq("sales.status", "concluida").limit(100000);
    if (unitId) q = q.eq("sales.unit_id", unitId);
    const { data } = await q;
    return [{ name: "Itens vendidos", headers: ["Data", "Venda", "Produto", "SKU", "Marca", "Categoria", "Tamanho", "Cor", "Qtd", "Devolvidas", "Preço vendido", "Preço de tabela", "Custo", "Total do item", "Total com desconto rateado", "Margem bruta"],
      rows: (data ?? []).map((i) => { const s = one(i.sales as unknown as { id: string; sold_at: string; subtotal: number; total: number })!;
        const net = Number(s.subtotal) > 0 ? Math.round(Number(i.total) * Number(s.total) / Number(s.subtotal) * 100) / 100 : 0;
        return [br(new Date(s.sold_at).toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" })), s.id.slice(0, 8), i.description, i.sku, one(i.brands as unknown as { name: string })?.name ?? "", i.category, i.size, i.color,
          i.quantity, i.returned_qty, n(i.unit_price), n(i.list_price), n(i.unit_cost), n(i.total), net, i.unit_cost === null ? null : Math.round((net - i.quantity * Number(i.unit_cost)) * 100) / 100] as Cell[]; }),
      money: [10, 11, 12, 13, 14, 15] }];
  }
  if (tipo === "devolucoes") {
    let q = supabase.from("sale_returns").select("return_date, kind, reason, value, refund_amount, refund_method, credit_amount, sales!sale_returns_sale_id_fkey(id, sold_at, customers(name))")
      .eq("org_id", orgId).gte("return_date", de).lte("return_date", ate).order("return_date").limit(20000);
    if (unitId) q = q.eq("unit_id", unitId);
    const { data } = await q;
    return [{ name: "Devoluções e trocas", headers: ["Data", "Tipo", "Venda", "Data da venda", "Cliente", "Motivo", "Valor das peças", "Reembolso", "Forma", "Vale gerado"],
      rows: (data ?? []).map((r) => { const s = one(r.sales as unknown as { id: string; sold_at: string; customers: unknown });
        return [br(r.return_date), r.kind === "troca" ? "Troca" : "Devolução", s?.id.slice(0, 8) ?? "", s ? br(new Date(s.sold_at).toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" })) : "",
          one(s?.customers as { name: string } | null)?.name ?? "", r.reason, n(r.value), n(r.refund_amount), r.refund_method ? PM[r.refund_method] : "", n(r.credit_amount)] as Cell[]; }),
      money: [6, 7, 9] }];
  }
  return null;
}

export async function GET(req: NextRequest) {
  const s = await getSession();
  const sp = req.nextUrl.searchParams;
  if (!can(s.permissions, "comercial", "export")) return NextResponse.json({ error: "Sem permissão para exportar." }, { status: 403 });
  const sheets = await build(sp.get("tipo") ?? "", sp, s.org.id, s.unitId);
  if (!sheets) return NextResponse.json({ error: "Relatório inválido." }, { status: 400 });
  return sheetsResponse(sheets, sp.get("formato") === "csv" ? "csv" : "xlsx", s.org.name);
}
