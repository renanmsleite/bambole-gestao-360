import { getSession } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { can } from "@/lib/permissions";
import { supplierNav } from "@/modules/loja/queries";
import { notebooks } from "@/modules/controles/queries";
import { AppShell } from "@/components/layout/app-shell";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const s = await getSession();
  const supabase = await createClient();
  // Lembretes vencidos desta pessoa viram notificação a cada navegação (o agendador diário cobre quem não abriu a plataforma)
  await supabase.rpc("process_due_reminders");
  const [{ count }, suppliers, books] = await Promise.all([
    supabase.from("notifications").select("id", { count: "exact", head: true }).eq("org_id", s.org.id).is("read_at", null),
    // O menu não pode derrubar o sistema: sem a lista, ele aparece sem os fornecedores
    can(s.permissions, "financeiro") ? supplierNav(s.org.id).catch(() => []) : [],
    can(s.permissions, "controles") ? notebooks(s.org.id).catch(() => []) : [],
  ]);
  return (
    <AppShell ctx={{
      user: s.user, org: { id: s.org.id, name: s.org.name }, orgs: s.orgs, role: s.role, units: s.units, unitId: s.unitId,
      unitLocked: Boolean(s.membershipUnitId), permissions: s.permissions, unreadNotifications: count ?? 0, suppliers: suppliers.filter((x) => x.active), notebooks: books,
    }}>
      {children}
    </AppShell>
  );
}
