import type { Metadata } from "next";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { todayISO } from "@/lib/format";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { consentMap, TASK_SELECT, TaskTable, type TaskRow } from "@/modules/crm/tasks";

export const metadata: Metadata = { title: "Pós-venda" };

export default async function PostSalePage() {
  const s = await getSession();
  const supabase = await createClient();
  const today = todayISO(), in7 = new Date(Date.parse(today + "T12:00:00Z") + 7 * 864e5).toISOString().slice(0, 10);
  const [pend, next, done, org] = await Promise.all([
    supabase.from("crm_tasks").select(TASK_SELECT).eq("org_id", s.org.id).eq("source", "pos_venda").eq("status", "pendente").lte("due_date", today).order("due_date").limit(300),
    supabase.from("crm_tasks").select(TASK_SELECT).eq("org_id", s.org.id).eq("source", "pos_venda").eq("status", "pendente").gt("due_date", today).lte("due_date", in7).order("due_date").limit(300),
    supabase.from("crm_tasks").select(TASK_SELECT).eq("org_id", s.org.id).eq("source", "pos_venda").in("status", ["feita", "sem_resposta"]).order("done_at", { ascending: false }).limit(50),
    supabase.from("organizations").select("crm_auto_post_sale, crm_thanks_days, crm_satisfaction_days").eq("id", s.org.id).single(),
  ]);
  const rows = (pend.data ?? []) as unknown as TaskRow[];
  const consents = await consentMap(rows.map((r) => r.customers?.id).filter(Boolean) as string[]);
  const ai = Boolean(process.env.ANTHROPIC_API_KEY), canAct = can(s.permissions, "crm", "create");
  const o = org.data;
  return (
    <div className="grid gap-3">
      <p className="text-[13px] text-muted">{o?.crm_auto_post_sale
        ? `Toda venda com cliente identificado cria um agradecimento (${o.crm_thanks_days === 0 ? "no mesmo dia" : `${o.crm_thanks_days} dia(s) depois`}) e uma pesquisa de satisfação ${o.crm_satisfaction_days} dias depois. Vendas importadas com mais de 30 dias não geram tarefas.`
        : "O pós-venda automático está desligado em Regras."} Novidades e reativação ficam na fila do dia.</p>
      <Card><CardHeader><div><CardTitle>Para fazer ({rows.length})</CardTitle><CardDescription>Hoje e atrasados.</CardDescription></div></CardHeader>
        <CardContent className="pt-0"><TaskTable rows={rows} consents={consents} store={s.org.name} ai={ai} canAct={canAct} today={today} /></CardContent></Card>
      <Card><CardHeader><CardTitle>Próximos 7 dias</CardTitle></CardHeader>
        <CardContent className="pt-0"><TaskTable rows={(next.data ?? []) as unknown as TaskRow[]} consents={{}} store={s.org.name} ai={false} canAct={false} today={today} /></CardContent></Card>
      <Card><CardHeader><CardTitle>Últimos concluídos</CardTitle></CardHeader>
        <CardContent className="pt-0"><TaskTable rows={(done.data ?? []) as unknown as TaskRow[]} consents={{}} store={s.org.name} ai={false} canAct={false} today={today} /></CardContent></Card>
    </div>
  );
}
