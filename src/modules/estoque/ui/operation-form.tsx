"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus, Trash2, ScanLine } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input, NativeSelect, Textarea } from "@/components/ui/input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ENTRY_REASONS, EXIT_REASONS, OPERATION_KINDS } from "@/lib/stock";
import { registerOperation } from "@/modules/estoque/actions";

type P = { id: string; name: string; sku: string | null; barcode: string | null; size: string | null; color: string | null; brand: string | null };
type Line = { key: number; product_id: string; quantity: string; new_quantity: string; unit_cost: string; product_out_id: string };
const label = (p: P) => [p.name, p.size && `tam. ${p.size}`, p.color, p.sku].filter(Boolean).join(" · ");

export function OperationForm({ products, units, suppliers, canAdjust, costs, initialProduct }: { products: P[]; units: { id: string; name: string }[]; suppliers: { id: string; name: string }[];
  canAdjust: boolean; costs: boolean; initialProduct?: string }) {
  const router = useRouter();
  const kinds = Object.entries(OPERATION_KINDS).filter(([k]) => (k !== "ajuste" || canAdjust) && (k !== "transferencia" || units.length > 1));
  const [kind, setKind] = React.useState("entrada");
  const [unit, setUnit] = React.useState(units[0]?.id ?? "");
  const [lines, setLines] = React.useState<Line[]>(initialProduct ? [{ key: 1, product_id: initialProduct, quantity: "1", new_quantity: "", unit_cost: "", product_out_id: "" }] : []);
  const [code, setCode] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const byLabel = React.useMemo(() => new Map(products.map((p) => [label(p), p.id])), [products]);
  const find = (c: string) => { const t = c.trim().toLowerCase(); return products.find((p) => p.barcode === c.trim() || (p.sku ?? "").toLowerCase() === t)?.id ?? byLabel.get(c.trim()) ?? null; };
  const add = (pid: string) => setLines((ls) => { const i = ls.findIndex((l) => l.product_id === pid && kind !== "troca");
    if (i >= 0 && kind !== "ajuste") return ls.map((l, j) => (j === i ? { ...l, quantity: String((Number(l.quantity) || 0) + 1) } : l));
    return [...ls, { key: Date.now() + Math.random(), product_id: pid, quantity: "1", new_quantity: "", unit_cost: "", product_out_id: "" }]; });
  const upd = (k: number, patch: Partial<Line>) => setLines((ls) => ls.map((l) => (l.key === k ? { ...l, ...patch } : l)));
  const name = (id: string) => { const p = products.find((x) => x.id === id); return p ? label(p) : "Produto"; };
  return (
    <Card><CardHeader><div><CardTitle>Nova movimentação</CardTitle><CardDescription>{OPERATION_KINDS[kind]?.d}. Vendas, devoluções de vendas e recebimentos de compras movimentam o estoque sozinhos.</CardDescription></div></CardHeader>
      <CardContent>
        <form className="grid gap-4" onSubmit={async (e) => {
          e.preventDefault();
          const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
          setBusy(true);
          const r = await registerOperation({ ...f, kind, unit_id: unit, items: lines.map((l) => ({ product_id: l.product_id, quantity: l.quantity, new_quantity: kind === "ajuste" ? l.new_quantity : "", unit_cost: l.unit_cost, product_out_id: l.product_out_id })) });
          setBusy(false);
          if (r.ok) { toast.success(r.message); setLines([]); (e.target as HTMLFormElement).reset(); router.refresh(); } else toast.error(r.error);
        }}>
          <div className="grid gap-3 sm:grid-cols-4">
            <Field label="Tipo" htmlFor="op-kind"><NativeSelect id="op-kind" value={kind} onChange={(e) => { setKind(e.target.value); setLines((ls) => ls.map((l) => ({ ...l, new_quantity: "", product_out_id: "" }))); }}>
              {kinds.map(([k, v]) => <option key={k} value={k}>{v.l}</option>)}</NativeSelect></Field>
            <Field label={kind === "transferencia" ? "Origem" : "Unidade"} htmlFor="op-unit"><NativeSelect id="op-unit" value={unit} onChange={(e) => setUnit(e.target.value)}>{units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</NativeSelect></Field>
            {kind === "transferencia" && <Field label="Destino" htmlFor="op-to"><NativeSelect id="op-to" name="to_unit_id">{units.filter((u) => u.id !== unit).map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</NativeSelect></Field>}
            {(kind === "entrada" || kind === "saida") && <Field label="Motivo" htmlFor="op-reason"><NativeSelect id="op-reason" name="reason">{(kind === "entrada" ? ENTRY_REASONS : EXIT_REASONS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</NativeSelect></Field>}
            {kind === "ajuste" && <Field label="Motivo do ajuste" htmlFor="op-reason"><Input id="op-reason" name="reason" placeholder="Ex.: peça encontrada no provador" /></Field>}
            {["entrada", "devolucao_fornecedor"].includes(kind) && <Field label="Fornecedor" htmlFor="op-sup"><NativeSelect id="op-sup" name="supplier_id"><option value="">—</option>{suppliers.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</NativeSelect></Field>}
            <Field label="Documento" htmlFor="op-doc"><Input id="op-doc" name="document" placeholder="NF, pedido, ocorrência" /></Field>
          </div>
          <div className="flex flex-wrap items-end gap-2">
            <Field label="Bipe o código de barras, digite o SKU ou escolha o produto" htmlFor="op-code" className="min-w-72 flex-1">
              <Input id="op-code" list="op-products" value={code} onChange={(e) => setCode(e.target.value)} placeholder="7890000000000 ou KY-MOL-01-4"
                onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); const id = find(code); if (id) { add(id); setCode(""); } else toast.error("Produto não encontrado."); } }} />
              <datalist id="op-products">{products.slice(0, 3000).map((p) => <option key={p.id} value={label(p)} />)}</datalist>
            </Field>
            <Button type="button" variant="outline" onClick={() => { const id = find(code); if (id) { add(id); setCode(""); } else toast.error("Produto não encontrado."); }}><ScanLine />Adicionar</Button>
          </div>
          {lines.length > 0 && <div className="overflow-x-auto rounded-lg border border-border"><table className="w-full text-sm">
            <thead className="bg-surface-2 text-left text-[12px] text-muted"><tr><th className="px-3 py-2 font-medium">Produto</th>
              {kind === "ajuste" ? <th className="px-3 py-2 font-medium">Novo saldo</th> : <th className="px-3 py-2 font-medium">Quantidade</th>}
              {kind === "entrada" && costs && <th className="px-3 py-2 font-medium">Custo un. (R$)</th>}{kind === "troca" && <th className="px-3 py-2 font-medium">Cliente leva</th>}<th /></tr></thead>
            <tbody className="divide-y divide-border">{lines.map((l) => <tr key={l.key}>
              <td className="px-3 py-2">{kind === "troca" && <span className="text-[11px] text-muted">devolve: </span>}{name(l.product_id)}</td>
              <td className="px-3 py-2">{kind === "ajuste" ? <Input aria-label="Novo saldo" className="h-8 w-24" inputMode="numeric" value={l.new_quantity} onChange={(e) => upd(l.key, { new_quantity: e.target.value })} />
                : <Input aria-label="Quantidade" className="h-8 w-24" inputMode="numeric" value={l.quantity} onChange={(e) => upd(l.key, { quantity: e.target.value })} />}</td>
              {kind === "entrada" && costs && <td className="px-3 py-2"><Input aria-label="Custo" className="h-8 w-28" inputMode="decimal" value={l.unit_cost} onChange={(e) => upd(l.key, { unit_cost: e.target.value })} placeholder="opcional" /></td>}
              {kind === "troca" && <td className="px-3 py-2"><NativeSelect aria-label="Peça levada" className="h-8" value={l.product_out_id} onChange={(e) => upd(l.key, { product_out_id: e.target.value })}>
                <option value="">Escolha…</option>{products.slice(0, 3000).map((p) => <option key={p.id} value={p.id}>{label(p)}</option>)}</NativeSelect></td>}
              <td className="px-3 py-2 text-right"><Button type="button" size="sm" variant="ghost" aria-label="Remover" onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))}><Trash2 /></Button></td></tr>)}</tbody></table></div>}
          <Field label="Observações" htmlFor="op-notes"><Textarea id="op-notes" name="notes" rows={2} /></Field>
          <div className="flex items-center justify-between"><span className="text-[12px] text-muted">{lines.length} produto(s) · {lines.reduce((a, l) => a + (Number(kind === "ajuste" ? 0 : l.quantity) || 0), 0)} peça(s)</span>
            <Button type="submit" loading={busy} disabled={!lines.length}><Plus />Registrar {OPERATION_KINDS[kind]?.l.toLowerCase()}</Button></div>
        </form>
      </CardContent></Card>
  );
}
