"use client";
import * as React from "react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { DataTable } from "@/components/ui/data-table";
import { formatDateTime } from "@/lib/format";

type Log = { id: string; table_name: string; record_id: string | null; action: string; actor: string; changed: string[] | null;
  old_data: Record<string, unknown> | null; new_data: Record<string, unknown> | null; created_at: string };

const TABLES: Record<string, string> = {
  organizations: "Empresa", units: "Unidade", memberships: "Usuário", role_permissions: "Permissão de perfil", member_permissions: "Exceção de permissão",
  sales_channels: "Canal", brands: "Marca", customers: "Cliente", products: "Produto", stock_levels: "Estoque", sales: "Venda", sale_items: "Item de venda",
  financial_accounts: "Conta financeira", financial_categories: "Categoria", financial_groups: "Grupo de contas", daily_sales: "Vendas do dia", sales_notebooks: "Controle à parte", sales_notebook_days: "Dia do controle à parte", financial_entries: "Lançamento financeiro", campaigns: "Campanha",
  tasks: "Tarefa", sales_goals: "Meta", attachments: "Anexo",
};
const ACTION: Record<string, { label: string; v: "success" | "info" | "danger" }> = {
  INSERT: { label: "Criação", v: "success" }, UPDATE: { label: "Alteração", v: "info" }, DELETE: { label: "Exclusão", v: "danger" },
};

export function AuditTable({ rows, nextCursor, canExport, isFirstPage }: { rows: Log[]; nextCursor: string | null; canExport: boolean; isFirstPage: boolean }) {
  const [detail, setDetail] = React.useState<Log | null>(null);
  return (
    <>
      <p className="mb-4 text-sm text-muted">Registro imutável de criações, alterações e exclusões. Ninguém, nem o proprietário, consegue editar ou apagar estes registros pela aplicação.</p>
      <DataTable rows={rows} rowKey={(r) => r.id} exportName={canExport ? "auditoria" : undefined} pageSize={25} searchPlaceholder="Pesquisar por usuário, área, campo…"
        emptyTitle="Nenhum registro de auditoria"
        columns={[
          { key: "when", header: "Data e hora", value: (r) => r.created_at, sortable: true, cell: (r) => <span className="whitespace-nowrap tabular">{formatDateTime(r.created_at)}</span> },
          { key: "actor", header: "Usuário", value: (r) => r.actor, sortable: true, cell: (r) => r.actor },
          { key: "action", header: "Ação", value: (r) => ACTION[r.action]?.label, cell: (r) => <Badge variant={ACTION[r.action]?.v}>{ACTION[r.action]?.label}</Badge> },
          { key: "table", header: "Área", value: (r) => TABLES[r.table_name] ?? r.table_name, sortable: true, cell: (r) => TABLES[r.table_name] ?? r.table_name },
          { key: "changed", header: "Campos alterados", value: (r) => r.changed?.join(", "), cell: (r) => <span className="text-[12px] text-muted">{r.changed?.join(", ") ?? "—"}</span> },
          { key: "x", header: "", cell: (r) => <Button variant="ghost" size="sm" onClick={() => setDetail(r)}>Detalhes</Button> },
        ]} />
      <div className="mt-3 flex gap-2">
        {!isFirstPage && <Button asChild variant="outline" size="sm"><Link href="/configuracoes/auditoria">Mais recentes</Link></Button>}
        {nextCursor && <Button asChild variant="outline" size="sm"><Link href={`/configuracoes/auditoria?antes=${nextCursor}`}>Registros anteriores</Link></Button>}
      </div>
      <Dialog open={detail !== null} onOpenChange={(o) => !o && setDetail(null)}>
        {detail && (
          <DialogContent title={`${ACTION[detail.action]?.label} · ${TABLES[detail.table_name] ?? detail.table_name}`} description={`${detail.actor} · ${formatDateTime(detail.created_at)}`} className="max-w-2xl">
            <div className="grid gap-4 p-5 sm:grid-cols-2">
              {(["old_data", "new_data"] as const).map((k) => (
                <div key={k}>
                  <p className="mb-1.5 text-[12px] font-medium text-muted">{k === "old_data" ? "Antes" : "Depois"}</p>
                  <pre className="max-h-96 overflow-auto rounded-md bg-surface-2 p-3 font-mono text-[11px] leading-relaxed">
                    {detail[k] ? JSON.stringify(detail.changed && k ? Object.fromEntries(Object.entries(detail[k]!).filter(([f]) => !detail.changed || detail.changed.includes(f) || detail.action !== "UPDATE")) : detail[k], null, 2) : "—"}
                  </pre>
                </div>
              ))}
            </div>
          </DialogContent>
        )}
      </Dialog>
    </>
  );
}
