import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { toPermissionMap, type AppRole, type PermissionMap, type PermissionRow } from "@/lib/permissions";

export const ORG_COOKIE = "bb_org";
export const UNIT_COOKIE = "bb_unit";

export interface SessionContext {
  user: { id: string; email: string; name: string; avatarUrl: string | null };
  org: { id: string; name: string; timezone: string; working_weekdays: number[] };
  orgs: { id: string; name: string }[];
  role: AppRole;
  membershipUnitId: string | null;
  units: { id: string; name: string }[];
  unitId: string | null; // unidade selecionada (null = todas)
  permissions: PermissionMap;
}

/** Contexto da sessão (cacheado por requisição). Redireciona se não houver acesso. */
export const getSession = cache(async (): Promise<SessionContext> => {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  // Login criado com senha provisória: nada abre antes da troca
  if (user.user_metadata?.must_change_password === true) redirect("/auth/redefinir-senha");

  const { data: memberships, error } = await supabase
    .from("memberships")
    .select("org_id, role, unit_id, organizations(id, name, timezone, working_weekdays)")
    .eq("user_id", user.id)
    .eq("active", true);
  if (error) throw new Error("Não foi possível carregar seus acessos.");
  if (!memberships || memberships.length === 0) redirect("/onboarding");

  const cookieStore = await cookies();
  const preferred = cookieStore.get(ORG_COOKIE)?.value;
  const current = memberships.find((m) => m.org_id === preferred) ?? memberships[0]!;
  const orgRow = (Array.isArray(current.organizations) ? current.organizations[0] : current.organizations) as
    { id: string; name: string; timezone: string; working_weekdays: number[] };

  const [{ data: profile }, { data: perms }, { data: units }] = await Promise.all([
    supabase.from("profiles").select("full_name, avatar_url").eq("id", user.id).maybeSingle(),
    supabase.rpc("my_permissions", { p_org: current.org_id }),
    supabase.from("units").select("id, name").eq("org_id", current.org_id).eq("active", true).order("name"),
  ]);

  const allowedUnits = (units ?? []).filter((u) => !current.unit_id || u.id === current.unit_id);
  const unitCookie = cookieStore.get(UNIT_COOKIE)?.value;
  const unitId = current.unit_id ?? (allowedUnits.some((u) => u.id === unitCookie) ? unitCookie! : null);

  return {
    user: { id: user.id, email: user.email ?? "", name: profile?.full_name || user.email || "Usuário", avatarUrl: profile?.avatar_url ?? null },
    org: orgRow,
    orgs: memberships.map((m) => {
      const o = (Array.isArray(m.organizations) ? m.organizations[0] : m.organizations) as { id: string; name: string };
      return { id: o.id, name: o.name };
    }),
    role: current.role as AppRole,
    membershipUnitId: current.unit_id,
    units: allowedUnits,
    unitId,
    permissions: toPermissionMap((perms ?? []) as PermissionRow[]),
  };
});
