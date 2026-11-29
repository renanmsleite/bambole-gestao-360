"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/input";
import { renegotiate } from "@/modules/financeiro/actions";
import { formatBRL, parseBRL, todayISO } from "@/lib/format";

export function RenegotiateDialog({ rows, onDone }: { rows: { id: string; description: string; open_amount: number; updated_amount: number; supplier_name: string | null; counterparty: string | null }[]; onDone: () => void }) {
  const router = useRouter();
  const open = rows.reduce((a, r) => a + Number(r.open_amount), 0);
  const updated = rows.reduce((a, r) => a + Number(r.updated_amount), 0);
  const [total, setTotal] = React.useState(updated.toFixed(2).replace(".", ","));
  const [n, setN] = React.useState(3);
  const [busy, setBusy] = React.useState(false);
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const t = parseBRL(total) ?? 0;
  const cost = t - open;
  // Taxa mensal implícita aproximada (parcelas iguais, 1ª em 30 dias)
  const rate = (() => {
    if (t <= open || n < 1) return 0;
    const pmt = t / n; let lo = 0, hi = 1;
    for (let k = 0; k < 100; k++) { const mid = (lo + hi) / 2; const pv = pmt * (1 - Math.pow(1 + mid, -n)) / mid; if (pv > open) lo = mid; else hi = mid; }
    return ((lo + hi) / 2) * 100;
  })();

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    setBusy(true);
    const res = await renegotiate({ entry_ids: rows.map((r) => r.id), creditor: f.creditor!, new_total: total, installments: n, first_due_date: f.first_due_date!, notes: f.notes });
    setBusy(false);
    if (!res.ok) { setErrors(res.fieldErrors ?? {}); toast.error(res.error); return; }
    toast.success(res.message);
    router.refresh();
    onDone();
  }

  return (
    <form onSubmit={submit} className="grid gap-4 p-5" noValidate>
      <ul className="max-h-32 overflow-y-auto rounded-md border border-border text-[13px]">
        {rows.map((r) => <li key={r.id} className="flex justify-between border-b border-border px-3 py-1.5 last:border-0"><span className="truncate">{r.description}</span><span className="tabular">{formatBRL(r.open_amount)}</span></li>)}
      </ul>
      <div className="grid grid-cols-2 gap-3 text-sm">
        <div><p className="text-[12px] text-muted">Saldo original em aberto</p><p className="font-medium tabular">{formatBRL(open)}</p></div>
        <div><p className="text-[12px] text-muted">Atualizado com encargos</p><p className="font-medium tabular">{formatBRL(updated)}</p></div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Credor" htmlFor="creditor" error={errors.creditor}><Input id="creditor" name="creditor" defaultValue={rows[0]?.supplier_name ?? rows[0]?.counterparty ?? ""} /></Field>
        <Field label="Novo valor total (R$)" htmlFor="new_total" error={errors.new_total}><Input id="new_total" inputMode="decimal" value={total} onChange={(e) => setTotal(e.target.value)} /></Field>
        <Field label="Parcelas" htmlFor="n"><Input id="n" type="number" min={1} max={120} value={n} onChange={(e) => setN(Math.max(1, Number(e.target.value) || 1))} /></Field>
        <Field label="1º vencimento" htmlFor="first_due_date" error={errors.first_due_date}><Input id="first_due_date" name="first_due_date" type="date" defaultValue={todayISO()} /></Field>
      </div>
      <Field label="Observações do acordo" htmlFor="notes"><Textarea id="notes" name="notes" rows={2} /></Field>
      <div className="rounded-md bg-surface-2 p-3 text-[13px]">
        {n}x de <strong className="tabular">{formatBRL(t / n)}</strong> · custo da renegociação <strong className={`tabular ${cost > 0 ? "text-danger" : ""}`}>{formatBRL(Math.max(cost, 0))}</strong>
        {rate > 0 && <> · taxa implícita ≈ <strong>{rate.toFixed(2).replace(".", ",")}% a.m.</strong></>}
        <p className="mt-1 text-[12px] text-muted">Os títulos originais ficam como “Renegociada”. O custo extra entra no DRE como despesa financeira; o valor original não é contado duas vezes.</p>
      </div>
      <div className="flex justify-end border-t border-border pt-4"><Button type="submit" loading={busy}>Registrar renegociação</Button></div>
    </form>
  );
}
