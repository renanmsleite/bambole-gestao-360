import type { Metadata } from "next";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { todayISO } from "@/lib/format";
import { BarterControl, type BarterInfluencer } from "@/modules/marketing/ui/barter";

export const metadata: Metadata = { title: "Permutas das influencers" };

export default async function BarterPage({ searchParams }: { searchParams: Promise<{ id?: string }> }) {
  const s = await getSession();
  const { id } = await searchParams;
  const supabase = await createClient();
  const [inf, par, del, mov] = await Promise.all([
    supabase.from("influencers").select("id, name, instagram, phone, active").eq("org_id", s.org.id).order("active", { ascending: false }).order("name"),
    supabase.from("influencer_partnerships").select("*").eq("org_id", s.org.id).order("start_date", { ascending: false, nullsFirst: false }),
    supabase.from("influencer_deliverables").select("id, partnership_id, description, format, due_date, delivered_at, url, status").eq("org_id", s.org.id).order("delivered_at", { ascending: false, nullsFirst: false }),
    supabase.from("influencer_barter_moves").select("id, influencer_id, partnership_id, move_date, kind, amount, description").eq("org_id", s.org.id).order("move_date", { ascending: false }),
  ]);
  const rows: BarterInfluencer[] = (inf.data ?? []).map((i) => ({
    ...i,
    packages: (par.data ?? []).filter((p) => p.influencer_id === i.id && p.status !== "cancelada").map((p) => ({
      ...p, fee: Number(p.fee), barter_value: Number(p.barter_value), attributed_revenue: p.attributed_revenue === null ? null : Number(p.attributed_revenue),
      posts: (del.data ?? []).filter((d) => d.partnership_id === p.id && d.status !== "cancelada"),
    })),
    moves: (mov.data ?? []).filter((m) => m.influencer_id === i.id).map((m) => ({ ...m, amount: Number(m.amount) })),
  }));
  return <BarterControl rows={rows} selectedId={id} today={todayISO()}
    canCreate={can(s.permissions, "marketing", "create")} canEdit={can(s.permissions, "marketing", "edit")} canDelete={can(s.permissions, "marketing", "delete")} />;
}
