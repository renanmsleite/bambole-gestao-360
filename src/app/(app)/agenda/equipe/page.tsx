import type { Metadata } from "next";
import { getSession } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { loadPeople, loadProjects, TASK_SELECT, withSubtaskCounts } from "@/modules/agenda/queries";
import { TaskViews, type ViewTask } from "@/modules/agenda/ui/task-views";

export const metadata: Metadata = { title: "Tarefas da equipe" };

export default async function TeamTasksPage() {
  const s = await getSession();
  const supabase = await createClient();
  const [tasks, people, projects] = await Promise.all([
    supabase.from("tasks").select(TASK_SELECT).eq("org_id", s.org.id).is("parent_id", null).neq("status", "caixa_entrada").order("due_date", { nullsFirst: false }).limit(1500),
    loadPeople(s.org.id), loadProjects(s.org.id)]);
  const rows = await withSubtaskCounts(s.org.id, (tasks.data ?? []) as unknown as ViewTask[]);
  const open = rows.filter((t) => !["concluida", "cancelada"].includes(t.status));
  const today = new Date().toISOString().slice(0, 10);
  const load = people.map((p) => ({ ...p, n: open.filter((t) => t.assigned_to === p.id).length, late: open.filter((t) => t.assigned_to === p.id && t.due_date && t.due_date < today).length })).filter((p) => p.n > 0);
  return (
    <div className="grid gap-3">
      {load.length > 0 && <div className="flex flex-wrap gap-2 text-[12px]">{load.map((p) => <span key={p.id} className="rounded-full border border-border px-3 py-1">{p.name}: {p.n} abertas{p.late ? <span className="text-danger"> · {p.late} atrasadas</span> : null}</span>)}
        {open.filter((t) => !t.assigned_to).length > 0 && <span className="rounded-full border border-warning/50 px-3 py-1">Sem responsável: {open.filter((t) => !t.assigned_to).length}</span>}</div>}
      <TaskViews tasks={rows} opts={{ people, projects }} />
    </div>
  );
}
