"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/input";
import { saveSupplier } from "@/modules/compras/actions";

export interface SupplierRecord {
  id?: string; name: string; legal_name: string | null; document: string | null; phone: string | null; whatsapp: string | null; email: string | null;
  website: string | null; city: string | null; state: string | null; commercial_conditions: string | null; payment_terms: string | null;
  payment_days: number[]; min_order: number | null; regional_exclusivity: boolean; exclusivity_notes: string | null; notes: string | null;
  brand_ids: string[]; rep_ids: string[];
}
export const emptySupplier: SupplierRecord = { name: "", legal_name: null, document: null, phone: null, whatsapp: null, email: null, website: null,
  city: null, state: null, commercial_conditions: null, payment_terms: null, payment_days: [30, 60, 90], min_order: null, regional_exclusivity: false,
  exclusivity_notes: null, notes: null, brand_ids: [], rep_ids: [] };

function Chips({ items, selected, onToggle, empty }: { items: { id: string; name: string }[]; selected: string[]; onToggle: (id: string) => void; empty: string }) {
  if (items.length === 0) return <p className="text-[12px] text-muted">{empty}</p>;
  return (
    <div className="flex flex-wrap gap-1.5">
      {items.map((b) => {
        const on = selected.includes(b.id);
        return <button key={b.id} type="button" onClick={() => onToggle(b.id)} aria-pressed={on}
          className={`rounded-full border px-2.5 py-1 text-[12px] ${on ? "border-primary bg-primary text-primary-foreground" : "border-border-strong hover:bg-surface-2"}`}>{b.name}</button>;
      })}
    </div>
  );
}

export function SupplierForm({ supplier, brands, reps, onDone }: { supplier: SupplierRecord; brands: { id: string; name: string }[]; reps: { id: string; name: string }[]; onDone: (id?: string) => void }) {
  const router = useRouter();
  const [brandIds, setBrandIds] = React.useState(supplier.brand_ids);
  const [repIds, setRepIds] = React.useState(supplier.rep_ids);
  const [excl, setExcl] = React.useState(supplier.regional_exclusivity);
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [busy, setBusy] = React.useState(false);
  const v = (x: string | number | null | undefined) => (x === null || x === undefined ? "" : String(x));
  const toggle = (set: React.Dispatch<React.SetStateAction<string[]>>) => (id: string) => set((a) => (a.includes(id) ? a.filter((x) => x !== id) : [...a, id]));

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    setBusy(true);
    const res = await saveSupplier({ ...f, id: supplier.id, regional_exclusivity: excl, brand_ids: brandIds, rep_ids: repIds } as never);
    setBusy(false);
    if (!res.ok) { setErrors(res.fieldErrors ?? {}); toast.error(res.error); return; }
    toast.success(res.message);
    router.refresh();
    onDone(res.data?.id);
  }

  return (
    <form onSubmit={submit} className="grid gap-5 p-5" noValidate>
      <fieldset className="grid gap-4 sm:grid-cols-2">
        <legend className="mb-2 text-[13px] font-semibold">Identificação</legend>
        <Field label="Nome comercial" htmlFor="s-name" error={errors.name}><Input id="s-name" name="name" defaultValue={supplier.name} autoFocus /></Field>
        <Field label="Razão social" htmlFor="s-legal"><Input id="s-legal" name="legal_name" defaultValue={v(supplier.legal_name)} /></Field>
        <Field label="CNPJ" htmlFor="s-doc" error={errors.document}><Input id="s-doc" name="document" inputMode="numeric" defaultValue={v(supplier.document)} placeholder="00.000.000/0000-00" /></Field>
        <Field label="Site" htmlFor="s-site"><Input id="s-site" name="website" defaultValue={v(supplier.website)} /></Field>
        <Field label="Cidade" htmlFor="s-city"><Input id="s-city" name="city" defaultValue={v(supplier.city)} /></Field>
        <Field label="UF" htmlFor="s-state"><Input id="s-state" name="state" maxLength={2} defaultValue={v(supplier.state)} /></Field>
      </fieldset>
      <fieldset className="grid gap-4 sm:grid-cols-3">
        <legend className="mb-2 text-[13px] font-semibold">Contato da empresa</legend>
        <Field label="Telefone" htmlFor="s-phone"><Input id="s-phone" name="phone" defaultValue={v(supplier.phone)} /></Field>
        <Field label="WhatsApp" htmlFor="s-wa"><Input id="s-wa" name="whatsapp" defaultValue={v(supplier.whatsapp)} /></Field>
        <Field label="E-mail" htmlFor="s-email" error={errors.email}><Input id="s-email" name="email" type="email" defaultValue={v(supplier.email)} /></Field>
      </fieldset>
      <fieldset className="grid gap-3">
        <legend className="mb-1 text-[13px] font-semibold">Marcas representadas</legend>
        <Chips items={brands} selected={brandIds} onToggle={toggle(setBrandIds)} empty="Cadastre marcas na aba Marcas." />
        <p className="text-[12px] text-muted">É o vínculo com as marcas que permite calcular vendido, margem, giro e rentabilidade deste fornecedor.</p>
      </fieldset>
      <fieldset className="grid gap-3">
        <legend className="mb-1 text-[13px] font-semibold">Representantes</legend>
        <Chips items={reps} selected={repIds} onToggle={toggle(setRepIds)} empty="Cadastre representantes na aba Representantes." />
      </fieldset>
      <fieldset className="grid gap-4 sm:grid-cols-2">
        <legend className="mb-2 text-[13px] font-semibold">Condições comerciais</legend>
        <Field label="Prazos de pagamento (dias)" htmlFor="s-days" error={errors.payment_days} hint="Ex.: 30, 60, 90. Sugeridos nos novos pedidos.">
          <Input id="s-days" name="payment_days" defaultValue={supplier.payment_days.join(", ")} />
        </Field>
        <Field label="Pedido mínimo (R$)" htmlFor="s-min"><Input id="s-min" name="min_order" inputMode="decimal" defaultValue={v(supplier.min_order).replace(".", ",")} /></Field>
        <Field label="Resumo dos prazos" htmlFor="s-terms" className="sm:col-span-2"><Input id="s-terms" name="payment_terms" defaultValue={v(supplier.payment_terms)} placeholder="Boleto 30/60/90 a partir do faturamento; 3% à vista" /></Field>
        <Field label="Condições comerciais" htmlFor="s-cond" className="sm:col-span-2"><Textarea id="s-cond" name="commercial_conditions" rows={3} defaultValue={v(supplier.commercial_conditions)} placeholder="Descontos por volume, bonificações, política de troca, frete…" /></Field>
        <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" checked={excl} onChange={(e) => setExcl(e.target.checked)} />Exclusividade regional</label>
        {excl && <Field label="Detalhes da exclusividade" htmlFor="s-excl" className="sm:col-span-2"><Input id="s-excl" name="exclusivity_notes" defaultValue={v(supplier.exclusivity_notes)} placeholder="Ex.: exclusiva em Jaboticabal e região até 2027" /></Field>}
      </fieldset>
      <Field label="Observações" htmlFor="s-notes"><Textarea id="s-notes" name="notes" rows={3} defaultValue={v(supplier.notes)} /></Field>
      <div className="flex justify-end gap-2 border-t border-border pt-4">
        <Button type="button" variant="outline" onClick={() => onDone()}>Cancelar</Button>
        <Button type="submit" loading={busy}>Salvar fornecedor</Button>
      </div>
    </form>
  );
}
