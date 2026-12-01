import type { Metadata } from "next";
import Link from "next/link";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { formatDate, todayISO } from "@/lib/format";
import { addDaysISO, TIME_OFF_KIND, TIME_OFF_STATUS } from "@/lib/people";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { loadEmployees, nameOf } from "@/modules/equipe/queries";
import { timeOffFields } from "@/modules/equipe/fields";
import { PeopleFormButton } from "@/modules/equipe/ui/form";
import { TimeOffDecision } from "@/modules/equipe/ui/controls";

export const metadata: Metadata = { title: "Folgas e férias" };
type Req = { id: string; employee_id: string; kind: string; starts_on: string; ends_on: string; days: number; status: string; notes: string | null; decision_note: string | null };

export default async function TimeOffPage() {
  const s = await getSession();
  const supabase = await createClient();
  const mgr = can(s.permissions, "equipe.gestao"), mgrEdit = can(s.permissions, "equipe.gestao", "edit"), today = todayISO();
  const [emps, reqs] = await Promise.all([loadEmployees(s.org.id),
    supabase.from("time_off_requests").select("id, employee_id, kind, starts_on, ends_on, days, status, notes, decision_note").eq("org_id", s.org.id).order("starts_on", { ascending: false }).limit(400)]);
  const byId = new Map(emps.map((e) => [e.id, e]));
  const me = emps.find((e) => e.user_id === s.user.id);
  const rows = (reqs.data ?? []) as Req[];
  const pending = rows.filter((r) => r.status === "solicitado");
  const upcoming = rows.filter((r) => r.status === "aprovado" && r.ends_on >= today).sort((a, b) => a.starts_on.localeCompare(b.starts_on));
  const mine = rows.filter((r) => r.employee_id === me?.id);
  const yearAgo = addDaysISO(today, -365);
  const vac = emps.map((e) => ({ e, d: rows.filter((r) => r.employee_id === e.id && r.kind === "ferias" && r.status === "aprovado" && r.starts_on >= yearAgo).reduce((a, r) => a + r.days, 0) }));
  const Row = ({ r, actions }: { r: Req; actions?: React.ReactNode }) => (
    <li className="flex flex-wrap items-center justify-between gap-2 py-2 text-[13px]">
      <span><b>{byId.get(r.employee_id) ? nameOf(byId.get(r.employee_id)!) : "—"}</b> · {TIME_OFF_KIND[r.kind]} · {formatDate(r.starts_on)} a {formatDate(r.ends_on)} ({r.days} dia{r.days > 1 ? "s" : ""})
        {r.notes && <span className="block text-[12px] text-muted">{r.notes}</span>}{r.decision_note && <span className="block text-[12px] text-muted">Gestão: {r.decision_note}</span>}</span>
      {actions ?? <Badge variant={r.status === "aprovado" ? "success" : r.status === "solicitado" ? "warning" : "outline"}>{TIME_OFF_STATUS[r.status]}</Badge>}
    </li>);
  return (
    <div className="grid gap-3 lg:grid-cols-3">
      <div className="grid content-start gap-3 lg:col-span-2">
        {mgr && <Card><CardHeader><CardTitle>Aguardando decisão ({pending.length})</CardTitle>
          {can(s.permissions, "equipe.gestao", "create") && <PeopleFormButton action="timeOff" title="Lançar ausência" fields={timeOffFields(emps.map((e) => [e.id, nameOf(e)]), true)} defaults={{ kind: "folga", status: "aprovado", employee_id: emps[0]?.id }} trigger={<Button size="sm" variant="outline">Lançar ausência</Button>} />}</CardHeader>
          <CardContent className="pt-0">{pending.length === 0 ? <p className="text-[13px] text-muted">Nenhum pedido pendente.</p> : <ul className="divide-y divide-border">{pending.map((r) => <Row key={r.id} r={r} actions={<TimeOffDecision id={r.id} canDecide={mgrEdit} canCancel={false} />} />)}</ul>}</CardContent></Card>}
        <Card><CardHeader><CardTitle>Próximas ausências aprovadas</CardTitle></CardHeader>
          <CardContent className="pt-0">{upcoming.length === 0 ? <p className="text-[13px] text-muted">Nenhuma{!mgr ? " sua" : ""}.</p> : <ul className="divide-y divide-border">{upcoming.map((r) => <Row key={r.id} r={r} />)}</ul>}</CardContent></Card>
        {mgr && <Card><CardHeader><CardTitle>Histórico</CardTitle></CardHeader>
          <CardContent className="pt-0"><ul className="divide-y divide-border">{rows.filter((r) => !(r.status === "solicitado") && !(r.status === "aprovado" && r.ends_on >= today)).slice(0, 50).map((r) => <Row key={r.id} r={r} />)}</ul></CardContent></Card>}
      </div>
      <div className="grid content-start gap-3">
        <Card><CardHeader><CardTitle>Meus pedidos</CardTitle>
          {me && <PeopleFormButton action="timeOff" title="Solicitar folga ou férias" columns={1} fields={timeOffFields([[me.id, nameOf(me)]], false)} defaults={{ employee_id: me.id, kind: "folga" }} trigger={<Button size="sm">Solicitar</Button>} />}</CardHeader>
          <CardContent className="pt-0">{!me ? <p className="text-[13px] text-muted">Sem ficha de colaborador vinculada.</p> : mine.length === 0 ? <p className="text-[13px] text-muted">Nenhum pedido.</p>
            : <ul className="divide-y divide-border">{mine.slice(0, 15).map((r) => <Row key={r.id} r={r} actions={r.status === "solicitado" ? <TimeOffDecision id={r.id} canDecide={false} canCancel /> : undefined} />)}</ul>}</CardContent></Card>
        {mgr && <Card><CardHeader><CardTitle>Férias nos últimos 12 meses</CardTitle></CardHeader>
          <CardContent className="grid gap-1 pt-0 text-[13px]">{vac.map(({ e, d }) => <div key={e.id} className="flex justify-between"><Link href={`/equipe/colaboradores/${e.id}`} className="hover:underline">{nameOf(e)}</Link><span className="tabular">{d} dia(s)</span></div>)}
            <p className="mt-2 text-[11px] text-muted">Informativo. Períodos aquisitivo e concessivo, abono e fracionamento seguem a CLT e são conferidos pela contabilidade.</p></CardContent></Card>}
      </div>
    </div>
  );
}
