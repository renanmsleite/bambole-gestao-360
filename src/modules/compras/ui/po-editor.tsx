"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Grid3x3, Plus, Trash2, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input, NativeSelect, Textarea } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { savePurchaseOrder, type PurchasingOptions } from "@/modules/compras/actions";
import { PAYMENT_METHODS } from "@/lib/schemas";
import { formatBRL, formatDate, parseBRL, todayISO } from "@/lib/format";

export interface PoItemRow { key: number; brand_id: string; sku: string; description: string; color: string; size: string; quantity: string; unit_cost: string; discount_pct: string; retail_price: string }
export interface PoDraft {
  id?: string; supplier_id: string; rep_id: string; collection_id: string; unit_id: string; order_date: string; expected_delivery_date: string;
  discount_amount: string; freight: string; payment_days: string; payment_base: "pedido" | "entrega"; payment_method: string; notes: string; items: PoItemRow[];
}
let seq = 1000;
const blankItem = (over: Partial<PoItemRow> = {}): PoItemRow => ({ key: ++seq, brand_id: "", sku: "", description: "", color: "", size: "", quantity: "1", unit_cost: "", discount_pct: "0", retail_price: "", ...over });
export const blankDraft = (o: PurchasingOptions, supplierId?: string): PoDraft => {
  const sup = o.suppliers.find((x) => x.id === supplierId);
  return { supplier_id: supplierId ?? "", rep_id: "", collection_id: "", unit_id: o.currentUnitId ?? "", order_date: todayISO(), expected_delivery_date: "",
    discount_amount: "", freight: "", payment_days: (sup?.payment_days ?? [30, 60, 90]).join(", "), payment_base: "entrega", payment_method: "boleto", notes: "", items: [blankItem()] };
};
const n = (s: string) => parseBRL(s) ?? 0;
const lineTotal = (i: PoItemRow) => Math.round((Number(i.quantity) || 0) * n(i.unit_cost) * (1 - n(i.discount_pct) / 100) * 100) / 100;

