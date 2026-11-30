"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ClipboardList, ScanLine, CheckCircle2, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmAction } from "@/components/ui/confirm";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field, Input, NativeSelect } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { cancelCount, closeCount, countItem, openCount } from "@/modules/estoque/actions";
import { useStockRun } from "@/modules/estoque/ui/form";

export function OpenCountButton({ units, brands, categories }: { units: { id: string; name: string }[]; brands: { id: string; name: string }[]; categories: string[] }) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [zero, setZero] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  return (<>
    <Button size="sm" onClick={() => setOpen(true)}><ClipboardList />Abrir inventário</Button>
    <Dialog open={open} onOpenChange={setOpen}>{open && <DialogContent title="Abrir inventário">
      <form className="grid gap-4 p-5" onSubmit={async (e) => {
        e.preventDefault(); const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
        setBusy(true); const r = await openCount({ unit_id: f.unit_id!, name: f.name!, brand_id: f.brand_id, category: f.category, zero_missing: zero }); setBusy(false);
        if (r.ok && r.data) { toast.success(r.message); router.push(`/estoque/inventario/${r.data.id}`); } else if (!r.ok) toast.error(r.error);
      }}>
        <Field label="Nome" htmlFor="ic-name"><Input id="ic-name" name="name" defaultValue={`Inventário ${new Date().toLocaleDateString("pt-BR")}`} /></Field>
        <Field label="Unidade" htmlFor="ic-unit"><NativeSelect id="ic-unit" name="unit_id">{units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</NativeSelect></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Só uma marca (parcial)" htmlFor="ic-brand"><NativeSelect id="ic-brand" name="brand_id"><option value="">Todas</option>{brands.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</NativeSelect></Field>
          <Field label="Só uma categoria" htmlFor="ic-cat"><NativeSelect id="ic-cat" name="category"><option value="">Todas</option>{categories.map((c) => <option key={c}>{c}</option>)}</NativeSelect></Field>
        </div>
        <label className="flex items-start gap-2 text-sm"><Switch checked={zero} onCheckedChange={setZero} aria-label="Zerar não contados" />
          <span>Zerar o que não for contado<span className="block text-[12px] text-muted">Use só em inventário completo. Desligado: produtos não contados mantêm o saldo do sistema.</span></span></label>
        <div className="flex justify-end"><Button type="submit" loading={busy}>Abrir</Button></div>
      </form></DialogContent>}</Dialog>
  </>);
}

type Item = { product_id: string; name: string; sku: string | null; size: string | null; color: string | null; expected: number; counted: number | null };
export function CountSheet({ countId, items, open, canClose }: { countId: string; items: Item[]; open: boolean; canClose: boolean }) {
  const router = useRouter();
  const run = useStockRun();
  const [code, setCode] = React.useState("");
  const [qty, setQty] = React.useState("1");
  const [last, setLast] = React.useState<string | null>(null);
  const [filter, setFilter] = React.useState<"todos" | "pendentes" | "divergentes">("todos");
  const input = React.useRef<HTMLInputElement>(null);
  const scan = async () => {
    if (!code.trim()) return;
    const r = await countItem(countId, code, Number(qty) || 1, true);
    if (r.ok && r.data) { setLast(`${r.data.name || code}: ${r.data.counted} contada(s)`); setCode(""); router.refresh(); } else if (!r.ok) toast.error(r.error);
    input.current?.focus();
  };
  const rows = items.filter((i) => filter === "todos" || (filter === "pendentes" ? i.counted === null : i.counted !== null && i.counted !== i.expected));
  const counted = items.filter((i) => i.counted !== null).length;
  return (
    <div className="grid gap-3">
      {open && <div className="flex flex-wrap items-end gap-2 rounded-lg border border-border bg-surface p-3">
        <Field label="Código de barras ou SKU (Enter soma)" htmlFor="cs-code" className="min-w-72 flex-1"><Input ref={input} id="cs-code" autoFocus value={code} onChange={(e) => setCode(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void scan(); } }} /></Field>
        <Field label="Qtd." htmlFor="cs-qty"><Input id="cs-qty" className="w-20" inputMode="numeric" value={qty} onChange={(e) => setQty(e.target.value)} /></Field>
        <Button onClick={() => void scan()}><ScanLine />Somar</Button>
        {last && <span className="text-[12px] text-success">{last}</span>}
      </div>}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[13px]">
        <span className="text-muted">{counted} de {items.length} produtos contados · {items.filter((i) => i.counted !== null && i.counted !== i.expected).length} divergência(s)</span>
        <div className="flex gap-2">
          <NativeSelect aria-label="Filtro" className="h-8 w-44" value={filter} onChange={(e) => setFilter(e.target.value as typeof filter)}><option value="todos">Todos</option><option value="pendentes">Não contados</option><option value="divergentes">Com divergência</option></NativeSelect>
          {open && canClose && <><ConfirmAction danger title="Cancelar inventário?" description="Nenhum saldo será alterado." confirmLabel="Cancelar inventário" onConfirm={() => run(cancelCount(countId)).then(() => undefined)} trigger={<Button size="sm" variant="ghost"><XCircle />Cancelar</Button>} />
            <ConfirmAction title="Fechar inventário e ajustar saldos?" confirmLabel="Fechar e ajustar"
              description="Cada diferença vira um movimento de inventário. Vendas feitas depois da contagem de cada item são preservadas. Não pode ser desfeito (correções exigem novo ajuste)."
              onConfirm={() => run(closeCount(countId)).then(() => undefined)} trigger={<Button size="sm"><CheckCircle2 />Fechar inventário</Button>} /></>}
        </div>
      </div>
      <div className="max-h-[60vh] overflow-auto rounded-lg border border-border"><table className="w-full text-sm">
        <thead className="sticky top-0 bg-surface-2 text-left text-[12px] text-muted"><tr><th className="px-3 py-2 font-medium">Produto</th><th className="px-3 py-2 text-right font-medium">Sistema (na abertura)</th><th className="px-3 py-2 text-right font-medium">Contado</th><th className="px-3 py-2 text-right font-medium">Diferença</th></tr></thead>
        <tbody className="divide-y divide-border bg-surface">{rows.slice(0, 1500).map((i) => { const d = i.counted === null ? null : i.counted - i.expected; return <tr key={i.product_id}>
          <td className="px-3 py-1.5">{i.name}<span className="block text-[11px] text-muted">{[i.sku, i.size, i.color].filter(Boolean).join(" · ")}</span></td>
          <td className="px-3 py-1.5 text-right tabular">{i.expected}</td>
          <td className="px-3 py-1.5 text-right">{open ? <CountInput countId={countId} productId={i.product_id} value={i.counted} /> : <span className="tabular">{i.counted ?? "—"}</span>}</td>
          <td className={`px-3 py-1.5 text-right tabular ${d ? (d > 0 ? "text-success" : "text-danger") : "text-muted"}`}>{d === null ? "—" : d > 0 ? `+${d}` : d}</td></tr>; })}</tbody></table></div>
    </div>
  );
}

function CountInput({ countId, productId, value }: { countId: string; productId: string; value: number | null }) {
  const router = useRouter();
  const [v, setV] = React.useState(value === null ? "" : String(value));
  return <Input aria-label="Contado" className="ml-auto h-8 w-20 text-right" inputMode="numeric" value={v} onChange={(e) => setV(e.target.value)}
    onBlur={async () => { if (v === "" || Number(v) === value) return; const r = await countItem(countId, productId, Number(v), false); if (!r.ok) toast.error(r.error); else router.refresh(); }} />;
}
