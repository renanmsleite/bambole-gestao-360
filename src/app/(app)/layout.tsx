import { getSession } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { AppShell } from "@/components/layout/app-shell";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const s = await getSession();
  const supabase = await createClient();
  const { count } = await supabase.from("notifications").select("id", { count: "exact", head: true })
    .eq("org_id", s.org.id).is("read_at", null);
  return (
    <AppShell ctx={{
      user: s.user, org: { id: s.org.id, name: s.org.name }, orgs: s.orgs, role: s.role, units: s.units, unitId: s.unitId,
      unitLocked: Boolean(s.membershipUnitId), permissions: s.permissions, unreadNotifications: count ?? 0,
    }}>
      {children}
    </AppShell>
  );
}
