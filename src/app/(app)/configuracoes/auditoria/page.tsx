import type { Metadata } from "next";
import { getSession } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { can } from "@/lib/permissions";
import { EmptyState } from "@/components/ui/empty-state";
import { AuditTable } from "@/modules/configuracoes/ui/audit-table";

export const metadata: Metadata = { title: "Auditoria" };
const PAGE = 200;

export default async function AuditPage({ searchParams }: { searchParams: Promise<{ antes?: string }> }) {
  const s = await getSession();
  if (!can(s.permissions, "configuracoes.auditoria")) return <EmptyState title="Sem acesso à auditoria" />;
  const { antes } = await searchParams;
  const supabase = await createClient();
  let q = supabase.from("audit_logs").select("id, table_name, record_id, action, actor_id, changed, old_data, new_data, created_at")
    .eq("org_id", s.org.id).order("id", { ascending: false }).limit(PAGE);
  if (antes && /^\d+$/.test(antes)) q = q.lt("id", Number(antes));
  const [{ data: logs }, { data: members }] = await Promise.all([
    q, supabase.from("memberships").select("user_id, profiles:user_id(full_name, email)").eq("org_id", s.org.id),
  ]);
  const names = Object.fromEntries((members ?? []).map((m) => {
    const p = (Array.isArray(m.profiles) ? m.profiles[0] : m.profiles) as { full_name?: string; email?: string } | null;
    return [m.user_id, p?.full_name || p?.email || "Usuário"];
  }));
  const rows = (logs ?? []).map((l) => ({ ...l, id: String(l.id), actor: l.actor_id ? names[l.actor_id] ?? "Usuário removido" : "Sistema" }));
  const nextCursor = rows.length === PAGE ? rows[rows.length - 1]!.id : null;
  return <AuditTable rows={rows} nextCursor={nextCursor} canExport={can(s.permissions, "configuracoes.auditoria", "export")} isFirstPage={!antes} />;
}
