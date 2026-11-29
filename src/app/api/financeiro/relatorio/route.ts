import { NextResponse, type NextRequest } from "next/server";
import ExcelJS from "exceljs";
import { getSession } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { can } from "@/lib/permissions";
import { toCSV } from "@/lib/csv";
import { todayISO } from "@/lib/format";
import { DRE_LINES, DRE_MEMO, type DreMonth } from "@/lib/finance/dre";
import { exportEntries, parseEntryFilters } from "@/modules/financeiro/queries";
import { STATUS_LABEL } from "@/modules/financeiro/ui/status";

export const runtime = "nodejs";

type Cell = string | number | null;
interface Sheet { name: string; headers: string[]; rows: Cell[][]; money: number[]; dates: number[] }

const METHOD: Record<string, string> = { dinheiro: "Dinheiro", pix: "PIX", cartao_debito: "Débito", cartao_credito: "Crédito", boleto: "Boleto", transferencia: "Transferência", crediario: "Crediário", outro: "Outro" };
const br = (d: string | null) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : "");

async function build(tipo: string, sp: URLSearchParams, orgId: string, unitId: string | null): Promise<Sheet | null> {
  const supabase = await createClient();
  const params = Object.fromEntries(sp.entries());
  if (tipo === "pagar" || tipo === "receber") {
    const rows = await exportEntries(orgId, unitId, parseEntryFilters(tipo, params));
    return {
      name: tipo === "pagar" ? "Contas a pagar" : "Contas a receber",
      headers: ["Vencimento", "Descrição", tipo === "pagar" ? "Fornecedor" : "Origem/Cliente", "Categoria", "Centro de custo", "Documento", "Emissão",
        "Competência", "Valor original", "Taxa", "Pago/recebido", "Em aberto", "Valor atualizado", "Data de pagamento", "Data da venda", "Forma", "Status", "Parcela"],
      rows: rows.map((r) => [br(r.due_date), r.description, r.supplier_name ?? r.counterparty, r.category_name, r.cost_center_name, r.document_number, br(r.issue_date),
        br(r.competence_date), Number(r.amount), Number(r.fee_amount), Number(r.total_paid), Number(r.open_amount), Number(r.updated_amount), br(r.paid_at), br(r.sale_date),
        METHOD[r.payment_method ?? ""] ?? "", STATUS_LABEL[r.display_status]?.label ?? r.display_status, r.installment_total ? `${r.installment_number}/${r.installment_total}` : ""]),
      money: [8, 9, 10, 11, 12], dates: [],
    };
  }
  if (tipo === "dre") {
    const year = /^\d{4}$/.test(params.ano ?? "") ? params.ano! : todayISO().slice(0, 4);
    const regime = params.regime === "caixa" ? "caixa" : "competencia";
    const last = year === todayISO().slice(0, 4) ? todayISO().slice(0, 7) + "-01" : `${year}-12-01`;
    const { data, error } = await supabase.rpc("get_dre", { p_org: orgId, p_unit: unitId, p_from_month: `${year}-01-01`, p_to_month: last, p_regime: regime });
    if (error || !data) return null;
    const { months, total } = data as { months: DreMonth[]; total: DreMonth };
    const label = (k: string, l: string) => (regime === "caixa" && k === "cmv" ? "(−) Compras de mercadoria pagas" : l.trim());
    const rows: Cell[][] = DRE_LINES.map((l) => [label(l.key, l.label), ...months.map((m) => Number(m[l.key] ?? 0)), Number(total[l.key] ?? 0)]);
    rows.push([""]);
    rows.push(["Fora do resultado"]);
    DRE_MEMO.forEach((x) => rows.push([x.label, ...months.map((m) => Number(m.fora_do_resultado[x.key] ?? 0)), Number(total.fora_do_resultado[x.key] ?? 0)]));
    return { name: `DRE ${year} ${regime}`, headers: ["Linha", ...months.map((m) => String(m.month).slice(5, 7) + "/" + year), `Total ${year}`],
      rows, money: Array.from({ length: months.length + 1 }, (_, i) => i + 1), dates: [] };
  }
  if (tipo === "fluxo") {
    const de = /^\d{4}-\d{2}-\d{2}$/.test(params.de ?? "") ? params.de! : todayISO().slice(0, 7) + "-01";
    const ate = /^\d{4}-\d{2}-\d{2}$/.test(params.ate ?? "") ? params.ate! : todayISO();
    const { data } = await supabase.from("financial_payments")
      .select("paid_at, amount, interest, fine, discount, total_paid, is_divergence, payment_method, financial_accounts(name), financial_entries!inner(kind, description, counterparty, financial_categories(name))")
      .eq("org_id", orgId).gte("paid_at", de).lte("paid_at", ate).order("paid_at").limit(20000);
    const one = <T,>(x: T | T[] | null) => (Array.isArray(x) ? x[0] : x);
    return {
      name: "Fluxo de caixa realizado",
      headers: ["Data", "Tipo", "Descrição", "Favorecido/pagador", "Categoria", "Conta", "Forma", "Valor abatido", "Juros", "Multa", "Desconto/divergência", "Valor efetivo", "Valor com sinal"],
      rows: (data ?? []).map((p) => {
        const e = one(p.financial_entries) as { kind: string; description: string; counterparty: string | null; financial_categories: { name: string } | { name: string }[] | null };
        return [br(p.paid_at), e.kind === "receber" ? "Entrada" : "Saída", e.description, e.counterparty, one(e.financial_categories)?.name ?? "", one(p.financial_accounts as unknown as { name: string } | null)?.name ?? "",
          METHOD[p.payment_method ?? ""] ?? "", Number(p.amount), Number(p.interest), Number(p.fine), Number(p.discount), Number(p.total_paid), (e.kind === "receber" ? 1 : -1) * Number(p.total_paid)];
      }),
      money: [7, 8, 9, 10, 11, 12], dates: [],
    };
  }
  if (tipo === "endividamento") {
    const { data } = await supabase.rpc("get_debt_overview", { p_org: orgId });
    const d = (data as { debts: Record<string, unknown>[] } | null)?.debts ?? [];
    return { name: "Endividamento", headers: ["Credor", "Tipo", "Descrição", "Contratado", "Juros a.m. (%)", "Sistema", "Saldo devedor", "Principal pago", "Parcelas restantes", "Próximo vencimento", "Em atraso", "Total a pagar", "Status"],
      rows: d.map((x) => [x.creditor as string, x.kind as string, (x.description as string) ?? "", Number(x.principal), Number(x.monthly_rate), x.system as string, Number(x.saldo_devedor), Number(x.principal_pago),
        Number(x.parcelas_restantes), br(x.proximo_vencimento as string | null), Number(x.em_atraso), Number(x.total_a_pagar), x.status as string]),
      money: [3, 6, 7, 10, 11], dates: [] };
  }
  return null;
}

