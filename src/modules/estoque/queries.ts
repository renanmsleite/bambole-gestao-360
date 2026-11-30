import "server-only";
import { createClient } from "@/lib/supabase/server";

export type Metric = {
  product_id: string; name: string; sku: string | null; barcode: string | null; brand_id: string | null; brand: string | null; supplier_id: string | null; collection_id: string | null;
  category: string | null; subcategory: string | null; model_code: string | null; size: string | null; color: string | null; active: boolean;
  cost: number | null; price: number | null; promo_price: number | null; qty: number; reserved: number; available: number; min_qty: number;
  sold_30: number; sold_90: number; sold_365: number; revenue_90: number; revenue_365: number; cmv_365: number | null; cost_known_365: number | null;
  last_sale: string | null; last_inbound: string | null; age_days: number | null; coverage_days: number | null; sell_through: number | null; abc: "A" | "B" | "C";
};

export async function loadMetrics(orgId: string, unitId: string | null): Promise<Metric[] | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("stock_product_metrics", { p_org: orgId, p_unit: unitId });
  return error ? null : (data as Metric[]);
}

export async function loadStockOptions(orgId: string) {
  const supabase = await createClient();
  const [units, brands, suppliers, collections, cats] = await Promise.all([
    supabase.from("units").select("id, name").eq("org_id", orgId).eq("active", true).order("created_at"),
    supabase.from("brands").select("id, name").eq("org_id", orgId).eq("active", true).order("name"),
    supabase.from("suppliers").select("id, name").eq("org_id", orgId).eq("active", true).order("name"),
    supabase.from("collections").select("id, name").eq("org_id", orgId).order("created_at", { ascending: false }),
    supabase.from("products").select("category, subcategory").eq("org_id", orgId).limit(5000),
  ]);
  const uniq = (xs: (string | null)[]) => [...new Set(xs.filter(Boolean) as string[])].sort((a, b) => a.localeCompare(b, "pt-BR"));
  return { units: units.data ?? [], brands: brands.data ?? [], suppliers: suppliers.data ?? [], collections: collections.data ?? [],
    categories: uniq((cats.data ?? []).map((c) => c.category)), subcategories: uniq((cats.data ?? []).map((c) => c.subcategory)) };
}
export type StockOptions = Awaited<ReturnType<typeof loadStockOptions>>;
