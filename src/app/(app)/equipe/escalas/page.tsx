import type { Metadata } from "next";
import Link from "next/link";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { formatDate, todayISO } from "@/lib/format";
import { addDaysISO, minutesLabel, mondayOf, shiftMinutes, SHIFT_KIND, TIME_OFF_KIND, WEEKDAY_SHORT } from "@/lib/people";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { loadEmployees, nameOf } from "@/modules/equipe/queries";
import { PeopleFormButton, type PeopleField } from "@/modules/equipe/ui/form";
import { CopyWeekButton, DeleteButton } from "@/modules/equipe/ui/controls";

export const metadata: Metadata = { title: "Escalas" };
type Shift = { id: string; employee_id: string; day: string; kind: string; starts_at: string | null; ends_at: string | null; break_minutes: number; notes: string | null };

export default async function SchedulePage({ searchParams }: { searchParams: Promise<{ semana?: string }> }) {
  const sp = await searchParams;
  const s = await getSession();
  const supabase = await createClient();
  const monday = mondayOf(/^\d{4}-\d{2}-\d{2}$/.test(sp.semana ?? "") ? sp.semana! : todayISO());
  const days = Array.from({ length: 7 }, (_, i) => addDaysISO(monday, i));
  const [emps, shifts, offs] = await Promise.all([loadEmployees(s.org.id),
    supabase.from("shifts").select("id, employee_id, day, kind, starts_at, ends_at, break_minutes, notes").eq("org_id", s.org.id).gte("day", monday).lte("day", days[6]!),
    supabase.from("time_off_requests").select("employee_id, kind, starts_on, ends_on").eq("org_id", s.org.id).eq("status", "aprovado").lte("starts_on", days[6]!).gte("ends_on", monday)]);
  const edit = can(s.permissions, "equipe.gestao", "create");
  const rows = (shifts.data ?? []) as Shift[];
  const fields: PeopleField[] = [
    { name: "employee_id", label: "Colaborador", type: "select", options: emps.map((e) => [e.id, nameOf(e)]) }, { name: "day", label: "Dia", type: "date" },
    { name: "kind", label: "Tipo", type: "select", options: Object.entries(SHIFT_KIND) }, { name: "break_minutes", label: "Intervalo (min)", type: "number" },
    { name: "starts_at", label: "Início", type: "time" }, { name: "ends_at", label: "Fim", type: "time" }, { name: "notes", label: "Observação", span: 2 },
  ];
  const today = todayISO();
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-[13px]"><Link href={`?semana=${addDaysISO(monday, -7)}`} className="rounded-md border border-border px-2 py-1 hover:bg-surface-2">← anterior</Link>
          <span className="font-medium">Semana de {formatDate(monday)} a {formatDate(days[6]!)}</span>
          <Link href={`?semana=${addDaysISO(monday, 7)}`} className="rounded-md border border-border px-2 py-1 hover:bg-surface-2">próxima →</Link>
          {monday !== mondayOf(today) && <Link href="?" className="underline">esta semana</Link>}</div>
        {edit && <div className="flex gap-2"><CopyWeekButton monday={monday} />
          <PeopleFormButton action="shift" title="Novo turno" fields={fields} defaults={{ day: monday, kind: "trabalho", starts_at: "09:00", ends_at: "18:00", break_minutes: 60 }} trigger={<Button size="sm">Novo turno</Button>} /></div>}
      </div>
      {emps.length === 0 ? <EmptyState title="Cadastre a equipe primeiro" description="A escala é montada por colaborador." /> : (
        <Card><CardContent className="overflow-x-auto p-0">
          <table className="w-full min-w-[860px] text-[12px]"><thead className="border-b border-border text-muted"><tr><th className="px-2 py-2 text-left">Colaborador</th>
            {days.map((d, i) => <th key={d} className={`px-2 py-2 text-left font-normal ${d === today ? "text-foreground" : ""}`}>{WEEKDAY_SHORT[i + 1]} {d.slice(8)}/{d.slice(5, 7)}</th>)}<th className="px-2 py-2 text-right">Total</th></tr></thead>
            <tbody className="divide-y divide-border">{emps.map((e) => {
              const mine = rows.filter((r) => r.employee_id === e.id);
              const total = mine.reduce((a, r) => a + (r.kind === "folga" ? 0 : shiftMinutes(r.starts_at, r.ends_at, r.break_minutes)), 0);
              const target = e.weekly_hours ? Number(e.weekly_hours) * 60 : null;
              return (
                <tr key={e.id} className="align-top"><td className="px-2 py-2"><Link href={`/equipe/colaboradores/${e.id}`} className="font-medium hover:underline">{nameOf(e)}</Link><span className="block text-[11px] text-muted">{e.job_roles?.name ?? ""}</span></td>
                  {days.map((d) => {
                    const off = (offs.data ?? []).find((o) => o.employee_id === e.id && o.starts_on <= d && o.ends_on >= d);
                    const cell = mine.filter((r) => r.day === d);
                    return <td key={d} className={`px-2 py-2 ${d === today ? "bg-primary/5" : ""}`}>
                      {off && <div className="mb-1 rounded bg-info/10 px-1 text-info">{TIME_OFF_KIND[off.kind]}</div>}
                      {cell.map((r) => (
                        <div key={r.id} className={`mb-1 flex items-center justify-between rounded px-1 ${r.kind === "folga" ? "bg-surface-2 text-muted" : r.kind === "treinamento" ? "bg-accent/40" : "bg-success/10"}`}>
                          {edit ? <PeopleFormButton action="shift" title="Editar turno" fields={fields} row={r as unknown as Record<string, unknown> & { id: string }}
                            trigger={<button className="tabular hover:underline" title={r.notes ?? undefined}>{r.kind === "folga" ? "Folga" : `${r.starts_at!.slice(0, 5)}–${r.ends_at!.slice(0, 5)}`}</button>} />
                            : <span className="tabular" title={r.notes ?? undefined}>{r.kind === "folga" ? "Folga" : `${r.starts_at!.slice(0, 5)}–${r.ends_at!.slice(0, 5)}`}</span>}
                          {edit && <DeleteButton kind="shift" id={r.id} what="este turno" />}</div>))}
                      {edit && cell.length === 0 && !off && <PeopleFormButton action="shift" title={`Turno de ${nameOf(e)}`} fields={fields} defaults={{ employee_id: e.id, day: d, kind: "trabalho", starts_at: "09:00", ends_at: "18:00", break_minutes: 60 }}
                        trigger={<button className="text-muted hover:text-foreground" aria-label={`Adicionar turno em ${d}`}>+</button>} />}
                    </td>;
                  })}
                  <td className={`px-2 py-2 text-right tabular ${target && total > target ? "text-warning" : ""}`}>{minutesLabel(total)}{target ? <span className="block text-[11px] text-muted">de {minutesLabel(target)}</span> : null}</td></tr>);
            })}</tbody></table>
        </CardContent></Card>)}
      <p className="text-[12px] text-muted">A escala é um planejamento interno. Jornada, intervalos e descanso semanal devem seguir a legislação e a convenção coletiva aplicáveis — confirme com a contabilidade.</p>
    </div>
  );
}
