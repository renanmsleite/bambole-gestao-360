import type { Metadata } from "next";
import Link from "next/link";
import { getSession } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { todayISO } from "@/lib/format";
import { AGENDA_SOURCES, EVENT_LABEL } from "@/lib/productivity";
import { loadAgenda } from "@/modules/agenda/agenda-data";
import { loadPeople, loadProjects } from "@/modules/agenda/queries";
import { EventDialogButton, type EventInit } from "@/modules/agenda/ui/event-dialog";

export const metadata: Metadata = { title: "Calendário empresarial" };
const COLOR: Record<string, string> = { evento: "bg-info/15", tarefa: "bg-surface-2", financeiro: "bg-warning/15", campanha: "bg-accent/30", compras: "bg-success/15", marketing: "bg-accent/20", lembrete: "bg-surface-2", data: "bg-primary/10" };
const hm = (iso: string) => new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });
const ymd = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date(iso));

export default async function CompanyCalendarPage({ searchParams }: { searchParams: Promise<{ mes?: string; evento?: string }> }) {
  const sp = await searchParams;
  const s = await getSession();
  const month = /^\d{4}-\d{2}$/.test(sp.mes ?? "") ? sp.mes! : todayISO().slice(0, 7);
  const first = new Date(month + "-01T12:00:00Z"), dow = (first.getUTCDay() + 6) % 7;
  const days = Array.from({ length: 42 }, (_, i) => new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), 1 - dow + i, 12)).toISOString().slice(0, 10));
  const supabase = await createClient();
  const [items, people, projects, evs] = await Promise.all([loadAgenda(s.org.id, days[0]!, days[41]!), loadPeople(s.org.id), loadProjects(s.org.id),
    supabase.from("calendar_events").select("*").eq("org_id", s.org.id).limit(2000)]);
  const evMap = new Map((evs.data ?? []).map((e) => [e.id, e]));
  const toInit = (id: string): EventInit | undefined => { const e = evMap.get(id); if (!e) return undefined;
    return { id: e.id, title: e.title, kind: e.kind, date: ymd(e.starts_at), start: e.all_day ? "" : hm(e.starts_at), end: e.ends_at ? hm(e.ends_at) : "", location: e.location, description: e.description,
      visibility: e.visibility, attendees: e.attendees, remind_minutes: e.remind_minutes, repeat: (e.recurrence as { freq?: string } | null)?.freq ?? "", project_id: e.project_id }; };
  const shift = (n: number) => { const d = new Date(month + "-01T12:00:00Z"); d.setUTCMonth(d.getUTCMonth() + n); return d.toISOString().slice(0, 7); };
  const today = todayISO();
  const highlighted = sp.evento ? toInit(sp.evento) : undefined;
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <Link href={`?mes=${shift(-1)}`} className="rounded-md border border-border px-3 py-1 text-[13px]">←</Link>
        <span className="text-[15px] font-medium capitalize">{first.toLocaleDateString("pt-BR", { month: "long", year: "numeric", timeZone: "UTC" })}</span>
        <Link href={`?mes=${shift(1)}`} className="rounded-md border border-border px-3 py-1 text-[13px]">→</Link>
        <div className="ml-2 flex flex-wrap gap-1 text-[11px]">{Object.entries(AGENDA_SOURCES).map(([k, l]) => <span key={k} className={`rounded px-1.5 py-0.5 ${COLOR[k]}`}>{l}</span>)}</div>
        <div className="ml-auto flex gap-2">{highlighted && <EventDialogButton people={people} projects={projects} init={highlighted} trigger={<button className="rounded-md border border-primary px-3 py-1 text-[13px]">Editar: {highlighted.title}</button>} />}
          <EventDialogButton people={people} projects={projects} init={{ date: today }} /></div>
      </div>
      <div className="grid grid-cols-7 gap-px overflow-hidden rounded-lg border border-border bg-border text-[12px]">
        {["seg", "ter", "qua", "qui", "sex", "sáb", "dom"].map((d) => <div key={d} className="bg-surface-2 px-2 py-1 text-center text-muted">{d}</div>)}
        {days.map((d) => { const its = items.filter((i) => i.dia === d); return (
          <div key={d} className={`min-h-28 bg-surface p-1 ${d.slice(0, 7) !== month ? "opacity-50" : ""} ${d === today ? "ring-1 ring-inset ring-primary" : ""}`}>
            <div className="text-right text-[11px] text-muted">{Number(d.slice(8))}</div>
            {its.slice(0, 5).map((i) => { const init = i.origem === "evento" ? toInit(i.id) : undefined; const cls = `mb-0.5 block w-full truncate rounded px-1 py-0.5 text-left ${COLOR[i.origem] ?? ""}`;
              const label = `${i.hora ? i.hora + " " : ""}${i.titulo}`;
              return init ? <EventDialogButton key={i.origem + i.id} people={people} projects={projects} init={init} trigger={<button className={cls} title={EVENT_LABEL[i.tipo]}>{label}</button>} />
                : <Link key={i.origem + i.id} href={i.link} className={cls} title={AGENDA_SOURCES[i.origem]}>{label}</Link>; })}
            {its.length > 5 && <Link href={`/agenda/semana?de=${d}`} className="text-[11px] text-muted underline">+{its.length - 5}</Link>}
          </div>); })}
      </div>
      <p className="text-[12px] text-muted">Clique num compromisso para editar. Datas comemorativas e comerciais vêm do calendário do Marketing; entregas, campanhas e vencimentos, dos respectivos módulos.</p>
    </div>
  );
}
