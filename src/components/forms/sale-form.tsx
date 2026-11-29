"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input, NativeSelect, Textarea } from "@/components/ui/input";
import { registerSale } from "@/modules/comercial/actions";
import { PAYMENT_METHODS } from "@/lib/schemas";
import { formatBRL, parseBRL, todayISO } from "@/lib/format";
import type { QuickOptions } from "@/modules/shell/actions";

interface ItemRow { key: number; brand_id: string; description: string; size: string; quantity: string; unit_price: string; unit_cost: string }
const newItem = (key: number): ItemRow => ({ key, brand_id: "", description: "", size: "", quantity: "1", unit_price: "", unit_cost: "" });

export function SaleForm({ options, onDone }: { options: QuickOptions; onDone: () => void }) {
  const router = useRouter();
  const [items, setItems] = React.useState<ItemRow[]>([newItem(1)]);
  const [method, setMethod] = React.useState("pix");
  const [discount, setDiscount] = React.useState("");
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [busy, setBusy] = React.useState(false);
  const [newCustomer, setNewCustomer] = React.useState(false);
  const seq = React.useRef(1);

  const subtotal = items.reduce((a, i) => a + (Number(i.quantity) || 0) * (parseBRL(i.unit_price) ?? 0), 0);
  const total = Math.max(subtotal - (parseBRL(discount) ?? 0), 0);
  const allowsInstallments = ["cartao_credito", "boleto", "crediario", "outro"].includes(method);
  const update = (key: number, patch: Partial<ItemRow>) => setItems((list) => list.map((i) => (i.key === key ? { ...i, ...patch } : i)));

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true);
    setErrors({});
    const res = await registerSale({
      unit_id: String(f.get("unit_id") ?? ""), date: String(f.get("date")), time: String(f.get("time") || "12:00"),
      channel_id: String(f.get("channel_id") ?? ""), customer_id: String(f.get("customer_id") ?? ""),
      customer_name: String(f.get("customer_name") ?? ""), customer_phone: String(f.get("customer_phone") ?? ""),
      seller_id: String(f.get("seller_id") ?? ""), payment_method: method as never,
      installments: Number(f.get("installments") ?? 1), discount: discount || "0", notes: String(f.get("notes") ?? ""),
      items: items.map((i) => ({ brand_id: i.brand_id, description: i.description, size: i.size, quantity: Number(i.quantity), unit_price: i.unit_price, unit_cost: i.unit_cost })),
    });
    setBusy(false);
    if (!res.ok) { setErrors(res.fieldErrors ?? {}); toast.error(res.error); return; }
    toast.success(res.message);
    router.refresh();
    onDone();
  }

  return (
    <form onSubmit={onSubmit} className="grid gap-5 p-5" noValidate>
      <div className="grid gap-4 sm:grid-cols-3">
        {options.units.length > 1 ? (
          <Field label="Unidade" htmlFor="unit_id" error={errors.unit_id}>
            <NativeSelect id="unit_id" name="unit_id" defaultValue={options.currentUnitId ?? ""}>
              {options.units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
            </NativeSelect>
          </Field>
        ) : <input type="hidden" name="unit_id" value={options.currentUnitId ?? ""} />}
        <Field label="Data" htmlFor="date" error={errors.date}><Input id="date" name="date" type="date" defaultValue={todayISO()} max={todayISO()} required /></Field>
        <Field label="Hora" htmlFor="time"><Input id="time" name="time" type="time" defaultValue={new Date().toTimeString().slice(0, 5)} /></Field>
        <Field label="Canal" htmlFor="channel_id">
          <NativeSelect id="channel_id" name="channel_id" defaultValue={options.channels[0]?.id ?? ""}>
            <option value="">Sem canal</option>
            {options.channels.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </NativeSelect>
        </Field>
        <Field label="Vendedor(a)" htmlFor="seller_id">
          <NativeSelect id="seller_id" name="seller_id" defaultValue={options.currentUserId}>
            {options.members.map((m) => <option key={m.user_id} value={m.user_id}>{m.name}</option>)}
          </NativeSelect>
        </Field>
        <Field label="Cliente" htmlFor="customer_id" hint={options.customers.length === 0 && !newCustomer ? "Opcional" : undefined}>
          {newCustomer ? (
            <Input id="customer_name" name="customer_name" placeholder="Nome do cliente" autoFocus />
          ) : (
            <NativeSelect id="customer_id" name="customer_id" defaultValue=""
              onChange={(e) => { if (e.target.value === "__novo") { setNewCustomer(true); } }}>
              <option value="">Não identificado</option>
              <option value="__novo">+ Novo cliente</option>
              {options.customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </NativeSelect>
          )}
        </Field>
        {newCustomer && <Field label="Telefone do cliente" htmlFor="customer_phone"><Input id="customer_phone" name="customer_phone" placeholder="(16) 99999-9999" /></Field>}
      </div>

      <fieldset className="rounded-lg border border-border">
        <legend className="ml-3 px-1 text-[13px] font-medium">Itens</legend>
        <div className="space-y-3 p-3">
          {items.map((i, idx) => (
            <div key={i.key} className="grid grid-cols-2 gap-2 sm:grid-cols-[1.1fr_1.6fr_.6fr_.6fr_.9fr_.9fr_auto] sm:items-end">
              <Field label={idx === 0 ? "Marca" : ""} htmlFor={`b${i.key}`}>
                <NativeSelect id={`b${i.key}`} value={i.brand_id} onChange={(e) => update(i.key, { brand_id: e.target.value })}>
                  <option value="">Sem marca</option>
                  {options.brands.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                </NativeSelect>
              </Field>
              <Field label={idx === 0 ? "Descrição" : ""} htmlFor={`d${i.key}`} error={errors[`items.${idx}.description`]}>
                <Input id={`d${i.key}`} value={i.description} onChange={(e) => update(i.key, { description: e.target.value })} placeholder="Conjunto, vestido, body…" />
              </Field>
              <Field label={idx === 0 ? "Tam." : ""} htmlFor={`s${i.key}`}><Input id={`s${i.key}`} value={i.size} onChange={(e) => update(i.key, { size: e.target.value })} placeholder="4" /></Field>
              <Field label={idx === 0 ? "Qtd." : ""} htmlFor={`q${i.key}`} error={errors[`items.${idx}.quantity`]}>
                <Input id={`q${i.key}`} inputMode="numeric" value={i.quantity} onChange={(e) => update(i.key, { quantity: e.target.value })} />
              </Field>
              <Field label={idx === 0 ? "Preço un." : ""} htmlFor={`p${i.key}`} error={errors[`items.${idx}.unit_price`]}>
                <Input id={`p${i.key}`} inputMode="decimal" value={i.unit_price} onChange={(e) => update(i.key, { unit_price: e.target.value })} placeholder="0,00" />
              </Field>
              <Field label={idx === 0 ? "Custo un." : ""} htmlFor={`c${i.key}`}>
                <Input id={`c${i.key}`} inputMode="decimal" value={i.unit_cost} onChange={(e) => update(i.key, { unit_cost: e.target.value })} placeholder="opcional" />
              </Field>
              <Button type="button" variant="ghost" size="icon" aria-label="Remover item" disabled={items.length === 1}
                onClick={() => setItems((l) => l.filter((x) => x.key !== i.key))}><Trash2 /></Button>
            </div>
          ))}
          <Button type="button" variant="outline" size="sm" onClick={() => setItems((l) => [...l, newItem(++seq.current)])}><Plus />Adicionar item</Button>
          <p className="text-[12px] text-muted">Informar o custo permite calcular margem e resultado operacional reais.</p>
        </div>
      </fieldset>

      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Forma de pagamento" htmlFor="payment_method">
          <NativeSelect id="payment_method" value={method} onChange={(e) => setMethod(e.target.value)}>
            {PAYMENT_METHODS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </NativeSelect>
        </Field>
        <Field label="Parcelas" htmlFor="installments">
          <NativeSelect id="installments" name="installments" defaultValue="1" disabled={!allowsInstallments}>
            {Array.from({ length: 12 }, (_, n) => <option key={n + 1} value={n + 1}>{n + 1}x</option>)}
          </NativeSelect>
        </Field>
        <Field label="Desconto (R$)" htmlFor="discount" error={errors.discount}>
          <Input id="discount" inputMode="decimal" value={discount} onChange={(e) => setDiscount(e.target.value)} placeholder="0,00" />
        </Field>
      </div>
      <Field label="Observações" htmlFor="notes"><Textarea id="notes" name="notes" rows={2} /></Field>

      <div className="flex flex-col-reverse gap-3 border-t border-border pt-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="text-sm">
          <span className="text-muted">Subtotal {formatBRL(subtotal)}</span>
          <span className="ml-3 text-base font-semibold tabular">Total {formatBRL(total)}</span>
        </div>
        <div className="flex gap-2">
          <Button type="button" variant="outline" onClick={onDone}>Cancelar</Button>
          <Button type="submit" loading={busy}>Registrar venda</Button>
        </div>
      </div>
    </form>
  );
}
