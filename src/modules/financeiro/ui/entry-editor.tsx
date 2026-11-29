"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field, Input, NativeSelect, Textarea } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { createTitles, getFinanceOptions, updateTitle, type FinanceOptions } from "@/modules/financeiro/actions";
import { PAYMENT_METHODS } from "@/lib/schemas";
import { formatBRL, parseBRL, todayISO } from "@/lib/format";
import { DRE_GROUP_LABEL } from "./status";

export interface EditableEntry {
  id: string; kind: "pagar" | "receber"; description: string; supplier_id: string | null; counterparty: string | null;
  category_id: string | null; cost_center_id: string | null; account_id: string | null; amount: number; due_date: string;
  issue_date: string | null; competence_date: string; payment_method: string | null; barcode: string | null;
  document_number: string | null; fine_pct: number; interest_month_pct: number; notes: string | null;
}

export function useFinanceOptions(open: boolean) {
  const [options, setOptions] = React.useState<FinanceOptions | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  React.useEffect(() => {
    if (!open || options) return;
    getFinanceOptions().then(setOptions, () => setError("Não foi possível carregar os cadastros."));
  }, [open, options]);
  return { options, error };
}

export function EntryEditor({ kind, entry, onDone }: { kind: "pagar" | "receber"; entry?: EditableEntry; onDone: () => void }) {
  const router = useRouter();
  const { options, error } = useFinanceOptions(true);
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [busy, setBusy] = React.useState(false);
  const [amount, setAmount] = React.useState(entry ? String(entry.amount).replace(".", ",") : "");
  const [installments, setInstallments] = React.useState(1);
  const [paid, setPaid] = React.useState(false);
  const isEdit = Boolean(entry);
  const label = kind === "pagar" ? "Fornecedor / favorecido" : "Cliente / pagador";

  if (error) return <p className="p-5 text-sm text-danger">{error}</p>;
  if (!options) return <div className="space-y-3 p-5"><Skeleton className="h-9" /><Skeleton className="h-9" /><Skeleton className="h-28" /></div>;
  const cats = options.categories.filter((c) => c.kind === kind);
  const total = parseBRL(amount) ?? 0;

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    setBusy(true);
    const res = isEdit
      ? await updateTitle({ ...f, id: entry!.id, amount, due_date: f.first_due_date!, competence_date: f.competence_date || f.first_due_date! } as never)
      : await createTitles({ ...f, kind, amount, installments, paid, paid_at: paid ? f.paid_at : "" } as never);
    setBusy(false);
    if (!res.ok) { setErrors(res.fieldErrors ?? {}); toast.error(res.error); return; }
    toast.success(res.message);
    router.refresh();
    onDone();
  }

  return (
    <form onSubmit={onSubmit} className="grid gap-4 p-5" noValidate>
      <Field label="Descrição" htmlFor="description" error={errors.description}>
        <Input id="description" name="description" defaultValue={entry?.description.replace(/ \(\d+\/\d+\)$/, "") ?? ""} autoFocus
          placeholder={kind === "pagar" ? "Boleto coleção verão, aluguel, energia…" : "Crediário, serviço, outros recebimentos…"} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={label} htmlFor="supplier_id" hint={kind === "pagar" && options.suppliers.length === 0 ? "Cadastre fornecedores em Despesas." : undefined}>
          {kind === "pagar" && options.suppliers.length > 0 ? (
            <NativeSelect id="supplier_id" name="supplier_id" defaultValue={entry?.supplier_id ?? ""}>
              <option value="">—</option>{options.suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </NativeSelect>
          ) : <Input id="counterparty" name="counterparty" defaultValue={entry?.counterparty ?? ""} />}
        </Field>
        <Field label="Categoria" htmlFor="category_id" hint="Define a linha do DRE.">
          <NativeSelect id="category_id" name="category_id" defaultValue={entry?.category_id ?? ""}>
            <option value="">Sem categoria</option>
            {cats.map((c) => <option key={c.id} value={c.id}>{c.name} · {DRE_GROUP_LABEL[c.dre_group] ?? c.dre_group}</option>)}
          </NativeSelect>
        </Field>
        <Field label={isEdit ? "Valor original (R$)" : "Valor total (R$)"} htmlFor="amount" error={errors.amount}>
          <Input id="amount" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0,00" />
        </Field>
        <Field label={isEdit ? "Vencimento" : "1º vencimento"} htmlFor="first_due_date" error={errors.first_due_date ?? errors.due_date}>
          <Input id="first_due_date" name="first_due_date" type="date" defaultValue={entry?.due_date ?? todayISO()} />
        </Field>
        {!isEdit && (<>
          <Field label="Parcelas" htmlFor="installments" hint={installments > 1 && total > 0 ? `${installments}x de ${formatBRL(total / installments)}` : undefined}>
            <Input id="installments" type="number" min={1} max={120} value={installments} onChange={(e) => setInstallments(Math.max(1, Number(e.target.value) || 1))} />
          </Field>
          <Field label="Intervalo entre parcelas" htmlFor="interval_days">
            <NativeSelect id="interval_days" name="interval_days" defaultValue="0" disabled={installments === 1}>
              <option value="0">Mensal (mesmo dia)</option><option value="7">7 dias</option><option value="14">14 dias</option>
              <option value="15">15 dias</option><option value="28">28 dias</option><option value="30">30 dias</option>
            </NativeSelect>
          </Field>
        </>)}
        <Field label="Data de emissão" htmlFor="issue_date"><Input id="issue_date" name="issue_date" type="date" defaultValue={entry?.issue_date ?? ""} /></Field>
        <Field label="Competência" htmlFor="competence_date" hint={installments > 1 ? "Em parcelas: cada uma no mês do seu vencimento, salvo se escolher competência única." : "Mês a que pertence. Padrão: vencimento."}>
          <Input id="competence_date" name="competence_date" type="date" defaultValue={entry?.competence_date ?? ""} />
        </Field>
        {!isEdit && installments > 1 && (
          <Field label="Competência das parcelas" htmlFor="competence_mode">
            <NativeSelect id="competence_mode" name="competence_mode" defaultValue="parcela">
              <option value="parcela">Cada parcela no seu mês</option><option value="unica">Todas na data de competência</option>
            </NativeSelect>
          </Field>
        )}
        <Field label="Documento / NF" htmlFor="document_number"><Input id="document_number" name="document_number" defaultValue={entry?.document_number ?? ""} /></Field>
        <Field label="Código de barras / linha digitável" htmlFor="barcode"><Input id="barcode" name="barcode" defaultValue={entry?.barcode ?? ""} inputMode="numeric" /></Field>
        <Field label="Multa por atraso (%)" htmlFor="fine_pct" hint="Usada no valor atualizado.">
          <Input id="fine_pct" name="fine_pct" inputMode="decimal" defaultValue={entry ? String(entry.fine_pct).replace(".", ",") : "0"} />
        </Field>
        <Field label="Juros de mora (% ao mês)" htmlFor="interest_month_pct">
          <Input id="interest_month_pct" name="interest_month_pct" inputMode="decimal" defaultValue={entry ? String(entry.interest_month_pct).replace(".", ",") : "0"} />
        </Field>
        <Field label="Conta" htmlFor="account_id">
          <NativeSelect id="account_id" name="account_id" defaultValue={entry?.account_id ?? ""}>
            <option value="">—</option>{options.accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </NativeSelect>
        </Field>
        <Field label="Forma de pagamento" htmlFor="payment_method">
          <NativeSelect id="payment_method" name="payment_method" defaultValue={entry?.payment_method ?? ""}>
            <option value="">—</option>{PAYMENT_METHODS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </NativeSelect>
        </Field>
        <Field label="Centro de custo" htmlFor="cost_center_id">
          <NativeSelect id="cost_center_id" name="cost_center_id" defaultValue={entry?.cost_center_id ?? ""}>
            <option value="">—</option>{options.costCenters.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </NativeSelect>
        </Field>
        {!isEdit && options.units.length > 1 && (
          <Field label="Unidade" htmlFor="unit_id">
            <NativeSelect id="unit_id" name="unit_id" defaultValue={options.currentUnitId ?? ""}>
              <option value="">Empresa (todas)</option>{options.units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
            </NativeSelect>
          </Field>
        )}
      </div>
      <Field label="Observações" htmlFor="notes"><Textarea id="notes" name="notes" rows={2} defaultValue={entry?.notes ?? ""} /></Field>
      {!isEdit && installments === 1 && (
        <div className="flex flex-wrap items-center gap-3 rounded-md border border-border p-3">
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={paid} onChange={(e) => setPaid(e.target.checked)} />
            {kind === "pagar" ? "Já foi paga" : "Já foi recebida"}</label>
          {paid && <Input name="paid_at" type="date" defaultValue={todayISO()} className="w-44" aria-label="Data do pagamento" />}
        </div>
      )}
      <p className="text-[12px] text-muted">Documento e comprovante podem ser anexados depois de salvar, pela ação “Anexos” na lista.</p>
      <div className="flex justify-end gap-2 border-t border-border pt-4">
        <Button type="button" variant="outline" onClick={onDone}>Cancelar</Button>
        <Button type="submit" loading={busy}>{isEdit ? "Salvar alterações" : installments > 1 ? `Criar ${installments} parcelas` : "Salvar"}</Button>
      </div>
    </form>
  );
}
