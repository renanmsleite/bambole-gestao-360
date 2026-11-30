import type { Metadata } from "next";
import Link from "next/link";
import { getSession } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { formatDate, todayISO } from "@/lib/format";
import { DEPARTMENT_LABEL, describeRecurrence, type Recurrence } from "@/lib/productivity";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { loadPeople, loadProjects } from "@/modules/agenda/queries";
import { TaskDialogButton } from "@/modules/agenda/ui/task-dialog";

export const metadata: Metadata = { title: "Rotinas recorrentes" };

export default async function RoutinesPage() {
  const s = await getSession();
  const supabase = await createClient();
  const [{ data }, people, projects] = await Promise.all([
    supabase.from("tasks").select("id, title, status, due_date, assigned_to, department, recurrence, series_id, completed_at").eq("org_id", s.org.id).not("recurrence", "is", null).order("due_date", { ascending: false }).limit(2000),
    loadPeople(s.org.id), loadProjects(s.org.id)]);
  // Uma linha por série: a ocorrência aberta (ou a última), com histórico de conclusões
  const series = new Map<string, NonNullable<typeof data>[number][]>();
  for (const t of data ?? []) { const k = t.series_id ?? t.id; series.set(k, [...(series.get(k) ?? []), t]); }
  const today = todayISO();
  const rows = [...series.values()].map((ts) => {
    const open = ts.filter((t) => !["concluida", "cancelada"].includes(t.status)).sort((a, b) => (a.due_date ?? "").localeCompare(b.due_date ?? ""))[0];
    const doneList = ts.filter((t) => t.status === "concluida");
    return { cur: open ?? ts[0]!, open: Boolean(open), done: doneList.length, last: doneList.map((t) => t.completed_at).filter(Boolean).sort().at(-1) ?? null };
  }).sort((a, b) => (a.cur.due_date ?? "9").localeCompare(b.cur.due_date ?? "9"));
  return (
    <Card><CardHeader><div><CardTitle>Rotinas recorrentes</CardTitle><CardDescription>Abertura e fechamento de caixa, conferência de vencimentos, postagens, contagem de estoque, reunião semanal… Ao concluir uma ocorrência, a próxima é criada automaticamente com o checklist zerado.</CardDescription></div>
      <TaskDialogButton title="Nova rotina" opts={{ people, projects }} init={{ due_date: today, recurrence: { freq: "weekly", interval: 1 } }} trigger={<Button size="sm">Nova rotina</Button>} /></CardHeader>
      <CardContent className="pt-2">{rows.length === 0 ? <p className="text-[13px] text-muted">Nenhuma rotina. Crie uma tarefa com repetição.</p> : (
        <ul className="divide-y divide-border">{rows.map(({ cur, open, done, last }) => <li key={cur.id} className="flex flex-wrap items-center gap-3 py-2 text-[13px]">
          <div className="min-w-60 flex-1"><Link href={`/agenda/tarefas/${cur.id}`} className="font-medium hover:underline">{cur.title}</Link>
            <p className="text-[12px] text-muted">{describeRecurrence(cur.recurrence as Recurrence)} · {people.find((p) => p.id === cur.assigned_to)?.name ?? "sem responsável"}{cur.department ? ` · ${DEPARTMENT_LABEL[cur.department]}` : ""}</p></div>
          <span className={`text-[12px] ${open && cur.due_date && cur.due_date < today ? "text-danger" : "text-muted"}`}>{open ? `próxima: ${cur.due_date ? formatDate(cur.due_date) : "—"}` : "série encerrada"}</span>
          <span className="w-44 text-right text-[11px] text-muted">{done} concluída(s){last ? ` · última ${formatDate(last)}` : ""}</span></li>)}</ul>)}</CardContent></Card>
  );
}
