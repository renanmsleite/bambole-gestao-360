import "server-only";
import { createClient } from "@/lib/supabase/server";

export const PAGE_SIZE = 50;
export const ENTRY_STATUSES = ["em_aberto", "a_vencer", "vence_hoje", "vencida", "parcialmente_paga", "paga", "renegociada", "cancelada", "todos"] as const;

export interface EntryFilters {
  kind: "pagar" | "receber"; status: string; q: string; de: string | null; ate: string | null;
  categoria: string | null; fornecedor: string | null; page: number; cartao?: boolean;
}

export function parseEntryFilters(kind: "pagar" | "receber", sp: Record<string, string | undefined>): EntryFilters {
  const iso = (v?: string) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);
  const uuid = (v?: string) => (v && /^[0-9a-f-]{36}$/i.test(v) ? v : null);
  return {
    kind, status: ENTRY_STATUSES.includes(sp.status as never) ? sp.status! : "em_aberto",
    q: (sp.q ?? "").slice(0, 80), de: iso(sp.de), ate: iso(sp.ate), categoria: uuid(sp.categoria), fornecedor: uuid(sp.fornecedor),
    page: Math.max(1, Number(sp.pagina) || 1),
  };
}

const COLS = "id, kind, description, counterparty, supplier_name, supplier_id, category_id, category_name, dre_group, cost_center_id, cost_center_name, account_id, account_name, amount, fee_amount, gross_amount, paid_amount, open_amount, updated_amount, est_fine, est_interest, total_paid, issue_date, due_date, competence_date, paid_at, status, display_status, is_overdue, days_late, payment_method, installment_number, installment_total, barcode, document_number, notes, sale_id, sale_date, debt_id, renegotiation_id, acquirer_id, acquirer_name, card_brand, fine_pct, interest_month_pct, attachments_count";

/** Aplica os filtros comuns na view de títulos (RLS garante o escopo). */
function applyFilters(q: any, orgId: string, unitId: string | null, f: EntryFilters) {
  q = q.eq("org_id", orgId).eq("kind", f.kind);
  if (unitId) q = q.or(`unit_id.eq.${unitId},unit_id.is.null`);
  if (f.cartao) q = q.in("payment_method", ["cartao_credito", "cartao_debito"]);
  if (f.status === "em_aberto") q = q.in("status", ["pendente", "parcial"]);
  else if (f.status !== "todos") q = q.eq("display_status", f.status);
  if (f.de) q = q.gte("due_date", f.de);
  if (f.ate) q = q.lte("due_date", f.ate);
  if (f.categoria) q = q.eq("category_id", f.categoria);
  if (f.fornecedor) q = q.eq("supplier_id", f.fornecedor);
  if (f.q) {
    const term = f.q.replace(/[%,()*]/g, " ").trim();
    if (term) q = q.or(`description.ilike.%${term}%,counterparty.ilike.%${term}%,supplier_name.ilike.%${term}%,document_number.ilike.%${term}%`);
  }
  return q;
}

export async function queryEntries(orgId: string, unitId: string | null, f: EntryFilters) {
  const supabase = await createClient();
  const from = (f.page - 1) * PAGE_SIZE;
  const list = applyFilters(supabase.from("v_financial_entries").select(COLS, { count: "exact" }), orgId, unitId, f)
    // Em "todos", o que falta pagar vem primeiro e depois os pagos, do mais recente ao mais antigo
    .order(f.status === "todos" ? "paid_at" : "due_date", f.status === "todos" ? { ascending: false, nullsFirst: true } : { ascending: f.status !== "paga" }).order("due_date").order("created_at").range(from, from + PAGE_SIZE - 1);
  const totals = applyFilters(supabase.from("v_financial_entries").select("amount, open_amount, updated_amount, paid_amount, fee_amount, total_paid, display_status"), orgId, unitId, f).limit(10000);
  const [{ data, count, error }, { data: tot }] = await Promise.all([list, totals]);
  if (error) throw new Error(error.message);
  const sum = (k: string) => (tot ?? []).reduce((a: number, r: Record<string, unknown>) => a + Number(r[k] ?? 0), 0);
  return {
    rows: (data ?? []) as EntryViewRow[], count: count ?? 0,
    totals: { amount: sum("amount"), open: sum("open_amount"), updated: sum("updated_amount"), paid: sum("paid_amount"),
      fees: sum("fee_amount"), totalPaid: sum("total_paid"),
      overdue: (tot ?? []).filter((r: Record<string, unknown>) => r.display_status === "vencida").reduce((a: number, r: Record<string, unknown>) => a + Number(r.open_amount ?? 0), 0) },
  };
}

export async function exportEntries(orgId: string, unitId: string | null, f: EntryFilters) {
  const supabase = await createClient();
  const { data } = await applyFilters(supabase.from("v_financial_entries").select(COLS), orgId, unitId, f).order("due_date").limit(20000);
  return (data ?? []) as EntryViewRow[];
}

export interface EntryViewRow {
  id: string; kind: "pagar" | "receber"; description: string; counterparty: string | null; supplier_name: string | null; supplier_id: string | null;
  category_id: string | null; category_name: string | null; dre_group: string | null; cost_center_id: string | null; cost_center_name: string | null;
  account_id: string | null; account_name: string | null; amount: number; fee_amount: number; gross_amount: number; paid_amount: number;
  open_amount: number; updated_amount: number; est_fine: number; est_interest: number; total_paid: number; issue_date: string | null;
  due_date: string; competence_date: string; paid_at: string | null; status: string; display_status: string; is_overdue: boolean;
  days_late: number; payment_method: string | null; installment_number: number | null; installment_total: number | null;
  barcode: string | null; document_number: string | null; notes: string | null; sale_id: string | null; sale_date: string | null;
  debt_id: string | null; renegotiation_id: string | null; acquirer_id: string | null; acquirer_name: string | null; card_brand: string | null;
  fine_pct: number; interest_month_pct: number; attachments_count: number;
}
