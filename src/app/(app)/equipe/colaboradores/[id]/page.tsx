import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getSession } from "@/lib/session";
import { can, ROLE_LABELS, type AppRole } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { formatBRL, formatDate, todayISO, toNumber } from "@/lib/format";
import { addMonthsISO, CONTRACT_LABEL, DOC_CATEGORY, EMPLOYEE_STATUS, GOAL_STATUS, maskCpf, monthStart, REVIEW_CRITERIA, TIME_OFF_KIND, TIME_OFF_STATUS } from "@/lib/people";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { loadPeople } from "@/modules/agenda/queries";
import { EMPLOYEE_SELECT, loadEmployees, loadJobRoles, loadSellers, nameOf, type EmployeeRow } from "@/modules/equipe/queries";
import { compensationFields, employeeFields, goalFields, goalProgressFields, privateFields } from "@/modules/equipe/fields";
import { PeopleFormButton } from "@/modules/equipe/ui/form";
import { DeleteDocument, DocumentLink, DocumentUpload } from "@/modules/equipe/ui/controls";

export const metadata: Metadata = { title: "Ficha do colaborador" };
type Doc = { id: string; category: string; title: string; storage_path: string; confidential: boolean; visible_to_employee: boolean; expires_on: string | null; created_at: string };

