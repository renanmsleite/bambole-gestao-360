import type { Metadata } from "next";
import Link from "next/link";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { formatBRL, formatDate, todayISO, toNumber } from "@/lib/format";
import { GOAL_STATUS, monthEnd, monthStart } from "@/lib/people";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { loadEmployees, nameOf } from "@/modules/equipe/queries";
import { goalFields, goalProgressFields } from "@/modules/equipe/fields";
import { PeopleFormButton } from "@/modules/equipe/ui/form";
import { DeleteButton } from "@/modules/equipe/ui/controls";

export const metadata: Metadata = { title: "Metas da equipe" };
type G = { id: string; employee_id: string; title: string; metric: string; target_value: number; current_value: number; due_on: string | null; status: string; progress_note: string | null; description: string | null };

export default async function GoalsPage() {
  const s = await getSession();
  const supabase = await createClient();
  const today = todayISO(), P = s.permissions, mgr = can(P, "equipe.gestao");
  const [emps, goals, sales] = await Promise.all([loadEmployees(s.org.id),
    supabase.from("employee_goals").select("id, employee_id, title, metric, target_value, current_value, due_on, status, progress_note, description").eq("org_id", s.org.id).order("status").order("due_on", { nullsFirst: false }),
    can(P, "comercial") ? supabase.rpc("get_goals_progress", { p_org: s.org.id, p_from: monthStart(today), p_to: monthEnd(today) }) : Promise.resolve({ data: [] })]);
  const byId = new Map(emps.map((e) => [e.id, e]));
  const rows = (goals.data ?? []) as G[];
  const sellerGoals = ((sales.data ?? []) as { id: string; dimension: string; alvo: string | null; amount: number; realizado: number; period_type: string }[]).filter((g) => g.dimension === "vendedor" && g.period_type === "mes");
  const val = (g: G, v: number) => g.metric === "moeda" ? formatBRL(v) : g.metric === "percentual" ? `${toNumber(v)}%` : g.metric === "sim_nao" ? (toNumber(v) >= toNumber(g.target_value) ? "sim" : "não") : toNumber(v).toLocaleString("pt-BR");
  return (
    <div className="grid gap-3 lg:grid-cols-3">
      <Card className="lg:col-span-2"><CardHeader><CardTitle>Metas individuais</CardTitle>
        {can(P, "equipe.gestao", "create") && <PeopleFormButton action="goal" title="Nova meta" fields={goalFields(emps.map((e) => [e.id, nameOf(e)]))} defaults={{ metric: "numero", status: "em_andamento", employee_id: emps[0]?.id }} trigger={<Button size="sm">Nova meta</Button>} />}</CardHeader>
        <CardContent className="pt-0">{rows.length === 0 ? <p className="text-[13px] text-muted">{mgr ? "Nenhuma meta individual. Use para objetivos além de vendas: concluir trilhas, organizar o estoque, reduzir pendências de WhatsApp…" : "Você não tem metas individuais."}</p> : (
          <ul className="divide-y divide-border">{rows.map((g) => { const pct = Math.min(100, Math.round((100 * toNumber(g.current_value)) / Math.max(toNumber(g.target_value), 0.01))); const e = byId.get(g.employee_id); const self = e?.user_id === s.user.id; return (
            <li key={g.id} className="py-2 text-[13px]"><div className="flex flex-wrap items-center justify-between gap-2"><span><b>{e ? nameOf(e) : "—"}</b> · {g.title}</span>
              <span className="flex items-center gap-1"><Badge variant={g.status === "atingida" ? "success" : g.status === "em_andamento" ? (g.due_on && g.due_on < today ? "danger" : "outline") : "warning"}>{g.status === "em_andamento" && g.due_on && g.due_on < today ? "Vencida" : GOAL_STATUS[g.status]}</Badge>
                {(self || can(P, "equipe.gestao", "edit")) && g.status === "em_andamento" && <PeopleFormButton action="goalProgress" title="Atualizar progresso" columns={1} fields={goalProgressFields} row={g as unknown as Record<string, unknown> & { id: string }} trigger={<Button size="sm" variant="ghost">Progresso</Button>} />}
                {can(P, "equipe.gestao", "edit") && <PeopleFormButton action="goal" title="Editar meta" fields={goalFields(emps.map((x) => [x.id, nameOf(x)]))} row={g as unknown as Record<string, unknown> & { id: string }} trigger={<Button size="sm" variant="ghost">Editar</Button>} />}
                {can(P, "equipe.gestao", "delete") && <DeleteButton kind="goal" id={g.id} what="esta meta" />}</span></div>
              <div className="mt-1 h-1.5 rounded-full bg-surface-2"><div className={`h-1.5 rounded-full ${pct >= 100 ? "bg-success" : "bg-primary"}`} style={{ width: `${pct}%` }} /></div>
              <p className="mt-1 text-[11px] text-muted">{val(g, g.current_value)} de {val(g, g.target_value)} ({pct}%){g.due_on ? ` · prazo ${formatDate(g.due_on)}` : ""}{g.progress_note ? ` · ${g.progress_note}` : ""}</p></li>); })}</ul>)}</CardContent></Card>
      <Card className="h-fit"><CardHeader><CardTitle>Metas de venda deste mês</CardTitle>{can(P, "comercial") && <Link href="/comercial/metas" className="text-[12px] underline">cadastrar</Link>}</CardHeader>
        <CardContent className="grid gap-2 pt-0 text-[13px]">{!can(P, "comercial") ? <p className="text-muted">Disponível para quem tem acesso ao Comercial. Seu resultado está em Desempenho comercial.</p>
          : sellerGoals.length === 0 ? <p className="text-muted">Nenhuma meta mensal por vendedor. Cadastre em Comercial › Metas (dimensão vendedor).</p>
          : sellerGoals.map((g) => { const pct = Math.round((100 * toNumber(g.realizado)) / Math.max(toNumber(g.amount), 0.01)); return (
            <div key={g.id}><div className="flex justify-between"><span>{g.alvo}</span><span className="tabular">{pct}%</span></div>
              <div className="mt-1 h-1.5 rounded-full bg-surface-2"><div className={`h-1.5 rounded-full ${pct >= 100 ? "bg-success" : "bg-primary"}`} style={{ width: `${Math.min(100, pct)}%` }} /></div>
              <p className="text-[11px] text-muted">{formatBRL(g.realizado)} de {formatBRL(g.amount)}</p></div>); })}</CardContent></Card>
    </div>
  );
}
