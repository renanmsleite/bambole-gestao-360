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
}

/** Dados de apoio dos formulários de cadastro rápido (cada consulta respeita o RLS). */
export async function getQuickOptions(): Promise<QuickOptions> {
  const s = await getSession();
  const supabase = await createClient();
  const org = s.org.id;
  const [channels, brands, members, categories, accounts, customers] = await Promise.all([
    supabase.from("sales_channels").select("id, name").eq("org_id", org).eq("active", true).order("sort_order"),
    supabase.from("brands").select("id, name").eq("org_id", org).eq("active", true).order("name"),
    supabase.from("memberships").select("user_id, profiles:user_id(full_name, email)").eq("org_id", org).eq("active", true),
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
  return {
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