export function PoEditor({ options, initial }: { options: PurchasingOptions; initial: PoDraft }) {
  const router = useRouter();
  const [d, setD] = React.useState<PoDraft>(initial);
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [busy, setBusy] = React.useState<"draft" | "submit" | null>(null);
  const [grid, setGrid] = React.useState({ description: "", brand_id: "", color: "", sizes: "2:3, 4:3, 6:3, 8:3", unit_cost: "", retail_price: "", sku: "" });
  const set = <K extends keyof PoDraft>(k: K, v: PoDraft[K]) => setD((x) => ({ ...x, [k]: v }));
  const upd = (key: number, patch: Partial<PoItemRow>) => setD((x) => ({ ...x, items: x.items.map((i) => (i.key === key ? { ...i, ...patch } : i)) }));

  const sup = options.suppliers.find((x) => x.id === d.supplier_id);
  const subtotal = d.items.reduce((a, i) => a + lineTotal(i), 0);
  const total = subtotal - n(d.discount_amount) + n(d.freight);
  const pieces = d.items.reduce((a, i) => a + (Number(i.quantity) || 0), 0);
  const retail = d.items.reduce((a, i) => a + (Number(i.quantity) || 0) * n(i.retail_price), 0);
  const markup = retail > 0 && subtotal > 0 ? retail / subtotal : null;
  const days = d.payment_days.split(/[\s,/;]+/).filter(Boolean).map(Number).filter((x) => Number.isFinite(x));
  const base = d.payment_base === "pedido" ? d.order_date : d.expected_delivery_date || d.order_date;
  const addDays = (iso: string, k: number) => { const t = new Date(iso + "T12:00:00Z"); t.setUTCDate(t.getUTCDate() + k); return t.toISOString().slice(0, 10); };
  const parcels = (days.length ? days : [0]).map((k, idx, arr) => ({ due: base ? addDays(base, k) : "", amount: idx < arr.length - 1 ? Math.round((total / arr.length) * 100) / 100 : total - Math.round((total / arr.length) * 100) / 100 * (arr.length - 1) }));

  function addGrid() {
    const sizes = grid.sizes.split(/[,;]+/).map((x) => x.trim()).filter(Boolean).map((x) => { const [s, q] = x.split(":").map((y) => y.trim()); return { size: s!, qty: q || "1" }; });
    if (!grid.description || !sizes.length) return toast.error("Informe a descrição e a grade (ex.: 2:3, 4:3, 6:3).");
    setD((x) => ({ ...x, items: [...x.items.filter((i) => i.description || i.unit_cost), ...sizes.map((s) => blankItem({
      description: grid.description, brand_id: grid.brand_id, color: grid.color, sku: grid.sku ? `${grid.sku}-${s.size}` : "", size: s.size, quantity: s.qty, unit_cost: grid.unit_cost, retail_price: grid.retail_price }))] }));
    setGrid((g) => ({ ...g, description: "", color: "", sku: "" }));
  }

  async function save(submit: boolean) {
    setBusy(submit ? "submit" : "draft");
    setErrors({});
    const res = await savePurchaseOrder({ ...d, submit, items: d.items.filter((i) => i.description || i.unit_cost).map(({ key: _k, ...i }) => i) } as never);
    setBusy(null);
    if (!res.ok) { setErrors(res.fieldErrors ?? {}); toast.error(res.error); return; }
    toast.success(res.message);
    router.push(`/compras/pedidos/${res.data!.id}`);
    router.refresh();
  }

  return (
    <div className="grid gap-4">
      <Card>
        <CardHeader><CardTitle>Dados do pedido</CardTitle></CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Fornecedor" htmlFor="po-sup" error={errors.supplier_id}>
            <NativeSelect id="po-sup" value={d.supplier_id} onChange={(e) => { const s2 = options.suppliers.find((x) => x.id === e.target.value); setD((x) => ({ ...x, supplier_id: e.target.value, payment_days: (s2?.payment_days ?? [30, 60, 90]).join(", ") })); }}>
              <option value="">Selecione…</option>{options.suppliers.map((s2) => <option key={s2.id} value={s2.id}>{s2.name}</option>)}
            </NativeSelect>
          </Field>
          <Field label="Representante" htmlFor="po-rep"><NativeSelect id="po-rep" value={d.rep_id} onChange={(e) => set("rep_id", e.target.value)}><option value="">—</option>{options.reps.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</NativeSelect></Field>
          <Field label="Coleção" htmlFor="po-col"><NativeSelect id="po-col" value={d.collection_id} onChange={(e) => set("collection_id", e.target.value)}><option value="">—</option>{options.collections.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</NativeSelect></Field>
          {options.units.length > 1 && <Field label="Unidade de destino" htmlFor="po-unit"><NativeSelect id="po-unit" value={d.unit_id} onChange={(e) => set("unit_id", e.target.value)}>{options.units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</NativeSelect></Field>}
          <Field label="Data do pedido" htmlFor="po-date" error={errors.order_date}><Input id="po-date" type="date" value={d.order_date} onChange={(e) => set("order_date", e.target.value)} /></Field>
          <Field label="Previsão de entrega" htmlFor="po-exp"><Input id="po-exp" type="date" value={d.expected_delivery_date} onChange={(e) => set("expected_delivery_date", e.target.value)} /></Field>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Itens</CardTitle></CardHeader>
        <CardContent className="grid gap-4">
          <div className="rounded-lg border border-dashed border-border-strong p-3">
            <p className="mb-2 flex items-center gap-2 text-[13px] font-medium"><Grid3x3 className="size-4 text-muted" />Adicionar produto por grade de tamanhos</p>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-7">
              <Input placeholder="Descrição (ex.: Conjunto moletom)" value={grid.description} onChange={(e) => setGrid({ ...grid, description: e.target.value })} className="lg:col-span-2" aria-label="Descrição da grade" />
              <NativeSelect value={grid.brand_id} onChange={(e) => setGrid({ ...grid, brand_id: e.target.value })} aria-label="Marca da grade"><option value="">Marca</option>{options.brands.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</NativeSelect>
              <Input placeholder="Cor" value={grid.color} onChange={(e) => setGrid({ ...grid, color: e.target.value })} aria-label="Cor" />
              <Input placeholder="Custo un." inputMode="decimal" value={grid.unit_cost} onChange={(e) => setGrid({ ...grid, unit_cost: e.target.value })} aria-label="Custo unitário da grade" />
              <Input placeholder="Preço venda" inputMode="decimal" value={grid.retail_price} onChange={(e) => setGrid({ ...grid, retail_price: e.target.value })} aria-label="Preço de venda da grade" />
              <Input placeholder="Ref./SKU" value={grid.sku} onChange={(e) => setGrid({ ...grid, sku: e.target.value })} aria-label="Referência" />
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <Input className="max-w-md" value={grid.sizes} onChange={(e) => setGrid({ ...grid, sizes: e.target.value })} aria-label="Grade de tamanhos e quantidades" />
              <span className="text-[12px] text-muted">tamanho:quantidade, separados por vírgula (RN, P, M, G, 1, 2, 4…)</span>
              <Button type="button" size="sm" variant="outline" onClick={addGrid}><Plus />Adicionar grade</Button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px] text-[13px]">
              <thead className="text-left text-[11px] text-muted"><tr>
                <th className="pb-1.5 font-medium">Marca</th><th className="pb-1.5 font-medium">Descrição</th><th className="pb-1.5 font-medium">Ref.</th><th className="pb-1.5 font-medium">Cor</th>
                <th className="pb-1.5 font-medium">Tam.</th><th className="pb-1.5 font-medium">Qtd.</th><th className="pb-1.5 font-medium">Custo un.</th><th className="pb-1.5 font-medium">Desc. %</th>
                <th className="pb-1.5 font-medium">Preço venda</th><th className="pb-1.5 text-right font-medium">Total</th><th /></tr></thead>
              <tbody>
                {d.items.map((i, idx) => (
                  <tr key={i.key} className="align-top">
                    <td className="pr-1.5 pb-1.5"><NativeSelect className="h-8 w-32" value={i.brand_id} onChange={(e) => upd(i.key, { brand_id: e.target.value })} aria-label="Marca"><option value="">—</option>{options.brands.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</NativeSelect></td>
                    <td className="pr-1.5 pb-1.5"><Input className="h-8 min-w-40" value={i.description} onChange={(e) => upd(i.key, { description: e.target.value })} aria-label="Descrição" aria-invalid={Boolean(errors[`items.${idx}.description`])} /></td>
                    <td className="pr-1.5 pb-1.5"><Input className="h-8 w-24" value={i.sku} onChange={(e) => upd(i.key, { sku: e.target.value })} aria-label="Referência" /></td>
                    <td className="pr-1.5 pb-1.5"><Input className="h-8 w-20" value={i.color} onChange={(e) => upd(i.key, { color: e.target.value })} aria-label="Cor" /></td>
                    <td className="pr-1.5 pb-1.5"><Input className="h-8 w-14" value={i.size} onChange={(e) => upd(i.key, { size: e.target.value })} aria-label="Tamanho" /></td>
                    <td className="pr-1.5 pb-1.5"><Input className="h-8 w-16" inputMode="numeric" value={i.quantity} onChange={(e) => upd(i.key, { quantity: e.target.value })} aria-label="Quantidade" aria-invalid={Boolean(errors[`items.${idx}.quantity`])} /></td>
                    <td className="pr-1.5 pb-1.5"><Input className="h-8 w-24" inputMode="decimal" value={i.unit_cost} onChange={(e) => upd(i.key, { unit_cost: e.target.value })} aria-label="Custo unitário" aria-invalid={Boolean(errors[`items.${idx}.unit_cost`])} /></td>
                    <td className="pr-1.5 pb-1.5"><Input className="h-8 w-16" inputMode="decimal" value={i.discount_pct} onChange={(e) => upd(i.key, { discount_pct: e.target.value })} aria-label="Desconto %" /></td>
                    <td className="pr-1.5 pb-1.5"><Input className="h-8 w-24" inputMode="decimal" value={i.retail_price} onChange={(e) => upd(i.key, { retail_price: e.target.value })} aria-label="Preço de venda" /></td>
                    <td className="pb-1.5 pt-1.5 text-right tabular">{formatBRL(lineTotal(i))}</td>
                    <td className="pb-1.5 pl-1"><Button type="button" variant="ghost" size="icon" className="size-8" aria-label="Remover item" disabled={d.items.length === 1} onClick={() => setD((x) => ({ ...x, items: x.items.filter((y) => y.key !== i.key) }))}><Trash2 /></Button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Button type="button" variant="outline" size="sm" className="w-fit" onClick={() => setD((x) => ({ ...x, items: [...x.items, blankItem()] }))}><Plus />Adicionar linha</Button>
          {errors.items && <p className="text-xs text-danger">{errors.items}</p>}
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-[1fr_380px]">
        <Card>
          <CardHeader><CardTitle>Condições</CardTitle></CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <Field label="Desconto no pedido (R$)" htmlFor="po-disc" error={errors.discount_amount}><Input id="po-disc" inputMode="decimal" value={d.discount_amount} onChange={(e) => set("discount_amount", e.target.value)} placeholder="0,00" /></Field>
            <Field label="Frete (R$)" htmlFor="po-freight"><Input id="po-freight" inputMode="decimal" value={d.freight} onChange={(e) => set("freight", e.target.value)} placeholder="0,00" /></Field>
            <Field label="Prazos de pagamento (dias)" htmlFor="po-days" error={errors.payment_days} hint="Vazio = à vista na data base."><Input id="po-days" value={d.payment_days} onChange={(e) => set("payment_days", e.target.value)} /></Field>
            <Field label="Prazos contados a partir de" htmlFor="po-base">
              <NativeSelect id="po-base" value={d.payment_base} onChange={(e) => set("payment_base", e.target.value as "pedido" | "entrega")}>
                <option value="entrega">Entrega (recalculado na entrega real)</option><option value="pedido">Data do pedido</option>
              </NativeSelect>
            </Field>
            <Field label="Forma de pagamento" htmlFor="po-method"><NativeSelect id="po-method" value={d.payment_method} onChange={(e) => set("payment_method", e.target.value)}>{PAYMENT_METHODS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</NativeSelect></Field>
            <Field label="Observações" htmlFor="po-notes" className="sm:col-span-2"><Textarea id="po-notes" rows={2} value={d.notes} onChange={(e) => set("notes", e.target.value)} /></Field>
          </CardContent>
        </Card>
        <Card className="h-fit">
          <CardHeader><CardTitle>Resumo</CardTitle></CardHeader>
          <CardContent className="space-y-2 text-sm">
            <div className="flex justify-between"><span className="text-muted">{pieces} peças · subtotal</span><span className="tabular">{formatBRL(subtotal)}</span></div>
            <div className="flex justify-between"><span className="text-muted">Desconto</span><span className="tabular">−{formatBRL(n(d.discount_amount))}</span></div>
            <div className="flex justify-between"><span className="text-muted">Frete</span><span className="tabular">{formatBRL(n(d.freight))}</span></div>
            <div className="flex justify-between border-t border-border pt-2 text-base font-semibold"><span>Total</span><span className="tabular">{formatBRL(total)}</span></div>
            {markup !== null && <p className="text-[12px] text-muted">Venda potencial {formatBRL(retail)} · markup {markup.toFixed(2).replace(".", ",")}x</p>}
            {sup?.min_order && subtotal < sup.min_order && (
              <p className="flex items-start gap-1.5 rounded-md bg-warning/8 p-2 text-[12px] text-warning"><TriangleAlert className="mt-0.5 size-3.5 shrink-0" />Abaixo do pedido mínimo do fornecedor ({formatBRL(sup.min_order)}).</p>
            )}
            <div className="border-t border-border pt-2">
              <p className="mb-1 text-[12px] font-medium text-muted">Parcelas previstas (geradas só na aprovação)</p>
              {parcels.map((p, idx) => <p key={idx} className="flex justify-between text-[13px]"><span>{idx + 1}ª · {p.due ? formatDate(p.due) : "informe a data base"}</span><span className="tabular">{formatBRL(p.amount)}</span></p>)}
            </div>
            <div className="flex flex-col gap-2 pt-2">
              <Button loading={busy === "submit"} disabled={busy !== null} onClick={() => save(true)}>Enviar para aprovação</Button>
              <Button variant="outline" loading={busy === "draft"} disabled={busy !== null} onClick={() => save(false)}>Salvar rascunho</Button>
            </div>
            <p className="text-[11px] text-subtle">Nada vai para o Financeiro até alguém com permissão aprovar o pedido.</p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
