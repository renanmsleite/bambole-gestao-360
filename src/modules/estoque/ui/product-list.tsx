"use client";
import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Plus, Layers } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { NativeSelect } from "@/components/ui/input";
import { DataTable, type Column } from "@/components/ui/data-table";
import { formatBRL, toNumber } from "@/lib/format";
import { AGE_BUCKETS, SIZES } from "@/lib/stock";
import { StockFormButton } from "@/modules/estoque/ui/form";
import { gradeFields, productFields } from "@/modules/estoque/ui/fields";

type M = { product_id: string; name: string; sku: string | null; barcode: string | null; brand_id: string | null; brand: string | null; category: string | null; model_code: string | null;
  size: string | null; color: string | null; active: boolean; cost: number | null; price: number | null; promo_price: number | null; qty: number; reserved: number; available: number; min_qty: number;
  sold_90: number; age_days: number | null; coverage_days: number | null; abc: string };
type Opts = { brands: { id: string; name: string }[]; suppliers: { id: string; name: string }[]; collections: { id: string; name: string }[]; categories: string[]; subcategories: string[] };
const bucket = (d: number | null) => d === null ? null : d <= 30 ? AGE_BUCKETS[0] : d <= 60 ? AGE_BUCKETS[1] : d <= 90 ? AGE_BUCKETS[2] : d <= 180 ? AGE_BUCKETS[3] : AGE_BUCKETS[4];

