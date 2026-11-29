"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Pencil, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field, Input, Textarea } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { DataTable } from "@/components/ui/data-table";
import { saveBrand, toggleBrand } from "@/modules/compras/actions";
import { formatBRL } from "@/lib/format";

export interface BrandRow { id: string; name: string; notes: string | null; active: boolean; suppliers: string[]; revenue: number | null; pieces: number; purchased: number; onOrder: number; stockCost: number | null; sharePct: number | null }

export function BrandsView({ rows, canEdit, periodLabel }: { rows: BrandRow[]; canEdit: boolean; periodLabel: string }) {
  const router = useRouter();
  const [editing, setEditing] = React.useState<BrandRow | "new" | null>(null);
  const [busy, setBusy] = React.useState(false);
  const b = editing && editing !== "new" ? editing : null;
  return (
    <>
      <DataTable rows={rows} rowKey={(x) => x.id} exportName="marcas" searchPlaceholder="Marca ou fornecedor…"
        toolbar={canEdit ? <Button size="sm" onClick={() => setEditing("new")}><Plus />Nova marca</Button> : undefined}
        columns={[
          { key: "name", header: "Marca", sortable: true, value: (x) => x.name, cell: (x) => <span className={`font-medium ${x.active ? "" : "text-subtle line-through"}`}>{x.name}</span> },
          { key: "sup", header: "Fornecedor(es)", value: (x) => x.suppliers.join(", "), cell: (x) => x.suppliers.length ? <span className="text-[13px]">{x.suppliers.join(", ")}</span> : <span className="text-[12px] text-warning">sem fornecedor</span> },
          { key: "rev", header: `Vendido (${periodLabel})`, align: "right", sortable: true, value: (x) => x.revenue ?? -1, cell: (x) => x.revenue === null ? <span className="text-[12px] text-subtle">sem acesso</span> : formatBRL(x.revenue) },
          { key: "share", header: "Participação", align: "right", sortable: true, value: (x) => x.sharePct ?? -1, cell: (x) => x.sharePct === null ? "—" : `${x.sharePct.toFixed(1).replace(".", ",")}%` },
          { key: "pcs", header: "Peças", align: "right", sortable: true, value: (x) => x.pieces, cell: (x) => x.pieces },
          { key: "buy", header: `Comprado (${periodLabel})`, align: "right", sortable: true, value: (x) => x.purchased, cell: (x) => formatBRL(x.purchased) },
          { key: "oo", header: "A receber", align: "right", sortable: true, value: (x) => x.onOrder, cell: (x) => x.onOrder ? formatBRL(x.onOrder) : "—" },
          { key: "stk", header: "Estoque a custo", align: "right", value: (x) => x.stockCost ?? -1, cell: (x) => x.stockCost === null ? <span className="text-[12px] text-subtle">indisponível</span> : formatBRL(x.stockCost) },
          { key: "x", header: "", cell: (x) => canEdit && <div className="flex items-center justify-end gap-2">
            <Button variant="ghost" size="icon" className="size-8" aria-label={`Editar ${x.name}`} onClick={() => setEditing(x)}><Pencil /></Button>
            <Switch checked={x.active} aria-label={`${x.active ? "Desativar" : "Ativar"} ${x.name}`} onCheckedChange={async (v) => { const r = await toggleBrand(x.id, v); if (r.ok) { toast.success(r.message); router.refresh(); } else toast.error(r.error); }} /></div> },
        ]} />
      <p className="mt-2 text-[12px] text-subtle">O vínculo marca ↔ fornecedor é feito na ficha do fornecedor. Estoque a custo aparece quando o módulo Estoque cadastrar os produtos.</p>
      <Dialog open={editing !== null} onOpenChange={(o) => !o && setEditing(null)}>
        {editing && (
          <DialogContent title={b ? "Editar marca" : "Nova marca"}>
            <form className="grid gap-4 p-5" onSubmit={async (e) => {
              e.preventDefault(); const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
              setBusy(true); const r = await saveBrand({ id: b?.id, name: f.name!, notes: f.notes }); setBusy(false);
              if (r.ok) { toast.success(r.message); setEditing(null); router.refresh(); } else toast.error(r.error);
            }}>
              <Field label="Nome" htmlFor="b-name"><Input id="b-name" name="name" defaultValue={b?.name ?? ""} autoFocus /></Field>
              <Field label="Observações" htmlFor="b-notes"><Textarea id="b-notes" name="notes" rows={3} defaultValue={b?.notes ?? ""} placeholder="Faixa de tamanhos, público, posicionamento de preço…" /></Field>
              <div className="flex justify-end"><Button type="submit" loading={busy}>Salvar</Button></div>
            </form>
          </DialogContent>
        )}
      </Dialog>
    </>
  );
}
