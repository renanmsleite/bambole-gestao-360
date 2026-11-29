"use client";
import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { DataTable } from "@/components/ui/data-table";
import { formatBRL, toNumber } from "@/lib/format";
import type { SupplierMetric } from "@/lib/purchasing/types";
import { SupplierForm, emptySupplier } from "./supplier-form";

export interface SupplierRow { id: string; name: string; legal_name: string | null; document: string | null; city: string | null; active: boolean; brands: string[]; reps: string[]; regional_exclusivity: boolean }

export function SuppliersView({ rows, metrics, brands, reps, canCreate }: { rows: SupplierRow[]; metrics: Record<string, SupplierMetric>; brands: { id: string; name: string }[]; reps: { id: string; name: string }[]; canCreate: boolean }) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const m = (id: string) => metrics[id];
  return (
    <>
      <DataTable rows={rows} rowKey={(r) => r.id} exportName="fornecedores" searchPlaceholder="Nome, razão social, CNPJ, marca…"
        toolbar={canCreate ? <Button size="sm" onClick={() => setOpen(true)}><Plus />Novo fornecedor</Button> : undefined}
        emptyTitle="Nenhum fornecedor cadastrado" emptyDescription="Cadastre os fornecedores e vincule as marcas que eles representam."
        columns={[
          { key: "name", header: "Fornecedor", sortable: true, value: (r) => `${r.name} ${r.legal_name ?? ""} ${r.document ?? ""}`, cell: (r) => (
            <Link href={`/compras/fornecedores/${r.id}`} className="block hover:underline"><span className={`font-medium ${r.active ? "" : "text-subtle line-through"}`}>{r.name}</span>
              <span className="block text-[11px] text-subtle">{r.legal_name ?? "—"}{r.city ? ` · ${r.city}` : ""}</span></Link>) },
          { key: "brands", header: "Marcas", value: (r) => r.brands.join(", "), cell: (r) => r.brands.length ? <span className="text-[13px]">{r.brands.join(", ")}</span> : <span className="text-[12px] text-warning">sem marca vinculada</span> },
          { key: "reps", header: "Representante", value: (r) => r.reps.join(", "), cell: (r) => <span className="text-[13px] text-muted">{r.reps.join(", ") || "—"}</span> },
          { key: "comprado", header: "Comprado (12m)", align: "right", sortable: true, value: (r) => toNumber(m(r.id)?.total_comprado), cell: (r) => formatBRL(m(r.id)?.total_comprado) },
          { key: "vendido", header: "Vendido (12m)", align: "right", sortable: true, value: (r) => toNumber(m(r.id)?.total_vendido), cell: (r) => m(r.id)?.total_vendido === null ? <span className="text-[12px] text-subtle">indisponível</span> : formatBRL(m(r.id)?.total_vendido) },
          { key: "aberto", header: "Em aberto", align: "right", sortable: true, value: (r) => toNumber(m(r.id)?.valor_em_aberto), cell: (r) => m(r.id)?.valor_em_aberto === null ? "—" : formatBRL(m(r.id)?.valor_em_aberto) },
          { key: "vencido", header: "Vencido", align: "right", sortable: true, value: (r) => toNumber(m(r.id)?.valor_vencido), cell: (r) => toNumber(m(r.id)?.valor_vencido) > 0 ? <span className="text-danger">{formatBRL(m(r.id)?.valor_vencido)}</span> : "—" },
          { key: "flags", header: "", cell: (r) => r.regional_exclusivity ? <Badge variant="accent">Exclusividade</Badge> : null },
        ]} />
      <Dialog open={open} onOpenChange={setOpen}>
        {open && <DialogContent title="Novo fornecedor" className="max-w-3xl">
          <SupplierForm supplier={emptySupplier} brands={brands} reps={reps} onDone={(id) => { setOpen(false); if (id) router.push(`/compras/fornecedores/${id}`); }} />
        </DialogContent>}
      </Dialog>
    </>
  );
}
