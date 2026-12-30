"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field, Input } from "@/components/ui/input";
import { ConfirmAction } from "@/components/ui/confirm";
import { formatBRL, formatDate, parseBRL, todayISO } from "@/lib/format";
import { deleteDay, saveDay } from "../actions";
import type { DaySale } from "../queries";

const txt = (n?: number) => (n ? n.toFixed(2).replace(".", ",") : "");

export function DayForm({ sale, day, canDelete, onDone }: { sale?: DaySale; day?: string; canDelete?: boolean; onDone: () => void }) {
  const router = useRouter();
  const [f, setF] = React.useState({ day: sale?.day ?? day ?? todayISO(), card_gross: txt(sale?.card_gross), card_net: txt(sale?.card_net), cash: txt(sale?.cash), notes: sale?.notes ?? "" });
  const [worked, setWorked] = React.useState(sale?.worked ?? true);
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [busy, setBusy] = React.useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF((x) => ({ ...x, [k]: e.target.value }));
  const n = (v: string) => parseBRL(v) ?? 0;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const r = await saveDay({ ...f, worked });
    setBusy(false);
    if (!r.ok) { setErrors(r.fieldErrors ?? {}); toast.error(r.error); return; }
    toast.success(r.message); router.refresh(); onDone();
  }
  return (
    <form onSubmit={submit} className="grid gap-4 p-5" noValidate>
      <Field label="Dia" htmlFor="ds-day" error={errors.day}><Input id="ds-day" type="date" value={f.day} onChange={set("day")} disabled={Boolean(sale)} /></Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Maquininhas, bruto (R$)" htmlFor="ds-gross" error={errors.card_gross} hint="Crédito + débito + Pix."><Input id="ds-gross" inputMode="decimal" value={f.card_gross} onChange={set("card_gross")} placeholder="0,00" autoFocus /></Field>
        <Field label="Maquininhas, líquido (R$)" htmlFor="ds-net" error={errors.card_net} hint="O que entra depois das taxas."><Input id="ds-net" inputMode="decimal" value={f.card_net} onChange={set("card_net")} placeholder="0,00" /></Field>
        <Field label="Dinheiro (R$)" htmlFor="ds-cash" error={errors.cash}><Input id="ds-cash" inputMode="decimal" value={f.cash} onChange={set("cash")} placeholder="0,00" /></Field>
        <div className="rounded-md bg-surface-2 px-3 py-2 text-[13px]">
          <p className="flex justify-between gap-2"><span className="text-muted">Total bruto</span><b className="tabular">{formatBRL(n(f.card_gross) + n(f.cash))}</b></p>
          <p className="mt-1 flex justify-between gap-2"><span className="text-muted">Total líquido</span><b className="tabular">{formatBRL(n(f.card_net) + n(f.cash))}</b></p>
        </div>
      </div>
      <Field label="Observação (opcional)" htmlFor="ds-notes"><Input id="ds-notes" value={f.notes} onChange={set("notes")} maxLength={500} /></Field>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={worked} onChange={(e) => setWorked(e.target.checked)} />A loja abriu neste dia (conta nos dias trabalhados)</label>
      <div className="flex items-center justify-between gap-2 border-t border-border pt-4">
        {sale && canDelete && sale.ids.length === 1 ? (
          <ConfirmAction danger title="Excluir o lançamento deste dia?" description={`As vendas de ${formatDate(sale.day)} saem do balanço.`} confirmLabel="Excluir"
            onConfirm={async () => { const r = await deleteDay(sale.ids[0]!); if (r.ok) { toast.success(r.message); router.refresh(); onDone(); } else toast.error(r.error); }}
            trigger={<Button type="button" variant="ghost" size="sm"><Trash2 />Excluir</Button>} />
        ) : <span />}
        <Button type="submit" loading={busy}>Salvar</Button>
      </div>
    </form>
  );
}

export function DayButton({ sale, day, canDelete, label, variant = "ghost" }: { sale?: DaySale; day?: string; canDelete?: boolean; label: string; variant?: "ghost" | "default" | "outline" }) {
  const [open, setOpen] = React.useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <Button size="sm" variant={variant} onClick={() => setOpen(true)} aria-label={day || sale ? `${label} ${formatDate(sale?.day ?? day)}` : label}>{variant !== "ghost" && <Plus />}{label}</Button>
      {open && <DialogContent title={sale ? `Vendas de ${formatDate(sale.day)}` : "Lançar vendas do dia"}><DayForm sale={sale} day={day} canDelete={canDelete} onDone={() => setOpen(false)} /></DialogContent>}
    </Dialog>
  );
}
