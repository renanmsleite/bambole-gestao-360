import type { Metadata } from "next";
import Link from "next/link";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { formatDate, todayISO } from "@/lib/format";
import { addDaysISO, CHECKLIST_CATEGORY, RUN_STATUS } from "@/lib/people";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { loadPeople } from "@/modules/agenda/queries";
import { StartChecklist } from "@/modules/equipe/ui/controls";

export const metadata: Metadata = { title: "Checklists operacionais" };
type Run = { id: string; template_id: string | null; name: string; category: string; day: string; due_time: string | null; status: string; assigned_to: string | null; completed_at: string | null; checklist_run_items: { done: boolean; required: boolean }[] };

export default async function ChecklistsPage({ searchParams }: { searchParams: Promise<{ dia?: string }> }) {
  const sp = await searchParams;
  const s = await getSession();
  const supabase = await createClient();
  const today = todayISO(), day = /^\d{4}-\d{2}-\d{2}$/.test(sp.dia ?? "") ? sp.dia! : today;
  if (day === today) await supabase.rpc("generate_checklist_runs", { p_org: s.org.id, p_day: today });
  const [runs, tpls, people, hist] = await Promise.all([
    supabase.from("checklist_runs").select("id, template_id, name, category, day, due_time, status, assigned_to, completed_at, checklist_run_items(done, required)").eq("org_id", s.org.id).eq("day", day).order("due_time", { nullsFirst: false }),
    supabase.from("checklist_templates").select("id, name, category, schedule").eq("org_id", s.org.id).eq("active", true).order("name"),
    loadPeople(s.org.id),
    supabase.from("checklist_runs").select("template_id, name, status, day").eq("org_id", s.org.id).eq("scheduled", true).gte("day", addDaysISO(today, -13)).lt("day", today)]);
  const nameOf = new Map(people.map((p) => [p.id, p.name]));
  const rows = (runs.data ?? []) as unknown as Run[];
  const nowHM = new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });
  const isLate = (r: Run) => !["concluido", "nao_realizado"].includes(r.status) && (r.day < today || (r.day === today && !!r.due_time && r.due_time.slice(0, 5) < nowHM));
  const onDemand = (tpls.data ?? []).filter((t) => t.schedule === "sob_demanda");
  const histBy = new Map<string, { name: string; ok: number; n: number }>();
  for (const h of hist.data ?? []) { const k = h.template_id ?? h.name; const v = histBy.get(k) ?? { name: h.name, ok: 0, n: 0 }; v.n++; if (h.status === "concluido") v.ok++; histBy.set(k, v); }
  return (
    <div className="grid gap-3 lg:grid-cols-3">
      <div className="grid content-start gap-3 lg:col-span-2">
        <div className="flex flex-wrap items-center justify-between gap-2 text-[13px]">
          <div className="flex items-center gap-2"><Link href={`?dia=${addDaysISO(day, -1)}`} className="rounded-md border border-border px-2 py-1 hover:bg-surface-2">←</Link>
            <span className="font-medium">{day === today ? "Hoje" : formatDate(day)}</span>
            {day < today && <Link href={`?dia=${addDaysISO(day, 1)}`} className="rounded-md border border-border px-2 py-1 hover:bg-surface-2">→</Link>}</div>
          {can(s.permissions, "equipe.gestao") && <Link href="/equipe/checklists/modelos" className="underline">Configurar modelos</Link>}
        </div>
        {rows.length === 0 ? <EmptyState title="Nenhum checklist neste dia" description={(tpls.data ?? []).length ? "Não há modelo agendado para este dia da semana." : "A gestão ainda não configurou os modelos (abertura, fechamento, araras, limpeza, reposição, caixa, recebimento e atendimento digital)."} />
          : <Card><CardContent className="p-0"><ul className="divide-y divide-border">{rows.map((r) => {
            const req = r.checklist_run_items.filter((i) => i.required), d = r.checklist_run_items.filter((i) => i.done).length, late = isLate(r);
            return <li key={r.id}><Link href={`/equipe/checklists/${r.id}`} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-[13px] hover:bg-surface-2/50">
              <span><b>{r.name}</b> <span className="text-[11px] text-muted">· {CHECKLIST_CATEGORY[r.category]}{r.due_time ? ` · até ${r.due_time.slice(0, 5)}` : ""} · {r.assigned_to ? nameOf.get(r.assigned_to) ?? "—" : "sem responsável"}</span></span>
              <span className="flex items-center gap-2"><span className="tabular text-[12px] text-muted">{d}/{r.checklist_run_items.length}{req.some((i) => !i.done) ? "" : " ✓ obrigatórios"}</span>
                <Badge variant={r.status === "concluido" ? "success" : late ? "danger" : r.status === "nao_realizado" ? "warning" : r.status === "em_andamento" ? "info" : "outline"}>{late ? "Atrasado" : RUN_STATUS[r.status]}</Badge></span></Link></li>; })}</ul></CardContent></Card>}
      </div>
      <div className="grid content-start gap-3">
        {onDemand.length > 0 && <Card><CardHeader><CardTitle>Sob demanda</CardTitle></CardHeader>
          <CardContent className="grid gap-2 pt-0">{onDemand.map((t) => <div key={t.id} className="flex items-center justify-between text-[13px]"><span>{t.name}</span><StartChecklist templateId={t.id} people={people} /></div>)}</CardContent></Card>}
        <Card><CardHeader><CardTitle>Cumprimento (14 dias)</CardTitle></CardHeader>
          <CardContent className="grid gap-1.5 pt-0 text-[13px]">{histBy.size === 0 ? <p className="text-muted">Sem histórico ainda.</p> : [...histBy.values()].map((h) => { const pct = Math.round((100 * h.ok) / h.n); return (
            <div key={h.name}><div className="flex justify-between"><span>{h.name}</span><span className="tabular">{h.ok}/{h.n}</span></div>
              <div className="mt-0.5 h-1.5 rounded-full bg-surface-2"><div className={`h-1.5 rounded-full ${pct >= 90 ? "bg-success" : pct >= 60 ? "bg-warning" : "bg-danger"}`} style={{ width: `${pct}%` }} /></div></div>); })}</CardContent></Card>
      </div>
    </div>
  );
}
