"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field, Input, NativeSelect, Textarea } from "@/components/ui/input";
import { createTask } from "@/modules/agenda/actions";
import type { QuickOptions } from "@/modules/shell/actions";

export function TaskForm({ options, onDone }: { options: QuickOptions; onDone: () => void }) {
  const router = useRouter();
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [busy, setBusy] = React.useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    setBusy(true);
    const res = await createTask(f as never);
    setBusy(false);
    if (!res.ok) { setErrors(res.fieldErrors ?? {}); toast.error(res.error); return; }
    toast.success(res.message);
    router.refresh();
    onDone();
  }

  return (
    <form onSubmit={onSubmit} className="grid gap-4 p-5" noValidate>
      <Field label="Título" htmlFor="title" error={errors.title}><Input id="title" name="title" autoFocus /></Field>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Prioridade" htmlFor="priority">
          <NativeSelect id="priority" name="priority" defaultValue="media">
            <option value="baixa">Baixa</option><option value="media">Média</option><option value="alta">Alta</option><option value="urgente">Urgente</option>
          </NativeSelect>
        </Field>
        <Field label="Prazo" htmlFor="due_date" error={errors.due_date}><Input id="due_date" name="due_date" type="date" /></Field>
        <Field label="Responsável" htmlFor="assigned_to">
          <NativeSelect id="assigned_to" name="assigned_to" defaultValue={options.currentUserId}>
            <option value="">Sem responsável</option>
            {options.members.map((m) => <option key={m.user_id} value={m.user_id}>{m.name}</option>)}
          </NativeSelect>
        </Field>
      </div>
      <Field label="Descrição" htmlFor="description"><Textarea id="description" name="description" rows={3} /></Field>
      <div className="flex justify-end gap-2 border-t border-border pt-4">
        <Button type="button" variant="outline" onClick={onDone}>Cancelar</Button>
        <Button type="submit" loading={busy}>Criar tarefa</Button>
      </div>
    </form>
  );
}