export default async function EmployeeProfile({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const s = await getSession();
  const supabase = await createClient();
  const { data } = await supabase.from("employees").select(EMPLOYEE_SELECT).eq("id", id).eq("org_id", s.org.id).maybeSingle();
  if (!data) notFound();
  const e = data as unknown as EmployeeRow;
  const P = s.permissions, self = e.user_id === s.user.id, today = todayISO();
  const seePrivate = self || can(P, "equipe.dados_pessoais"), seePay = self || can(P, "equipe.remuneracao"), mgr = can(P, "equipe.gestao");
  const [priv, comp, goals, reviews, docs, offs, tasks, membership, perf, emps, roles, sellers, people] = await Promise.all([
    seePrivate ? supabase.from("employee_private").select("*").eq("employee_id", id).maybeSingle() : Promise.resolve({ data: null }),
    seePay ? supabase.from("employee_compensation").select("id, valid_from, base_salary, notes").eq("employee_id", id).order("valid_from", { ascending: false }) : Promise.resolve({ data: [] }),
    supabase.from("employee_goals").select("id, title, metric, target_value, current_value, due_on, status, progress_note").eq("employee_id", id).order("created_at", { ascending: false }),
    supabase.from("performance_reviews").select("id, period_label, review_date, overall, status, scores").eq("employee_id", id).order("review_date", { ascending: false }),
    supabase.from("employee_documents").select("id, category, title, storage_path, confidential, visible_to_employee, expires_on, created_at").eq("employee_id", id).order("created_at", { ascending: false }),
    supabase.from("time_off_requests").select("id, kind, starts_on, ends_on, days, status").eq("employee_id", id).order("starts_on", { ascending: false }).limit(10),
    e.user_id && can(P, "agenda") ? supabase.from("tasks").select("id, title, due_date, status").eq("org_id", s.org.id).eq("assigned_to", e.user_id).not("status", "in", "(concluida,cancelada)").order("due_date", { nullsFirst: false }).limit(10) : Promise.resolve({ data: [] }),
    e.user_id ? supabase.from("memberships").select("role, active").eq("org_id", s.org.id).eq("user_id", e.user_id).maybeSingle() : Promise.resolve({ data: null }),
    e.seller_id ? supabase.rpc("get_team_performance", { p_org: s.org.id, p_from: addMonthsISO(today, -11), p_to: today }) : Promise.resolve({ data: null }),
    loadEmployees(s.org.id), loadJobRoles(s.org.id), loadSellers(s.org.id), loadPeople(s.org.id),
  ]);
  const opts = { roles: roles.map((r) => [r.id, r.name] as [string, string]), units: s.units.map((u) => [u.id, u.name] as [string, string]), users: people.map((p) => [p.id, p.name] as [string, string]),
    sellers: sellers.map((x) => [x.id, x.name] as [string, string]), managers: emps.filter((x) => x.id !== id).map((x) => [x.id, nameOf(x)] as [string, string]) };
  const manager = emps.find((x) => x.id === e.manager_id);
  const p = priv.data as Record<string, string | null> | null;
  const evol = ((perf.data as { evolucao?: { mes: string; seller_id: string; faturamento: number; vendas: number }[] } | null)?.evolucao ?? []).filter((x) => x.seller_id === e.seller_id);
  const maxFat = Math.max(1, ...evol.map((x) => toNumber(x.faturamento)));
  const responsibilities = [...(e.job_roles?.responsibilities ?? [])];
  const canDocs = can(P, "equipe.dados_pessoais", "create") || can(P, "equipe.gestao", "create");
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><Link href="/equipe/colaboradores" className="text-[12px] text-muted hover:underline">← Colaboradores</Link>
          <h2 className="text-lg font-semibold">{e.full_name}{e.display_name && <span className="text-muted"> ({e.display_name})</span>}</h2>
          <p className="text-[13px] text-muted">{e.job_roles?.name ?? "Sem cargo"} · {e.units?.name ?? "Sem unidade"} · {CONTRACT_LABEL[e.contract_type]} · <Badge variant={e.status === "ativo" ? "success" : "warning"}>{EMPLOYEE_STATUS[e.status]}</Badge></p></div>
        {can(P, "equipe", "edit") && <PeopleFormButton action="employee" title="Editar ficha" fields={employeeFields(opts)} row={e as unknown as Record<string, unknown> & { id: string }} trigger={<Button size="sm" variant="outline">Editar ficha</Button>} />}
      </div>
      <div className="grid gap-3 lg:grid-cols-3">
        <Card><CardHeader><CardTitle>Dados profissionais</CardTitle></CardHeader>
          <CardContent className="grid gap-1 pt-2 text-[13px]">
            {[["Admissão", e.hire_date ? formatDate(e.hire_date) : "—"], ["Desligamento", e.end_date ? formatDate(e.end_date) : null], ["Gestor(a)", manager ? nameOf(manager) : "—"],
              ["Horas semanais", e.weekly_hours ? `${e.weekly_hours}h` : "—"], ["E-mail de trabalho", e.work_email ?? "—"], ["Telefone de trabalho", e.work_phone ?? "—"]]
              .filter(([, v]) => v !== null).map(([k, v]) => <div key={k} className="flex justify-between gap-2"><span className="text-muted">{k}</span><span className="text-right">{v}</span></div>)}
            <div className="mt-2 border-t border-border pt-2"><span className="text-muted">Acesso à plataforma: </span>
              {membership.data ? <>{ROLE_LABELS[(membership.data as { role: AppRole }).role]}{can(P, "configuracoes.usuarios") && <> · <Link href="/configuracoes/usuarios" className="underline">permissões</Link></>}</> : "sem usuário vinculado"}</div>
          </CardContent></Card>
        <Card className="lg:col-span-2"><CardHeader><CardTitle>Cargo e responsabilidades</CardTitle></CardHeader>
          <CardContent className="pt-2 text-[13px]">
            {responsibilities.length === 0 && !e.responsibilities ? <p className="text-muted">Nenhuma responsabilidade registrada. Defina no cargo (Cargos e permissões) ou na ficha.</p> : <>
              {responsibilities.length > 0 && <ul className="list-disc pl-5">{responsibilities.map((r, i) => <li key={i}>{r}</li>)}</ul>}
              {e.responsibilities && <p className="mt-2 whitespace-pre-line">{e.responsibilities}</p>}</>}
          </CardContent></Card>
      </div>
      <div className="grid gap-3 lg:grid-cols-2">
        <Card><CardHeader><CardTitle>Metas</CardTitle>{mgr && <PeopleFormButton action="goal" title="Nova meta" fields={goalFields([[e.id, nameOf(e)]])} defaults={{ employee_id: e.id, metric: "numero", status: "em_andamento" }} trigger={<Button size="sm" variant="outline">Nova meta</Button>} />}</CardHeader>
          <CardContent className="pt-2 text-[13px]">{(goals.data ?? []).length === 0 ? <p className="text-muted">Sem metas individuais.{e.seller_id ? " As metas de venda ficam em Desempenho comercial." : ""}</p> : (
            <ul className="divide-y divide-border">{(goals.data ?? []).map((g) => { const pct = Math.min(100, Math.round((100 * toNumber(g.current_value)) / Math.max(toNumber(g.target_value), 0.01))); return (
              <li key={g.id} className="py-2"><div className="flex justify-between gap-2"><span>{g.title}</span><Badge variant={g.status === "atingida" ? "success" : g.status === "em_andamento" ? "outline" : "warning"}>{GOAL_STATUS[g.status]}</Badge></div>
                <div className="mt-1 h-1.5 rounded-full bg-surface-2"><div className="h-1.5 rounded-full bg-primary" style={{ width: `${pct}%` }} /></div>
                <div className="mt-1 flex justify-between text-[11px] text-muted"><span>{pct}%{g.due_on ? ` · prazo ${formatDate(g.due_on)}` : ""}{g.progress_note ? ` · ${g.progress_note}` : ""}</span>
                  {(self || mgr) && g.status === "em_andamento" && <PeopleFormButton action="goalProgress" title="Atualizar progresso" columns={1} fields={goalProgressFields} row={g as unknown as Record<string, unknown> & { id: string }} trigger={<button className="underline">atualizar</button>} />}</div></li>); })}</ul>)}
            {e.seller_id && <Link href="/equipe/desempenho" className="mt-2 block text-[12px] underline">Ver desempenho comercial e metas de venda →</Link>}
          </CardContent></Card>
        <Card><CardHeader><CardTitle>Histórico de desempenho</CardTitle><Link href="/equipe/avaliacoes" className="text-[12px] underline">avaliações</Link></CardHeader>
          <CardContent className="grid gap-3 pt-2 text-[13px]">
            {e.seller_id && evol.length > 0 && <div><p className="mb-1 text-[12px] text-muted">Faturamento mensal (12 meses)</p>
              <div className="flex h-24 items-end gap-1" role="img" aria-label="Faturamento mensal">{evol.map((x) => (
                <div key={x.mes} className="group relative flex flex-1 flex-col items-center justify-end">
                  <div className="w-full rounded-t-sm bg-primary/80" style={{ height: `${Math.max(2, (toNumber(x.faturamento) / maxFat) * 88)}px` }} title={`${x.mes}: ${formatBRL(x.faturamento)} em ${x.vendas} venda(s)`} />
                  <span className="mt-0.5 text-[9px] text-muted">{x.mes.slice(5)}</span></div>))}</div></div>}
            {(reviews.data ?? []).length === 0 ? <p className="text-muted">Nenhuma avaliação {self ? "compartilhada com você" : "visível"}.</p> : (
              <ul className="divide-y divide-border">{(reviews.data ?? []).map((r) => <li key={r.id} className="flex justify-between py-1.5"><span>{r.period_label} <span className="text-[11px] text-muted">· {formatDate(r.review_date)}{r.status === "rascunho" ? " · rascunho" : ""}</span></span>
                <span className="tabular" title={REVIEW_CRITERIA.filter(([k]) => (r.scores as Record<string, number>)[k]).map(([k, l]) => `${l}: ${(r.scores as Record<string, number>)[k]}`).join(" · ")}>{r.overall ? `${Number(r.overall).toFixed(1)} / 5` : "—"}</span></li>)}</ul>)}
          </CardContent></Card>
      </div>
      <Card><CardHeader><CardTitle>Documentos {self && !can(P, "equipe.dados_pessoais") ? "liberados para você" : "autorizados"}</CardTitle>{canDocs && <DocumentUpload orgId={s.org.id} employeeId={e.id} canConfidential={can(P, "equipe.dados_pessoais", "create")} />}</CardHeader>
        <CardContent className="pt-2 text-[13px]">{(docs.data ?? []).length === 0 ? <p className="text-muted">Nenhum documento que você possa ver.</p> : (
          <ul className="divide-y divide-border">{(docs.data as Doc[]).map((d) => <li key={d.id} className="flex items-center justify-between gap-2 py-1.5">
            <span>{d.title} <span className="text-[11px] text-muted">· {DOC_CATEGORY[d.category]}{d.confidential ? " · confidencial" : ""}{!d.visible_to_employee ? " · oculto ao titular" : ""}{d.expires_on ? ` · vence ${formatDate(d.expires_on)}` : ""}</span></span>
            <span className="flex"><DocumentLink path={d.storage_path} label={d.title} />{can(P, "equipe.dados_pessoais", "delete") && <DeleteDocument id={d.id} path={d.storage_path} />}</span></li>)}</ul>)}</CardContent></Card>
      <div className="grid gap-3 lg:grid-cols-2">
        {seePrivate && <Card><CardHeader><CardTitle>Dados pessoais <span className="text-[11px] font-normal text-muted">· confidencial</span></CardTitle>
          {(self || can(P, "equipe.dados_pessoais", "edit")) && <PeopleFormButton action="private" title="Dados pessoais" description="Visíveis só para você e para quem tem a permissão Dados pessoais e documentos." fields={privateFields} row={p ? { ...p, id: e.id } : null} targetId={e.id} trigger={<Button size="sm" variant="outline">{p ? "Editar" : "Preencher"}</Button>} />}</CardHeader>
          <CardContent className="grid gap-1 pt-2 text-[13px]">{!p ? <p className="text-muted">Não preenchido.</p> : [["CPF", maskCpf(p.cpf)], ["Nascimento", p.birth_date ? formatDate(p.birth_date) : "—"], ["Telefone pessoal", p.personal_phone ?? "—"],
            ["E-mail pessoal", p.personal_email ?? "—"], ["Endereço", p.address ?? "—"], ["Emergência", [p.emergency_name, p.emergency_phone].filter(Boolean).join(" · ") || "—"]].map(([k, v]) => <div key={k} className="flex justify-between gap-2"><span className="text-muted">{k}</span><span className="text-right">{v}</span></div>)}</CardContent></Card>}
        {seePay && <Card><CardHeader><CardTitle>Remuneração <span className="text-[11px] font-normal text-muted">· confidencial</span></CardTitle>
          {can(P, "equipe.remuneracao", "edit") && <PeopleFormButton action="compensation" title="Registrar remuneração" fields={compensationFields} defaults={{ valid_from: monthStart(today) }} targetId={e.id} trigger={<Button size="sm" variant="outline">Registrar</Button>} />}</CardHeader>
          <CardContent className="pt-2 text-[13px]">{(comp.data ?? []).length === 0 ? <p className="text-muted">Sem registro.</p> : (
            <ul className="divide-y divide-border">{(comp.data ?? []).map((c) => <li key={c.id} className="flex justify-between py-1.5"><span>desde {formatDate(c.valid_from)}{c.notes ? <span className="text-[11px] text-muted"> · {c.notes}</span> : null}</span><span className="tabular">{formatBRL(c.base_salary)}</span></li>)}</ul>)}
            {e.seller_id && <Link href="/equipe/comissoes" className="mt-2 block text-[12px] underline">Comissões →</Link>}</CardContent></Card>}
        <Card><CardHeader><CardTitle>Folgas e férias</CardTitle><Link href="/equipe/ausencias" className="text-[12px] underline">ver todas</Link></CardHeader>
          <CardContent className="pt-2 text-[13px]">{(offs.data ?? []).length === 0 ? <p className="text-muted">Nada registrado{!self && !mgr ? " que você possa ver" : ""}.</p> : (
            <ul className="divide-y divide-border">{(offs.data ?? []).map((o) => <li key={o.id} className="flex justify-between py-1.5"><span>{TIME_OFF_KIND[o.kind]} · {formatDate(o.starts_on)} a {formatDate(o.ends_on)} ({o.days}d)</span><Badge variant={o.status === "aprovado" ? "success" : o.status === "solicitado" ? "warning" : "outline"}>{TIME_OFF_STATUS[o.status]}</Badge></li>)}</ul>)}
            <Link href={`/equipe/jornada?colaborador=${e.id}`} className="mt-2 block text-[12px] underline">Jornada registrada →</Link></CardContent></Card>
        {can(P, "agenda") && e.user_id && <Card><CardHeader><CardTitle>Tarefas abertas</CardTitle><Link href="/agenda/equipe" className="text-[12px] underline">tarefas da equipe</Link></CardHeader>
          <CardContent className="pt-2 text-[13px]">{(tasks.data ?? []).length === 0 ? <p className="text-muted">Nenhuma tarefa aberta.</p> : (
            <ul className="divide-y divide-border">{(tasks.data ?? []).map((t) => <li key={t.id} className="flex justify-between py-1.5"><Link href={`/agenda/tarefas/${t.id}`} className="hover:underline">{t.title}</Link><span className={`text-[12px] ${t.due_date && t.due_date < today ? "text-danger" : "text-muted"}`}>{t.due_date ? formatDate(t.due_date) : "sem prazo"}</span></li>)}</ul>)}</CardContent></Card>}
      </div>
    </div>
  );
}
