"use client";
import Link from "next/link";
import { useRouter, useSearchParams, usePathname } from "next/navigation";
import { Plus } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/input";
import { DataTable } from "@/components/ui/data-table";
import { formatBRL, formatDate } from "@/lib/format";
import { PO_STATUS } from "@/lib/purchasing/types";

export interface OrderRow { id: string; code: string; status: string; order_date: string; expected_delivery_date: string | null; total: number; supplier: string; collection: string | null }

export function OrdersView({ rows, canCreate, today }: { rows: OrderRow[]; canCreate: boolean; today: string }) {
  const router = useRouter(); const pathname = usePathname(); const sp = useSearchParams();
  return (
    <DataTable rows={rows} rowKey={(r) => r.id} exportName="pedidos-de-compra" searchPlaceholder="Código, fornecedor, coleção…" pageSize={30}
      emptyTitle="Nenhum pedido" emptyDescription="Crie o primeiro pedido de compra."
      toolbar={<>
        <NativeSelect className="h-8 w-48" value={sp.get("status") ?? "todos"} aria-label="Status"
          onChange={(e) => { const p = new URLSearchParams(sp.toString()); p.set("status", e.target.value); router.push(`${pathname}?${p}`); }}>
          <option value="todos">Todos</option><option value="em_andamento">Em andamento</option>
          {Object.entries(PO_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
        </NativeSelect>
        {canCreate && <Button asChild size="sm"><Link href="/compras/pedidos/novo"><Plus />Novo pedido</Link></Button>}
      </>}
      columns={[
        { key: "code", header: "Pedido", sortable: true, value: (r) => r.code, cell: (r) => <Link href={`/compras/pedidos/${r.id}`} className="font-medium hover:underline">{r.code}</Link> },
        { key: "supplier", header: "Fornecedor", sortable: true, value: (r) => r.supplier, cell: (r) => r.supplier },
        { key: "collection", header: "Coleção", value: (r) => r.collection, cell: (r) => <span className="text-muted">{r.collection ?? "—"}</span> },
        { key: "date", header: "Data", sortable: true, value: (r) => r.order_date, cell: (r) => <span className="tabular">{formatDate(r.order_date)}</span> },
        { key: "exp", header: "Entrega prevista", sortable: true, value: (r) => r.expected_delivery_date, cell: (r) => {
          const late = r.expected_delivery_date && r.expected_delivery_date < today && ["aprovado", "parcialmente_recebido"].includes(r.status);
          return <span className={`tabular ${late ? "text-danger" : ""}`}>{formatDate(r.expected_delivery_date)}{late ? " · atrasada" : ""}</span>;
        } },
        { key: "total", header: "Total", align: "right", sortable: true, value: (r) => r.total, cell: (r) => formatBRL(r.total) },
        { key: "status", header: "Status", value: (r) => PO_STATUS[r.status]?.label, cell: (r) => <Badge variant={PO_STATUS[r.status]?.v}>{PO_STATUS[r.status]?.label}</Badge> },
      ]} />
  );
}
