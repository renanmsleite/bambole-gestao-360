import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { CommercialIntelligence, CommercialOverview, GoalProgress } from "@/lib/commercial/types";

export async function loadOverview(orgId: string, unitId: string | null, from: string, to: string): Promise<CommercialOverview | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_commercial_overview", { p_org: orgId, p_unit: unitId, p_from: from, p_to: to });
  if (error) { console.error("[comercial] overview", error); return null; }
  return data as CommercialOverview;
}

export async function loadIntelligence(orgId: string, unitId: string | null, from: string, to: string): Promise<CommercialIntelligence | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_commercial_intelligence", { p_org: orgId, p_unit: unitId, p_from: from, p_to: to });
  if (error) { console.error("[comercial] intelligence", error); return null; }
  return data as CommercialIntelligence;
}

export async function loadGoals(orgId: string, from: string, to: string): Promise<GoalProgress[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_goals_progress", { p_org: orgId, p_from: from, p_to: to });
  if (error) { console.error("[comercial] goals", error); return []; }
  return (data ?? []) as GoalProgress[];
}

/** Listas de apoio dos formulários do Comercial (cada consulta respeita o RLS). */
export async function loadCommercialOptions(orgId: string) {
  const supabase = await createClient();
  const [channels, sellers, brands, campaigns, units, products, credits] = await Promise.all([
    supabase.from("sales_channels").select("id, name, kind, active").eq("org_id", orgId).order("sort_order"),
    supabase.from("sellers").select("id, name, active, user_id, commission_pct").eq("org_id", orgId).order("name"),
    supabase.from("brands").select("id, name").eq("org_id", orgId).eq("active", true).order("name"),
    supabase.from("campaigns").select("id, name, status, starts_on, ends_on").eq("org_id", orgId).order("starts_on", { ascending: false }).limit(200),
    supabase.from("units").select("id, name").eq("org_id", orgId).eq("active", true).order("name"),
    supabase.from("products").select("id, name, sku, brand_id, size, color, category, sale_price, cost_price").eq("org_id", orgId).eq("active", true).order("name").limit(1500),
    supabase.rpc("open_store_credits", { p_org: orgId }),
  ]);
  return {
    channels: channels.data ?? [], sellers: sellers.data ?? [], brands: brands.data ?? [], campaigns: campaigns.data ?? [], units: units.data ?? [],
    products: (products.data ?? []).map((p) => ({ ...p, sale_price: p.sale_price === null ? null : Number(p.sale_price), cost_price: p.cost_price === null ? null : Number(p.cost_price) })),
    credits: ((credits.data ?? []) as { return_id: string; return_date: string; customer_name: string | null; balance: number }[]).map((c) => ({ ...c, balance: Number(c.balance) })),
  };
}
export type CommercialOptions = Awaited<ReturnType<typeof loadCommercialOptions>>;
