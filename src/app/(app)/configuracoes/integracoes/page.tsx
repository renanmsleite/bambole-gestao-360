import type { Metadata } from "next";
import Link from "next/link";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { PROVIDERS } from "@/lib/integrations/catalog";
import { displayStatus, type ConnRow } from "@/modules/integracoes/status";

export const metadata: Metadata = { title: "Integrações" };
export const dynamic = "force-dynamic";

export default async function IntegrationsPage() {
  const s = await getSession();
  if (!can(s.permissions, "integracoes")) return <EmptyState title="Sem acesso à Central de integrações" />;
  const supabase = await createClient();
  const [{ data: conns }, { data: tray }, { data: runs }] = await Promise.all([
    supabase.from("integration_connections").select("*").eq("org_id", s.org.id),
    supabase.from("ecommerce_connections").select("status").eq("org_id", s.org.id).maybeSingle(),
    supabase.from("integration_runs").select("provider, status, started_at").eq("org_id", s.org.id).order("started_at", { ascending: false }).limit(300),
  ]);
  const byP = new Map((conns ?? []).map((c) => [c.provider, c as ConnRow]));
  const lastRun = new Map<string, { status: string; started_at: string }>();
  for (const r of runs ?? []) if (!lastRun.has(r.provider)) lastRun.set(r.provider, r);
  const groups = [...new Set(PROVIDERS.map((p) => p.category))];
  return (
    <div className="grid gap-4">
      <p className="max-w-3xl text-[13px] text-muted">Cada integração mostra o que faz, o que precisa e o que não faz. Nenhuma aparece como conectada sem que o servidor tenha falado com a plataforma e recebido resposta válida. Credenciais ficam cifradas no servidor e nunca voltam para o navegador.</p>
      {groups.map((g) => (
        <div key={g}><p className="mb-2 text-[12px] font-medium uppercase tracking-wide text-muted">{g}</p>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{PROVIDERS.filter((p) => p.category === g).map((p) => {
            const c = byP.get(p.id), st = displayStatus(p.id, c, { trayConnected: tray?.status === "conectado" }), lr = lastRun.get(p.id);
            return (
              <Link key={p.id} href={`/configuracoes/integracoes/${p.id}`} className="block"><Card className="h-full transition-colors hover:bg-surface-2"><CardContent className="grid gap-1.5 py-3">
                <div className="flex items-start justify-between gap-2"><p className="font-medium">{p.name}</p><Badge variant={st.tone}>{st.label}</Badge></div>
                <p className="text-[12px] text-muted">{p.purpose}</p>
                <p className="text-[11px] text-muted">{c?.account_label ? `${c.account_label} · ` : ""}{c?.last_sync_at ? `última sincronização ${formatDateTime(c.last_sync_at)}` : "nunca sincronizada"}
                  {lr?.status === "erro" ? " · última execução com erro" : ""}{c?.auto_sync ? " · automática" : ""}</p>
              </CardContent></Card></Link>); })}</div></div>))}
    </div>
  );
}
