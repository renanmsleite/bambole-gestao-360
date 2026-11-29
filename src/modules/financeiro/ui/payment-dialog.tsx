"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Field, Input, NativeSelect } from "@/components/ui/input";
import { ConfirmAction } from "@/components/ui/confirm";
import { deletePayment, listPayments, registerPayment } from "@/modules/financeiro/actions";
import { PAYMENT_METHODS } from "@/lib/schemas";
import { formatBRL, formatDate, parseBRL, todayISO } from "@/lib/format";
import { useFinanceOptions } from "./entry-editor";

export interface PayableRow {
  id: string; kind: "pagar" | "receber"; description: string; amount: number; paid_amount: number; open_amount: number;
  updated_amount: number; est_fine: number; est_interest: number; due_date: string; account_id: string | null;
  payment_method: string | null; status: string; acquirer_id?: string | null;
}
type Payment = Awaited<ReturnType<typeof listPayments>>[number];

export function PaymentDialog({ row, canPay, canReverse, onDone }: { row: PayableRow; canPay: boolean; canReverse: boolean; onDone: () => void }) {
  const router = useRouter();
  const { options } = useFinanceOptions(true);
  const [history, setHistory] = React.useState<Payment[] | null>(null);
  const [amount, setAmount] = React.useState(row.open_amount.toFixed(2).replace(".", ","));
  const [fine, setFine] = React.useState(row.est_fine ? row.est_fine.toFixed(2).replace(".", ",") : "");
  const [interest, setInterest] = React.useState(row.est_interest ? row.est_interest.toFixed(2).replace(".", ",") : "");
  const [discount, setDiscount] = React.useState("");
  const [divergence, setDivergence] = React.useState(false);
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [busy, setBusy] = React.useState(false);
  const open = ["pendente", "parcial"].includes(row.status);
  const isCard = row.kind === "receber" && (row.payment_method === "cartao_credito" || row.payment_method === "cartao_debito");
  const verb = row.kind === "pagar" ? "Pagar" : "Receber";

  const load = React.useCallback(() => { listPayments(row.id).then(setHistory, () => setHistory([])); }, [row.id]);
  React.useEffect(load, [load]);

  const value = parseBRL(amount) ?? 0;
  const effective = value + (parseBRL(interest) ?? 0) + (parseBRL(fine) ?? 0) - (parseBRL(discount) ?? 0);
  const partial = value > 0 && value < row.open_amount - 0.005;

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    setBusy(true);
    const res = await registerPayment({ entry_id: row.id, paid_at: f.paid_at!, amount, interest, fine, discount: divergence ? "" : discount,
      account_id: f.account_id, payment_method: f.payment_method as never, notes: f.notes, close_divergence: divergence });
    setBusy(false);
    if (!res.ok) { setErrors(res.fieldErrors ?? {}); toast.error(res.error); return; }
    toast.success(res.message);
    router.refresh();
    onDone();
  }

  return (
    <div className="grid gap-5 p-5">
      <div className="grid grid-cols-2 gap-3 rounded-lg bg-surface-2 p-3 text-sm sm:grid-cols-4">
        <div><p className="text-[12px] text-muted">Valor original</p><p className="font-medium tabular">{formatBRL(row.amount)}</p></div>
        <div><p className="text-[12px] text-muted">Já {row.kind === "pagar" ? "pago" : "recebido"}</p><p className="font-medium tabular">{formatBRL(row.paid_amount)}</p></div>
        <div><p className="text-[12px] text-muted">Em aberto</p><p className="font-medium tabular">{formatBRL(row.open_amount)}</p></div>
        <div><p className="text-[12px] text-muted">Valor atualizado</p><p className={`font-medium tabular ${row.updated_amount > row.open_amount ? "text-danger" : ""}`}>{formatBRL(row.updated_amount)}</p></div>
      </div>

      {open && canPay && (
        <form onSubmit={submit} className="grid gap-4" noValidate>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Data" htmlFor="paid_at"><Input id="paid_at" name="paid_at" type="date" defaultValue={todayISO()} max={todayISO()} /></Field>
            <Field label={isCard && divergence ? "Valor efetivamente recebido" : "Valor abatido do título"} htmlFor="amount" error={errors.amount}
              hint={partial && !divergence ? "Pagamento parcial: o saldo continua em aberto." : undefined}>
              <Input id="amount" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
            </Field>
            <Field label="Conta" htmlFor="account_id">
              <NativeSelect id="account_id" name="account_id" defaultValue={row.account_id ?? ""}>
                <option value="">—</option>{options?.accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
              </NativeSelect>
            </Field>
            {!divergence && (<>
              <Field label="Juros (R$)" htmlFor="interest" hint={row.est_interest ? "Estimado pelo atraso" : undefined}><Input id="interest" inputMode="decimal" value={interest} onChange={(e) => setInterest(e.target.value)} placeholder="0,00" /></Field>
              <Field label="Multa (R$)" htmlFor="fine"><Input id="fine" inputMode="decimal" value={fine} onChange={(e) => setFine(e.target.value)} placeholder="0,00" /></Field>
              <Field label="Desconto (R$)" htmlFor="discount"><Input id="discount" inputMode="decimal" value={discount} onChange={(e) => setDiscount(e.target.value)} placeholder="0,00" /></Field>
            </>)}
            <Field label="Forma" htmlFor="payment_method">
              <NativeSelect id="payment_method" name="payment_method" defaultValue={row.payment_method ?? ""}>
                <option value="">—</option>{PAYMENT_METHODS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </NativeSelect>
            </Field>
            <Field label="Observação" htmlFor="notes" className="sm:col-span-2"><Input id="notes" name="notes" /></Field>
          </div>
          {row.kind === "receber" && (
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" className="mt-1" checked={divergence} onChange={(e) => setDivergence(e.target.checked)} />
              <span>Recebido a menor: fechar o título e registrar a diferença como divergência {isCard ? "da operadora" : ""}</span>
            </label>
          )}
          <div className="flex items-center justify-between border-t border-border pt-4">
            <p className="text-sm text-muted">
              {divergence ? <>Divergência: <span className="font-medium text-danger tabular">{formatBRL(Math.max(row.open_amount - value, 0))}</span></>
                : <>Valor efetivo: <span className="font-semibold text-foreground tabular">{formatBRL(effective)}</span></>}
            </p>
            <Button type="submit" loading={busy}>{partial && !divergence ? `${verb} parcialmente` : `${verb} ${divergence ? "com divergência" : "integralmente"}`}</Button>
          </div>
        </form>
      )}

      <div>
        <p className="mb-2 text-[13px] font-medium">Histórico de {row.kind === "pagar" ? "pagamentos" : "recebimentos"}</p>
        {history === null ? <p className="text-[13px] text-muted">Carregando…</p> : history.length === 0 ? <p className="text-[13px] text-muted">Nenhum registro.</p> : (
          <ul className="divide-y divide-border rounded-md border border-border">
            {history.map((p) => (
              <li key={p.id} className="flex items-center gap-3 px-3 py-2 text-sm">
                <span className="tabular">{formatDate(p.paid_at)}</span>
                <span className="flex-1 text-[12px] text-muted">
                  abatido {formatBRL(p.amount)}{Number(p.interest) ? ` · juros ${formatBRL(p.interest)}` : ""}{Number(p.fine) ? ` · multa ${formatBRL(p.fine)}` : ""}
                  {Number(p.discount) ? ` · ${p.is_divergence ? "divergência" : "desconto"} ${formatBRL(p.discount)}` : ""}{p.account ? ` · ${p.account}` : ""}
                </span>
                {p.is_divergence && <Badge variant="danger">Divergência</Badge>}
                <span className="font-medium tabular">{formatBRL(p.total_paid)}</span>
                {canReverse && (
                  <ConfirmAction danger title="Estornar este pagamento?" confirmLabel="Estornar"
                    description="O valor volta a ficar em aberto no título. O estorno fica registrado na auditoria."
                    onConfirm={async () => { const r = await deletePayment(p.id); if (r.ok) { toast.success(r.message); load(); router.refresh(); } else toast.error(r.error); }}
                    trigger={<Button variant="ghost" size="icon" className="size-7" aria-label="Estornar"><Undo2 /></Button>} />
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
