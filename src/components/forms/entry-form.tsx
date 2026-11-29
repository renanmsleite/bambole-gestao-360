"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field, Input, NativeSelect, Textarea } from "@/components/ui/input";
import { createEntry } from "@/modules/financeiro/actions";
import { PAYMENT_METHODS } from "@/lib/schemas";
import { todayISO } from "@/lib/format";
import type { QuickOptions } from "@/modules/shell/actions";

export function EntryForm({ kind, options, onDone }: { kind: "pagar" | "receber"; options: QuickOptions; onDone: () => void }) {
  const router = useRouter();
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [busy, setBusy] = React.useState(false);
  const categories = options.categories.filter((c) => c.kind === kind);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    setBusy(true);
    const res = await createEntry({ ...f, kind, already_paid: f.already_paid === "on" } as never);
    setBusy(false);
    if (!res.ok) { setErrors(res.fieldErrors ?? {}); toast.error(res.error); return; }
    toast.success(res.message);
    router.refresh();
    onDone();
  }

  return (
    <form onSubmit={onSubmit} className="grid gap-4 p-5" noValidate>
      <Field label="Descrição" htmlFor="description" error={errors.description}>
        <Input id="description" name="description" placeholder={kind === "pagar" ? "Aluguel, fornecedor, energia…" : "Recebimento, crediário…"} autoFocus />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Valor (R$)" htmlFor="amount" error={errors.amount}><Input id="amount" name="amount" inputMode="decimal" placeholder="0,00" /></Field>
        <Field label="Vencimento" htmlFor="due_date" error={errors.due_date}><Input id="due_date" name="due_date" type="date" defaultValue={todayISO()} /></Field>
        <Field label={kind === "pagar" ? "Fornecedor / favorecido" : "Pagador"} htmlFor="counterparty"><Input id="counterparty" name="counterparty" /></Field>
        <Field label="Categoria" htmlFor="category_id" hint="Define onde entra no resultado (DRE).">
          <NativeSelect id="category_id" name="category_id" defaultValue="">
            <option value="">Sem categoria</option>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </NativeSelect>
        </Field>
        <Field label="Competência" htmlFor="competence_date" hint="Mês a que a despesa pertence. Padrão: vencimento.">
          <Input id="competence_date" name="competence_date" type="date" />
        </Field>
        <Field label="Forma de pagamento" htmlFor="payment_method">
          <NativeSelect id="payment_method" name="payment_method" defaultValue="">
            <option value="">—</option>
            {PAYMENT_METHODS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </NativeSelect>
        </Field>
        {options.units.length > 1 && (
          <Field label="Unidade" htmlFor="unit_id">
            <NativeSelect id="unit_id" name="unit_id" defaultValue={options.currentUnitId ?? ""}>
              <option value="">Empresa (todas)</option>
              {options.units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
            </NativeSelect>
          </Field>
        )}
        {options.accounts.length > 0 && (
          <Field label="Conta" htmlFor="account_id">
            <NativeSelect id="account_id" name="account_id" defaultValue="">
              <option value="">—</option>
              {options.accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </NativeSelect>
          </Field>
        )}
      </div>
      <Field label="Observações" htmlFor="notes"><Textarea id="notes" name="notes" rows={2} /></Field>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="already_paid" /> {kind === "pagar" ? "Já foi paga hoje" : "Já foi recebida hoje"}</label>
      <div className="flex justify-end gap-2 border-t border-border pt-4">
        <Button type="button" variant="outline" onClick={onDone}>Cancelar</Button>
        <Button type="submit" loading={busy}>Salvar</Button>
      </div>
    </form>
  );
}
