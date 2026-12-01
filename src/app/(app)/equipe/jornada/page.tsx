import type { Metadata } from "next";
import Link from "next/link";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { formatDate, formatDateTime, todayISO } from "@/lib/format";
import { addMonthsISO, ENTRY_KIND, minutesLabel, monthEnd, monthStart, nextEntryKinds, TIME_OFF_KIND } from "@/lib/people";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { loadEmployees, nameOf } from "@/modules/equipe/queries";
import { PeopleFormButton, type PeopleField } from "@/modules/equipe/ui/form";
import { ClockButtons, VoidEntryButton } from "@/modules/equipe/ui/controls";

export const metadata: Metadata = { title: "Jornada" };
type Day = { day: string; scheduled_min: number; worked_min: number; entries: { tipo: string; hora: string; ajuste: boolean }[]; incomplete: boolean; absence: string | null; adjusted: boolean };

export default async function TimePage({ searchParams }: { searchParams: Promise<{ colaborador?: string; mes?: string }> }) {
  const sp = await searchParams;
  const s = await getSession();
  const supabase = await createClient();
  const mgr = can(s.permissions, "equipe.gestao"), mgrEdit = can(s.permissions, "equipe.gestao", "edit"), today = todayISO();
  const emps = await loadEmployees(s.org.id);
  const me = emps.find((e) => e.user_id === s.user.id);
  const target = mgr && sp.colaborador ? emps.find((e) => e.id === sp.colaborador) : me;
  const month = /^\d{4}-\d{2}$/.test(sp.mes ?? "") ? `${sp.mes}-01` : monthStart(today);
  const from = month, to = monthEnd(month) > today ? today : monthEnd(month);
  const [sheet, todayEntries, entries] = await Promise.all([
    target && from <= to ? supabase.rpc("get_timesheet", { p_employee: target.id, p_from: from, p_to: to }) : Promise.resolve({ data: [] }),
    me ? supabase.from("time_entries").select("kind, at").eq("employee_id", me.id).eq("day", today).is("voided_at", null).order("at") : Promise.resolve({ data: [] }),
    target && mgr ? supabase.from("time_entries").select("id, kind, at, day, source, reason, voided_at, void_reason").eq("employee_id", target.id).gte("day", from).lte("day", monthEnd(month)).order("at", { ascending: false }).limit(200) : Promise.resolve({ data: [] }),
  ]);
  const days = ((sheet.data ?? []) as Day[]).filter((d) => d.scheduled_min || d.worked_min || d.entries.length || d.absence);
  const tot = days.reduce((a, d) => ({ s: a.s + d.scheduled_min, w: a.w + d.worked_min }), { s: 0, w: 0 });
  const last = (todayEntries.data ?? []).at(-1)?.kind ?? null;
  const qs = (m: string) => `?mes=${m.slice(0, 7)}${sp.colaborador ? `&colaborador=${sp.colaborador}` : ""}`;
  const adjustFields: PeopleField[] = [
    { name: "employee_id", label: "Colaborador", type: "select", options: emps.map((e) => [e.id, nameOf(e)]) }, { name: "kind", label: "Registro", type: "select", options: Object.entries(ENTRY_KIND) },
    { name: "day", label: "Dia", type: "date" }, { name: "time", label: "Hora", type: "time" }, { name: "reason", label: "Motivo do ajuste", type: "textarea", hint: "Obrigatório. Fica no histórico com o seu nome." },
  ];
  return (
    <div className="grid gap-3">
      <div role="note" className="rounded-md border border-warning/40 bg-warning/8 px-3 py-2 text-[12px]">
        <b>Controle administrativo, não é registro oficial de ponto.</b> Serve para organização interna (escala x presença). Não substitui sistema de registro eletrônico de ponto que atenda à Portaria MTP nº 671/2021 (REP-C, REP-A ou REP-P), nem foi validado juridicamente para esse fim. Se a loja for obrigada ao controle de ponto, use um sistema homologado e trate esta tela como apoio. Registros não são apagados; ajustes e anulações ficam no histórico com autor e motivo.
      </div>
      <div className="grid gap-3 lg:grid-cols-3">
        <Card><CardHeader><CardTitle>Registrar agora</CardTitle></CardHeader>
          <CardContent className="grid gap-3 pt-2 text-[13px]">
            {!me ? <p className="text-muted">Você não tem ficha de colaborador vinculada ao seu usuário.</p> : <>
              <ClockButtons next={nextEntryKinds(last)} />
              <p className="text-[12px] text-muted">O horário é o do servidor no momento do clique. Esqueceu de registrar? Peça um ajuste à gestão.</p>
              <ul className="text-[12px]">{(todayEntries.data ?? []).map((x, i) => <li key={i}>{ENTRY_KIND[x.kind]} — {new Date(x.at).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" })}</li>)}</ul></>}
          </CardContent></Card>
        <Card className="lg:col-span-2"><CardHeader><CardTitle>{target ? `Jornada de ${nameOf(target)}` : "Jornada"}</CardTitle>
          <div className="flex flex-wrap items-center gap-2 text-[12px]">
            {mgr && <form className="flex gap-1"><input type="hidden" name="mes" value={month.slice(0, 7)} />
              <select name="colaborador" defaultValue={target?.id ?? ""} aria-label="Colaborador" className="h-8 rounded-md border border-border bg-surface px-2">{emps.map((e) => <option key={e.id} value={e.id}>{nameOf(e)}</option>)}</select>
              <Button size="sm" variant="outline" type="submit">Ver</Button></form>}
            <Link href={qs(addMonthsISO(month, -1))} className="underline">← mês anterior</Link><span>{month.slice(5, 7)}/{month.slice(0, 4)}</span>{month < monthStart(today) && <Link href={qs(addMonthsISO(month, 1))} className="underline">próximo →</Link>}
            {mgrEdit && <PeopleFormButton action="adjust" title="Lançar ajuste" columns={1} fields={adjustFields} defaults={{ employee_id: target?.id, day: today, kind: "entrada" }} trigger={<Button size="sm" variant="outline">Lançar ajuste</Button>} />}
          </div></CardHeader>
          <CardContent className="overflow-x-auto pt-2">{!target ? <p className="text-[13px] text-muted">Escolha um colaborador.</p> : days.length === 0 ? <p className="text-[13px] text-muted">Sem escala nem registros neste mês.</p> : <>
            <table className="w-full text-[12px]"><thead className="text-left text-muted"><tr><th className="py-1">Dia</th><th>Registros</th><th className="text-right">Previsto</th><th className="text-right">Registrado</th><th className="text-right">Diferença</th></tr></thead>
              <tbody className="divide-y divide-border">{days.map((d) => <tr key={d.day}><td className="py-1.5">{formatDate(d.day)}</td>
                <td>{d.absence ? <Badge variant="info">{TIME_OFF_KIND[d.absence]}</Badge> : null} {d.entries.map((x) => `${x.hora}${x.ajuste ? "*" : ""}`).join(" · ")}
                  {d.incomplete && <Badge variant="warning" className="ml-1">incompleto</Badge>}</td>
                <td className="text-right tabular">{minutesLabel(d.scheduled_min)}</td><td className="text-right tabular">{minutesLabel(d.worked_min)}</td>
                <td className={`text-right tabular ${d.worked_min - d.scheduled_min < 0 ? "text-danger" : ""}`}>{minutesLabel(d.worked_min - d.scheduled_min, true)}</td></tr>)}</tbody>
              <tfoot className="border-t border-border font-medium"><tr><td className="py-1.5" colSpan={2}>Total do período</td><td className="text-right tabular">{minutesLabel(tot.s)}</td><td className="text-right tabular">{minutesLabel(tot.w)}</td><td className="text-right tabular">{minutesLabel(tot.w - tot.s, true)}</td></tr></tfoot></table>
            <p className="mt-2 text-[11px] text-muted">* lançado pela gestão. A diferença compara com a escala e é só informativa: não é banco de horas nem base de cálculo de folha.</p></>}
          </CardContent></Card>
      </div>
      {mgr && target && (entries.data ?? []).length > 0 && <Card><CardHeader><CardTitle>Histórico de registros (auditoria)</CardTitle></CardHeader>
        <CardContent className="overflow-x-auto pt-2"><table className="w-full text-[12px]"><thead className="text-left text-muted"><tr><th className="py-1">Quando</th><th>Registro</th><th>Origem</th><th>Motivo</th><th /></tr></thead>
          <tbody className="divide-y divide-border">{(entries.data ?? []).map((x) => <tr key={x.id} className={x.voided_at ? "text-muted line-through" : ""}><td className="py-1.5">{formatDateTime(x.at)}</td><td>{ENTRY_KIND[x.kind]}</td>
            <td>{x.source === "ajuste" ? "Ajuste da gestão" : "Próprio"}</td><td className="no-underline">{x.voided_at ? `Anulado: ${x.void_reason}` : x.reason ?? ""}</td>
            <td className="text-right">{mgrEdit && !x.voided_at && <VoidEntryButton id={x.id} />}</td></tr>)}</tbody></table></CardContent></Card>}
    </div>
  );
}
