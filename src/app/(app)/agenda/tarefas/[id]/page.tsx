import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getSession } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { formatDate, formatDateTime } from "@/lib/format";
import { DEPARTMENT_LABEL, PRIORITY_LABEL, STATUS_LABEL, describeRecurrence, type Recurrence } from "@/lib/productivity";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { loadPeople, loadProjects } from "@/modules/agenda/queries";
import { Checklist, Comments, Dependencies, Subtasks, TaskHeaderActions } from "@/modules/agenda/ui/task-detail";

export const metadata: Metadata = { title: "Tarefa" };

export default async function TaskPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const s = await getSession();
  const supabase = await createClient();
  const { data: t } = await supabase.from("tasks").select("*, projects(id, name)").eq("id", id).eq("org_id", s.org.id).maybeSingle();
  if (!t) notFound();
  const [subs, checklist, comments, deps, dependents, candidates, people, projects, files] = await Promise.all([
    supabase.from("tasks").select("id, title, status, assigned_to").eq("parent_id", id).order("created_at"),
    supabase.from("task_checklist_items").select("id, text, done").eq("task_id", id).order("position"),
    supabase.from("task_comments").select("id, body, created_by, created_at").eq("task_id", id).order("created_at"),
    supabase.from("task_dependencies").select("depends_on, tasks!task_dependencies_depends_on_fkey(id, title, status)").eq("task_id", id),
    supabase.from("task_dependencies").select("task_id, tasks!task_dependencies_task_id_fkey(id, title, status)").eq("depends_on", id),
    supabase.from("tasks").select("id, title").eq("org_id", s.org.id).neq("id", id).not("status", "in", "(concluida,cancelada)").order("created_at", { ascending: false }).limit(300),
    loadPeople(s.org.id), loadProjects(s.org.id),
    supabase.from("attachments").select("id", { count: "exact", head: true }).eq("entity_type", "task").eq("entity_id", id),
  ]);
  const name = (u: string | null) => people.find((p) => p.id === u)?.name ?? "—";
  const one = <T,>(x: unknown) => (Array.isArray(x) ? x[0] : x) as T | null;
  const { data: parent } = t.parent_id ? await supabase.from("tasks").select("id, title").eq("id", t.parent_id).maybeSingle() : { data: null };
  const proj = one<{ id: string; name: string }>(t.projects);
  type Ref = { id: string; title: string; status: string };
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link href={parent ? `/agenda/tarefas/${parent.id}` : "/agenda/equipe"} className="text-[12px] text-muted hover:underline">← {parent ? `Subtarefa de: ${parent.title}` : "Tarefas"}</Link>
          <h2 className="text-lg font-semibold">{t.title}</h2>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-[12px] text-muted">
            <Badge variant={t.status === "concluida" ? "success" : t.status === "cancelada" ? "outline" : "info"}>{STATUS_LABEL[t.status]}</Badge>
            <Badge variant={t.priority === "urgente" ? "danger" : t.priority === "alta" ? "warning" : "outline"}>{PRIORITY_LABEL[t.priority]}</Badge>
            <span>Responsável: {name(t.assigned_to)}</span>{t.department && <span>· {DEPARTMENT_LABEL[t.department]}</span>}
            {proj && <Link href={`/agenda/projetos/${proj.id}`} className="underline">· {proj.name}</Link>}
            <span>· Prazo: {t.due_date ? `${formatDate(t.due_date)}${t.due_time ? ` ${String(t.due_time).slice(0, 5)}` : ""}` : "—"}</span>
            {t.recurrence && <span>· {describeRecurrence(t.recurrence as Recurrence)}</span>}
            <span>· Criada em {formatDateTime(t.created_at)} por {name(t.created_by)}</span>{t.completed_at && <span>· Concluída em {formatDateTime(t.completed_at)}</span>}
            {(t.tags as string[]).map((g) => <Badge key={g} variant="outline">{g}</Badge>)}
          </div>
        </div>
        <TaskHeaderActions orgId={s.org.id} opts={{ people, projects }} task={{ id, title: t.title, description: t.description, status: t.status, priority: t.priority, due_date: t.due_date, due_time: t.due_time,
          assigned_to: t.assigned_to, department: t.department, project_id: t.project_id, parent_id: t.parent_id, recurrence: t.recurrence as Recurrence | null, tags: t.tags }} />
      </div>
      <div className="grid gap-3 lg:grid-cols-[1fr_380px]">
        <div className="grid content-start gap-3">
          <Card><CardHeader><CardTitle>Descrição</CardTitle></CardHeader><CardContent className="pt-2"><p className="whitespace-pre-wrap text-[13px]">{t.description || <span className="text-muted">Sem descrição.</span>}</p>
            {(files.count ?? 0) > 0 && <p className="mt-2 text-[12px] text-muted">{files.count} anexo(s) — use o botão Anexos.</p>}</CardContent></Card>
          {!t.parent_id && <Card><CardHeader><CardTitle>Subtarefas</CardTitle></CardHeader><CardContent className="pt-2"><Subtasks parent={{ id, department: t.department, assigned_to: t.assigned_to }} items={subs.data ?? []} opts={{ people, projects }} /></CardContent></Card>}
          <Card><CardHeader><CardTitle>Comentários</CardTitle></CardHeader><CardContent className="pt-2">
            <Comments taskId={id} items={(comments.data ?? []).map((c) => ({ id: c.id, body: c.body, at: c.created_at, author: name(c.created_by) }))} /></CardContent></Card>
        </div>
        <div className="grid content-start gap-3">
          <Card><CardHeader><CardTitle>Checklist</CardTitle></CardHeader><CardContent className="pt-2"><Checklist taskId={id} items={checklist.data ?? []} /></CardContent></Card>
          <Card><CardHeader><CardTitle>Dependências</CardTitle></CardHeader><CardContent className="pt-2">
            <Dependencies taskId={id} deps={(deps.data ?? []).map((d) => one<Ref>(d.tasks)!).filter(Boolean)} dependents={(dependents.data ?? []).map((d) => one<Ref>(d.tasks)!).filter(Boolean)} candidates={candidates.data ?? []} /></CardContent></Card>
        </div>
      </div>
    </div>
  );
}
