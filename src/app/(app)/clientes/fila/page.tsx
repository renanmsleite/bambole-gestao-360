import type { Metadata } from "next";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { todayISO } from "@/lib/format";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { consentMap, TASK_SELECT, TaskTable, type TaskRow } from "@/modules/crm/tasks";
import { GenerateQueueButton } from "@/modules/crm/ui/queue-button";

export const metadata: Metadata = { title: "Fila do dia" };

export default async function QueuePage({ searchParams }: { searchParams: Promise<{ vendedor?: string }> }) {
  const { vendedor } = await searchParams;
  const s = await getSession();
  const supabase = await createClient();
  const today = todayISO();
  let q = supabase.from("crm_tasks").select(TASK_SELECT).eq("org_id", s.org.id).eq("status", "pendente").neq("source", "pos_venda").lte("due_date", today).order("due_date").limit(300);
  if (vendedor) q = q.eq("seller_id", vendedor);
  const [{ data }, done, sellers] = await Promise.all([q,
    supabase.from("crm_tasks").select(TASK_SELECT).eq("org_id", s.org.id).neq("source", "pos_venda").in("status", ["feita", "sem_resposta"]).gte("done_at", today + "T00:00:00-03:00").order("done_at", { ascending: false }).limit(100),
    supabase.from("sellers").select("id, name").eq("org_id", s.org.id).eq("active", true).order("name")]);
  const rows = (data ?? []) as unknown as TaskRow[], doneRows = (done.data ?? []) as unknown as TaskRow[];
  const consents = await consentMap(rows.map((r) => r.customers?.id).filter(Boolean) as string[]);
  const ai = Boolean(process.env.ANTHROPIC_API_KEY), canAct = can(s.permissions, "crm", "create");
  return (
    <div className="grid gap-3">
      <Card><CardHeader><div><CardTitle>Fila de relacionamento de hoje</CardTitle>
        <CardDescription>Recompra, reativação, novidades da marca preferida, upgrade de tamanho, ofertas de estoque parado e aniversários, cruzados com o estoque real. Até 30 contatos por dia, um por cliente.</CardDescription></div>
        {canAct && <GenerateQueueButton />}</CardHeader>
        <CardContent className="pt-0">
          {sellers.data && sellers.data.length > 0 && <form className="mb-2 flex items-center gap-2 text-[13px]"><span className="text-muted">Vendedor(a):</span>
            <select name="vendedor" defaultValue={vendedor ?? ""} className="h-8 rounded-md border border-border bg-surface px-2"><option value="">Todos</option>{sellers.data.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
            <button className="h-8 rounded-md border border-border px-3">Filtrar</button></form>}
          <TaskTable rows={rows} consents={consents} store={s.org.name} ai={ai} canAct={canAct} today={today} />
        </CardContent></Card>
      <Card><CardHeader><CardTitle>Feitos hoje ({doneRows.length})</CardTitle></CardHeader>
        <CardContent className="pt-0"><TaskTable rows={doneRows} consents={{}} store={s.org.name} ai={false} canAct={false} today={today} /></CardContent></Card>
    </div>
  );
}