export async function GET(req: NextRequest) {
  const s = await getSession();
  const sp = req.nextUrl.searchParams;
  const tipo = sp.get("tipo") ?? "";
  const formato = sp.get("formato") === "csv" ? "csv" : "xlsx";
  if (!can(s.permissions, "financeiro", "export")) return NextResponse.json({ error: "Sem permissão para exportar." }, { status: 403 });
  if (tipo === "dre" && !can(s.permissions, "financeiro.dre")) return NextResponse.json({ error: "Sem permissão para o DRE." }, { status: 403 });
  if (tipo === "endividamento" && !can(s.permissions, "financeiro.endividamento")) return NextResponse.json({ error: "Sem permissão." }, { status: 403 });

  const sheet = await build(tipo, sp, s.org.id, s.unitId);
  if (!sheet) return NextResponse.json({ error: "Relatório inválido." }, { status: 400 });
  const file = `${sheet.name.toLowerCase().normalize("NFD").replace(/[^\w]+/g, "-")}-${todayISO()}`;

  if (formato === "csv") {
    return new NextResponse(toCSV(sheet.headers, sheet.rows), {
      headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="${file}.csv"`, "cache-control": "no-store" },
    });
  }
  const wb = new ExcelJS.Workbook();
  wb.creator = "Bambolê - Gestão 360°";
  const ws = wb.addWorksheet(sheet.name.slice(0, 31));
  ws.addRow([`${s.org.name} · ${sheet.name} · gerado em ${br(todayISO())}`]).font = { bold: true, size: 12 };
  ws.addRow([]);
  const head = ws.addRow(sheet.headers);
  head.font = { bold: true, color: { argb: "FFFFFDF9" } };
  head.eachCell((c) => { c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF695044" } }; });
  sheet.rows.forEach((r) => ws.addRow(r));
  sheet.money.forEach((i) => { ws.getColumn(i + 1).numFmt = '"R$" #,##0.00;[Red]-"R$" #,##0.00'; });
  ws.columns.forEach((col, i) => { col.width = i === 0 ? 34 : Math.min(40, Math.max(12, (sheet.headers[i]?.length ?? 10) + 4)); });
  ws.views = [{ state: "frozen", ySplit: 3 }];
  const buf = await wb.xlsx.writeBuffer();
  return new NextResponse(buf as ArrayBuffer, {
    headers: { "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "content-disposition": `attachment; filename="${file}.xlsx"`, "cache-control": "no-store" },
  });
}
