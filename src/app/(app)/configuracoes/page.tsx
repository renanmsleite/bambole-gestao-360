import type { Metadata } from "next";
import { getSession } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { can } from "@/lib/permissions";
import { OrgForm, OpsForm } from "@/modules/configuracoes/ui/org-forms";

export const metadata: Metadata = { title: "Configurações" };

export default async function OrgSettingsPage() {
  const s = await getSession();
  const supabase = await createClient();
  const { data: org } = await supabase.from("organizations").select("*").eq("id", s.org.id).single();
  if (!org) return null;
  const editable = can(s.permissions, "configuracoes", "edit");
  return (
    <div className="grid gap-6 xl:grid-cols-2">
      <OrgForm org={org} editable={editable} />
      <OpsForm org={org} editable={editable} />
    </div>
  );
}
