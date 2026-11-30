import type { Metadata } from "next";
import Link from "next/link";
import { getSession } from "@/lib/session";
import { todayISO } from "@/lib/format";
import { AGENDA_SOURCES, EVENT_LABEL } from "@/lib/productivity";
import { Badge } from "@/components/ui/badge";
import { loadAgenda } from "@/modules/agenda/agenda-data";
import { loadPeople, loadProjects } from "@/modules/agenda/queries";
import { EventDialogButton } from "@/modules/agenda/ui/event-dialog";

export const metadata: Metadata = { title: "Agenda" };
const V: Record<string, "outline" | "info" | "warning" | "danger" | "success" | "accent"> = { evento: "info", tarefa: "outline", financeiro: "warning", campanha: "accent", compras: "success", marketing: "accent", lembrete: "outline", data: "outline" };
const add = (d: string, n: number) => new Date(Date.parse(d + "T12:00:00Z") + n * 864e5).toISOString().slice(0, 10);

export default async function AgendaPage({ searchParams }: { searchParams: Promise<{ de?: string; meus?: string; fonte?: string }> }) {
  const sp = await searchParams;
  const s = await getSession();
  const from = /^\d{4}-\d{2}-\d{2}$/.test(sp.de ?? "") ? sp.de! : todayISO(), to = add(from, 13);
  const [items, people, projects] = await Promise.all([loadAgenda(s.org.id, from, to, Boolean(sp.meus)), loadPeople(s.org.id), loadProjects(s.org.id)]);
  const list = sp.fonte ? items.filter((i) => i.origem === sp.fonte) : items;
  const days = Array.from({ length: 14 }, (_, i) => add(from, i));
  const today = todayISO();
  const q = (p: Record<string, string | undefined>) => "?" + new URLSearchParams(Object.entries({ de: from, meus: sp.meus, fonte: sp.fonte, ...p }).filter(([, v]) => v) as [string, string][]).toString();
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center gap-2 text-[13px]">
        <Link href={q({ de: add(from, -14) })} className="rounded-md border border-border px-3 py-1">← Anterior</Link><Link href={q({ de: today })} className="rounded-md border border-border px-3 py-1">Hoje</Link><Link href={q({ de: add(from, 14) })} className="rounded-md border border-border px-3 py-1">Próximas →</Link>
        <Link href={q({ meus: sp.meus ? undefined : "1" })} className={`rounded-full border px-3 py-1 ${sp.meus ? "border-primary bg-primary text-primary-foreground" : "border-border"}`}>Só o que é meu</Link>
        {Object.entries(AGENDA_SOURCES).map(([k, l]) => <Link key={k} href={q({ fonte: sp.fonte === k ? undefined : k })} className={`rounded-full border px-3 py-1 ${sp.fonte === k ? "border-primary bg-primary text-primary-foreground" : "border-border"}`}>{l}</Link>)}
        <div className="ml-auto"><EventDialogButton people={people} projects={projects} init={{ date: today }} /></div>
      </div>
      <div className="grid gap-2">{days.map((d) => { const its = list.filter((i) => i.dia === d); const wd = new Date(d + "T12:00:00Z").toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "2-digit", timeZone: "UTC" }); return (
        <div key={d} className={`rounded-lg border bg-surface ${d === today ? "border-primary" : "border-border"}`}>
          <div className="flex items-center justify-between border-b border-border px-3 py-1.5"><span className="text-[13px] font-medium capitalize">{wd}{d === today ? " · hoje" : ""}</span><span className="text-[11px] text-muted">{its.length || ""}</span></div>
          {its.length === 0 ? <p className="px-3 py-2 text-[12px] text-muted">—</p> : <ul className="divide-y divide-border">{its.map((i) => (
            <li key={i.origem + i.id + i.dia} className="flex items-center gap-3 px-3 py-1.5 text-[13px]"><span className="w-12 tabular text-[12px] text-muted">{i.hora ?? "dia"}</span>
              <Badge variant={V[i.origem] ?? "outline"}>{i.origem === "evento" ? EVENT_LABEL[i.tipo] ?? "Compromisso" : AGENDA_SOURCES[i.origem]}</Badge>
              <Link href={i.link} className="flex-1 hover:underline">{i.titulo}{i.privado && i.origem === "evento" ? " (privado)" : ""}</Link><span className="text-[11px] text-muted">{i.detalhe}</span></li>))}</ul>}
        </div>); })}</div>
      <p className="text-[12px] text-muted">Junta compromissos, tarefas com prazo, contas a pagar e receber, campanhas, entregas previstas de pedidos, publicações, lembretes e datas comerciais. Cada fonte aparece só para quem tem acesso ao módulo.</p>
    </div>
  );
}
