"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field, Input } from "@/components/ui/input";
import { ConfirmAction } from "@/components/ui/confirm";
import { formatDate, todayISO } from "@/lib/format";
import type { ActionResult } from "@/lib/actions";
import { deleteNotebookDay, saveNotebookDay } from "./actions";
import type { NotebookDay } from "./queries";

function Form({ notebook, item, day, canDelete, onDone }: { notebook: string; item?: NotebookDay; day?: string; canDelete?: boolean; onDone: () => void }) {
  const router = useRouter();
  const [f, setF] = React.useState({ day: item?.day ?? day ?? todayISO(), amount: item ? item.amount.toFixed(2).replace(".", ",") : "", notes: item?.notes ?? "" });
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [busy, setBusy] = React.useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF((x) => ({ ...x, [k]: e.target.value }));
  const done = (r: ActionResult) => {
    if (!r.ok) { setErrors(r.fieldErrors ?? {}); toast.error(r.error); return; }
    toast.success(r.message); router.refresh(); onDone();
  };
  return (
    <form noValidate className="grid gap-4 p-5" onSubmit={async (e) => { e.preventDefault(); setBusy(true); const r = await saveNotebookDay({ ...f, notebook }); setBusy(false); done(r); }}>
      <Field label="Dia" htmlFor="nb-day" error={errors.day}><Input id="nb-day" type="date" value={f.day} onChange={set("day")} disabled={Boolean(item)} /></Field>
      <Field label="Vendido no dia (R$)" htmlFor="nb-amount" error={errors.amount}><Input id="nb-amount" inputMode="decimal" value={f.amount} onChange={set("amount")} placeholder="0,00" autoFocus /></Field>
      <Field label="Observação (opcional)" htmlFor="nb-notes"><Input id="nb-notes" value={f.notes} onChange={set("notes")} maxLength={500} /></Field>
      <div className="flex items-center justify-between gap-2 border-t border-border pt-4">
        {item && canDelete ? (
          <ConfirmAction danger title="Excluir este dia?" description={`O valor de ${formatDate(item.day)} sai deste controle.`} confirmLabel="Excluir" onConfirm={async () => done(await deleteNotebookDay(item.id))}
            trigger={<Button type="button" variant="ghost" size="sm"><Trash2 />Excluir</Button>} />
        ) : <span />}
        <Button type="submit" loading={busy}>Salvar</Button>
      </div>
    </form>
  );
}

export function NotebookDayButton({ label, variant = "ghost", ...p }: { notebook: string; item?: NotebookDay; day?: string; canDelete?: boolean; label: string; variant?: "ghost" | "default" }) {
  const [open, setOpen] = React.useState(false), d = p.item?.day ?? p.day;
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <Button size="sm" variant={variant} onClick={() => setOpen(true)} aria-label={d ? `${label} ${formatDate(d)}` : label}>{variant !== "ghost" && <Plus />}{label}</Button>
      {open && <DialogContent title={p.item ? `Vendas de ${formatDate(p.item.day)}` : "Lançar o dia"}><Form {...p} onDone={() => setOpen(false)} /></DialogContent>}
    </Dialog>
  );
}
