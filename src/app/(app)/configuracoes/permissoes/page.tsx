import type { Metadata } from "next";
import { getSession } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { can } from "@/lib/permissions";
import { EmptyState } from "@/components/ui/empty-state";
import { PermissionMatrix } from "@/modules/configuracoes/ui/permission-matrix";

export const metadata: Metadata = { title: "Permissões" };

export default async function PermissionsPage() {
  const s = await getSession();
  if (!can(s.permissions, "configuracoes.usuarios")) return <EmptyState title="Sem acesso" />;
  const supabase = await createClient();
  const [{ data: catalog }, { data: rows }] = await Promise.all([
    supabase.from("permission_catalog").select("key, label, description, module").order("sort_order"),
    supabase.from("role_permissions").select("role, permission_key, can_view, can_create, can_edit, can_delete, can_export").eq("org_id", s.org.id),
  ]);
  return <PermissionMatrix catalog={catalog ?? []} rows={rows ?? []} editable={can(s.permissions, "configuracoes.usuarios", "edit")} />;
}
