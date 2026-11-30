"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field, Input, NativeSelect, Textarea } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { saveMk, type MkEntity } from "@/modules/marketing/actions";
import { cn } from "@/lib/utils";

export type FieldDef = {
  name: string; label: string; type?: "text" | "textarea" | "money" | "number" | "date" | "datetime" | "select" | "checkbox" | "hidden";
  options?: [string, string][]; hint?: string; placeholder?: string; span?: 1 | 2 | 3; rows?: number; allowEmpty?: boolean;
};
type Row = { id?: string; [k: string]: unknown } | { id?: string };

const toInput = (f: FieldDef, v: unknown): string => {
  if (v === null || v === undefined) return "";
  if (f.type === "money") return String(v).replace(".", ",");
  if (f.type === "datetime") { const d = new Date(String(v)); return isNaN(d.getTime()) ? "" : new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16); }
  return String(v);
};

/** Formulário em diálogo, montado a partir da definição dos campos. Grava via saveMk (validação no servidor). */
export function MkFormDialog({ entity, title, fields, row, defaults, open, onOpenChange, onSaved, columns = 2, footer }: {
  entity: MkEntity; title: string; fields: FieldDef[]; row?: Row | null; defaults?: Record<string, unknown>; open: boolean; onOpenChange: (o: boolean) => void;
  onSaved?: (id: string) => void; columns?: 1 | 2 | 3; footer?: React.ReactNode;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {open && (
        <DialogContent title={title} className={columns === 1 ? undefined : "max-w-2xl"}>
          <MkFormBody entity={entity} fields={fields} row={row} defaults={defaults} onOpenChange={onOpenChange} onSaved={onSaved} columns={columns} footer={footer} />
        </DialogContent>
      )}
    </Dialog>
  );
}

function MkFormBody({ entity, fields, row, defaults, onOpenChange, onSaved, columns, footer }: {
  entity: MkEntity; fields: FieldDef[]; row?: Row | null; defaults?: Record<string, unknown>; onOpenChange: (o: boolean) => void; onSaved?: (id: string) => void; columns: 1 | 2 | 3; footer?: React.ReactNode;
}) {
  const router = useRouter();
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [busy, setBusy] = React.useState(false);
  const [checks, setChecks] = React.useState<Record<string, boolean>>(() => Object.fromEntries(fields.filter((f) => f.type === "checkbox").map((f) => [f.name, Boolean((row as Record<string, unknown> | null | undefined)?.[f.name] ?? defaults?.[f.name])])));
  const val = (f: FieldDef) => toInput(f, (row as Record<string, unknown> | null | undefined)?.[f.name] ?? defaults?.[f.name]);
  return (
          <form className="grid gap-4 p-5" onSubmit={async (e) => {
            e.preventDefault();
            const data: Record<string, unknown> = Object.fromEntries(new FormData(e.currentTarget));
            for (const [k, v] of Object.entries(checks)) data[k] = v;
            setBusy(true);
            const r = await saveMk(entity, data, row?.id);
            setBusy(false);
            if (r.ok) { toast.success(r.message); onOpenChange(false); router.refresh(); if (r.data) onSaved?.(r.data.id); }
            else { setErrors(r.fieldErrors ?? {}); toast.error(r.error); }
          }}>
            <div className={cn("grid gap-4", columns === 2 && "sm:grid-cols-2", columns === 3 && "sm:grid-cols-3")}>
              {fields.map((f) => {
                const id = `mk-${entity}-${f.name}`;
                if (f.type === "hidden") return <input key={f.name} type="hidden" name={f.name} value={val(f)} />;
                const span = f.span ? (f.span >= columns ? "sm:col-span-full" : f.span === 2 ? "sm:col-span-2" : "") : f.type === "textarea" ? "sm:col-span-full" : "";
                if (f.type === "checkbox") return (
                  <label key={f.name} className={cn("flex items-center gap-2 text-sm", span)}><Switch checked={checks[f.name] ?? false} onCheckedChange={(v) => setChecks({ ...checks, [f.name]: v })} aria-label={f.label} />{f.label}</label>
                );
                return (
                  <Field key={f.name} label={f.label} htmlFor={id} error={errors[f.name]} hint={f.hint} className={span}>
                    {f.type === "textarea" ? <Textarea id={id} name={f.name} rows={f.rows ?? 3} defaultValue={val(f)} placeholder={f.placeholder} />
                      : f.type === "select" ? (
                        <NativeSelect id={id} name={f.name} defaultValue={val(f) || (f.allowEmpty ? "" : f.options?.[0]?.[0] ?? "")}>
                          {f.allowEmpty && <option value="">—</option>}
                          {(f.options ?? []).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                        </NativeSelect>)
                      : <Input id={id} name={f.name} defaultValue={val(f)} placeholder={f.placeholder}
                          type={f.type === "date" ? "date" : f.type === "datetime" ? "datetime-local" : "text"} inputMode={f.type === "money" ? "decimal" : f.type === "number" ? "numeric" : undefined} />}
                  </Field>
                );
              })}
            </div>
            {footer}
            <div className="flex justify-end"><Button type="submit" loading={busy}>Salvar</Button></div>
          </form>
  );
}

/** Botão + diálogo para criar/editar. */
export function MkFormButton(props: Omit<React.ComponentProps<typeof MkFormDialog>, "open" | "onOpenChange"> & { trigger: React.ReactElement<{ onClick?: () => void }> }) {
  const [open, setOpen] = React.useState(false);
  const { trigger, ...rest } = props;
  return (<>{React.cloneElement(trigger, { onClick: () => setOpen(true) })}<MkFormDialog {...rest} open={open} onOpenChange={setOpen} /></>);
}
