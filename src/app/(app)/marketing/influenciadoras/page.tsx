import type { Metadata } from "next";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { todayISO } from "@/lib/format";
import { loadMkOptions, opts } from "@/modules/marketing/queries";
import { InfluencersView, type InfluencerRow, type PartnershipRow } from "@/modules/marketing/ui/influencers";

export const metadata: Metadata = { title: "Influenciadoras" };
const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));

export default async function InfluencersPage({ searchParams }: { searchParams: Promise<{ id?: string }> }) {
  const s = await getSession();
  const { id } = await searchParams;
  const supabase = await createClient();
  const [inf, par, del, o] = await Promise.all([
    supabase.from("influencers").select("*").eq("org_id", s.org.id).order("active", { ascending: false }).order("name"),
    supabase.from("influencer_partnerships").select("*, campaigns(name)").eq("org_id", s.org.id).order("start_date", { ascending: false, nullsFirst: true }),
    supabase.from("influencer_deliverables").select("id, partnership_id, description, format, due_date, delivered_at, url, status").eq("org_id", s.org.id).order("due_date"),
    loadMkOptions(s.org.id),
  ]);
  const rows = (inf.data ?? []).map((r) => ({ ...r, fee_reference: num(r.fee_reference) })) as InfluencerRow[];
  const partnerships: PartnershipRow[] = (par.data ?? []).map((p) => ({ ...p, fee: Number(p.fee), barter_value: Number(p.barter_value), attributed_revenue: num(p.attributed_revenue),
    campaign: ((Array.isArray(p.campaigns) ? p.campaigns[0] : p.campaigns) as { name: string } | null)?.name ?? null,
    deliverables: (del.data ?? []).filter((d) => d.partnership_id === p.id) }));
  return <InfluencersView rows={rows} partnerships={partnerships} campaigns={opts(o.campaigns)} selectedId={id} orgId={s.org.id} today={todayISO()}
    canCreate={can(s.permissions, "marketing", "create")} canEdit={can(s.permissions, "marketing", "edit")} />;
}
