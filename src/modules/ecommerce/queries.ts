import "server-only";
import { createClient } from "@/lib/supabase/server";

export type Listing = { id: string; title: string; slug: string | null; status: string; description: string | null; short_description: string | null; seo_title: string | null; meta_description: string | null;
  category_id: string | null; tray_product_id: string | null; features: { label: string; value: string }[]; keywords: string[]; related_ids: string[]; updated_at: string;
  ecommerce_categories: { name: string } | null; ecommerce_product_variants: { product_id: string }[]; ecommerce_photos: { id: string; standard_ok: boolean; is_cover: boolean }[] };
export const LISTING_SELECT = "id, title, slug, status, description, short_description, seo_title, meta_description, category_id, tray_product_id, features, keywords, related_ids, updated_at, ecommerce_categories(name), ecommerce_product_variants(product_id), ecommerce_photos(id, standard_ok, is_cover)";

export async function loadListings(orgId: string): Promise<Listing[]> {
  const supabase = await createClient();
  const { data } = await supabase.from("ecommerce_products").select(LISTING_SELECT).eq("org_id", orgId).order("updated_at", { ascending: false }).limit(1000);
  return (data ?? []) as unknown as Listing[];
}
export async function loadConnection(orgId: string) {
  const supabase = await createClient();
  const [{ data: conn }, { data: settings }] = await Promise.all([
    supabase.from("ecommerce_connections").select("status, store_id, api_address, token_expires_at, refresh_expires_at, connected_at, last_error, last_order_sync_at, last_stock_push_at").eq("org_id", orgId).maybeSingle(),
    supabase.from("ecommerce_settings").select("*").eq("org_id", orgId).maybeSingle()]);
  return { conn, settings };
}
/** Problemas de conteúdo de um anúncio (para Descrições e SEO). */
export function contentIssues(l: Listing): string[] {
  const out: string[] = [];
  if (!l.description || l.description.length < 120) out.push("descrição curta ou ausente");
  if (!l.seo_title) out.push("sem título SEO"); else if (l.seo_title.length > 60) out.push("título SEO longo");
  if (!l.meta_description) out.push("sem meta description"); else if (l.meta_description.length < 70) out.push("meta description curta");
  if (!l.slug) out.push("sem URL amigável");
  if (!l.category_id) out.push("sem categoria");
  if (!l.ecommerce_photos.length) out.push("sem fotos"); else if (l.ecommerce_photos.some((p) => !p.standard_ok)) out.push("foto fora do padrão");
  return out;
}
