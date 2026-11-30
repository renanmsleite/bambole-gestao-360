"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field, Input, NativeSelect, Textarea } from "@/components/ui/input";
import { DEPARTMENTS, PRIORITIES, TASK_STATUSES, describeRecurrence, type Recurrence } from "@/lib/productivity";
import { saveTask } from "@/modules/agenda/actions";

export type TaskInit = Partial<{ id: string; title: string; description: string | null; status: string; priority: string; due_date: string | null; due_time: string | null; assigned_to: string | null;
  department: string | null; project_id: string | null; parent_id: string | null; recurrence: Recurrence | null; tags: string[] }>;
type Opts = { people: { id: string; name: string }[]; projects: { id: string; name: string }[] };

export function TaskDialogButton({ trigger, init, opts, title = "Nova tarefa", onSaved }: { trigger: React.ReactElement<{ onClick?: () => void }>; init?: TaskInit; opts: Opts; title?: string; onSaved?: (id: string) => void }) {
  const [open, setOpen] = React.useState(false);
  return (<>
    {React.cloneElement(trigger, { onClick: () => setOpen(true) })}
    <Dialog open={open} onOpenChange={setOpen}>{open && <DialogContent title={title} className="max-w-2xl"><TaskFormBody init={init} opts={opts} onDone={(id) => { setOpen(false); if (id) onSaved?.(id); }} /></DialogContent>}</Dialog>
  </>);
}

export function TaskFormBody({ init = {}, opts, onDone }: { init?: TaskInit; opts: Opts; onDone: (id?: string) => void }) {
  const router = useRouter();
  const [busy, setBusy] = React.useState(false);
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [rec, setRec] = React.useState<Recurrence | null>(init.recurrence ?? null);
  const v = (k: keyof TaskInit) => (init[k] === null || init[k] === undefined ? "" : String(init[k]));
  return (
    <form className="grid gap-4 p-5" onSubmit={async (e) => {
      e.preventDefault();
      const f: Record<string, unknown> = Object.fromEntries(new FormData(e.currentTarget));
      f.recurrence = rec;
      if (init.parent_id) f.parent_id = init.parent_id;
      setBusy(true); const r = await saveTask(f, init.id); setBusy(false);
      if (r.ok) { toast.success(r.message); onDone(r.data?.id); router.refresh(); } else { setErrors(r.fieldErrors ?? {}); toast.error(r.error); }
    }}>
      <Field label="Título" htmlFor="t-title" error={errors.title}><Input id="t-title" name="title" defaultValue={v("title")} autoFocus /></Field>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Status" htmlFor="t-status"><NativeSelect id="t-status" name="status" defaultValue={v("status") || "a_fazer"}>{TASK_STATUSES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</NativeSelect></Field>
        <Field label="Prioridade" htmlFor="t-pri"><NativeSelect id="t-pri" name="priority" defaultValue={v("priority") || "media"}>{PRIORITIES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</NativeSelect></Field>
        <Field label="Responsável" htmlFor="t-assignee"><NativeSelect id="t-assignee" name="assigned_to" defaultValue={v("assigned_to")}><option value="">—</option>{opts.people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</NativeSelect></Field>
        <Field label="Prazo" htmlFor="t-due" error={errors.due_date}><Input id="t-due" name="due_date" type="date" defaultValue={v("due_date")} /></Field>
        <Field label="Horário (opcional)" htmlFor="t-time"><Input id="t-time" name="due_time" type="time" defaultValue={v("due_time").slice(0, 5)} /></Field>
        <Field label="Departamento" htmlFor="t-dept"><NativeSelect id="t-dept" name="department" defaultValue={v("department")}><option value="">—</option>{DEPARTMENTS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</NativeSelect></Field>
        {!init.parent_id && <Field label="Projeto" htmlFor="t-proj" className="sm:col-span-2"><NativeSelect id="t-proj" name="project_id" defaultValue={v("project_id")}><option value="">—</option>{opts.projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</NativeSelect></Field>}
        <Field label="Etiquetas (vírgula)" htmlFor="t-tags"><Input id="t-tags" name="tags" defaultValue={(init.tags ?? []).join(", ")} /></Field>
      </div>
      <Field label="Descrição" htmlFor="t-desc"><Textarea id="t-desc" name="description" rows={4} defaultValue={v("description")} /></Field>
      {!init.parent_id && <RecurrenceEditor value={rec} onChange={setRec} />}
      <div className="flex justify-end"><Button type="submit" loading={busy}>Salvar</Button></div>
    </form>
  );
}

const WD: [number, string][] = [[1, "seg"], [2, "ter"], [3, "qua"], [4, "qui"], [5, "sex"], [6, "sáb"], [7, "dom"]];
export function RecurrenceEditor({ value, onChange }: { value: Recurrence | null; onChange: (r: Recurrence | null) => void }) {
  const r = value;
  return (
    <div className="grid gap-2 rounded-md border border-border p-3">
      <div className="flex flex-wrap items-end gap-2">
        <Field label="Repetir" htmlFor="rec-freq"><NativeSelect id="rec-freq" className="w-40" value={r?.freq ?? ""} onChange={(e) => onChange(e.target.value ? { freq: e.target.value as Recurrence["freq"], interval: 1 } : null)}>
          <option value="">Não se repete</option><option value="daily">Diariamente</option><option value="weekly">Semanalmente</option><option value="monthly">Mensalmente</option><option value="yearly">Anualmente</option></NativeSelect></Field>
        {r && <Field label="A cada" htmlFor="rec-int"><Input id="rec-int" className="w-20" inputMode="numeric" value={r.interval ?? 1} onChange={(e) => onChange({ ...r, interval: Math.max(1, Number(e.target.value) || 1) })} /></Field>}
        {r?.freq === "monthly" && <Field label="No dia" htmlFor="rec-md"><Input id="rec-md" className="w-20" inputMode="numeric" value={r.monthday ?? ""} onChange={(e) => onChange({ ...r, monthday: Number(e.target.value) || undefined })} /></Field>}
        {r && <Field label="Até (opcional)" htmlFor="rec-until"><Input id="rec-until" type="date" value={r.until ?? ""} onChange={(e) => onChange({ ...r, until: e.target.value || undefined })} /></Field>}
      </div>
      {r?.freq === "weekly" && <div className="flex gap-1">{WD.map(([n, l]) => { const on = r.weekdays?.includes(n); return (
        <button type="button" key={n} onClick={() => onChange({ ...r, weekdays: on ? r.weekdays!.filter((x) => x !== n) : [...(r.weekdays ?? []), n].sort() })}
          className={`rounded-full border px-2.5 py-0.5 text-[12px] ${on ? "border-primary bg-primary text-primary-foreground" : "border-border"}`}>{l}</button>); })}</div>}
      <p className="text-[12px] text-muted">{describeRecurrence(r)}{r ? ". Ao concluir, a próxima ocorrência é criada com o checklist zerado." : ""}</p>
    </div>
  );
}
