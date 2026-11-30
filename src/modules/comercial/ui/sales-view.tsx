"use client";
import Link from "next/link";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { DataTable } from "@/components/ui/data-table";
import { PAYMENT_METHODS } from "@/lib/schemas";
import { formatBRL, formatDateTime } from "@/lib/format";

const PM = Object.fromEntries(PAYMENT_METHODS) as Record<string, string>;
export interface SaleRow { id: string; sold_at: string; time_known: boolean; total: number; status: string; channel: string; seller: string; customer: string; campaign: string;
  payment_method: string; installments: number; pieces: number; returned: number; source: string; external_id: string | null }

export function SalesView({ rows, canCreate }: { rows: SaleRow[]; canCreate: boolean }) {
  return (
    <DataTable rows={rows} rowKey={(r) => r.id} exportName="vendas" searchPlaceholder="Cliente, vendedor, canal, documento…"
      toolbar={canCreate ? <Button asChild size="sm"><Link href="/comercial/vendas/nova"><Plus />Registrar venda</Link></Button> : undefined}
      emptyTitle="Nenhuma venda no período" emptyDescription="Mude o período no topo da tela ou registre uma venda."
      columns={[
        { key: "d", header: "Data", sortable: true, value: (r) => r.sold_at, cell: (r) => <Link href={`/comercial/vendas/${r.id}`} className="tabular hover:underline">{r.time_known ? formatDateTime(r.sold_at) : formatDateTime(r.sold_at).slice(0, 10)}</Link> },
        { key: "c", header: "Cliente", sortable: true, value: (r) => r.customer, cell: (r) => r.customer || <span className="text-subtle">Não identificado</span> },
        { key: "ch", header: "Canal", value: (r) => r.channel, cell: (r) => r.channel || "—" },
        { key: "v", header: "Vendedor", value: (r) => r.seller, cell: (r) => r.seller || "—" },
        { key: "p", header: "Pagamento", value: (r) => PM[r.payment_method], cell: (r) => `${PM[r.payment_method] ?? r.payment_method}${r.installments > 1 ? ` ${r.installments}x` : ""}` },
        { key: "pc", header: "Peças", align: "right", sortable: true, value: (r) => r.pieces, cell: (r) => r.pieces },
        { key: "t", header: "Total", align: "right", sortable: true, value: (r) => r.total, cell: (r) => <span className={r.status === "cancelada" ? "text-subtle line-through" : "font-medium"}>{formatBRL(r.total)}</span> },
        { key: "s", header: "Situação", value: (r) => r.status, cell: (r) => r.status === "cancelada" ? <Badge variant="default">Cancelada</Badge>
            : r.returned > 0 ? <Badge variant="warning">Devolução {formatBRL(r.returned)}</Badge> : <Badge variant="success">Concluída</Badge> },
        { key: "o", header: "Origem", value: (r) => r.source, cell: (r) => r.source === "manual" ? "Manual" : <span title={r.external_id ?? ""}>ERP{r.external_id ? ` · ${r.external_id}` : ""}</span> },
      ]} />
  );
}
