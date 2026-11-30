import type { Metadata } from "next";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { CompetitorsView } from "@/modules/marketing/ui/competitors";

export const metadata: Metadata = { title: "Concorrência" };

export default async function CompetitorsPage() {
  const s = await getSession();
  const supabase = await createClient();
  const [c, o] = await Promise.all([
    supabase.from("competitors").select("*").eq("org_id", s.org.id).eq("active", true).order("name"),
    supabase.from("competitor_observations").select("*").eq("org_id", s.org.id).order("observed_on", { ascending: false }).limit(200),
  ]);
  return (
    <div>
      <CompetitorsView comps={c.data ?? []} obs={o.data ?? []} canCreate={can(s.permissions, "marketing", "create")} canEdit={can(s.permissions, "marketing", "edit")} />
      <p className="mt-3 text-[12px] text-subtle">Observações com validade vencida ficam marcadas como encerradas e não são tratadas como prática atual do concorrente.</p>
    </div>
  );
}
