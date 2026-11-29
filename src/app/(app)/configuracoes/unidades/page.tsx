import type { Metadata } from "next";
import { getSession } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { can } from "@/lib/permissions";
import { UnitsManager } from "@/modules/configuracoes/ui/units-manager";

export const metadata: Metadata = { title: "Unidades" };

export default async function UnitsPage() {
  const s = await getSession();
  const supabase = await createClient();
  const { data } = await supabase.from("units").select("id, name, code, address, phone, active").eq("org_id", s.org.id).order("name");
  return <UnitsManager units={data ?? []} canCreate={can(s.permissions, "configuracoes", "create")} canEdit={can(s.permissions, "configuracoes", "edit")} />;
}
