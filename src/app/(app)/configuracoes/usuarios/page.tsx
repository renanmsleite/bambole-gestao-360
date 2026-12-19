import type { Metadata } from "next";
import { getSession } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { can } from "@/lib/permissions";
import { EmptyState } from "@/components/ui/empty-state";
import { MembersManager } from "@/modules/configuracoes/ui/members-manager";

export const metadata: Metadata = { title: "Usuários" };

export default async function UsersPage() {
  const s = await getSession();
  if (!can(s.permissions, "configuracoes.usuarios")) return <EmptyState title="Sem acesso a usuários" />;
  const supabase = await createClient();
  const [{ data: members }, { data: catalog }, { data: overrides }] = await Promise.all([
    supabase.from("memberships").select("id, user_id, role, unit_id, job_title, active, created_at, profiles:user_id(full_name, email)").eq("org_id", s.org.id).eq("is_api", false).order("created_at"),
    supabase.from("permission_catalog").select("key, label, module").order("sort_order"),
    supabase.from("member_permissions").select("membership_id, permission_key, can_view, can_create, can_edit, can_delete, can_export"),
  ]);
  const rows = (members ?? []).map((m) => {
    const p = (Array.isArray(m.profiles) ? m.profiles[0] : m.profiles) as { full_name?: string; email?: string } | null;
    return { id: m.id, user_id: m.user_id, role: m.role, unit_id: m.unit_id, job_title: m.job_title, active: m.active,
      name: p?.full_name || p?.email || "Usuário", email: p?.email ?? "" };
  });
  return <MembersManager members={rows} units={s.units} me={s.user.id} myRole={s.role} catalog={catalog ?? []} overrides={overrides ?? []}
    canCreate={can(s.permissions, "configuracoes.usuarios", "create")} canEdit={can(s.permissions, "configuracoes.usuarios", "edit")} />;
}
