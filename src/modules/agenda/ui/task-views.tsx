"use client";
import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { Plus, List, Columns3, CalendarDays, Repeat, CheckSquare, GitBranch, ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { NativeSelect, Input } from "@/components/ui/input";
import { formatDate, todayISO } from "@/lib/format";
import { DEPARTMENTS, DEPARTMENT_LABEL, OPEN_STATUSES, PRIORITIES, PRIORITY_LABEL, PRIORITY_RANK, STATUS_LABEL, TASK_STATUSES } from "@/lib/productivity";
import { moveTask } from "@/modules/agenda/actions";
import { TaskDialogButton } from "@/modules/agenda/ui/task-dialog";

export type ViewTask = { id: string; title: string; status: string; priority: string; due_date: string | null; due_time: string | null; assigned_to: string | null; department: string | null;
  project_id: string | null; recurrence: unknown; projects: { name: string } | null; subtasks: { count: number }[]; checklist: { done: boolean }[]; tags: string[] };
type Opts = { people: { id: string; name: string }[]; projects: { id: string; name: string }[] };

const priVariant = (p: string) => (p === "urgente" ? "danger" : p === "alta" ? "warning" : "outline") as "danger" | "warning" | "outline";

export function TaskViews({ tasks, opts, defaults, showAssignee = true, filters = true }: { tasks: ViewTask[]; opts: Opts; defaults?: Record<string, string>; showAssignee?: boolean; filters?: boolean }) {
  const router = useRouter(), path = usePathname(), sp = useSearchParams();
  const view = (sp.get("v") as "lista" | "kanban" | "calendario") ?? "lista";
  const [f, setF] = React.useState({ q: "", who: "", dept: "", proj: "", pri: "", closed: false });
  const today = todayISO();
  const list = tasks.filter((t) => (f.closed || OPEN_STATUSES.includes(t.status) || view === "kanban") && (!f.who || (f.who === "none" ? !t.assigned_to : t.assigned_to === f.who))
    && (!f.dept || t.department === f.dept) && (!f.proj || t.project_id === f.proj) && (!f.pri || t.priority === f.pri) && (!f.q || t.title.toLowerCase().includes(f.q.toLowerCase())))
    .sort((a, b) => (a.due_date ?? "9999").localeCompare(b.due_date ?? "9999") || PRIORITY_RANK[a.priority]! - PRIORITY_RANK[b.priority]!);
  const person = (id: string | null) => opts.people.find((p) => p.id === id)?.name ?? "—";
  const setView = (v: string) => { const n = new URLSearchParams(sp.toString()); n.set("v", v); router.push(`${path}?${n}`); };
  const move = async (id: string, patch: { status?: string; due_date?: string | null }) => { const r = await moveTask(id, patch); if (r.ok) router.refresh(); else toast.error(r.error); };
  const Meta = ({ t }: { t: ViewTask }) => {
    const sub = t.subtasks?.[0]?.count ?? 0, ck = t.checklist ?? [];
    return <span className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted">
      {t.due_date && <span className={t.due_date < today && OPEN_STATUSES.includes(t.status) ? "text-danger" : t.due_date === today ? "text-warning" : ""}>{formatDate(t.due_date)}{t.due_time ? ` ${t.due_time.slice(0, 5)}` : ""}</span>}
      {showAssignee && <span>· {person(t.assigned_to)}</span>}{t.department && <span>· {DEPARTMENT_LABEL[t.department]}</span>}{t.projects?.name && <span>· {t.projects.name}</span>}
      {t.recurrence ? <Repeat className="size-3" /> : null}{sub > 0 && <span className="inline-flex items-center gap-0.5"><GitBranch className="size-3" />{sub}</span>}
      {ck.length > 0 && <span className="inline-flex items-center gap-0.5"><CheckSquare className="size-3" />{ck.filter((x) => x.done).length}/{ck.length}</span>}</span>;
  };
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-surface p-3">
        <div className="flex rounded-md border border-border">{([["lista", List, "Lista"], ["kanban", Columns3, "Kanban"], ["calendario", CalendarDays, "Calendário"]] as const).map(([k, I, l]) =>
          <button key={k} onClick={() => setView(k)} className={`inline-flex items-center gap-1 px-3 py-1.5 text-[13px] ${view === k ? "bg-primary text-primary-foreground" : ""}`} aria-pressed={view === k}><I className="size-4" />{l}</button>)}</div>
        {filters && <>
          <Input aria-label="Buscar" className="h-8 w-44" placeholder="Buscar…" value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} />
          {showAssignee && <NativeSelect aria-label="Responsável" className="h-8 w-40" value={f.who} onChange={(e) => setF({ ...f, who: e.target.value })}><option value="">Todos</option><option value="none">Sem responsável</option>{opts.people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</NativeSelect>}
          <NativeSelect aria-label="Departamento" className="h-8 w-40" value={f.dept} onChange={(e) => setF({ ...f, dept: e.target.value })}><option value="">Departamentos</option>{DEPARTMENTS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</NativeSelect>
          <NativeSelect aria-label="Projeto" className="h-8 w-40" value={f.proj} onChange={(e) => setF({ ...f, proj: e.target.value })}><option value="">Projetos</option>{opts.projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</NativeSelect>
          <NativeSelect aria-label="Prioridade" className="h-8 w-32" value={f.pri} onChange={(e) => setF({ ...f, pri: e.target.value })}><option value="">Prioridade</option>{PRIORITIES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</NativeSelect>
          {view !== "kanban" && <label className="flex items-center gap-1 text-[12px]"><input type="checkbox" checked={f.closed} onChange={(e) => setF({ ...f, closed: e.target.checked })} />Concluídas</label>}
        </>}
        <div className="ml-auto"><TaskDialogButton opts={opts} init={defaults} trigger={<Button size="sm"><Plus />Nova tarefa</Button>} /></div>
      </div>

      {view === "lista" && (list.length === 0 ? <p className="py-8 text-center text-[13px] text-muted">Nenhuma tarefa por aqui.</p> : (
        <ul className="divide-y divide-border rounded-lg border border-border bg-surface">{list.map((t) => (
          <li key={t.id} className="flex items-center gap-3 px-3 py-2">
            <input type="checkbox" aria-label="Concluir" checked={t.status === "concluida"} onChange={(e) => move(t.id, { status: e.target.checked ? "concluida" : "a_fazer" })} className="size-4" />
            <div className="min-w-0 flex-1"><Link href={`/agenda/tarefas/${t.id}`} className={`text-[13px] font-medium hover:underline ${t.status === "concluida" ? "text-muted line-through" : ""}`}>{t.title}</Link><Meta t={t} /></div>
            <Badge variant={priVariant(t.priority)}>{PRIORITY_LABEL[t.priority]}</Badge>
            <NativeSelect aria-label="Status" className="h-8 w-36" value={t.status} onChange={(e) => move(t.id, { status: e.target.value })}>{TASK_STATUSES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</NativeSelect>
          </li>))}</ul>))}

      {view === "kanban" && <Kanban tasks={list} onMove={move} Meta={Meta} />}
      {view === "calendario" && <MonthCalendar tasks={list} onMove={move} />}
    </div>
  );
}

function Kanban({ tasks, onMove, Meta }: { tasks: ViewTask[]; onMove: (id: string, p: { status: string }) => void; Meta: (p: { t: ViewTask }) => React.ReactNode }) {
  const [over, setOver] = React.useState<string | null>(null);
  return (
    <div className="overflow-x-auto pb-2"><div className="flex min-w-max gap-3">{TASK_STATUSES.map(([k, l]) => { const col = tasks.filter((t) => t.status === k); return (
      <div key={k} onDragOver={(e) => { e.preventDefault(); setOver(k); }} onDragLeave={() => setOver(null)}
        onDrop={(e) => { e.preventDefault(); setOver(null); const id = e.dataTransfer.getData("text/plain"); if (id) onMove(id, { status: k }); }}
        className={`w-64 shrink-0 rounded-lg border p-2 ${over === k ? "border-primary bg-primary/5" : "border-border bg-surface-2/50"}`}>
        <div className="mb-2 flex justify-between px-1 text-[13px]"><span className="font-medium">{l}</span><span className="text-muted">{col.length}</span></div>
        <div className="grid gap-2">{col.slice(0, 80).map((t) => (
          <div key={t.id} draggable onDragStart={(e) => e.dataTransfer.setData("text/plain", t.id)} className="cursor-grab rounded-md border border-border bg-surface p-2 active:cursor-grabbing">
            <Link href={`/agenda/tarefas/${t.id}`} className="text-[13px] font-medium hover:underline">{t.title}</Link>
            <div className="mt-1 flex items-center justify-between gap-1"><Meta t={t} />{t.priority !== "media" && t.priority !== "baixa" && <Badge variant={priVariant(t.priority)}>{PRIORITY_LABEL[t.priority]}</Badge>}</div>
            <NativeSelect aria-label="Mover para" className="mt-1 h-7 text-[12px] md:hidden" value={t.status} onChange={(e) => onMove(t.id, { status: e.target.value })}>{TASK_STATUSES.map(([s, n]) => <option key={s} value={s}>{n}</option>)}</NativeSelect>
          </div>))}{col.length === 0 && <p className="px-1 text-[12px] text-muted">Arraste tarefas para cá</p>}</div>
      </div>); })}</div>
      <p className="mt-1 text-[12px] text-muted">Arraste os cartões entre as colunas. Tarefas com dependências abertas não avançam para Em andamento, Em revisão ou Concluída.</p></div>
  );
}

function MonthCalendar({ tasks, onMove }: { tasks: ViewTask[]; onMove: (id: string, p: { due_date: string | null }) => void }) {
  const [month, setMonth] = React.useState(() => todayISO().slice(0, 7));
  const first = new Date(month + "-01T12:00:00Z"), dow = (first.getUTCDay() + 6) % 7;
  const days = Array.from({ length: 42 }, (_, i) => new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), 1 - dow + i, 12)).toISOString().slice(0, 10));
  const shift = (n: number) => { const d = new Date(month + "-01T12:00:00Z"); d.setUTCMonth(d.getUTCMonth() + n); setMonth(d.toISOString().slice(0, 7)); };
  const today = todayISO(), noDate = tasks.filter((t) => !t.due_date);
  return (
    <div className="grid gap-2">
      <div className="flex items-center gap-2"><Button size="sm" variant="ghost" onClick={() => shift(-1)} aria-label="Mês anterior"><ChevronLeft /></Button>
        <span className="text-[14px] font-medium capitalize">{first.toLocaleDateString("pt-BR", { month: "long", year: "numeric", timeZone: "UTC" })}</span>
        <Button size="sm" variant="ghost" onClick={() => shift(1)} aria-label="Próximo mês"><ChevronRight /></Button></div>
      <div className="grid grid-cols-7 gap-px overflow-hidden rounded-lg border border-border bg-border text-[12px]">
        {["seg", "ter", "qua", "qui", "sex", "sáb", "dom"].map((d) => <div key={d} className="bg-surface-2 px-2 py-1 text-center text-muted">{d}</div>)}
        {days.map((d) => { const items = tasks.filter((t) => t.due_date === d); return (
          <div key={d} onDragOver={(e) => e.preventDefault()} onDrop={(e) => { const id = e.dataTransfer.getData("text/plain"); if (id) onMove(id, { due_date: d }); }}
            className={`min-h-24 bg-surface p-1 ${d.slice(0, 7) !== month ? "opacity-50" : ""} ${d === today ? "ring-1 ring-inset ring-primary" : ""}`}>
            <div className="text-right text-[11px] text-muted">{Number(d.slice(8))}</div>
            {items.slice(0, 4).map((t) => <Link key={t.id} href={`/agenda/tarefas/${t.id}`} draggable onDragStart={(e) => e.dataTransfer.setData("text/plain", t.id)}
              className={`mb-0.5 block truncate rounded px-1 py-0.5 ${t.status === "concluida" ? "bg-surface-2 text-muted line-through" : t.priority === "urgente" ? "bg-danger/15" : t.priority === "alta" ? "bg-warning/15" : "bg-primary/10"}`}>{t.title}</Link>)}
            {items.length > 4 && <span className="text-[11px] text-muted">+{items.length - 4}</span>}
          </div>); })}
      </div>
      {noDate.length > 0 && <div className="text-[12px]"><span className="text-muted">Sem prazo (arraste para um dia): </span>{noDate.slice(0, 20).map((t) =>
        <span key={t.id} draggable onDragStart={(e) => e.dataTransfer.setData("text/plain", t.id)} className="mr-1 inline-block cursor-grab rounded border border-border px-1.5 py-0.5">{t.title}</span>)}</div>}
      <p className="text-[12px] text-muted">{STATUS_LABEL.concluida} aparecem riscadas. Arraste uma tarefa para outro dia para mudar o prazo.</p>
    </div>
  );
}
