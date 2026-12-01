import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { formatDate, formatDateTime } from "@/lib/format";
import { CHECKLIST_CATEGORY, RUN_STATUS } from "@/lib/people";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { loadPeople } from "@/modules/agenda/queries";
import { ReassignRun, RunItem, RunStatus } from "@/modules/equipe/ui/controls";

export const metadata: Metadata = { title: "Checklist" };

export default async function RunPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const s = await getSession();
  const supabase = await createClient();
  const [{ data: run }, items, people] = await Promise.all([
    supabase.from("checklist_runs").select("id, name, category, day, due_time, status, assigned_to, started_at, completed_at, completed_by, notes").eq("id", id).eq("org_id", s.org.id).maybeSingle(),
    supabase.from("checklist_run_items").select("id, text, required, done, done_by, done_at, note, position").eq("run_id", id).order("position"),
    loadPeople(s.org.id)]);
  if (!run) notFound();
  const nameOf = new Map(people.map((p) => [p.id, p.name]));
  const mgr = can(s.permissions, "equipe.gestao", "edit");
  const canRun = !run.assigned_to || run.assigned_to === s.user.id || mgr;
  const locked = ["concluido", "nao_realizado"].includes(run.status);
  const list = items.data ?? [];
  const pending = list.filter((i) => i.required && !i.done).length;
  return (
    <div className="grid max-w-3xl gap-3">
      <Link href={`/equipe/checklists?dia=${run.day}`} className="text-[12px] text-muted hover:underline">← Checklists de {formatDate(run.day)}</Link>
      <Card><CardHeader><CardTitle>{run.name}</CardTitle><Badge variant={run.status === "concluido" ? "success" : run.status === "nao_realizado" ? "warning" : "outline"}>{RUN_STATUS[run.status]}</Badge></CardHeader>
        <CardContent className="grid gap-3 pt-2">
          <div className="flex flex-wrap items-center gap-2 text-[12px] text-muted">{CHECKLIST_CATEGORY[run.category]} · {formatDate(run.day)}{run.due_time ? ` · até ${run.due_time.slice(0, 5)}` : ""} · Responsável:
            {mgr && !locked ? <ReassignRun id={run.id} assigned={run.assigned_to} people={people} /> : <span className="text-foreground">{run.assigned_to ? nameOf.get(run.assigned_to) : "qualquer pessoa da equipe"}</span>}</div>
          {!canRun && <p className="rounded-md bg-surface-2 px-3 py-2 text-[12px]">Só o responsável ou a gestão marca os itens deste checklist.</p>}
          <ul className="divide-y divide-border">{list.map((i) => <RunItem key={i.id} id={i.id} text={i.text} required={i.required} done={i.done} note={i.note} canRun={canRun} locked={locked}
            doneBy={i.done && i.done_at ? `${nameOf.get(i.done_by ?? "") ?? ""} · ${formatDateTime(i.done_at)}` : null} />)}</ul>
          {run.status === "nao_realizado" && run.notes && <p className="text-[13px]"><span className="text-muted">Motivo: </span>{run.notes}</p>}
          {run.completed_at && <p className="text-[12px] text-muted">{run.status === "concluido" ? "Concluído" : "Encerrado"} por {nameOf.get(run.completed_by ?? "") ?? "—"} em {formatDateTime(run.completed_at)}</p>}
          <div className="flex items-center justify-between gap-2 border-t border-border pt-3">
            <span className="text-[12px] text-muted">{locked ? "" : pending ? `${pending} item(ns) obrigatório(s) pendente(s)` : "Itens obrigatórios feitos"}</span>
            <RunStatus id={run.id} status={run.status} canRun={canRun} canReopen={mgr} /></div>
        </CardContent></Card>
    </div>
  );
}
