import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { formatBRL, formatDate, toNumber } from "@/lib/format";
import { average, buildBalance, isRecurring, monthDays, shiftMonth, type BalanceMonth, type BalanceRow, type CostSource } from "@/lib/finance/store";
import { supplierNavItems } from "@/lib/suppliers";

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

export interface StoreLine { id: string; name: string; active: boolean; dre: string }
export interface StoreGroup { id: string | null; name: string; dre: string; lines: StoreLine[] }
/** Grupos e linhas das contas. Categorias de saída sem grupo ficam no grupo "Outras" (id nulo). */
export async function storeGroups(org: string): Promise<StoreGroup[]> {
  const db = await createClient();
  const [g, c] = await Promise.all([
    db.from("financial_groups").select("id, name, dre_group").eq("org_id", org).order("position").order("name"),
    db.from("financial_categories").select("id, name, active, group_id, dre_group").eq("org_id", org).eq("kind", "pagar").order("position").order("name"),
  ]);
  const cats = check(c);
  const pick = (id: string | null) => cats.filter((x) => x.group_id === id).map((x) => ({ id: x.id as string, name: x.name as string, active: x.active as boolean, dre: x.dre_group as string }));
  return [...check(g).map((x) => ({ id: x.id as string | null, name: x.name as string, dre: x.dre_group as string, lines: pick(x.id) })), { id: null, name: "Outras", dre: "outros", lines: pick(null) }];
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
    days_worked: toNumber(r.days_worked), days_filled: toNumber(r.days_filled), paid: toNumber(r.paid), open: toNumber(r.open), monthly_net: toNumber(r.monthly_net), other_in: toNumber(r.other_in) }));
}

export interface SupplierTotal { id: string; name: string; phone: string | null; document: string | null; email: string | null; active: boolean; menu_order: number | null;
  paid: number; overdue: number; upcoming: number; open_count: number; next_due: string | null; next_amount: number }
export async function supplierTotals(org: string, unit: string | null, today: string): Promise<SupplierTotal[]> {
  const db = await createClient();
  const [s, t] = await Promise.all([
    db.from("suppliers").select("id, name, phone, document, email, active, menu_order").eq("org_id", org).order("name"),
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

/** Meses de vários anos em sequência (a evolução de janeiro já considera dezembro do ano anterior). */
export async function balanceMonths(org: string, unit: string | null, years: number[]): Promise<BalanceMonth[]> {
  return (await Promise.all(years.map((y) => storeBalance(org, unit, y)))).flatMap((r) => buildBalance(r).months);
}

/** Fontes de custo do resultado: um item por grupo; o que está fora dos grupos entra pela natureza da própria conta. */
export function costSources(groups: StoreGroup[]): CostSource[] {
  const loose = groups.find((g) => g.id === null)?.lines ?? [];
  return [...groups.filter((g) => g.id).map((g) => ({ name: g.name, dre: g.dre, category_ids: g.lines.map((l) => l.id) })),
    ...loose.map((l) => ({ name: l.name, dre: l.dre, category_ids: [l.id] })), { name: "Sem conta escolhida", dre: "outros", category_ids: [null] }];
}

export interface SupplierMonth { supplier_id: string; month: string; paid: number; open: number }
export async function supplierMonths(org: string, unit: string | null, from: string, to: string): Promise<SupplierMonth[]> {
  const db = await createClient();
  return (check(await db.rpc("get_supplier_months", { p_org: org, p_unit: unit, p_from: from, p_to: to })) as Record<string, unknown>[])
    .map((r) => ({ supplier_id: r.supplier_id as string, month: String(r.month).slice(0, 7), paid: toNumber(r.paid), open: toNumber(r.open) }));
}

export interface FinanceCheck { id: string; kind: "total" | "duplicado" | "sem_conta"; description: string; category_name: string | null; supplier_name: string | null; amount: number; due_date: string; status: string; others: number }
export async function financeChecks(org: string): Promise<FinanceCheck[]> {
  const db = await createClient();
  return (check(await db.rpc("get_finance_checks", { p_org: org })) as FinanceCheck[]).map((r) => ({ ...r, amount: toNumber(r.amount) }));
}

/** Médias dos últimos meses fechados com vendas e contas lançadas (até 3), base das previsões. */
export async function recentAverages(org: string, unit: string | null, ym: string, groups: StoreGroup[]) {
  const year = Number(ym.slice(0, 4));
  const closed = (await balanceMonths(org, unit, [year - 1, year])).filter((m) => m.month < ym && m.hasSales && m.paid > 0).slice(-3);
  if (!closed.length) return { months: [] as string[], sales: null, recurring: 0 };
  const months = closed.map((m) => m.month);
  const cells = await storeAccounts(org, unit, `${months[0]}-01`, monthDays(shiftMonth(ym, -1)).at(-1)!);
  const ids = new Set(costSources(groups).filter((x) => isRecurring(x.dre)).flatMap((x) => x.category_ids));
  return { months, sales: average(closed.map((m) => m.net)),
    recurring: average(months.map((m) => cells.filter((c) => c.month === m && ids.has(c.category_id)).reduce((a, c) => a + c.paid, 0))) ?? 0 };
}

/** Fornecedores do menu, com a cor de cada um (uma consulta por página, mesmo usada em vários lugares). */
export const supplierNav = cache(async (org: string) => {
  const db = await createClient();
  return supplierNavItems(check(await db.from("suppliers").select("id, name, active, menu_order").eq("org_id", org).order("created_at").order("id")));
});

export interface SupplierDocument { id: string; file_name: string; category: string | null; storage_path: string; created_at: string; entry: string | null }
/** Notas, boletos e comprovantes do fornecedor e dos lançamentos dele, do mais recente ao mais antigo. */
export async function supplierDocuments(org: string, supplier: string, entries: { id: string; label: string }[]): Promise<SupplierDocument[]> {
  const db = await createClient(), of = new Map(entries.map((e) => [e.id, e.label]));
  const find = (type: string, ids: string[]) => db.from("attachments").select("id, entity_id, file_name, category, storage_path, created_at")
    .eq("org_id", org).eq("entity_type", type).in("entity_id", ids);
  const ids = [...of.keys()], parts = Array.from({ length: Math.ceil(ids.length / 100) }, (_, i) => ids.slice(i * 100, i * 100 + 100));
  const all = (await Promise.all([find("supplier", [supplier]), ...parts.map((x) => find("financial_entry", x))])).flatMap((r) => check(r));
  return all.map(({ entity_id, ...d }) => ({ ...d, entry: of.get(entity_id) ?? null })).sort((a, b) => b.created_at.localeCompare(a.created_at));
}

/** Lançamentos do fornecedor, para ligar um documento a um deles: em aberto primeiro. */
export async function supplierBills(org: string, supplier: string): Promise<{ id: string; label: string }[]> {
  const db = await createClient();
  const rows = check(await db.from("financial_entries").select("id, description, amount, due_date, status").eq("org_id", org).eq("supplier_id", supplier)
    .eq("kind", "pagar").order("due_date", { ascending: false }).limit(1000));
  const open = (s: string) => Number(s === "pendente" || s === "parcial");
  return [...rows].sort((a, b) => open(b.status) - open(a.status)).map((r) => ({ id: r.id, label: `${formatDate(r.due_date)}, ${formatBRL(r.amount)}, ${r.description}` }));
}
