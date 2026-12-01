"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field, Input, NativeSelect, Textarea } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import type { ActionResult } from "@/lib/actions";
import * as A from "@/modules/equipe/actions";

export type PeopleField = {
  name: string; label: string; type?: "text" | "textarea" | "money" | "number" | "date" | "month" | "time" | "datetime" | "select" | "multi" | "checkbox" | "hidden";
  options?: [string, string][]; hint?: string; placeholder?: string; span?: 1 | 2; allowEmpty?: boolean; rows?: number;
};
const ACTIONS = {
  jobRole: A.saveJobRole, employee: A.saveEmployee, private: A.savePrivate, compensation: A.addCompensation, shift: A.saveShift, adjust: A.adjustEntry,
  timeOff: A.requestTimeOff, goal: A.saveGoal, goalProgress: A.updateGoalProgress, attendance: A.saveAttendance, sellerCommission: A.saveSellerCommission,
  track: A.saveTrack, lesson: A.saveLesson, assessment: A.saveAssessment, assign: A.assignTrack, review: A.saveReview, announcement: A.saveAnnouncement,
  checklistTemplate: A.saveChecklistTemplate,
} as const;
export type PeopleAction = keyof typeof ACTIONS;
type Row = Record<string, unknown> & { id?: string };

const toInput = (f: PeopleField, v: unknown) => (v === null || v === undefined ? "" : f.type === "money" ? String(v).replace(".", ",") : f.type === "month" ? String(v).slice(0, 7)
  : f.type === "time" ? String(v).slice(0, 5) : f.type === "datetime" ? new Date(String(v)).toLocaleString("sv-SE", { timeZone: "America/Sao_Paulo" }).slice(0, 16).replace(" ", "T") : Array.isArray(v) ? v.join("\n") : String(v));

/** Formulário em diálogo da Equipe, validado no servidor pela ação correspondente. */
export function PeopleFormButton({ action, title, fields, row, defaults, trigger, columns = 2, note, onSaved, targetId, submitLabel, description }: {
  action: PeopleAction; title: string; fields: PeopleField[]; row?: Row | null; defaults?: Record<string, unknown>; trigger: React.ReactElement<{ onClick?: () => void }>;
  columns?: 1 | 2; note?: React.ReactNode; onSaved?: (id: string) => void; targetId?: string; submitLabel?: string; description?: string;
}) {
  const [open, setOpen] = React.useState(false);
  return (<>
    {React.cloneElement(trigger, { onClick: () => setOpen(true) })}
    <Dialog open={open} onOpenChange={setOpen}>
      {open && <DialogContent title={title} description={description} className={columns === 2 ? "max-w-2xl" : undefined}>
        <PeopleFormBody action={action} fields={fields} row={row} defaults={defaults} columns={columns} note={note} targetId={targetId} submitLabel={submitLabel} onDone={(id) => { setOpen(false); if (id) onSaved?.(id); }} />
      </DialogContent>}
    </Dialog>
  </>);
}

