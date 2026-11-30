import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { StatRow } from "@/lib/crm";

export type FullStat = StatRow & {
  registered_on: string; channel_id: string | null; avg_ticket: number | null; first_purchase: string | null; last_purchase: string | null; avg_interval: number | null;
  spent_12m: number; orders_12m: number; r_score: number | null; f_score: number | null; m_score: number | null;
};

/** Métricas por cliente (RPC) com as preferências declaradas no cadastro. */
export async function loadCustomerStats(orgId: string): Promise<FullStat[] | null> {
  const supabase = await createClient();
  const [st, prefs] = await Promise.all([
    supabase.rpc("crm_customer_stats", { p_org: orgId }),
    supabase.from("customers").select("id, usual_sizes, preferred_brand_ids, interest_categories").eq("org_id", orgId).is("anonymized_at", null).limit(20000),
  ]);
  if (st.error) return null;
  const m = new Map((prefs.data ?? []).map((p) => [p.id, p]));
  return (st.data as FullStat[]).map((r) => ({ ...r, usual_sizes: m.get(r.customer_id)?.usual_sizes ?? [], preferred_brand_ids: m.get(r.customer_id)?.preferred_brand_ids ?? [],
    interest_categories: m.get(r.customer_id)?.interest_categories ?? [] }));
}

export async function loadCrmOptions(orgId: string) {
  const supabase = await createClient();
  const [brands, channels, sellers, segments, cats] = await Promise.all([
    supabase.from("brands").select("id, name").eq("org_id", orgId).eq("active", true).order("name"),
    supabase.from("sales_channels").select("id, name").eq("org_id", orgId).eq("active", true).order("sort_order"),
    supabase.from("sellers").select("id, name").eq("org_id", orgId).eq("active", true).order("name"),
    supabase.from("crm_segments").select("id, name, description, rules").eq("org_id", orgId).order("name"),
    supabase.from("products").select("category").eq("org_id", orgId).not("category", "is", null).limit(3000),
  ]);
  const categories = [...new Set((cats.data ?? []).map((c) => c.category as string).filter(Boolean))].sort((a, b) => a.localeCompare(b, "pt-BR"));
  return { brands: brands.data ?? [], channels: channels.data ?? [], sellers: sellers.data ?? [], segments: segments.data ?? [], categories };
}
export type CrmOptions = Awaited<ReturnType<typeof loadCrmOptions>>;

export const SIZE_OPTIONS = ["PM", "RN", "P", "M", "G", "GG", "1", "2", "3", "4", "6", "8", "10", "12", "14", "16"];
