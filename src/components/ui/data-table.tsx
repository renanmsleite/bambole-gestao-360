"use client";
import * as React from "react";
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Download, Search } from "lucide-react";
import { Button } from "./button";
import { Input } from "./input";
import { EmptyState } from "./empty-state";
import { toCSV, downloadCSV } from "@/lib/csv";
import { cn } from "@/lib/utils";

export interface Column<T> {
  key: string;
  header: string;
  cell: (row: T) => React.ReactNode;
  /** Valor usado em ordenação, busca e exportação. */
  value?: (row: T) => string | number | null | undefined;
  align?: "left" | "right";
  sortable?: boolean;
  className?: string;
}

/** Tabela padrão: pesquisa, ordenação, paginação e exportação CSV. */
export function DataTable<T>({ rows, columns, rowKey, searchPlaceholder = "Pesquisar…", exportName, pageSize = 20,
  emptyTitle = "Nenhum registro", emptyDescription, toolbar }: {
  rows: T[]; columns: Column<T>[]; rowKey: (row: T) => string; searchPlaceholder?: string; exportName?: string;
  pageSize?: number; emptyTitle?: string; emptyDescription?: string; toolbar?: React.ReactNode;
}) {
  const [query, setQuery] = React.useState("");
  const [sort, setSort] = React.useState<{ key: string; dir: "asc" | "desc" } | null>(null);
  const [page, setPage] = React.useState(0);

  const filtered = React.useMemo(() => {
    const q = query.trim().toLocaleLowerCase("pt-BR");
    let out = !q ? rows : rows.filter((r) =>
      columns.some((c) => String(c.value?.(r) ?? "").toLocaleLowerCase("pt-BR").includes(q)));
    if (sort) {
      const col = columns.find((c) => c.key === sort.key);
      if (col?.value) {
        out = [...out].sort((a, b) => {
          const va = col.value!(a) ?? "", vb = col.value!(b) ?? "";
          const cmp = typeof va === "number" && typeof vb === "number" ? va - vb : String(va).localeCompare(String(vb), "pt-BR");
          return sort.dir === "asc" ? cmp : -cmp;
        });
      }
    }
    return out;
  }, [rows, columns, query, sort]);

  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const current = Math.min(page, pages - 1);
  const visible = filtered.slice(current * pageSize, current * pageSize + pageSize);

  const exportCsv = () => {
    const cols = columns.filter((c) => c.value);
    downloadCSV(`${exportName}.csv`, toCSV(cols.map((c) => c.header), filtered.map((r) => cols.map((c) => c.value!(r)))));
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full sm:max-w-xs">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-subtle" />
          <Input value={query} onChange={(e) => { setQuery(e.target.value); setPage(0); }} placeholder={searchPlaceholder} className="pl-8" aria-label="Pesquisar" />
        </div>
        <div className="flex items-center gap-2">
          {toolbar}
          {exportName && <Button variant="outline" size="sm" onClick={exportCsv} disabled={!filtered.length}><Download />Exportar CSV</Button>}
        </div>
      </div>
      {filtered.length === 0 ? (
        <EmptyState title={query ? "Nada encontrado para a pesquisa" : emptyTitle} description={query ? undefined : emptyDescription} compact />
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border">
          <table className="w-full text-sm">
            <thead className="bg-surface-2/60 text-left text-[12px] text-muted">
              <tr>
                {columns.map((c) => (
                  <th key={c.key} scope="col" className={cn("whitespace-nowrap px-3 py-2.5 font-medium", c.align === "right" && "text-right", c.className)}>
                    {c.sortable && c.value ? (
                      <button className="inline-flex items-center gap-1 hover:text-foreground"
                        onClick={() => setSort((s) => s?.key === c.key ? { key: c.key, dir: s.dir === "asc" ? "desc" : "asc" } : { key: c.key, dir: "asc" })}>
                        {c.header}
                        {sort?.key === c.key && (sort.dir === "asc" ? <ArrowUp className="size-3" /> : <ArrowDown className="size-3" />)}
                      </button>
                    ) : c.header}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-border bg-surface">
              {visible.map((r) => (
                <tr key={rowKey(r)} className="hover:bg-surface-2/40">
                  {columns.map((c) => (
                    <td key={c.key} className={cn("px-3 py-2.5 align-middle", c.align === "right" && "text-right tabular", c.className)}>{c.cell(r)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {filtered.length > pageSize && (
        <div className="flex items-center justify-between text-[13px] text-muted">
          <span>{filtered.length} registros · página {current + 1} de {pages}</span>
          <div className="flex gap-1">
            <Button variant="outline" size="icon" className="size-8" onClick={() => setPage(current - 1)} disabled={current === 0} aria-label="Página anterior"><ChevronLeft /></Button>
            <Button variant="outline" size="icon" className="size-8" onClick={() => setPage(current + 1)} disabled={current >= pages - 1} aria-label="Próxima página"><ChevronRight /></Button>
          </div>
        </div>
      )}
    </div>
  );
}
