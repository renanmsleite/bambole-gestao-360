import type { Metadata } from "next";
import { getSession } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { can } from "@/lib/permissions";
import { RepsView } from "@/modules/compras/ui/reps-view";

export const metadata: Metadata = { title: "Representantes" };

export default async function RepsPage() {
  const s = await getSession();
  const supabase = await createClient();
  const [reps, links, sups] = await Promise.all([
    supabase.from("sales_reps").select("*").eq("org_id", s.org.id).order("name"),
    supabase.from("supplier_reps").select("supplier_id, rep_id").eq("org_id", s.org.id),
    supabase.from("suppliers").select("id, name").eq("org_id", s.org.id).eq("active", true).order("name"),
  ]);
  return <RepsView suppliers={sups.data ?? []} canEdit={can(s.permissions, "compras", "edit")}
    rows={(reps.data ?? []).map((r) => ({ ...r, supplier_ids: (links.data ?? []).filter((l) => l.rep_id === r.id).map((l) => l.supplier_id as string) }))} />;
}
