import type { Metadata } from "next";
import Link from "next/link";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { formatDate, todayISO } from "@/lib/format";
import { DEPARTMENT_LABEL, PROJECT_STATUS } from "@/lib/productivity";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { loadPeople } from "@/modules/agenda/queries";
import { ProjectButton } from "@/modules/agenda/ui/projects";

export const metadata: Metadata = { title: "Projetos" };
const BORDER: Record<string, string> = { primary: "border-l-primary", info: "border-l-info", success: "border-l-success", warning: "border-l-warning", danger: "border-l-danger", accent: "border-l-accent" };

export default async function ProjectsPage() {
  const s = await getSession();
  const supabase = await createClient();
  const [{ data }, people, tasks] = await Promise.all([
    supabase.from("projects").select("*").eq("org_id", s.org.id).order("status").order("due_on", { nullsFirst: false }),
    loadPeople(s.org.id), supabase.from("tasks").select("project_id, status, due_date").eq("org_id", s.org.id).not("project_id", "is", null).is("parent_id", null).limit(5000)]);
  const today = todayISO();
  const stat = (id: string) => { const t = (tasks.data ?? []).filter((x) => x.project_id === id); const done = t.filter((x) => x.status === "concluida").length, valid = t.filter((x) => x.status !== "cancelada").length;
    return { total: valid, done, late: t.filter((x) => !["concluida", "cancelada"].includes(x.status) && x.due_date && x.due_date < today).length }; };
  return (
    <Card><CardHeader><div><CardTitle>Projetos</CardTitle><CardDescription>Campanhas, coleções, reformas, expansão, e-commerce, treinamentos. Comece de um modelo (Natal, Black Bambolê, Nova coleção, Organização financeira, Reforma, Expansão, E-commerce, Treinamento) ou em branco.</CardDescription></div>
      {can(s.permissions, "agenda", "create") && <ProjectButton people={people} />}</CardHeader>
      <CardContent className="pt-2">{(data ?? []).length === 0 ? <p className="text-[13px] text-muted">Nenhum projeto ainda.</p> : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{data!.map((p) => { const st = stat(p.id); const pct = st.total ? Math.round((100 * st.done) / st.total) : 0; return (
          <Link key={p.id} href={`/agenda/projetos/${p.id}`} className={`rounded-lg border border-border border-l-4 bg-surface p-3 hover:border-primary ${BORDER[p.color] ?? "border-l-primary"}`}>
            <div className="flex items-start justify-between gap-2"><span className="font-medium">{p.name}</span><Badge variant={PROJECT_STATUS[p.status]?.v}>{PROJECT_STATUS[p.status]?.l}</Badge></div>
            <p className="mt-1 text-[12px] text-muted">{[p.department && DEPARTMENT_LABEL[p.department], people.find((x) => x.id === p.owner_id)?.name, p.due_on && `até ${formatDate(p.due_on)}`].filter(Boolean).join(" · ")}</p>
            <div className="mt-2 h-1.5 rounded-full bg-surface-2"><div className="h-1.5 rounded-full bg-success" style={{ width: `${pct}%` }} /></div>
            <p className="mt-1 text-[11px] text-muted">{st.done}/{st.total} tarefas · {pct}%{st.late ? <span className="text-danger"> · {st.late} atrasada(s)</span> : null}</p>
          </Link>); })}</div>)}</CardContent></Card>
  );
}
