import type { Metadata } from "next";
import Link from "next/link";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { formatDate, todayISO } from "@/lib/format";
import { addDaysISO, CHECKLIST_CATEGORY, mondayOf, RUN_STATUS, SHIFT_KIND, TIME_OFF_KIND } from "@/lib/people";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { loadEmployees, nameOf } from "@/modules/equipe/queries";
import { SimpleAction } from "@/modules/equipe/ui/controls";

export const metadata: Metadata = { title: "Equipe" };

export default async function EquipeOverview() {
  const s = await getSession();
  const supabase = await createClient();
  const today = todayISO(), P = s.permissions, mgr = can(P, "equipe.gestao"), docs = can(P, "equipe.dados_pessoais");
  await supabase.rpc("generate_checklist_runs", { p_org: s.org.id, p_day: today });
  const [emps, shiftsToday, offToday, pending, runs, myShifts, ann, reads, assigns, expiring] = await Promise.all([
    loadEmployees(s.org.id),
    supabase.from("shifts").select("employee_id, kind, starts_at, ends_at").eq("org_id", s.org.id).eq("day", today),
    supabase.from("time_off_requests").select("employee_id, kind").eq("org_id", s.org.id).eq("status", "aprovado").lte("starts_on", today).gte("ends_on", today),
    mgr ? supabase.from("time_off_requests").select("id", { count: "exact", head: true }).eq("org_id", s.org.id).eq("status", "solicitado") : Promise.resolve({ count: 0 }),
    supabase.from("checklist_runs").select("id, name, category, status, due_time, assigned_to").eq("org_id", s.org.id).eq("day", today).order("due_time", { nullsFirst: false }),
    supabase.from("shifts").select("day, kind, starts_at, ends_at, employees!inner(user_id)").eq("org_id", s.org.id).eq("employees.user_id", s.user.id).gte("day", today).lte("day", addDaysISO(today, 6)).order("day"),
    supabase.from("announcements").select("id, title, requires_ack, published_at").eq("org_id", s.org.id).not("published_at", "is", null).order("published_at", { ascending: false }).limit(20),
    supabase.from("announcement_reads").select("announcement_id, acknowledged_at").eq("user_id", s.user.id),
    supabase.from("training_assignments").select("track_id, due_on, training_tracks(title)").eq("user_id", s.user.id),
    docs ? supabase.from("employee_documents").select("id, title, expires_on, employee_id").eq("org_id", s.org.id).not("expires_on", "is", null).lte("expires_on", addDaysISO(today, 30)).order("expires_on") : Promise.resolve({ data: [] }),
  ]);
  const byId = new Map(emps.map((e) => [e.id, e]));
  const me = emps.find((e) => e.user_id === s.user.id);
  const readMap = new Map((reads.data ?? []).map((r) => [r.announcement_id, r.acknowledged_at]));
  const unread = (ann.data ?? []).filter((a) => !readMap.has(a.id) || (a.requires_ack && !readMap.get(a.id)));
  const runRows = runs.data ?? [];
  const nowHM = new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });
  const late = runRows.filter((r) => !["concluido", "nao_realizado"].includes(r.status) && r.due_time && r.due_time.slice(0, 5) < nowHM);
  const myRuns = runRows.filter((r) => r.assigned_to === s.user.id && !["concluido", "nao_realizado"].includes(r.status));
  const working = (shiftsToday.data ?? []).filter((x) => x.kind !== "folga");
  const off = offToday.data ?? [];
  // Treinamentos atribuídos e ainda não concluídos (todas as aulas)
  const trackIds = (assigns.data ?? []).map((a) => a.track_id);
  const [lessons, prog] = trackIds.length ? await Promise.all([
    supabase.from("training_lessons").select("id, track_id").in("track_id", trackIds),
    supabase.from("training_progress").select("lesson_id").eq("user_id", s.user.id)]) : [{ data: [] }, { data: [] }];
  const doneSet = new Set((prog.data ?? []).map((p) => p.lesson_id));
  const openTrainings = (assigns.data ?? []).filter((a) => { const ls = (lessons.data ?? []).filter((l) => l.track_id === a.track_id); return ls.length === 0 || ls.some((l) => !doneSet.has(l.id)); });

  return (
    <div className="grid gap-3">
      {!me && <Card><CardContent className="flex flex-wrap items-center justify-between gap-3 py-4 text-[13px]">
        <span>Você ainda não tem ficha de colaborador. Sem ela não dá para registrar jornada nem pedir folgas.{can(P, "equipe", "create") ? " Crie as fichas a partir dos usuários da plataforma:" : " Peça à gestão para criar a sua."}</span>
        {can(P, "equipe", "create") && <SimpleAction action="importMembers" label="Criar fichas dos usuários" variant="default" />}</CardContent></Card>}
      <div className="grid gap-3 lg:grid-cols-3">
        <Card><CardHeader><CardTitle>Para você</CardTitle>{me && <Link href={`/equipe/colaboradores/${me.id}`} className="text-[12px] underline">minha ficha</Link>}</CardHeader>
          <CardContent className="grid gap-1.5 pt-2 text-[13px]">
            <Link href="/equipe/checklists" className="flex justify-between hover:underline"><span>Checklists seus hoje</span><span className="tabular">{myRuns.length}</span></Link>
            <Link href="/equipe/comunicados" className={`flex justify-between hover:underline ${unread.length ? "text-warning" : ""}`}><span>Comunicados não lidos</span><span className="tabular">{unread.length}</span></Link>
            <Link href="/equipe/universidade" className="flex justify-between hover:underline"><span>Treinamentos pendentes</span><span className="tabular">{openTrainings.length}</span></Link>
            <Link href="/equipe/jornada" className="hover:underline">Registrar jornada →</Link>
            <div className="mt-1 border-t border-border pt-2 text-[12px] text-muted">Seus próximos dias:{(myShifts.data ?? []).length === 0 ? " sem escala publicada." : ""}</div>
            {(myShifts.data ?? []).map((x, i) => <div key={i} className="flex justify-between text-[12px]"><span>{formatDate(x.day)}</span><span>{x.kind === "folga" ? "Folga" : `${x.starts_at?.slice(0, 5)}–${x.ends_at?.slice(0, 5)}${x.kind !== "trabalho" ? ` · ${SHIFT_KIND[x.kind]}` : ""}`}</span></div>)}
          </CardContent></Card>
        <Card><CardHeader><CardTitle>Hoje na loja</CardTitle><Link href={`/equipe/escalas?semana=${mondayOf(today)}`} className="text-[12px] underline">escala</Link></CardHeader>
          <CardContent className="grid gap-1 pt-2 text-[13px]">
            {working.length === 0 ? <p className="text-muted">Nenhum turno lançado para hoje.</p> : working.map((x, i) => { const e = byId.get(x.employee_id); return e ? <div key={i} className="flex justify-between"><span>{nameOf(e)}</span><span className="tabular text-muted">{x.starts_at?.slice(0, 5)}–{x.ends_at?.slice(0, 5)}</span></div> : null; })}
            {off.map((x, i) => { const e = byId.get(x.employee_id); return e ? <div key={`o${i}`} className="flex justify-between text-muted"><span>{nameOf(e)}</span><span>{TIME_OFF_KIND[x.kind]}</span></div> : null; })}
          </CardContent></Card>
        <Card><CardHeader><CardTitle>Checklists de hoje</CardTitle><Link href="/equipe/checklists" className="text-[12px] underline">ver todos</Link></CardHeader>
          <CardContent className="grid gap-1 pt-2 text-[13px]">
            {runRows.length === 0 ? <p className="text-muted">Nenhum checklist agendado para hoje.{mgr && <> <Link href="/equipe/checklists/modelos" className="underline">Configurar modelos</Link>.</>}</p>
              : runRows.map((r) => <Link key={r.id} href={`/equipe/checklists/${r.id}`} className="flex items-center justify-between gap-2 hover:underline"><span className="truncate">{r.name}<span className="text-[11px] text-muted"> · {CHECKLIST_CATEGORY[r.category]}</span></span>
                <Badge variant={r.status === "concluido" ? "success" : late.some((l) => l.id === r.id) ? "danger" : r.status === "nao_realizado" ? "warning" : "outline"}>{late.some((l) => l.id === r.id) ? "Atrasado" : RUN_STATUS[r.status]}</Badge></Link>)}
          </CardContent></Card>
      </div>
      {mgr && <div className="grid gap-3 lg:grid-cols-3">
        <Card><CardHeader><CardTitle>Equipe</CardTitle><Link href="/equipe/colaboradores" className="text-[12px] underline">colaboradores</Link></CardHeader>
          <CardContent className="grid gap-1.5 pt-2 text-[13px]">
            <div className="flex justify-between"><span>Ativos</span><span className="tabular">{emps.filter((e) => e.status === "ativo").length}</span></div>
            <div className="flex justify-between"><span>Afastados</span><span className="tabular">{emps.filter((e) => e.status === "afastado").length}</span></div>
            <div className="flex justify-between"><span>Sem cargo definido</span><span className="tabular">{emps.filter((e) => !e.job_role_id).length}</span></div>
            <div className="flex justify-between"><span>Sem acesso à plataforma</span><span className="tabular">{emps.filter((e) => !e.user_id).length}</span></div>
          </CardContent></Card>
        <Card><CardHeader><CardTitle>Decisões pendentes</CardTitle></CardHeader>
          <CardContent className="grid gap-1.5 pt-2 text-[13px]">
            <Link href="/equipe/ausencias" className={`flex justify-between hover:underline ${pending.count ? "text-warning" : ""}`}><span>Folgas e férias para aprovar</span><span className="tabular">{pending.count ?? 0}</span></Link>
            <Link href="/equipe/checklists" className={`flex justify-between hover:underline ${late.length ? "text-danger" : ""}`}><span>Checklists atrasados hoje</span><span className="tabular">{late.length}</span></Link>
          </CardContent></Card>
        {docs && <Card><CardHeader><CardTitle>Documentos vencendo (30 dias)</CardTitle><Link href="/equipe/documentos" className="text-[12px] underline">documentos</Link></CardHeader>
          <CardContent className="grid gap-1 pt-2 text-[13px]">{(expiring.data ?? []).length === 0 ? <p className="text-muted">Nada vencendo.</p>
            : (expiring.data as { id: string; title: string; expires_on: string; employee_id: string }[]).map((d) => <Link key={d.id} href={`/equipe/colaboradores/${d.employee_id}`} className={`flex justify-between hover:underline ${d.expires_on < today ? "text-danger" : ""}`}>
              <span className="truncate">{d.title} · {byId.get(d.employee_id) ? nameOf(byId.get(d.employee_id)!) : ""}</span><span className="tabular">{formatDate(d.expires_on)}</span></Link>)}</CardContent></Card>}
      </div>}
    </div>
  );
}
