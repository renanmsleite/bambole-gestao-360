import type { Metadata } from "next";
import { getSession } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { can } from "@/lib/permissions";
import { GoalsManager } from "@/modules/configuracoes/ui/goals-manager";

export const metadata: Metadata = { title: "Metas" };

export default async function GoalsPage() {
  const s = await getSession();
  const supabase = await createClient();
  const { data } = await supabase.from("sales_goals").select("id, month, amount, unit_id, notes, units(name)").eq("org_id", s.org.id).order("month", { ascending: false });
  const rows = (data ?? []).map((g) => ({
    id: g.id, month: g.month, amount: Number(g.amount), notes: g.notes, unit_id: g.unit_id,
    unit: ((Array.isArray(g.units) ? g.units[0] : g.units) as { name: string } | null)?.name ?? "Empresa (todas)",
  }));
  return <GoalsManager goals={rows} units={s.units} canCreate={can(s.permissions, "configuracoes.metas", "create")}
    canDelete={can(s.permissions, "configuracoes.metas", "delete")} />;
}
