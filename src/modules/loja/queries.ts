import "server-only";
import { createClient } from "@/lib/supabase/server";
import { toNumber } from "@/lib/format";
import { monthDays, type BalanceRow } from "@/lib/finance/store";

const check = <T,>(r: { data: T | null; error: { message: string } | null }): T => { if (r.error) throw new Error(r.error.message); return r.data as T; };

export interface DaySale { day: string; card_gross: number; card_net: number; cash: number; worked: boolean; notes: string | null; ids: string[] }
export async function salesOfMonth(org: string, unit: string | null, ym: string): Promise<DaySale[]> {
  const db = await createClient();
  const days = monthDays(ym);
  let q = db.from("daily_sales").select("id, day, card_gross, card_net, cash, worked, notes").eq("org_id", org).gte("day", days[0]!).lte("day", days.at(-1)!);
  if (unit) q = q.or(`unit_id.eq.${unit},unit_id.is.null`);
  const map = new Map<string, DaySale>();
  for (const r of check(await q.order("day"))) {
    const c = map.get(r.day);
    if (c) { c.card_gross += toNumber(r.card_gross); c.card_net += toNumber(r.card_net); c.cash += toNumber(r.cash); c.worked ||= r.worked; c.ids.push(r.id); }
    else map.set(r.day, { day: r.day, card_gross: toNumber(r.card_gross), card_net: toNumber(r.card_net), cash: toNumber(r.cash), worked: r.worked, notes: r.notes, ids: [r.id] });
  }
  return [...map.values()];
}

export interface StoreLine { id: string; name: string; active: boolean }
export interface StoreGroup { id: string | null; name: string; lines: StoreLine[] }
/** Grupos e linhas das contas. Categorias de saída sem grupo ficam no grupo "Outras" (id nulo). */
export async function storeGroups(org: string): Promise<StoreGroup[]> {
  const db = await createClient();
  const [g, c] = await Promise.all([
    db.from("financial_groups").select("id, name").eq("org_id", org).order("position").order("name"),
    db.from("financial_categories").select("id, name, active, group_id").eq("org_id", org).eq("kind", "pagar").order("position").order("name"),
  ]);
  const cats = check(c);
  const pick = (id: string | null) => cats.filter((x) => x.group_id === id).map(({ id: i, name, active }) => ({ id: i, name, active }));
  return [...check(g).map((x) => ({ id: x.id as string | null, name: x.name as string, lines: pick(x.id) })), { id: null, name: "Outras", lines: pick(null) }];
}

export interface AccountCell { category_id: string | null; month: string; paid: number; open: number }
export async function storeAccounts(org: string, unit: string | null, from: string, to: string): Promise<AccountCell[]> {
  const db = await createClient();
  const rows = check(await db.rpc("get_store_accounts", { p_org: org, p_unit: unit, p_from: from, p_to: to })) as Record<string, unknown>[];
  return rows.map((r) => ({ category_id: r.category_id as string | null, month: String(r.month).slice(0, 7), paid: toNumber(r.paid), open: toNumber(r.open) }));
}

export async function storeBalance(org: string, unit: string | null, year: number): Promise<BalanceRow[]> {
  const db = await createClient();
  const rows = check(await db.rpc("get_store_balance", { p_org: org, p_unit: unit, p_year: year })) as Record<string, unknown>[];
  return rows.map((r) => ({ month: String(r.month).slice(0, 7), card_gross: toNumber(r.card_gross), card_net: toNumber(r.card_net), cash: toNumber(r.cash),
    days_worked: toNumber(r.days_worked), days_filled: toNumber(r.days_filled), paid: toNumber(r.paid), open: toNumber(r.open) }));
}

export interface SupplierTotal { id: string; name: string; phone: string | null; document: string | null; email: string | null; active: boolean;
  paid: number; overdue: number; upcoming: number; open_count: number; next_due: string | null; next_amount: number }
export async function supplierTotals(org: string, unit: string | null, today: string): Promise<SupplierTotal[]> {
  const db = await createClient();
  const [s, t] = await Promise.all([
    db.from("suppliers").select("id, name, phone, document, email, active").eq("org_id", org).order("name"),
    db.rpc("get_supplier_totals", { p_org: org, p_unit: unit, p_today: today }),
  ]);
  const m = new Map((check(t) as Record<string, unknown>[]).map((r) => [r.supplier_id as string, r]));
  return check(s).map((x) => { const r = m.get(x.id); return { ...x, paid: toNumber(r?.paid), overdue: toNumber(r?.overdue), upcoming: toNumber(r?.upcoming),
    open_count: toNumber(r?.open_count), next_due: (r?.next_due as string | undefined) ?? null, next_amount: toNumber(r?.next_amount) }; });
}

/** Linha padrão das compras de fornecedor: a primeira conta ativa do grupo de mercadorias. */
export async function defaultPurchaseLine(org: string): Promise<string | undefined> {
  const db = await createClient();
  const { data } = await db.from("financial_categories").select("id").eq("org_id", org).eq("kind", "pagar").eq("dre_group", "custo_mercadoria")
    .eq("active", true).not("group_id", "is", null).order("position").limit(1);
  return data?.[0]?.id;
}
