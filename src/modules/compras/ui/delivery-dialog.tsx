"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { PackageCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field, Input, Textarea } from "@/components/ui/input";
import { registerDelivery } from "@/modules/compras/actions";
import { formatBRL, todayISO } from "@/lib/format";

export interface ReceivableItem { id: string; description: string; size: string | null; color: string | null; quantity: number; received_qty: number; net_unit_cost: number; linked: boolean }

export function DeliveryButton({ poId, code, items, size = "sm" }: { poId: string; code: string; items: ReceivableItem[]; size?: "sm" | "default" }) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const pending = items.filter((i) => i.quantity > i.received_qty);
  const [qty, setQty] = React.useState<Record<string, string>>({});
  const [dmg, setDmg] = React.useState<Record<string, string>>({});
  const [busy, setBusy] = React.useState(false);
  const value = pending.reduce((a, i) => a + (Number(qty[i.id] ?? 0) || 0) * i.net_unit_cost, 0);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    setBusy(true);
    const r = await registerDelivery({ po_id: poId, delivery_date: f.delivery_date!, invoice_number: f.invoice_number, invoice_amount: f.invoice_amount, notes: f.notes,
      items: pending.map((i) => ({ po_item_id: i.id, quantity: Number(qty[i.id] ?? 0) || 0, damaged: Number(dmg[i.id] ?? 0) || 0 })) });
    setBusy(false);
    if (!r.ok) return toast.error(r.error);
    toast.success(r.message);
    setOpen(false);
    router.refresh();
  }

  return (
    <>
      <Button size={size} variant="outline" onClick={() => { setQty(Object.fromEntries(pending.map((i) => [i.id, String(i.quantity - i.received_qty)]))); setOpen(true); }} disabled={!pending.length}><PackageCheck />Receber</Button>
      <Dialog open={open} onOpenChange={setOpen}>
        {open && (
          <DialogContent title={`Receber pedido ${code}`} description="Confira peça por peça. Itens vinculados a produto entram no estoque da unidade do pedido." className="max-w-3xl">
            <form onSubmit={submit} className="grid gap-4 p-5" noValidate>
              <div className="grid gap-4 sm:grid-cols-3">
                <Field label="Data da entrega" htmlFor="d-date"><Input id="d-date" name="delivery_date" type="date" defaultValue={todayISO()} max={todayISO()} /></Field>
                <Field label="Nota fiscal" htmlFor="d-nf"><Input id="d-nf" name="invoice_number" /></Field>
                <Field label="Valor da NF (R$)" htmlFor="d-val" hint="Para conferência."><Input id="d-val" name="invoice_amount" inputMode="decimal" /></Field>
              </div>
              <div className="max-h-[45vh] overflow-auto rounded-md border border-border">
                <table className="w-full text-[13px]">
                  <thead className="sticky top-0 bg-surface-2 text-left text-[11px] text-muted"><tr><th className="px-2 py-1.5">Item</th><th className="px-2 py-1.5">Tam.</th><th className="px-2 py-1.5 text-right">Pendente</th><th className="px-2 py-1.5">Recebido</th><th className="px-2 py-1.5">Avariado</th></tr></thead>
                  <tbody className="divide-y divide-border">
                    {pending.map((i) => (
                      <tr key={i.id}>
                        <td className="px-2 py-1.5">{i.description}{i.color ? ` · ${i.color}` : ""}{!i.linked && <span className="block text-[11px] text-subtle">sem produto vinculado: não entra no estoque</span>}</td>
                        <td className="px-2 py-1.5">{i.size ?? "—"}</td>
                        <td className="px-2 py-1.5 text-right tabular">{i.quantity - i.received_qty}</td>
                        <td className="px-2 py-1"><Input className="h-8 w-20" inputMode="numeric" value={qty[i.id] ?? ""} onChange={(e) => setQty({ ...qty, [i.id]: e.target.value })} aria-label={`Recebido de ${i.description} ${i.size ?? ""}`} /></td>
                        <td className="px-2 py-1"><Input className="h-8 w-20" inputMode="numeric" value={dmg[i.id] ?? ""} onChange={(e) => setDmg({ ...dmg, [i.id]: e.target.value })} aria-label={`Avariado de ${i.description} ${i.size ?? ""}`} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Field label="Observações" htmlFor="d-notes"><Textarea id="d-notes" name="notes" rows={2} placeholder="Divergências, trocas combinadas…" /></Field>
              <div className="flex items-center justify-between border-t border-border pt-4">
                <p className="text-sm text-muted">Valor recebido: <strong className="text-foreground tabular">{formatBRL(value)}</strong></p>
                <Button type="submit" loading={busy} disabled={value <= 0}>Registrar entrega</Button>
              </div>
              <p className="text-[11px] text-subtle">Se os prazos contam da entrega, os vencimentos ainda não pagos são recalculados pela data real na primeira entrega.</p>
            </form>
          </DialogContent>
        )}
      </Dialog>
    </>
  );
}
