import "server-only";
import { createClient } from "@/lib/supabase/server";

/** Listas de apoio (campanhas, marcas, produtos, influenciadoras) respeitando o RLS. */
export async function loadMkOptions(orgId: string) {
  const supabase = await createClient();
  const [campaigns, brands, products, plans, channels, influencers] = await Promise.all([
    supabase.from("campaigns").select("id, name, stage, starts_on, ends_on").eq("org_id", orgId).neq("stage", "cancelada").order("starts_on", { ascending: false }).limit(300),
    supabase.from("brands").select("id, name").eq("org_id", orgId).eq("active", true).order("name"),
    supabase.from("products").select("id, name, sku, brand_id").eq("org_id", orgId).eq("active", true).order("name").limit(1500),
    supabase.from("marketing_plans").select("id, title, period_type, period_start").eq("org_id", orgId).order("period_start", { ascending: false }).limit(60),
    supabase.from("sales_channels").select("id, name").eq("org_id", orgId).eq("active", true).order("sort_order"),
    supabase.from("influencers").select("id, name, instagram").eq("org_id", orgId).eq("active", true).order("name"),
  ]);
  return { campaigns: campaigns.data ?? [], brands: brands.data ?? [], products: products.data ?? [], plans: plans.data ?? [], channels: channels.data ?? [], influencers: influencers.data ?? [] };
}
export type MkOptions = Awaited<ReturnType<typeof loadMkOptions>>;
export const opts = (rows: { id: string; name?: string; title?: string }[]): [string, string][] => rows.map((r) => [r.id, r.name ?? r.title ?? ""]);