export function PeopleFormBody({ action, fields, row, defaults, columns, note, onDone, targetId, submitLabel }: { action: PeopleAction; fields: PeopleField[]; row?: Row | null; defaults?: Record<string, unknown>; columns: 1 | 2; note?: React.ReactNode; onDone: (id?: string) => void; targetId?: string; submitLabel?: string }) {
  const router = useRouter();
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [busy, setBusy] = React.useState(false);
  const get = (n: string) => row?.[n] ?? defaults?.[n];
  const [checks, setChecks] = React.useState<Record<string, boolean>>(() => Object.fromEntries(fields.filter((f) => f.type === "checkbox").map((f) => [f.name, Boolean(get(f.name))])));
  const [multi, setMulti] = React.useState<Record<string, string[]>>(() => Object.fromEntries(fields.filter((f) => f.type === "multi").map((f) => [f.name, (get(f.name) as string[] | undefined) ?? []])));
  return (
    <form className="grid gap-4 p-5" onSubmit={async (e) => {
      e.preventDefault();
      const data: Record<string, unknown> = Object.fromEntries(new FormData(e.currentTarget));
      Object.assign(data, checks, multi);
      setBusy(true);
      const fn = ACTIONS[action] as (d: Record<string, unknown>, id?: string) => Promise<ActionResult<{ id: string }>>;
      const r = await fn(data, targetId ?? row?.id);
      setBusy(false);
      if (r.ok) { toast.success(r.message ?? "Salvo."); onDone(r.data?.id); router.refresh(); }
      else { setErrors(r.fieldErrors ?? {}); toast.error(r.error); }
    }}>
      <div className={cn("grid gap-4", columns === 2 && "sm:grid-cols-2")}>
        {fields.map((f) => {
          const id = `ppl-${action}-${f.name}`, span = f.span === 2 || f.type === "textarea" || f.type === "multi" ? "sm:col-span-full" : "";
          if (f.type === "hidden") return <input key={f.name} type="hidden" name={f.name} value={toInput(f, get(f.name))} />;
          if (f.type === "checkbox") return (
            <label key={f.name} className={cn("flex items-start gap-2 text-sm", span || "sm:col-span-full")}>
              <Switch checked={checks[f.name] ?? false} onCheckedChange={(v) => setChecks({ ...checks, [f.name]: v })} aria-label={f.label} />
              <span>{f.label}{f.hint && <span className="block text-[12px] text-muted">{f.hint}</span>}{errors[f.name] && <span className="block text-[12px] text-danger">{errors[f.name]}</span>}</span>
            </label>);
          if (f.type === "multi") return (
            <Field key={f.name} label={f.label} htmlFor={id} hint={f.hint} error={errors[f.name]} className={span}>
              <div className="flex flex-wrap gap-1.5">{(f.options ?? []).map(([v, l]) => {
                const on = (multi[f.name] ?? []).includes(v);
                return <button type="button" key={v} onClick={() => setMulti({ ...multi, [f.name]: on ? multi[f.name]!.filter((x) => x !== v) : [...(multi[f.name] ?? []), v] })}
                  className={cn("rounded-full border px-2.5 py-1 text-[12px]", on ? "border-primary bg-primary text-primary-foreground" : "border-border hover:bg-surface-2")}>{l}</button>;
              })}{!f.options?.length && <span className="text-[12px] text-muted">Nenhuma opção cadastrada.</span>}</div>
            </Field>);
          return (
            <Field key={f.name} label={f.label} htmlFor={id} error={errors[f.name]} hint={f.hint} className={span}>
              {f.type === "textarea" ? <Textarea id={id} name={f.name} rows={f.rows ?? 3} defaultValue={toInput(f, get(f.name))} placeholder={f.placeholder} />
                : f.type === "select" ? (
                  <NativeSelect id={id} name={f.name} defaultValue={toInput(f, get(f.name)) || (f.allowEmpty ? "" : f.options?.[0]?.[0] ?? "")}>
                    {f.allowEmpty && <option value="">—</option>}
                    {(f.options ?? []).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                  </NativeSelect>)
                : <Input id={id} name={f.name} defaultValue={toInput(f, get(f.name))} placeholder={f.placeholder}
                    type={f.type === "date" ? "date" : f.type === "month" ? "month" : f.type === "time" ? "time" : f.type === "datetime" ? "datetime-local" : "text"} inputMode={f.type === "money" ? "decimal" : f.type === "number" ? "numeric" : undefined} />}
            </Field>);
        })}
      </div>
      {note}
      <div className="flex justify-end"><Button type="submit" loading={busy}>{submitLabel ?? "Salvar"}</Button></div>
    </form>
  );
}

export function usePeopleRun() {
  const router = useRouter();
  return async <T,>(p: Promise<ActionResult<T>>) => { const r = await p; if (r.ok) { toast.success(r.message ?? "Feito."); router.refresh(); } else toast.error(r.error); return r; };
}
