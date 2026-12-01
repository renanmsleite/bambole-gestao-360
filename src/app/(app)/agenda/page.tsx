import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { formatBRL, formatDate, todayISO, toNumber } from "@/lib/format";
import { AGENDA_SOURCES, EVENT_LABEL, PRIORITY_LABEL, PRIORITY_RANK, STATUS_LABEL } from "@/lib/productivity";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { loadAgenda } from "@/modules/agenda/agenda-data";
import { TaskCheck } from "@/modules/agenda/ui/task-check";

export const metadata: Metadata = { title: "Meu Dia" };
type Decision = { label: string; detail: string; href: string };

export default async function MyDayPage({ searchParams }: { searchParams: Promise<{ id?: string }> }) {
  const { id } = await searchParams;
  if (id && /^[0-9a-f-]{36}$/i.test(id)) redirect(`/agenda/tarefas/${id}`); // links da busca global
  const s = await getSession();
  const supabase = await createClient();
  const today = todayISO(), me = s.user.id, P = s.permissions;
  const fin = can(P, "financeiro"), com = can(P, "comercial"), mk = can(P, "marketing"), crm = can(P, "crm"), wa = can(P, "whatsapp");
  const none = Promise.resolve({ data: null, count: null });
  const [agenda, myTasks, review, inbox, bills, overdueBills, goals, camps, crmToday, waPending, poApproval, mkApproval, waCamp, loyalty] = await Promise.all([
    loadAgenda(s.org.id, today, today),
    supabase.from("tasks").select("id, title, status, priority, due_date, due_time, projects(name)").eq("org_id", s.org.id).eq("assigned_to", me).not("status", "in", "(concluida,cancelada)").limit(300),
    supabase.from("tasks").select("id, title, assigned_to").eq("org_id", s.org.id).eq("created_by", me).eq("status", "em_revisao").limit(20),
    supabase.from("inbox_items").select("id", { count: "exact", head: true }).eq("org_id", s.org.id).eq("status", "novo"),
    fin ? supabase.from("financial_entries").select("id, kind, description, amount, paid_amount").eq("org_id", s.org.id).eq("status", "pendente").eq("due_date", today).order("kind").limit(50) : none,
    fin ? supabase.from("financial_entries").select("id", { count: "exact", head: true }).eq("org_id", s.org.id).eq("status", "pendente").eq("kind", "pagar").lt("due_date", today) : none,
    com ? supabase.rpc("get_goals_progress", { p_org: s.org.id, p_from: today, p_to: today }) : none,
    mk ? supabase.from("campaigns").select("id, name, ends_on, stage").eq("org_id", s.org.id).in("stage", ["em_andamento", "agendada"]).order("ends_on").limit(10) : none,
    crm ? supabase.from("crm_tasks").select("id", { count: "exact", head: true }).eq("org_id", s.org.id).eq("status", "pendente").lte("due_date", today) : none,
    wa ? supabase.from("wa_conversations").select("id, contact_name, last_inbound_at, last_outbound_at").eq("org_id", s.org.id).eq("status", "aberto").or(`assigned_user_id.eq.${me},assigned_user_id.is.null`).not("last_inbound_at", "is", null).limit(200) : none,
    can(P, "compras.aprovacao", "edit") ? supabase.from("purchase_orders").select("id, code").eq("org_id", s.org.id).eq("status", "aguardando_aprovacao").limit(20) : none,
    can(P, "marketing.aprovacao", "edit") ? supabase.from("creative_pieces").select("id", { count: "exact", head: true }).eq("org_id", s.org.id).eq("status", "em_aprovacao") : none,
    can(P, "whatsapp.campanhas", "edit") ? supabase.from("wa_campaigns").select("id, name").eq("org_id", s.org.id).eq("status", "aguardando_aprovacao").limit(10) : none,
    s.role === "proprietario" ? supabase.from("loyalty_programs").select("status").eq("org_id", s.org.id).eq("status", "aguardando_aprovacao").maybeSingle() : none,
  ]);
  const [myChecklists, timeOffPending] = await Promise.all([
    supabase.from("checklist_runs").select("id", { count: "exact", head: true }).eq("org_id", s.org.id).eq("day", today).eq("assigned_to", me).in("status", ["pendente", "em_andamento"]),
    can(P, "equipe.gestao", "edit") ? supabase.from("time_off_requests").select("id", { count: "exact", head: true }).eq("org_id", s.org.id).eq("status", "solicitado") : Promise.resolve({ count: 0 }),
  ]);
  type T = { id: string; title: string; status: string; priority: string; due_date: string | null; due_time: string | null; projects: { name: string } | null };
  const tasks = (myTasks.data ?? []) as unknown as T[];
  const overdue = tasks.filter((t) => t.due_date && t.due_date < today && t.status !== "caixa_entrada");
  const priority = tasks.filter((t) => t.status !== "caixa_entrada" && ((t.due_date && t.due_date <= today) || ["urgente", "alta"].includes(t.priority)))
    .sort((a, b) => PRIORITY_RANK[a.priority]! - PRIORITY_RANK[b.priority]! || (a.due_date ?? "9").localeCompare(b.due_date ?? "9")).slice(0, 10);
  const waiting = tasks.filter((t) => t.status === "aguardando");
  const events = agenda.filter((i) => i.origem !== "tarefa" && i.origem !== "financeiro");
  const billRows = (bills.data ?? []) as { id: string; kind: string; description: string; amount: number; paid_amount: number | null }[];
  const goalRows = ((goals.data ?? []) as { id: string; dimension: string; alvo: string | null; amount: number; realizado: number; period_type: string; dias_restantes: number }[]).filter((g) => g.dimension === "geral" || g.period_type === "mes").slice(0, 4);
  const waP = ((waPending.data ?? []) as { id: string; last_inbound_at: string; last_outbound_at: string | null }[]).filter((c) => !c.last_outbound_at || c.last_inbound_at > c.last_outbound_at);
  const decisions: Decision[] = [
    ...((poApproval.data ?? []) as { id: string; code: string }[]).map((p) => ({ label: `Aprovar pedido de compra ${p.code}`, detail: "Compras", href: `/compras/pedidos/${p.id}` })),
    ...(mkApproval.count ? [{ label: `${mkApproval.count} peça(s) de marketing aguardando aprovação`, detail: "Marketing Studio", href: "/marketing/estudio" }] : []),
    ...((waCamp.data ?? []) as { id: string; name: string }[]).map((c) => ({ label: `Aprovar campanha de WhatsApp “${c.name}”`, detail: "WhatsApp", href: `/whatsapp/campanhas/${c.id}` })),
    ...(loyalty.data ? [{ label: "Programa de fidelidade aguardando sua ativação", detail: "Benefício financeiro: só proprietários", href: "/clientes/fidelidade" }] : []),
    ...(timeOffPending.count ? [{ label: `${timeOffPending.count} pedido(s) de folga ou férias`, detail: "Equipe", href: "/equipe/ausencias" }] : []),
    ...((review.data ?? []) as { id: string; title: string }[]).map((t) => ({ label: `Revisar: ${t.title}`, detail: "Tarefa em revisão", href: `/agenda/tarefas/${t.id}` })),
  ];
  const hello = new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", timeZone: "America/Sao_Paulo" });
  const greet = Number(hello) < 12 ? "Bom dia" : Number(hello) < 18 ? "Boa tarde" : "Boa noite";
  const longDate = new Date(today + "T12:00:00Z").toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).replace(/^./, (c) => c.toUpperCase());
  const first = (s.user.name ?? "").split(" ")[0];
  return (
    <div className="grid gap-3">
      <div><h2 className="text-lg font-semibold">{greet}{first ? `, ${first}` : ""}</h2><p className="text-[13px] text-muted">{longDate}</p></div>
      <div className="grid gap-3 lg:grid-cols-3">
        <Card className="lg:col-span-2"><CardHeader><CardTitle>Tarefas prioritárias</CardTitle><Link href="/agenda/minhas-tarefas" className="text-[12px] underline">todas as minhas</Link></CardHeader>
          <CardContent className="pt-2">{priority.length === 0 ? <p className="text-[13px] text-muted">Nada urgente nem vencendo hoje.</p> : (
            <ul className="divide-y divide-border">{priority.map((t) => <li key={t.id} className="flex items-center gap-3 py-2 text-[13px]"><TaskCheck id={t.id} />
              <Link href={`/agenda/tarefas/${t.id}`} className="flex-1 hover:underline">{t.title}{t.projects?.name && <span className="text-[11px] text-muted"> · {t.projects.name}</span>}</Link>
              <span className={`text-[12px] ${t.due_date && t.due_date < today ? "text-danger" : "text-muted"}`}>{t.due_date ? (t.due_date === today ? `hoje${t.due_time ? ` ${t.due_time.slice(0, 5)}` : ""}` : formatDate(t.due_date)) : "sem prazo"}</span>
              <Badge variant={t.priority === "urgente" ? "danger" : t.priority === "alta" ? "warning" : "outline"}>{PRIORITY_LABEL[t.priority]}</Badge></li>)}</ul>)}</CardContent></Card>
        <Card><CardHeader><CardTitle>Compromissos de hoje</CardTitle><Link href="/agenda/semana" className="text-[12px] underline">agenda</Link></CardHeader>
          <CardContent className="pt-2">{events.length === 0 ? <p className="text-[13px] text-muted">Nenhum compromisso hoje.</p> : (
            <ul className="divide-y divide-border">{events.map((i) => <li key={i.origem + i.id} className="flex gap-2 py-1.5 text-[13px]"><span className="w-11 tabular text-[12px] text-muted">{i.hora ?? "dia"}</span>
              <Link href={i.link} className="flex-1 hover:underline">{i.titulo}<span className="block text-[11px] text-muted">{i.origem === "evento" ? EVENT_LABEL[i.tipo] : AGENDA_SOURCES[i.origem]}</span></Link></li>)}</ul>)}</CardContent></Card>
      </div>
      <div className="grid gap-3 lg:grid-cols-3">
        <Card><CardHeader><CardTitle>Decisões que precisam de você</CardTitle></CardHeader>
          <CardContent className="pt-2">{decisions.length === 0 ? <p className="text-[13px] text-muted">Nenhuma aprovação pendente.</p> : (
            <ul className="divide-y divide-border">{decisions.map((d, i) => <li key={i} className="py-1.5 text-[13px]"><Link href={d.href} className="hover:underline">{d.label}</Link><span className="block text-[11px] text-muted">{d.detail}</span></li>)}</ul>)}</CardContent></Card>
        <Card><CardHeader><CardTitle>Pendências</CardTitle></CardHeader>
          <CardContent className="grid gap-1.5 pt-2 text-[13px]">
            <Link href="/agenda/minhas-tarefas" className={`flex justify-between hover:underline ${overdue.length ? "text-danger" : ""}`}><span>Minhas tarefas atrasadas</span><span className="tabular">{overdue.length}</span></Link>
            <Link href="/agenda/minhas-tarefas?v=kanban" className="flex justify-between hover:underline"><span>Aguardando terceiros</span><span className="tabular">{waiting.length}</span></Link>
            <Link href="/equipe/checklists" className={`flex justify-between hover:underline ${myChecklists.count ? "text-warning" : ""}`}><span>Meus checklists de hoje</span><span className="tabular">{myChecklists.count ?? 0}</span></Link>
            <Link href="/agenda/caixa-de-entrada" className="flex justify-between hover:underline"><span>Caixa de entrada para organizar</span><span className="tabular">{inbox.count ?? 0}</span></Link>
            {wa && <Link href="/whatsapp/atendimentos?f=pendentes" className={`flex justify-between hover:underline ${waP.length ? "text-warning" : ""}`}><span>WhatsApp aguardando resposta</span><span className="tabular">{waP.length}</span></Link>}
            {fin && <Link href="/financeiro/contas-a-pagar" className={`flex justify-between hover:underline ${(overdueBills.count ?? 0) ? "text-danger" : ""}`}><span>Contas a pagar vencidas</span><span className="tabular">{overdueBills.count ?? 0}</span></Link>}
            {overdue.slice(0, 3).map((t) => <Link key={t.id} href={`/agenda/tarefas/${t.id}`} className="truncate text-[12px] text-muted hover:underline">• {t.title} ({formatDate(t.due_date!)}, {STATUS_LABEL[t.status]})</Link>)}
          </CardContent></Card>
        {fin && <Card><CardHeader><CardTitle>Contas que vencem hoje</CardTitle><Link href="/financeiro" className="text-[12px] underline">financeiro</Link></CardHeader>
          <CardContent className="pt-2">{billRows.length === 0 ? <p className="text-[13px] text-muted">Nada vence hoje.</p> : (<>
            <ul className="divide-y divide-border">{billRows.map((b) => <li key={b.id} className="flex justify-between py-1.5 text-[13px]"><span>{b.kind === "pagar" ? "Pagar" : "Receber"}: {b.description}</span>
              <span className={`tabular ${b.kind === "pagar" ? "text-danger" : "text-success"}`}>{formatBRL(toNumber(b.amount) - toNumber(b.paid_amount))}</span></li>)}</ul>
            <p className="mt-1 text-right text-[12px] text-muted">Saldo do dia: {formatBRL(billRows.reduce((a, b) => a + (b.kind === "pagar" ? -1 : 1) * (toNumber(b.amount) - toNumber(b.paid_amount)), 0))}</p></>)}</CardContent></Card>}
      </div>
      <div className="grid gap-3 lg:grid-cols-3">
        {com && <Card><CardHeader><CardTitle>Metas comerciais</CardTitle><Link href="/comercial/metas" className="text-[12px] underline">metas</Link></CardHeader>
          <CardContent className="grid gap-2 pt-2">{goalRows.length === 0 ? <p className="text-[13px] text-muted">Nenhuma meta vigente cadastrada.</p> : goalRows.map((g) => { const pct = toNumber(g.amount) ? Math.round((100 * toNumber(g.realizado)) / toNumber(g.amount)) : 0;
            const falta = Math.max(0, toNumber(g.amount) - toNumber(g.realizado)); return (
            <div key={g.id} className="text-[13px]"><div className="flex justify-between"><span>{g.alvo ?? "Loja"} · {g.period_type}</span><span className="tabular">{pct}%</span></div>
              <div className="mt-1 h-1.5 rounded-full bg-surface-2"><div className={`h-1.5 rounded-full ${pct >= 100 ? "bg-success" : "bg-primary"}`} style={{ width: `${Math.min(100, pct)}%` }} /></div>
              <p className="text-[11px] text-muted">{formatBRL(g.realizado)} de {formatBRL(g.amount)}{falta > 0 && g.dias_restantes > 0 ? ` · faltam ${formatBRL(falta)} (${formatBRL(falta / g.dias_restantes)}/dia em ${g.dias_restantes} dia(s) abertos)` : ""}</p></div>); })}</CardContent></Card>}
        {mk && <Card><CardHeader><CardTitle>Campanhas em andamento</CardTitle><Link href="/marketing/campanhas" className="text-[12px] underline">marketing</Link></CardHeader>
          <CardContent className="pt-2">{(camps.data ?? []).length === 0 ? <p className="text-[13px] text-muted">Nenhuma campanha ativa ou agendada.</p> : (
            <ul className="divide-y divide-border">{(camps.data as { id: string; name: string; ends_on: string | null; stage: string }[]).map((c) => <li key={c.id} className="flex justify-between py-1.5 text-[13px]">
              <Link href={`/marketing/campanhas/${c.id}`} className="hover:underline">{c.name}</Link><span className="text-[12px] text-muted">{c.stage === "agendada" ? "agendada" : c.ends_on ? `até ${formatDate(c.ends_on)}` : "em andamento"}</span></li>)}</ul>)}</CardContent></Card>}
        {crm && <Card><CardHeader><CardTitle>Oportunidades de relacionamento</CardTitle><Link href="/clientes/fila" className="text-[12px] underline">fila do CRM</Link></CardHeader>
          <CardContent className="grid gap-1.5 pt-2 text-[13px]">
            <Link href="/clientes/fila" className="flex justify-between hover:underline"><span>Contatos e pós-venda para hoje (ou atrasados)</span><span className="tabular">{crmToday.count ?? 0}</span></Link>
            <Link href="/clientes/oportunidades" className="hover:underline">Ver recompra, reativação e novidades cruzadas com o estoque →</Link>
            <p className="text-[11px] text-muted">Ofertas só para quem consentiu; a fila prepara a mensagem e você envia.</p></CardContent></Card>}
      </div>
    </div>
  );
}
