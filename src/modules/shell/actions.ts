"use server";
import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getSession, ORG_COOKIE, UNIT_COOKIE } from "@/lib/session";
import { can } from "@/lib/permissions";

const cookieOpts = { path: "/", httpOnly: true, sameSite: "lax" as const, secure: process.env.NODE_ENV === "production", maxAge: 60 * 60 * 24 * 365 };

export interface SearchHit { kind: string; id: string; title: string; subtitle: string; href: string }

export async function globalSearch(query: string): Promise<SearchHit[]> {
  const q = query.trim();
  if (q.length < 2 || q.length > 80) return [];
  const s = await getSession();
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("global_search", { p_org: s.org.id, p_query: q, p_limit: 5 });
  if (error) return [];
  return (data ?? []) as SearchHit[];
}

export interface NotificationItem { id: string; title: string; body: string | null; link: string | null; read_at: string | null; created_at: string }

export async function getNotifications(): Promise<NotificationItem[]> {
  const s = await getSession();
  const supabase = await createClient();
  const { data } = await supabase.from("notifications").select("id, title, body, link, read_at, created_at")
    .eq("org_id", s.org.id).order("created_at", { ascending: false }).limit(20);
  return data ?? [];
}

export async function markNotificationRead(id: string) {
  const supabase = await createClient();
  await supabase.from("notifications").update({ read_at: new Date().toISOString() }).eq("id", id);
}

export async function markAllNotificationsRead() {
  const s = await getSession();
  const supabase = await createClient();
  await supabase.rpc("mark_all_notifications_read", { p_org: s.org.id });
}

export async function setCurrentUnit(unitId: string | null) {
  const store = await cookies();
  if (unitId) store.set(UNIT_COOKIE, unitId, cookieOpts); else store.delete(UNIT_COOKIE);
  revalidatePath("/", "layout");
}

export async function setCurrentOrg(orgId: string) {
  const store = await cookies();
  store.set(ORG_COOKIE, orgId, cookieOpts);
  store.delete(UNIT_COOKIE);
  revalidatePath("/", "layout");
}

export interface QuickOptions {
  units: { id: string; name: string }[];
  channels: { id: string; name: string }[];
  brands: { id: string; name: string }[];
  members: { user_id: string; name: string }[];
  categories: { id: string; name: string; kind: "pagar" | "receber" }[];
  accounts: { id: string; name: string }[];
  customers: { id: string; name: string }[];
  currentUnitId: string | null;
  currentUserId: string;
  sellers: { id: string; name: string }[];
  campaigns: { id: string; name: string }[];
  products: { id: string; name: string; sku: string | null; brand_id: string | null; size: string | null; color: string | null; category: string | null; sale_price: number | null; cost_price: number | null }[];
  credits: { return_id: string; return_date: string; customer_name: string | null; balance: number }[];
}

/** Dados de apoio dos formulários de cadastro rápido (cada consulta respeita o RLS). */
export async function getQuickOptions(): Promise<QuickOptions> {
  const s = await getSession();
  const supabase = await createClient();
  const org = s.org.id;
  const [channels, brands, members, categories, accounts, customers] = await Promise.all([
    supabase.from("sales_channels").select("id, name").eq("org_id", org).eq("active", true).order("sort_order"),
    supabase.from("brands").select("id, name").eq("org_id", org).eq("active", true).order("name"),
    supabase.from("memberships").select("user_id, profiles:user_id(full_name, email)").eq("org_id", org).eq("is_api", false).eq("active", true),
    can(s.permissions, "financeiro", "view")
      ? supabase.from("financial_categories").select("id, name, kind").eq("org_id", org).eq("active", true).order("name")
      : Promise.resolve({ data: [] }),
    can(s.permissions, "financeiro", "view")
      ? supabase.from("financial_accounts").select("id, name").eq("org_id", org).eq("active", true).order("name")
      : Promise.resolve({ data: [] }),
    can(s.permissions, "crm", "view")
      ? supabase.from("customers").select("id, name").eq("org_id", org).is("anonymized_at", null).order("name").limit(500)
      : Promise.resolve({ data: [] }),
  ]);
  const sales = can(s.permissions, "comercial", "view");
  const empty = Promise.resolve({ data: [] as never[] });
  const [sellers, campaigns, products, credits] = await Promise.all([
    sales ? supabase.from("sellers").select("id, name").eq("org_id", org).eq("active", true).order("name") : empty,
    sales ? supabase.from("campaigns").select("id, name").eq("org_id", org).in("status", ["planejada", "ativa"]).order("starts_on", { ascending: false }).limit(100) : empty,
    sales ? supabase.from("products").select("id, name, sku, brand_id, size, color, category, sale_price, cost_price").eq("org_id", org).eq("active", true).order("name").limit(1500) : empty,
    sales ? supabase.rpc("open_store_credits", { p_org: org }) : empty,
  ]);
  return {
    sellers: sellers.data ?? [],
    campaigns: campaigns.data ?? [],
    products: ((products.data ?? []) as QuickOptions["products"]).map((x) => ({ ...x, sale_price: x.sale_price === null ? null : Number(x.sale_price), cost_price: x.cost_price === null ? null : Number(x.cost_price) })),
    credits: ((credits.data ?? []) as QuickOptions["credits"]).map((c) => ({ ...c, balance: Number(c.balance) })),
    units: s.units,
    channels: channels.data ?? [],
    brands: brands.data ?? [],
    members: (members.data ?? []).map((m) => {
      const p = (Array.isArray(m.profiles) ? m.profiles[0] : m.profiles) as { full_name?: string; email?: string } | null;
      return { user_id: m.user_id, name: p?.full_name || p?.email || "Usuário" };
    }),
    categories: (categories.data ?? []) as QuickOptions["categories"],
    accounts: accounts.data ?? [],
    customers: customers.data ?? [],
    currentUnitId: s.unitId ?? s.units[0]?.id ?? null,
    currentUserId: s.user.id,
  };
}
