import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { formatDate } from "@/lib/format";
import { DEPARTMENT_LABEL, PROJECT_STATUS } from "@/lib/productivity";
import { Badge } from "@/components/ui/badge";
import { loadPeople, loadProjects, TASK_SELECT, withSubtaskCounts } from "@/modules/agenda/queries";
import { ProjectButton } from "@/modules/agenda/ui/projects";
import { TaskViews, type ViewTask } from "@/modules/agenda/ui/task-views";

export const metadata: Metadata = { title: "Projeto" };

export default async function ProjectPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const s = await getSession();
  const supabase = await createClient();
  const { data: p } = await supabase.from("projects").select("*").eq("id", id).eq("org_id", s.org.id).maybeSingle();
  if (!p) notFound();
  const [tasks, people, projects, notes, events] = await Promise.all([
    supabase.from("tasks").select(TASK_SELECT).eq("project_id", id).is("parent_id", null).order("due_date", { nullsFirst: false }).limit(800),
    loadPeople(s.org.id), loadProjects(s.org.id),
    supabase.from("notes").select("id, title, updated_at").eq("project_id", id).order("updated_at", { ascending: false }).limit(10),
    supabase.from("calendar_events").select("id, title, starts_at").eq("project_id", id).order("starts_at").limit(10)]);
  const rows = await withSubtaskCounts(s.org.id, (tasks.data ?? []) as unknown as ViewTask[]);
  const valid = rows.filter((t) => t.status !== "cancelada"), done = valid.filter((t) => t.status === "concluida").length;
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div><Link href="/agenda/projetos" className="text-[12px] text-muted hover:underline">← Projetos</Link>
          <h2 className="flex items-center gap-2 text-lg font-semibold">{p.name} <Badge variant={PROJECT_STATUS[p.status]?.v}>{PROJECT_STATUS[p.status]?.l}</Badge></h2>
          <p className="text-[13px] text-muted">{[p.department && DEPARTMENT_LABEL[p.department], `responsável: ${people.find((x) => x.id === p.owner_id)?.name ?? "—"}`, p.start_on && `${formatDate(p.start_on)} a ${p.due_on ? formatDate(p.due_on) : "—"}`,
            `${done}/${valid.length} tarefas concluídas`].filter(Boolean).join(" · ")}</p>
          {p.description && <p className="mt-1 max-w-3xl whitespace-pre-wrap text-[13px]">{p.description}</p>}
          {((notes.data ?? []).length > 0 || (events.data ?? []).length > 0) && <p className="mt-1 text-[12px] text-muted">
            {(notes.data ?? []).map((n) => <Link key={n.id} href={`/agenda/anotacoes?id=${n.id}`} className="mr-2 underline">{n.title}</Link>)}
            {(events.data ?? []).map((e) => <span key={e.id} className="mr-2">{formatDate(e.starts_at)} {e.title}</span>)}</p>}
        </div>
        {can(s.permissions, "agenda", "edit") && <ProjectButton people={people} project={p} />}
      </div>
      <TaskViews tasks={rows} opts={{ people, projects }} defaults={{ project_id: id, department: p.department ?? "" }} />
    </div>
  );
}
