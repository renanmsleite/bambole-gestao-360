"use client";
import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Ban, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field, Input, NativeSelect, Textarea } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { cancelSale, registerReturn } from "@/modules/comercial/actions";
import { PAYMENT_METHODS } from "@/lib/schemas";
import { formatBRL, parseBRL, todayISO } from "@/lib/format";

export interface ReturnableItem { id: string; description: string; size: string | null; quantity: number; returned_qty: number; unit_price: number; has_product: boolean }

export function ReturnButton({ saleId, items, factor, stockApplied, saleDate }: { saleId: string; items: ReturnableItem[]; factor: number; stockApplied: boolean; saleDate: string }) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [kind, setKind] = React.useState<"devolucao" | "troca">("troca");
  const [qty, setQty] = React.useState<Record<string, string>>({});
  const [restock, setRestock] = React.useState<Record<string, boolean>>({});
  const [refund, setRefund] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const avail = items.filter((i) => i.quantity - i.returned_qty > 0);
  const value = avail.reduce((a, i) => a + Math.round((Number(qty[i.id]) || 0) * i.unit_price * factor * 100) / 100, 0);
  const refundValue = kind === "devolucao" ? (refund === "" ? value : parseBRL(refund) ?? 0) : (parseBRL(refund) ?? 0);
  if (avail.length === 0) return null;
  return (
    <>
      <Button variant="outline" size="sm" onClick={() => { setQty({}); setRestock({}); setRefund(""); setErrors({}); setOpen(true); }}><RotateCcw />Devolução ou troca</Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent title="Devolução ou troca" className="max-w-2xl">
          <form className="grid gap-4 p-5" onSubmit={async (e) => {
            e.preventDefault(); const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
            const sel = avail.filter((i) => (Number(qty[i.id]) || 0) > 0).map((i) => ({ sale_item_id: i.id, quantity: Number(qty[i.id]), restock: restock[i.id] ?? true }));
            setBusy(true);
            const r = await registerReturn({ sale_id: saleId, kind, return_date: f.return_date!, reason: f.reason!, notes: f.notes, refund_amount: refundValue, refund_method: f.refund_method ?? "", items: sel });
            setBusy(false);
            if (!r.ok) { setErrors(r.fieldErrors ?? {}); toast.error(r.error); return; }
            toast.success(r.message); setOpen(false); router.refresh();
            if (kind === "troca" && value - refundValue > 0 && r.data) router.push(`/comercial/vendas/nova?vale=${r.data.id}`);
          }}>
            <div className="flex gap-1 text-[13px]" role="radiogroup" aria-label="Tipo">
              {([["troca", "Troca (vira vale para nova compra)"], ["devolucao", "Devolução com reembolso"]] as const).map(([k, l]) => (
                <button key={k} type="button" role="radio" aria-checked={kind === k} onClick={() => { setKind(k); setRefund(""); }}
                  className={`rounded-md border px-3 py-1.5 ${kind === k ? "border-primary bg-primary/10 font-medium" : "border-border text-muted"}`}>{l}</button>
              ))}
            </div>
            <div className="overflow-x-auto rounded-lg border border-border">
              <table className="w-full text-sm">
                <thead className="bg-surface-2/60 text-left text-[12px] text-muted"><tr><th className="px-3 py-2 font-medium">Item</th><th className="px-3 py-2 text-right font-medium">Disponível</th><th className="px-3 py-2 font-medium">Devolver</th><th className="px-3 py-2 font-medium">Volta ao estoque</th></tr></thead>
                <tbody className="divide-y divide-border">
                  {avail.map((i) => (
                    <tr key={i.id}><td className="px-3 py-2">{i.description}{i.size ? ` · ${i.size}` : ""}<span className="block text-[11px] text-subtle">{formatBRL(i.unit_price * factor)} por peça, com desconto</span></td>
                      <td className="px-3 py-2 text-right tabular">{i.quantity - i.returned_qty}</td>
                      <td className="px-3 py-2"><Input className="h-8 w-20" inputMode="numeric" value={qty[i.id] ?? ""} placeholder="0" aria-label={`Quantidade devolvida de ${i.description}`}
                        onChange={(e) => setQty({ ...qty, [i.id]: e.target.value.replace(/\D/g, "") })} /></td>
                      <td className="px-3 py-2">{stockApplied && i.has_product ? <Switch checked={restock[i.id] ?? true} onCheckedChange={(v) => setRestock({ ...restock, [i.id]: v })} aria-label="Volta ao estoque" /> : <span className="text-[12px] text-subtle">sem controle de estoque</span>}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
            {errors.items && <p className="text-[13px] text-danger">{errors.items}</p>}
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label="Data" htmlFor="r-date" error={errors.return_date}><Input id="r-date" name="return_date" type="date" defaultValue={todayISO()} min={saleDate} max={todayISO()} /></Field>
              <Field label={kind === "troca" ? "Diferença devolvida em dinheiro (R$)" : "Valor reembolsado (R$)"} htmlFor="r-refund" hint={kind === "troca" ? "Normalmente zero: o valor fica como vale." : "Por padrão, o valor das peças."}>
                <Input id="r-refund" inputMode="decimal" value={refund} placeholder={kind === "devolucao" ? String(value.toFixed(2)).replace(".", ",") : "0,00"} onChange={(e) => setRefund(e.target.value)} />
              </Field>
              {refundValue > 0 && (
                <Field label="Forma do reembolso" htmlFor="r-method"><NativeSelect id="r-method" name="refund_method" defaultValue="pix">{PAYMENT_METHODS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</NativeSelect></Field>
              )}
            </div>
            <Field label="Motivo" htmlFor="r-reason" error={errors.reason}><Input id="r-reason" name="reason" placeholder="Tamanho não serviu, defeito, presente repetido…" /></Field>
            <Field label="Observações" htmlFor="r-notes"><Textarea id="r-notes" name="notes" rows={2} /></Field>
            <div className="flex flex-col gap-2 border-t border-border pt-3 text-sm sm:flex-row sm:items-center sm:justify-between">
              <p>Valor das peças <strong className="tabular">{formatBRL(value)}</strong>
                {refundValue > 0 && <> · reembolso <strong className="tabular">{formatBRL(refundValue)}</strong></>}
                {value - refundValue > 0 && <> · vale <strong className="tabular">{formatBRL(value - refundValue)}</strong></>}</p>
              <Button type="submit" loading={busy} disabled={value <= 0}>Registrar {kind === "troca" ? "troca" : "devolução"}</Button>
            </div>
            <p className="text-[12px] text-muted">O valor sai do faturamento na data informada. Reembolso gera uma saída paga no financeiro; vale-troca fica disponível para a próxima venda.</p>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function CancelSaleButton({ saleId, paid }: { saleId: string; paid: number }) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [refund, setRefund] = React.useState(true);
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState<string | undefined>();
  return (
    <>
      <Button variant="outline" size="sm" onClick={() => setOpen(true)}><Ban />Cancelar venda</Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent title="Cancelar venda">
          <form className="grid gap-4 p-5" onSubmit={async (e) => {
            e.preventDefault(); const reason = String(new FormData(e.currentTarget).get("reason") ?? "");
            setBusy(true); const r = await cancelSale(saleId, reason, refund); setBusy(false);
            if (!r.ok) { setErr(r.fieldErrors?.reason); toast.error(r.error); return; }
            toast.success(r.message); setOpen(false); router.refresh();
          }}>
            <p className="text-sm text-muted">A venda sai do faturamento, os recebíveis pendentes são cancelados e as peças com produto voltam ao estoque. Não dá para desfazer.</p>
            <Field label="Motivo" htmlFor="c-reason" error={err}><Input id="c-reason" name="reason" placeholder="Venda lançada em duplicidade, cliente desistiu…" autoFocus /></Field>
            {paid > 0 && (
              <label className="flex items-start gap-3 rounded-lg border border-border p-3 text-sm">
                <Switch checked={refund} onCheckedChange={setRefund} aria-label="Registrar estorno" />
                <span>Registrar estorno de <strong>{formatBRL(paid)}</strong> já recebido<span className="block text-[12px] text-muted">Desligue só se o dinheiro não voltou para o cliente.</span></span>
              </label>
            )}
            <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={() => setOpen(false)}>Voltar</Button><Button type="submit" variant="danger" loading={busy}>Cancelar venda</Button></div>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function UseCreditLink({ returnId, balance }: { returnId: string; balance: number }) {
  return balance > 0 ? <Button asChild size="sm" variant="outline"><Link href={`/comercial/vendas/nova?vale=${returnId}`}>Usar vale de {formatBRL(balance)}</Link></Button> : null;
}
