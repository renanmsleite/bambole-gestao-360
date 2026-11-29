"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ArrowLeftRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field, Input, NativeSelect } from "@/components/ui/input";
import { transfer } from "@/modules/financeiro/actions";
import { todayISO } from "@/lib/format";

export function TransferButton({ accounts }: { accounts: { id: string; name: string }[] }) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  return (
    <>
      <Button size="sm" variant="outline" onClick={() => setOpen(true)} disabled={accounts.length < 2}><ArrowLeftRight />Transferir entre contas</Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent title="Transferência entre contas" description="Não altera o saldo total, só a distribuição entre contas.">
          <form className="grid gap-4 p-5" onSubmit={async (e) => {
            e.preventDefault(); const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
            setBusy(true); const r = await transfer({ from: f.from!, to: f.to!, amount: f.amount!, date: f.date!, notes: f.notes });
            setBusy(false);
            if (r.ok) { toast.success(r.message); setOpen(false); router.refresh(); } else { setErrors(r.fieldErrors ?? {}); toast.error(r.error); }
          }}>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="De" htmlFor="t-from" error={errors.from}><NativeSelect id="t-from" name="from">{accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</NativeSelect></Field>
              <Field label="Para" htmlFor="t-to" error={errors.to}><NativeSelect id="t-to" name="to" defaultValue={accounts[1]?.id}>{accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</NativeSelect></Field>
              <Field label="Valor (R$)" htmlFor="t-amount" error={errors.amount}><Input id="t-amount" name="amount" inputMode="decimal" /></Field>
              <Field label="Data" htmlFor="t-date"><Input id="t-date" name="date" type="date" defaultValue={todayISO()} /></Field>
            </div>
            <Field label="Observação" htmlFor="t-notes"><Input id="t-notes" name="notes" placeholder="Depósito do caixa, sangria…" /></Field>
            <div className="flex justify-end"><Button type="submit" loading={busy}>Transferir</Button></div>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
