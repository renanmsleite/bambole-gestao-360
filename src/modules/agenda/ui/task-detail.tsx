"use client";
import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Pencil, Plus, Trash2, Paperclip, Bell, Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmAction } from "@/components/ui/confirm";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Input, NativeSelect, Textarea } from "@/components/ui/input";
import { formatDateTime, todayISO } from "@/lib/format";
import { STATUS_LABEL, TASK_STATUSES } from "@/lib/productivity";
import { AttachmentsDialog } from "@/modules/financeiro/ui/attachments-dialog";
import { addChecklistItem, addComment, addDependency, deleteTask, removeChecklistItem, removeDependency, saveReminder, setTaskStatus, toggleChecklistItem } from "@/modules/agenda/actions";
import { TaskDialogButton, type TaskInit } from "@/modules/agenda/ui/task-dialog";

type Opts = { people: { id: string; name: string }[]; projects: { id: string; name: string }[] };
function useRun() {
  const router = useRouter();
  return async <T,>(p: Promise<{ ok: boolean; message?: string; error?: string } & T>) => { const r = await p; if (r.ok) { if (r.message) toast.success(r.message); router.refresh(); } else toast.error(r.error); return r; };
}

export function TaskHeaderActions({ task, opts, orgId }: { task: TaskInit & { id: string; status: string }; opts: Opts; orgId: string }) {
  const run = useRun();
  const router = useRouter();
  const [files, setFiles] = React.useState(false);
  const [rem, setRem] = React.useState(false);
  return (
    <div className="flex flex-wrap items-center gap-2">
      <NativeSelect aria-label="Status" className="h-8 w-40" value={task.status} onChange={(e) => run(setTaskStatus(task.id, e.target.value as "a_fazer"))}>{TASK_STATUSES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</NativeSelect>
      <TaskDialogButton title="Editar tarefa" opts={opts} init={task} trigger={<Button size="sm" variant="outline"><Pencil />Editar</Button>} />
      <Button size="sm" variant="outline" onClick={() => setFiles(true)}><Paperclip />Anexos</Button>
      <Button size="sm" variant="outline" onClick={() => setRem(true)}><Bell />Lembrete</Button>
      <ConfirmAction danger title="Excluir tarefa?" description="Subtarefas, checklist e comentários também são excluídos." confirmLabel="Excluir"
        onConfirm={async () => { const r = await run(deleteTask(task.id)); if (r.ok) router.push("/agenda/equipe"); }} trigger={<Button size="sm" variant="ghost"><Trash2 /></Button>} />
      <Dialog open={files} onOpenChange={setFiles}>{files && <DialogContent title="Anexos da tarefa"><div className="p-5"><AttachmentsDialog orgId={orgId} entryId={task.id} canEdit entityType="task" categories={[["documento", "Documento"], ["imagem", "Imagem"], ["outro", "Outro"]]} /></div></DialogContent>}</Dialog>
      <Dialog open={rem} onOpenChange={setRem}>{rem && <DialogContent title="Lembrete desta tarefa"><form className="grid gap-3 p-5" onSubmit={async (e) => {
        e.preventDefault(); const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>; const r = await run(saveReminder({ ...f, title: task.title ?? "Tarefa", task_id: task.id })); if (r.ok) setRem(false);
      }}><div className="grid grid-cols-2 gap-2"><Input aria-label="Data" name="date" type="date" defaultValue={task.due_date ?? todayISO()} /><Input aria-label="Hora" name="time" type="time" defaultValue="09:00" /></div>
        <p className="text-[12px] text-muted">Você recebe a notificação na plataforma no horário (ao navegar) e no agendador diário.</p>
        <div className="flex justify-end"><Button type="submit">Criar lembrete</Button></div></form></DialogContent>}</Dialog>
    </div>
  );
}

export function Checklist({ taskId, items }: { taskId: string; items: { id: string; text: string; done: boolean }[] }) {
  const run = useRun();
  const [v, setV] = React.useState("");
  const done = items.filter((i) => i.done).length;
  return (
    <div className="grid gap-2">
      {items.length > 0 && <div className="h-1.5 rounded-full bg-surface-2"><div className="h-1.5 rounded-full bg-success" style={{ width: `${(100 * done) / items.length}%` }} /></div>}
      <ul className="grid gap-1">{items.map((i) => <li key={i.id} className="group flex items-center gap-2 text-[13px]">
        <input type="checkbox" checked={i.done} onChange={(e) => run(toggleChecklistItem(i.id, e.target.checked))} className="size-4" aria-label={i.text} />
        <span className={`flex-1 ${i.done ? "text-muted line-through" : ""}`}>{i.text}</span>
        <button onClick={() => run(removeChecklistItem(i.id))} className="opacity-0 group-hover:opacity-100" aria-label="Remover"><Trash2 className="size-3.5 text-muted" /></button></li>)}</ul>
      <form className="flex gap-2" onSubmit={async (e) => { e.preventDefault(); const r = await run(addChecklistItem(taskId, v)); if (r.ok) setV(""); }}>
        <Input aria-label="Novo item" className="h-8" placeholder="Adicionar item" value={v} onChange={(e) => setV(e.target.value)} /><Button size="sm" variant="outline" type="submit"><Plus /></Button></form>
    </div>
  );
}

export function Subtasks({ parent, items, opts }: { parent: { id: string; department: string | null; assigned_to: string | null }; items: { id: string; title: string; status: string; assigned_to: string | null }[]; opts: Opts }) {
  const run = useRun();
  return (
    <div className="grid gap-2">
      <ul className="grid gap-1">{items.map((s) => <li key={s.id} className="flex items-center gap-2 text-[13px]">
        <input type="checkbox" className="size-4" checked={s.status === "concluida"} onChange={(e) => run(setTaskStatus(s.id, e.target.checked ? "concluida" : "a_fazer"))} aria-label={s.title} />
        <Link href={`/agenda/tarefas/${s.id}`} className={`flex-1 hover:underline ${s.status === "concluida" ? "text-muted line-through" : ""}`}>{s.title}</Link>
        <span className="text-[11px] text-muted">{opts.people.find((p) => p.id === s.assigned_to)?.name ?? ""} · {STATUS_LABEL[s.status]}</span></li>)}</ul>
      <TaskDialogButton title="Nova subtarefa" opts={opts} init={{ parent_id: parent.id, department: parent.department, assigned_to: parent.assigned_to }} trigger={<Button size="sm" variant="ghost" className="justify-self-start"><Plus />Subtarefa</Button>} />
    </div>
  );
}

export function Dependencies({ taskId, deps, dependents, candidates }: { taskId: string; deps: { id: string; title: string; status: string }[]; dependents: { id: string; title: string; status: string }[]; candidates: { id: string; title: string }[] }) {
  const run = useRun();
  const [v, setV] = React.useState("");
  const open = deps.filter((d) => !["concluida", "cancelada"].includes(d.status));
  return (
    <div className="grid gap-2 text-[13px]">
      {open.length > 0 && <p className="flex items-center gap-1 text-warning"><Lock className="size-3.5" />Bloqueada até concluir {open.length} tarefa(s).</p>}
      <ul className="grid gap-1">{deps.map((d) => <li key={d.id} className="flex items-center gap-2"><span className="text-muted">depende de</span><Link href={`/agenda/tarefas/${d.id}`} className="flex-1 hover:underline">{d.title}</Link>
        <span className="text-[11px] text-muted">{STATUS_LABEL[d.status]}</span><button onClick={() => run(removeDependency(taskId, d.id))} aria-label="Remover"><Trash2 className="size-3.5 text-muted" /></button></li>)}
        {dependents.map((d) => <li key={d.id} className="flex items-center gap-2"><span className="text-muted">bloqueia</span><Link href={`/agenda/tarefas/${d.id}`} className="flex-1 hover:underline">{d.title}</Link><span className="text-[11px] text-muted">{STATUS_LABEL[d.status]}</span></li>)}</ul>
      <div className="flex gap-2"><NativeSelect aria-label="Depende de" className="h-8" value={v} onChange={(e) => setV(e.target.value)}><option value="">Esta tarefa depende de…</option>{candidates.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}</NativeSelect>
        <Button size="sm" variant="outline" disabled={!v} onClick={async () => { const r = await run(addDependency(taskId, v)); if (r.ok) setV(""); }}>Adicionar</Button></div>
    </div>
  );
}

export function Comments({ taskId, items }: { taskId: string; items: { id: string; body: string; author: string; at: string }[] }) {
  const run = useRun();
  const [v, setV] = React.useState("");
  return (
    <div className="grid gap-3">
      <ul className="grid gap-2">{items.map((c) => <li key={c.id} className="rounded-md bg-surface-2 p-2 text-[13px]"><p className="text-[11px] text-muted">{c.author} · {formatDateTime(c.at)}</p><p className="whitespace-pre-wrap">{c.body}</p></li>)}
        {items.length === 0 && <li className="text-[13px] text-muted">Sem comentários.</li>}</ul>
      <form className="grid gap-2" onSubmit={async (e) => { e.preventDefault(); const r = await run(addComment(taskId, v)); if (r.ok) setV(""); }}>
        <Textarea aria-label="Comentário" rows={2} value={v} onChange={(e) => setV(e.target.value)} placeholder="Escreva um comentário (responsável e autor da tarefa são notificados)" />
        <Button size="sm" type="submit" className="justify-self-end" disabled={!v.trim()}>Comentar</Button></form>
    </div>
  );
}
