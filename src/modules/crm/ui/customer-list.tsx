"use client";
import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Plus, Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { NativeSelect, Input } from "@/components/ui/input";
import { DataTable, type Column } from "@/components/ui/data-table";
import { formatBRL, formatDate, toNumber } from "@/lib/format";
import { AUTO_SEGMENTS, matchSegment, RFM_SEGMENTS, SPEND_BANDS, type SegmentRules, type StatRow } from "@/lib/crm";
import { downloadCSV, toCSV } from "@/lib/csv";
import { CrmFormButton } from "@/modules/crm/ui/form";
import { customerFields, SIZES } from "@/modules/crm/ui/fields";

export type ListRow = StatRow & { registered_on: string; last_purchase: string | null; avg_ticket: number | string | null };
type Opts = { brands: { id: string; name: string }[]; channels: { id: string; name: string }[]; categories: string[]; segments: { id: string; name: string; rules: unknown }[] };

export function CustomerList({ rows, options, initial, canCreate, canExport }: { rows: ListRow[]; options: Opts; initial: SegmentRules & { segment?: string | null }; canCreate: boolean; canExport: boolean }) {
  const router = useRouter();
  const [f, setF] = React.useState<SegmentRules & { segment?: string | null; band?: string }>(initial);
  const set = (k: string, v: string | boolean) => setF({ ...f, [k]: v === "" ? null : v });
  const custom = f.segment ? (options.segments.find((s) => s.id === f.segment)?.rules as SegmentRules | undefined) : undefined;
  const band = SPEND_BANDS.find((b) => b[0] === f.band);
  const filtered = React.useMemo(() => rows.filter((r) => matchSegment(r, { ...f, ...(band ? { min_spent: band[1], max_spent: band[2] } : {}) }) && (!custom || matchSegment(r, custom))), [rows, f, custom, band]);
  const cities = React.useMemo(() => [...new Set(rows.map((r) => r.city).filter(Boolean) as string[])].sort((a, b) => a.localeCompare(b, "pt-BR")), [rows]);
  const cols: Column<ListRow>[] = [
    { key: "name", header: "Cliente", value: (r) => r.name, sortable: true, cell: (r) => <div><Link href={`/clientes/${r.customer_id}`} className="font-medium hover:underline">{r.name}</Link>
      <div className="text-[11px] text-muted">{[r.city, r.phone].filter(Boolean).join(" · ")}</div></div> },
    { key: "orders", header: "Compras", align: "right", sortable: true, value: (r) => r.orders, cell: (r) => <span className="tabular">{r.orders}</span> },
    { key: "total", header: "Total", align: "right", sortable: true, value: (r) => toNumber(r.total_spent), cell: (r) => <span className="tabular">{formatBRL(r.total_spent)}</span> },
    { key: "last", header: "Última compra", sortable: true, value: (r) => r.last_purchase ?? "", cell: (r) => r.last_purchase ? <span className="tabular">{formatDate(r.last_purchase)} <span className="text-muted">({r.days_since}d)</span></span> : <span className="text-muted">—</span> },
    { key: "brands", header: "Marcas", value: (r) => r.top_brands.map((b) => b.nome).join(", "), cell: (r) => <span className="text-[12px]">{r.top_brands.map((b) => b.nome).join(", ") || "—"}</span> },
    { key: "rfm", header: "RFM", value: (r) => r.rfm_segment, cell: (r) => <Badge variant="outline">{r.rfm_segment}</Badge> },
    { key: "consent", header: "Ofertas", value: (r) => (r.marketing_consent ? "sim" : "não"), cell: (r) => r.marketing_consent ? <Badge variant="success">aceita</Badge> : <span className="text-[12px] text-muted">não</span> },
  ];
  const exportConsenting = () => {
    const list = filtered.filter((r) => r.marketing_consent);
    downloadCSV(`publico-consentido-${new Date().toISOString().slice(0, 10)}.csv`, toCSV(["nome", "telefone", "email", "cidade", "marcas", "tamanhos", "grupo_rfm"],
      list.map((r) => [r.name, r.phone, r.email, r.city, r.top_brands.map((b) => b.nome).join("; "), [...new Set([...(r.usual_sizes ?? []), ...r.top_sizes.map((z) => z.nome)])].join("; "), r.rfm_segment])));
  };
  return (
    <div className="grid gap-3">
      <div className="grid grid-cols-2 gap-2 rounded-lg border border-border bg-surface p-3 md:grid-cols-4 lg:grid-cols-8">
        <NativeSelect aria-label="Segmento" value={f.auto ?? ""} onChange={(e) => set("auto", e.target.value)}><option value="">Todos os segmentos</option>{Object.entries(AUTO_SEGMENTS).map(([k, v]) => <option key={k} value={k}>{v.l}</option>)}</NativeSelect>
        <NativeSelect aria-label="RFM" value={f.rfm ?? ""} onChange={(e) => set("rfm", e.target.value)}><option value="">Todo RFM</option>{Object.keys(RFM_SEGMENTS).map((k) => <option key={k}>{k}</option>)}</NativeSelect>
        <NativeSelect aria-label="Marca" value={f.brand_id ?? ""} onChange={(e) => set("brand_id", e.target.value)}><option value="">Todas as marcas</option>{options.brands.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</NativeSelect>
        <NativeSelect aria-label="Tamanho" value={f.size ?? ""} onChange={(e) => set("size", e.target.value)}><option value="">Todos os tamanhos</option>{SIZES.map((s) => <option key={s}>{s}</option>)}</NativeSelect>
        <NativeSelect aria-label="Categoria" value={f.category ?? ""} onChange={(e) => set("category", e.target.value)}><option value="">Todas as categorias</option>{options.categories.map((c) => <option key={c}>{c}</option>)}</NativeSelect>
        <NativeSelect aria-label="Cidade" value={f.city ?? ""} onChange={(e) => set("city", e.target.value)}><option value="">Todas as cidades</option>{cities.map((c) => <option key={c}>{c}</option>)}</NativeSelect>
        <NativeSelect aria-label="Faixa de gasto" value={f.band ?? ""} onChange={(e) => set("band", e.target.value)}><option value="">Qualquer gasto</option>{SPEND_BANDS.map((b) => <option key={b[0]}>{b[0]}</option>)}</NativeSelect>
        <NativeSelect aria-label="Segmento personalizado" value={f.segment ?? ""} onChange={(e) => set("segment", e.target.value)}><option value="">Segmento salvo…</option>{options.segments.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</NativeSelect>
        <label className="col-span-2 flex items-center gap-2 text-[13px]"><input type="checkbox" checked={Boolean(f.consent)} onChange={(e) => set("consent", e.target.checked)} />Só quem aceita ofertas</label>
        <div className="col-span-2 flex items-center gap-2 text-[13px]">Sem comprar há<Input aria-label="Dias mínimos" className="h-8 w-16" inputMode="numeric" value={f.min_days ?? ""} onChange={(e) => setF({ ...f, min_days: e.target.value ? Number(e.target.value) : null })} />dias ou mais</div>
        <div className="col-span-2 flex items-center justify-end gap-2 lg:col-span-4"><span className="text-[12px] text-muted">{filtered.length} de {rows.length}</span>
          <Button size="sm" variant="ghost" onClick={() => setF({})}>Limpar filtros</Button></div>
      </div>
      <DataTable rows={filtered} columns={cols} rowKey={(r) => r.customer_id} exportName={canExport ? "clientes" : undefined} searchPlaceholder="Nome, telefone, cidade…"
        emptyTitle="Nenhum cliente com estes filtros"
        toolbar={<div className="flex gap-2">
          {canExport && <Button size="sm" variant="outline" onClick={exportConsenting} title="Para campanhas: só quem consentiu receber ofertas"><Download />Público consentido</Button>}
          {canCreate && <CrmFormButton action="customer" title="Novo cliente" fields={customerFields(options)} trigger={<Button size="sm"><Plus />Novo cliente</Button>}
            onSaved={(id) => router.push(`/clientes/${id}`)} />}
        </div>} />
    </div>
  );
}
