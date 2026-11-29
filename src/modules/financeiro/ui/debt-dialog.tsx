"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field, Input, NativeSelect, Textarea } from "@/components/ui/input";
import { createDebt } from "@/modules/financeiro/actions";
import { loanSchedule } from "@/lib/finance/simulators";
import { formatBRL, parseBRL, todayISO } from "@/lib/format";
import { useFinanceOptions } from "./entry-editor";

const KINDS = [["emprestimo", "Empréstimo"], ["financiamento", "Financiamento"], ["cartao", "Cartão de crédito / rotativo"], ["fornecedor", "Dívida com fornecedor"], ["tributos", "Parcelamento de tributos"], ["outro", "Outro"]] as const;

export function NewDebtButton() {
  const [open, setOpen] = React.useState(false);
  return (
    <>
      <Button size="sm" onClick={() => setOpen(true)}><Plus />Nova dívida</Button>
      <Dialog open={open} onOpenChange={setOpen}>
        {open && <DialogContent title="Cadastrar dívida" description="O cronograma de parcelas é gerado em Contas a pagar, separando principal e juros." className="max-w-2xl"><DebtForm onDone={() => setOpen(false)} /></DialogContent>}
      </Dialog>
    </>
  );
}

function DebtForm({ onDone }: { onDone: () => void }) {
  const router = useRouter();
  const { options } = useFinanceOptions(true);
  const [principal, setPrincipal] = React.useState("");
  const [rate, setRate] = React.useState("0");
  const [n, setN] = React.useState(12);
  const [system, setSystem] = React.useState<"price" | "sac" | "sem_juros">("price");
  const [inflow, setInflow] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const p = parseBRL(principal) ?? 0, r = parseBRL(rate) ?? 0;
  const schedule = p > 0 && n > 0 ? loanSchedule(p, system === "sem_juros" ? 0 : r, n, system === "sac" ? "sac" : "price") : [];
  const interest = schedule.reduce((a, x) => a + x.interest, 0);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    setBusy(true);
    const res = await createDebt({ ...f, principal, monthly_rate: rate, installments: n, system, register_inflow: inflow, critical: f.critical === "on" } as never);
    setBusy(false);
    if (!res.ok) { setErrors(res.fieldErrors ?? {}); toast.error(res.error); return; }
    toast.success(res.message);
    router.refresh();
    onDone();
  }

  return (
    <form onSubmit={submit} className="grid gap-4 p-5" noValidate>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Tipo" htmlFor="kind"><NativeSelect id="kind" name="kind" defaultValue="emprestimo">{KINDS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</NativeSelect></Field>
        <Field label="Credor" htmlFor="creditor" error={errors.creditor}><Input id="creditor" name="creditor" placeholder="Banco, fornecedor, Receita…" /></Field>
        <Field label="Descrição" htmlFor="description"><Input id="description" name="description" placeholder="Capital de giro, reforma…" /></Field>
        <Field label="Fornecedor (opcional)" htmlFor="supplier_id">
          <NativeSelect id="supplier_id" name="supplier_id" defaultValue=""><option value="">—</option>{options?.suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</NativeSelect>
        </Field>
        <Field label="Valor contratado / saldo a parcelar (R$)" htmlFor="principal" error={errors.principal}><Input id="principal" inputMode="decimal" value={principal} onChange={(e) => setPrincipal(e.target.value)} /></Field>
        <Field label="Sistema" htmlFor="system">
          <NativeSelect id="system" value={system} onChange={(e) => setSystem(e.target.value as never)}>
            <option value="price">Price (parcelas iguais)</option><option value="sac">SAC (amortização constante)</option><option value="sem_juros">Sem juros</option>
          </NativeSelect>
        </Field>
        <Field label="Juros (% ao mês)" htmlFor="monthly_rate"><Input id="monthly_rate" inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value)} disabled={system === "sem_juros"} /></Field>
        <Field label="Parcelas" htmlFor="installments"><Input id="installments" type="number" min={1} max={240} value={n} onChange={(e) => setN(Math.max(1, Number(e.target.value) || 1))} /></Field>
        <Field label="Data de contratação" htmlFor="start_date"><Input id="start_date" name="start_date" type="date" defaultValue={todayISO()} /></Field>
        <Field label="1º vencimento" htmlFor="first_due_date" error={errors.first_due_date}><Input id="first_due_date" name="first_due_date" type="date" /></Field>
      </div>
      <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="critical" className="mt-1" />
        <span>Obrigação crítica (risco operacional alto se atrasar: garantia, protesto, corte de fornecimento)</span></label>
      <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={inflow} onChange={(e) => setInflow(e.target.checked)} className="mt-1" />
        <span>Registrar a entrada do dinheiro no caixa (empréstimo novo). Não entra como receita no DRE.</span></label>
      {inflow && (
        <Field label="Conta que recebeu" htmlFor="account_id">
          <NativeSelect id="account_id" name="account_id" defaultValue="">{options?.accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</NativeSelect>
        </Field>
      )}
      <Field label="Observações" htmlFor="notes"><Textarea id="notes" name="notes" rows={2} /></Field>
      {schedule.length > 0 && (
        <div className="rounded-md bg-surface-2 p-3 text-[13px]">
          1ª parcela <strong className="tabular">{formatBRL(schedule[0]!.payment)}</strong>
          {system === "sac" && <> · última <strong className="tabular">{formatBRL(schedule[schedule.length - 1]!.payment)}</strong></>}
          {" "}· juros totais <strong className="tabular text-danger">{formatBRL(interest)}</strong> · total a pagar <strong className="tabular">{formatBRL(p + interest)}</strong>
        </div>
      )}
      <div className="flex justify-end border-t border-border pt-4"><Button type="submit" loading={busy}>Cadastrar e gerar parcelas</Button></div>
    </form>
  );
}
