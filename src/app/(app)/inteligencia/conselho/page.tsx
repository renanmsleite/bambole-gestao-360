import type { Metadata } from "next";
import Link from "next/link";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/format";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { isSpecialist, SPECIALIST_BY_ID } from "@/lib/intelligence/specialists";
import { CouncilForm, DeleteCouncil } from "@/modules/inteligencia/ui/controls";

export const metadata: Metadata = { title: "Conselho estratégico" };

export default async function CouncilPage() {
  const s = await getSession();
  if (!can(s.permissions, "ia.conselho")) return <EmptyState title="Sem acesso ao Conselho estratégico" />;
  const supabase = await createClient();
  const { data } = await supabase.from("ai_council_sessions").select("id, problem, specialists, status, tasks_created, created_at").eq("org_id", s.org.id).order("created_at", { ascending: false }).limit(30);
  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_360px]">
      <Card><CardHeader><CardTitle>Nova reunião do conselho</CardTitle></CardHeader>
        <CardContent className="pt-2">{can(s.permissions, "ia.conselho", "create") ? <CouncilForm /> : <p className="text-[13px] text-muted">Seu perfil pode ver, mas não pedir análises.</p>}
          <p className="mt-3 text-[12px] text-muted">A resposta traz diagnóstico, dados utilizados, problemas, riscos, oportunidades, recomendações, prioridades, plano de ação e indicadores. Os especialistas usam só os dados do seu perfil; itens do plano viram tarefas apenas com a sua confirmação.</p></CardContent></Card>
      <Card><CardHeader><CardTitle>Minhas análises</CardTitle></CardHeader>
        <CardContent className="grid gap-1 pt-1 text-[13px]">
          {(data ?? []).length === 0 ? <p className="text-muted">Nenhuma análise ainda.</p> : (data ?? []).map((c) => (
            <div key={c.id} className="flex items-start justify-between gap-2 border-t border-border pt-1.5 first:border-0 first:pt-0">
              <Link href={`/inteligencia/conselho/${c.id}`} className="min-w-0 flex-1"><span className="block font-medium">{c.problem}{c.status === "erro" ? " (resposta fora do formato)" : ""}</span>
                <span className="block text-[11px] text-muted">{formatDateTime(c.created_at)} · {(c.specialists as string[]).map((x) => isSpecialist(x) ? SPECIALIST_BY_ID[x].name : x).join(", ")}{c.tasks_created ? ` · ${c.tasks_created} tarefa(s)` : ""}</span></Link>
              <DeleteCouncil id={c.id} /></div>))}
        </CardContent></Card>
    </div>
  );
}
