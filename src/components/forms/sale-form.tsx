"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input, NativeSelect, Textarea } from "@/components/ui/input";
import { getCashbackForSale, registerSale, type CashbackInfo } from "@/modules/comercial/actions";
import { Switch } from "@/components/ui/switch";
import { PAYMENT_METHODS } from "@/lib/schemas";
import { formatBRL, formatDate, parseBRL, todayISO } from "@/lib/format";
import type { QuickOptions } from "@/modules/shell/actions";

interface ItemRow { key: number; product_id: string; brand_id: string; description: string; category: string; size: string; color: string; sku: string;
  quantity: string; unit_price: string; list_price: string; unit_cost: string }
const newItem = (key: number): ItemRow => ({ key, product_id: "", brand_id: "", description: "", category: "", size: "", color: "", sku: "", quantity: "1", unit_price: "", list_price: "", unit_cost: "" });
const money = (v: number | null) => (v === null ? "" : String(v).replace(".", ","));

/** Registro de venda: gera financeiro e baixa estoque na mesma transação (RPC register_sale). */
export function SaleForm({ options, onDone, initialCreditId, redirectBase }: { options: QuickOptions; onDone?: () => void; initialCreditId?: string; /** Após salvar, abre `${redirectBase}${id}`. */ redirectBase?: string }) {
  const router = useRouter();
  const [items, setItems] = React.useState<ItemRow[]>([newItem(1)]);
  const [method, setMethod] = React.useState("pix");
  const [discount, setDiscount] = React.useState("");
  const [creditId, setCreditId] = React.useState(initialCreditId && options.credits.some((c) => c.return_id === initialCreditId) ? initialCreditId : "");
  const [creditUsed, setCreditUsed] = React.useState("");
  const [customerId, setCustomerId] = React.useState("");
  const [cb, setCb] = React.useState<CashbackInfo | null>(null);
  const [useCb, setUseCb] = React.useState(false);
  const [cbInput, setCbInput] = React.useState("");
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [busy, setBusy] = React.useState(false);
  const [newCustomer, setNewCustomer] = React.useState(false);
  const seq = React.useRef(1);
  const productById = React.useMemo(() => new Map(options.products.map((p) => [p.id, p])), [options.products]);

  const subtotal = items.reduce((a, i) => a + (Number(i.quantity) || 0) * (parseBRL(i.unit_price) ?? 0), 0);
  const manualDiscount = parseBRL(discount) ?? 0;
  const cbBase = Math.max(subtotal - manualDiscount, 0);
  // Limite: saldo do cliente e % máximo da compra (mesma regra do banco)
  const cbMax = cb?.ativo ? Math.min(cb.saldo, Math.floor(cbBase * cb.max_pct) / 100) : 0;
  const cashbackValue = useCb && cbMax > 0 ? Math.round(Math.min(parseBRL(cbInput) ?? cbMax, cbMax) * 100) / 100 : 0;
  const total = Math.max(cbBase - cashbackValue, 0);
  const credit = creditId ? options.credits.find((c) => c.return_id === creditId) ?? null : null;
  const creditValue = credit ? Math.min(parseBRL(creditUsed) ?? Math.min(credit.balance, total), credit.balance, total) : 0;
  const toReceive = Math.max(total - creditValue, 0);
  const allowsInstallments = ["cartao_credito", "boleto", "crediario", "outro"].includes(method);
  const update = (key: number, patch: Partial<ItemRow>) => setItems((list) => list.map((i) => (i.key === key ? { ...i, ...patch } : i)));
  const pickProduct = (key: number, id: string) => {
    const p = productById.get(id);
    if (!p) { update(key, { product_id: "" }); return; }
    update(key, { product_id: id, description: p.name, brand_id: p.brand_id ?? "", category: p.category ?? "", size: p.size ?? "", color: p.color ?? "", sku: p.sku ?? "",
      unit_price: money(p.sale_price), list_price: money(p.sale_price), unit_cost: money(p.cost_price) });
  };

  async function pickCustomer(id: string) {
    setCustomerId(id); setCb(null); setUseCb(false); setCbInput("");
    if (!id) return;
    const r = await getCashbackForSale(id);
    if (r.ok && r.data) setCb(r.data);
  }

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true);
    setErrors({});
    const res = await registerSale({
      unit_id: String(f.get("unit_id") ?? ""), date: String(f.get("date")), time: String(f.get("time") || "12:00"),
      channel_id: String(f.get("channel_id") ?? ""), customer_id: String(f.get("customer_id") ?? ""),
      customer_name: String(f.get("customer_name") ?? ""), customer_phone: String(f.get("customer_phone") ?? ""),
      seller_id: String(f.get("seller_id") ?? ""), salesperson_id: String(f.get("salesperson_id") ?? ""), campaign_id: String(f.get("campaign_id") ?? ""),
      credit_return_id: creditId, credit_used: creditValue, cashback_used: cashbackValue,
      payment_method: method as never, installments: Number(f.get("installments") ?? 1), discount: discount || "0", notes: String(f.get("notes") ?? ""),
      items: items.map((i) => ({ product_id: i.product_id, brand_id: i.brand_id, description: i.description, category: i.category, size: i.size, color: i.color, sku: i.sku,
        quantity: Number(i.quantity), unit_price: i.unit_price, list_price: i.list_price, unit_cost: i.unit_cost })),
    });
    setBusy(false);
    if (!res.ok) { setErrors(res.fieldErrors ?? {}); toast.error(res.error); return; }
    toast.success(res.message);
    if (redirectBase && res.data) router.push(`${redirectBase}${res.data.id}`); else router.refresh();
    onDone?.();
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
        {options.sellers.length > 0 ? (
          <Field label="Vendedor(a)" htmlFor="salesperson_id" error={errors.salesperson_id}>
            <NativeSelect id="salesperson_id" name="salesperson_id" defaultValue="">
              <option value="">Não informado</option>
              {options.sellers.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
            </NativeSelect>
          </Field>
        ) : (
          <Field label="Vendedor(a)" htmlFor="seller_id" hint="Cadastre a equipe em Comercial › Cadastros.">
            <NativeSelect id="seller_id" name="seller_id" defaultValue={options.currentUserId}>
              {options.members.map((m) => <option key={m.user_id} value={m.user_id}>{m.name}</option>)}
            </NativeSelect>
          </Field>
        )}
        <Field label="Campanha" htmlFor="campaign_id">
          <NativeSelect id="campaign_id" name="campaign_id" defaultValue="">
            <option value="">Nenhuma</option>
            {options.campaigns.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </NativeSelect>
        </Field>
        <Field label="Cliente" htmlFor="customer_id" hint={options.customers.length === 0 && !newCustomer ? "Opcional" : undefined}>
          {newCustomer ? (
            <Input id="customer_name" name="customer_name" placeholder="Nome do cliente" autoFocus />
          ) : (
            <NativeSelect id="customer_id" name="customer_id" value={customerId}
              onChange={(e) => { if (e.target.value === "__novo") { setNewCustomer(true); setCustomerId(""); setCb(null); setUseCb(false); return; } pickCustomer(e.target.value); }}>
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
        <div className="space-y-4 p-3">
          {items.map((i, idx) => (
            <div key={i.key} className="grid gap-2 border-b border-border pb-3 last:border-0 last:pb-0">
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-[1.4fr_1.6fr_1fr_auto] sm:items-end">
                {options.products.length > 0 ? (
                  <Field label="Produto" htmlFor={`pr${i.key}`}>
                    <NativeSelect id={`pr${i.key}`} value={i.product_id} onChange={(e) => pickProduct(i.key, e.target.value)}>
                      <option value="">Item avulso (sem cadastro)</option>
                      {options.products.map((p) => <option key={p.id} value={p.id}>{p.name}{p.sku ? ` · ${p.sku}` : ""}</option>)}
                    </NativeSelect>
                  </Field>
                ) : <div className="hidden sm:block" />}
                <Field label="Descrição" htmlFor={`d${i.key}`} error={errors[`items.${idx}.description`]}>
                  <Input id={`d${i.key}`} value={i.description} onChange={(e) => update(i.key, { description: e.target.value })} placeholder="Conjunto, vestido, body…" />
                </Field>
                <Field label="Marca" htmlFor={`b${i.key}`}>
                  <NativeSelect id={`b${i.key}`} value={i.brand_id} onChange={(e) => update(i.key, { brand_id: e.target.value })}>
                    <option value="">Sem marca</option>
                    {options.brands.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                  </NativeSelect>
                </Field>
                <Button type="button" variant="ghost" size="icon" aria-label="Remover item" disabled={items.length === 1}
                  onClick={() => setItems((l) => l.filter((x) => x.key !== i.key))}><Trash2 /></Button>
              </div>
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-[1.2fr_.6fr_.6fr_.9fr_.9fr_.9fr]">
                <Field label="Categoria" htmlFor={`ct${i.key}`}><Input id={`ct${i.key}`} value={i.category} onChange={(e) => update(i.key, { category: e.target.value })} placeholder="Conjuntos" /></Field>
                <Field label="Tam." htmlFor={`s${i.key}`}><Input id={`s${i.key}`} value={i.size} onChange={(e) => update(i.key, { size: e.target.value })} placeholder="4" /></Field>
                <Field label="Qtd." htmlFor={`q${i.key}`} error={errors[`items.${idx}.quantity`]}>
                  <Input id={`q${i.key}`} inputMode="numeric" value={i.quantity} onChange={(e) => update(i.key, { quantity: e.target.value })} />
                </Field>
                <Field label="Preço vendido" htmlFor={`p${i.key}`} error={errors[`items.${idx}.unit_price`]}>
                  <Input id={`p${i.key}`} inputMode="decimal" value={i.unit_price} onChange={(e) => update(i.key, { unit_price: e.target.value })} placeholder="0,00" />
                </Field>
                <Field label="Preço de tabela" htmlFor={`l${i.key}`}>
                  <Input id={`l${i.key}`} inputMode="decimal" value={i.list_price} onChange={(e) => update(i.key, { list_price: e.target.value })} placeholder="opcional" />
                </Field>
                <Field label="Custo un." htmlFor={`c${i.key}`}>
                  <Input id={`c${i.key}`} inputMode="decimal" value={i.unit_cost} onChange={(e) => update(i.key, { unit_cost: e.target.value })} placeholder="opcional" />
                </Field>
              </div>
            </div>
          ))}
          <Button type="button" variant="outline" size="sm" onClick={() => setItems((l) => [...l, newItem(++seq.current)])}><Plus />Adicionar item</Button>
          <p className="text-[12px] text-muted">Custo permite calcular margem real; preço de tabela permite medir o desconto dado em cada peça. Itens com produto cadastrado baixam o estoque.</p>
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
        <Field label="Desconto na venda (R$)" htmlFor="discount" error={errors.discount}>
          <Input id="discount" inputMode="decimal" value={discount} onChange={(e) => setDiscount(e.target.value)} placeholder="0,00" />
        </Field>
        {cb?.ativo && cb.saldo > 0 && (
          <div className="grid gap-2 rounded-md border border-border p-3 sm:col-span-3">
            <label className="flex items-center gap-2 text-sm font-medium">
              <Switch checked={useCb} onCheckedChange={setUseCb} aria-label="Usar cashback" />
              Usar cashback · saldo {formatBRL(cb.saldo)}{cb.proximo_vencimento ? ` (vence ${formatDate(cb.proximo_vencimento)})` : ""}
            </label>
            {useCb && (
              <Field label="Valor do cashback a usar" htmlFor="cashback_used" error={errors.cashback_used}
                hint={`Máximo nesta compra: ${formatBRL(cbMax)} (até ${String(cb.max_pct).replace(".", ",")}% da compra). A parte paga com cashback não gera cashback novo.`}>
                <Input id="cashback_used" inputMode="decimal" value={cbInput} onChange={(e) => setCbInput(e.target.value)} placeholder={money(cbMax)} />
              </Field>
            )}
          </div>
        )}
        {options.credits.length > 0 && (
          <>
            <Field label="Vale-troca" htmlFor="credit" error={errors.credit_return_id} className="sm:col-span-2">
              <NativeSelect id="credit" value={creditId} onChange={(e) => { setCreditId(e.target.value); setCreditUsed(""); }}>
                <option value="">Não usar</option>
                {options.credits.map((c) => <option key={c.return_id} value={c.return_id}>{formatDate(c.return_date)} · {c.customer_name ?? "cliente não identificado"} · saldo {formatBRL(c.balance)}</option>)}
              </NativeSelect>
            </Field>
            {credit && (
              <Field label="Valor do vale a usar" htmlFor="credit_used" error={errors.credit_used}>
                <Input id="credit_used" inputMode="decimal" value={creditUsed} onChange={(e) => setCreditUsed(e.target.value)} placeholder={money(Math.min(credit.balance, total))} />
              </Field>
            )}
          </>
        )}
      </div>
      <Field label="Observações" htmlFor="notes"><Textarea id="notes" name="notes" rows={2} /></Field>

      <div className="flex flex-col-reverse gap-3 border-t border-border pt-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="text-sm">
          <span className="text-muted">Subtotal {formatBRL(subtotal)}</span>
          {cashbackValue > 0 && <span className="ml-3 text-muted">Cashback {formatBRL(-cashbackValue)}</span>}
          {creditValue > 0 && <span className="ml-3 text-muted">Vale {formatBRL(-creditValue)}</span>}
          <span className="ml-3 text-base font-semibold tabular">{creditValue > 0 ? `A receber ${formatBRL(toReceive)}` : `Total ${formatBRL(total)}`}</span>
        </div>
        <div className="flex gap-2">
          {onDone && <Button type="button" variant="outline" onClick={onDone}>Cancelar</Button>}
          <Button type="submit" loading={busy}>Registrar venda</Button>
        </div>
      </div>
    </form>
  );
}
