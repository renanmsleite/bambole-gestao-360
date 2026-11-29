import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { OpenToBuy, SupplierMetricsResult } from "@/lib/purchasing/types";

const one = <T,>(x: T | T[] | null | undefined) => (Array.isArray(x) ? x[0] : x) ?? null;

export async function loadSupplierDirectory(orgId: string) {
  const supabase = await createClient();
  const [s, sb, sr, b, r] = await Promise.all([
    supabase.from("suppliers").select("*").eq("org_id", orgId).order("name"),
    supabase.from("supplier_brands").select("supplier_id, brand_id").eq("org_id", orgId),
    supabase.from("supplier_reps").select("supplier_id, rep_id").eq("org_id", orgId),
    supabase.from("brands").select("id, name, active").eq("org_id", orgId).order("name"),
    supabase.from("sales_reps").select("id, name, active").eq("org_id", orgId).order("name"),
  ]);
  const brandName = new Map((b.data ?? []).map((x) => [x.id, x.name]));
  const repName = new Map((r.data ?? []).map((x) => [x.id, x.name]));
  const suppliers = (s.data ?? []).map((x) => ({
    ...x, min_order: x.min_order === null ? null : Number(x.min_order),
    brand_ids: (sb.data ?? []).filter((l) => l.supplier_id === x.id).map((l) => l.brand_id as string),
    rep_ids: (sr.data ?? []).filter((l) => l.supplier_id === x.id).map((l) => l.rep_id as string),
  }));
  return { suppliers, brands: b.data ?? [], reps: r.data ?? [], brandName, repName };
}

export async function loadSupplierMetrics(orgId: string, from: string, to: string, supplierId?: string): Promise<SupplierMetricsResult | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_supplier_metrics", { p_org: orgId, p_from: from, p_to: to, p_supplier: supplierId ?? null });
  if (error) return null;
  return data as SupplierMetricsResult;
}

export async function loadOtb(orgId: string, months = 3): Promise<OpenToBuy | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_open_to_buy", { p_org: orgId, p_month: null, p_months: months });
  if (error) return null;
  return data as OpenToBuy;
}

export async function loadOrders(orgId: string, filter: { status?: string; supplier?: string } = {}) {
  const supabase = await createClient();
  let q = supabase.from("purchase_orders").select("id, code, status, order_date, expected_delivery_date, total, subtotal, freight, discount_amount, payment_days, payment_base, supplier_id, collection_id, suppliers(name), collections(name)")
    .eq("org_id", orgId).order("order_date", { ascending: false }).limit(500);
  if (filter.status === "em_andamento") q = q.in("status", ["aguardando_aprovacao", "aprovado", "parcialmente_recebido"]);
  else if (filter.status && filter.status !== "todos") q = q.eq("status", filter.status);
  if (filter.supplier) q = q.eq("supplier_id", filter.supplier);
  const { data } = await q;
  return (data ?? []).map((o) => ({ ...o, total: Number(o.total), supplier: one(o.suppliers as { name: string } | { name: string }[])?.name ?? "—",
    collection: one(o.collections as { name: string } | { name: string }[] | null)?.name ?? null }));
}