export function ProductList({ rows, options, initial, canCreate, costs }: { rows: M[]; options: Opts; initial: Record<string, string | undefined>; canCreate: boolean; costs: boolean }) {
  const router = useRouter();
  const [f, setF] = React.useState<Record<string, string>>(Object.fromEntries(Object.entries(initial).filter(([, v]) => v)) as Record<string, string>);
  const set = (k: string, v: string) => setF((x) => { const n = { ...x }; if (v) n[k] = v; else delete n[k]; return n; });
  const list = React.useMemo(() => rows.filter((r) =>
    (f.status === "todos" || (f.status === "inativos" ? !r.active : r.active)) &&
    (!f.marca || r.brand_id === f.marca) && (!f.categoria || r.category === f.categoria) && (!f.tamanho || r.size === f.tamanho) && (!f.abc || r.abc === f.abc) &&
    (!f.modelo || r.model_code === f.modelo) && (!f.idade || bucket(r.age_days) === f.idade) &&
    (!f.situacao || (f.situacao === "com" ? r.qty > 0 : f.situacao === "zerado" ? r.qty <= 0 : f.situacao === "minimo" ? r.min_qty > 0 && r.available <= r.min_qty : f.situacao === "reservado" ? r.reserved > 0 : true))
  ), [rows, f]);
  const cols: Column<M>[] = [
    { key: "name", header: "Produto", sortable: true, value: (r) => `${r.name} ${r.sku ?? ""} ${r.barcode ?? ""}`, cell: (r) => <div><Link href={`/estoque/produtos/${r.product_id}`} className="font-medium hover:underline">{r.name}</Link>
      <div className="text-[11px] text-muted">{[r.sku, r.brand, r.size ? `tam. ${r.size}` : null, r.color].filter(Boolean).join(" · ")}{!r.active && " · inativo"}</div></div> },
    { key: "qty", header: "Estoque", align: "right", sortable: true, value: (r) => r.qty, cell: (r) => <span className={`tabular ${r.qty < 0 ? "text-danger" : ""}`}>{r.qty}{r.reserved > 0 && <span className="block text-[11px] text-muted">{r.reserved} reserv.</span>}</span> },
    ...(costs ? [{ key: "cost", header: "Custo", align: "right", sortable: true, value: (r: M) => toNumber(r.cost), cell: (r: M) => <span className="tabular">{r.cost === null ? "—" : formatBRL(r.cost)}</span> } as Column<M>] : []),
    { key: "price", header: "Preço", align: "right", sortable: true, value: (r) => toNumber(r.price), cell: (r) => <span className="tabular">{r.price === null ? "—" : formatBRL(r.price)}{r.promo_price !== null && <span className="block text-[11px] text-success">promo {formatBRL(r.promo_price)}</span>}</span> },
    { key: "sold", header: "Vendas 90d", align: "right", sortable: true, value: (r) => r.sold_90, cell: (r) => <span className="tabular">{r.sold_90}</span> },
    { key: "cov", header: "Cobertura", align: "right", sortable: true, value: (r) => r.coverage_days ?? 99999, cell: (r) => <span className="tabular">{r.coverage_days === null ? "—" : `${r.coverage_days}d`}</span> },
    { key: "age", header: "Idade", align: "right", sortable: true, value: (r) => r.age_days ?? -1, cell: (r) => <span className={`tabular ${(r.age_days ?? 0) > 90 ? "text-warning" : ""}`}>{r.age_days === null ? "—" : `${r.age_days}d`}</span> },
    { key: "abc", header: "ABC", value: (r) => r.abc, cell: (r) => <Badge variant={r.abc === "A" ? "success" : r.abc === "B" ? "info" : "outline"}>{r.abc}</Badge> },
  ];
  return (
    <div className="grid gap-3">
      <div className="grid grid-cols-2 gap-2 rounded-lg border border-border bg-surface p-3 md:grid-cols-4 lg:grid-cols-8">
        <NativeSelect aria-label="Marca" value={f.marca ?? ""} onChange={(e) => set("marca", e.target.value)}><option value="">Todas as marcas</option>{options.brands.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</NativeSelect>
        <NativeSelect aria-label="Categoria" value={f.categoria ?? ""} onChange={(e) => set("categoria", e.target.value)}><option value="">Todas as categorias</option>{options.categories.map((c) => <option key={c}>{c}</option>)}</NativeSelect>
        <NativeSelect aria-label="Tamanho" value={f.tamanho ?? ""} onChange={(e) => set("tamanho", e.target.value)}><option value="">Todos os tamanhos</option>{SIZES.map((x) => <option key={x}>{x}</option>)}</NativeSelect>
        <NativeSelect aria-label="Curva ABC" value={f.abc ?? ""} onChange={(e) => set("abc", e.target.value)}><option value="">Curva ABC</option><option>A</option><option>B</option><option>C</option></NativeSelect>
        <NativeSelect aria-label="Idade" value={f.idade ?? ""} onChange={(e) => set("idade", e.target.value)}><option value="">Qualquer idade</option>{AGE_BUCKETS.map((a) => <option key={a}>{a}</option>)}</NativeSelect>
        <NativeSelect aria-label="Situação" value={f.situacao ?? ""} onChange={(e) => set("situacao", e.target.value)}><option value="">Qualquer saldo</option><option value="com">Com estoque</option><option value="zerado">Zerado/negativo</option><option value="minimo">Abaixo do mínimo</option><option value="reservado">Com reserva</option></NativeSelect>
        <NativeSelect aria-label="Status" value={f.status ?? ""} onChange={(e) => set("status", e.target.value)}><option value="">Ativos</option><option value="inativos">Inativos</option><option value="todos">Todos</option></NativeSelect>
        <div className="flex items-center justify-end gap-2 text-[12px] text-muted">{list.length} de {rows.length}<Button size="sm" variant="ghost" onClick={() => setF({})}>Limpar</Button></div>
        {f.modelo && <div className="col-span-full text-[12px]">Modelo <Badge variant="outline">{f.modelo}</Badge> <button className="underline" onClick={() => set("modelo", "")}>remover</button></div>}
      </div>
      <DataTable rows={list} columns={cols} rowKey={(r) => r.product_id} exportName="produtos" searchPlaceholder="Nome, SKU, código de barras…" emptyTitle="Nenhum produto com estes filtros"
        toolbar={canCreate ? <div className="flex gap-2">
          <StockFormButton action="grade" title="Nova grade (tamanhos × cores)" fields={gradeFields(options, costs)} trigger={<Button size="sm" variant="outline"><Layers />Nova grade</Button>}
            note={<p className="text-[12px] text-muted">Cria uma variação por tamanho e cor, com SKU derivado (ex.: KY-MOL-01-4-ROSA) e o mesmo código de modelo. Quantidades entram por Movimentações › Entrada.</p>}
            onSaved={() => router.refresh()} />
          <StockFormButton action="product" title="Novo produto" fields={productFields(options, costs)} trigger={<Button size="sm"><Plus />Novo produto</Button>} onSaved={(id) => router.push(`/estoque/produtos/${id}`)} />
        </div> : undefined} />
    </div>
  );
}
