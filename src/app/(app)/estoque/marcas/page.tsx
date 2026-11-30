import type { Metadata } from "next";
import Link from "next/link";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { formatBRL, toNumber } from "@/lib/format";
import { EmptyState } from "@/components/ui/empty-state";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { loadStockOptions } from "@/modules/estoque/queries";
import { UnitFilter } from "@/modules/estoque/ui/unit-filter";

export const metadata: Metadata = { title: "Marcas" };
type B = { brand_id: string; marca: string; pecas: number; produtos_estoque: number; estoque_custo: number | null; estoque_venda: number | null; compras_12m: number | null; faturamento_12m: number; faturamento_90d: number;
  lucro_bruto_12m: number | null; margem_pct: number | null; giro_12m: number | null; gmroi: number | null; sell_through_90: number | null; demanda_dia: number; vendidas_90: number; cobertura_dias: number | null;
  parado_custo: number | null; parado_pecas: number; parado_pct: number | null; repor_pecas: number; repor_custo: number | null; clientes_interessados: number | null };
const n = (v: number | null | undefined, suf = "") => (v === null || v === undefined ? "—" : `${String(v).replace(".", ",")}${suf}`);

export default async function BrandsPage({ searchParams }: { searchParams: Promise<{ unidade?: string }> }) {
  const { unidade } = await searchParams;
  const s = await getSession();
  const supabase = await createClient();
  const [{ data, error }, opts] = await Promise.all([supabase.rpc("get_stock_brands", { p_org: s.org.id, p_unit: unidade ?? null }), loadStockOptions(s.org.id)]);
  if (error || !data) return <EmptyState title="Não foi possível carregar as marcas" />;
  const rows = data as B[];
  const costs = can(s.permissions, "estoque.custos");
  const cols: [string, (b: B) => React.ReactNode, boolean?][] = [
    ["Investimento em estoque", (b) => costs ? formatBRL(b.estoque_custo ?? 0) : "—", true], ["Compras 12m", (b) => b.compras_12m === null ? "—" : formatBRL(b.compras_12m), true],
    ["Faturamento 12m", (b) => formatBRL(b.faturamento_12m)], ["Lucro bruto 12m", (b) => b.lucro_bruto_12m === null ? "—" : formatBRL(b.lucro_bruto_12m), true],
    ["Margem bruta", (b) => n(b.margem_pct, "%"), true], ["Giro 12m", (b) => n(b.giro_12m, "×"), true], ["GMROI", (b) => n(b.gmroi), true],
    ["Sell-through 90d", (b) => n(b.sell_through_90, "%")], ["Demanda (peças/dia)", (b) => n(b.demanda_dia)], ["Cobertura", (b) => b.cobertura_dias === null ? "—" : `${b.cobertura_dias} dias`],
    ["Peças / parado", (b) => `${b.pecas} / ${b.parado_pecas}${b.parado_pct !== null ? ` (${n(b.parado_pct, "%")})` : ""}`], ["Estoque parado a custo", (b) => costs ? formatBRL(b.parado_custo ?? 0) : "—", true],
    ["Reposição necessária", (b) => b.repor_pecas ? `${b.repor_pecas} peças${costs && b.repor_custo ? ` · ${formatBRL(b.repor_custo)}` : ""}` : "—"],
    ["Clientes que preferem", (b) => b.clientes_interessados ?? "—"],
  ];
  const tot = rows.reduce((a, b) => a + toNumber(b.faturamento_12m), 0);
  return (
    <div className="grid gap-3">
      <UnitFilter units={opts.units} value={unidade ?? null} />
      <Card><CardHeader><div><CardTitle>Comparativo por marca</CardTitle><CardDescription>Todas as marcas ativas, inclusive sem estoque ou vendas. Margem, giro e GMROI só aparecem com custo em pelo menos 80% das vendas da marca. GMROI = lucro bruto 12m ÷ estoque a custo.</CardDescription></div></CardHeader>
        <CardContent className="overflow-x-auto pt-2"><table className="w-full min-w-[1100px] text-[13px]">
          <thead className="text-left text-[12px] text-muted"><tr><th className="sticky left-0 bg-surface py-1.5 pr-3 font-medium">Marca</th>{cols.filter((c) => costs || !c[2]).map(([h]) => <th key={h} className="py-1.5 pl-3 text-right font-medium">{h}</th>)}</tr></thead>
          <tbody className="divide-y divide-border">{rows.map((b) => <tr key={b.brand_id}>
            <td className="sticky left-0 bg-surface py-2 pr-3"><Link href={`/estoque/produtos?marca=${b.brand_id}`} className="font-medium hover:underline">{b.marca}</Link>{tot > 0 && <span className="block text-[11px] text-muted">{Math.round((100 * toNumber(b.faturamento_12m)) / tot)}% do faturamento</span>}</td>
            {cols.filter((c) => costs || !c[2]).map(([h, f]) => <td key={h} className="py-2 pl-3 text-right tabular">{f(b)}</td>)}</tr>)}</tbody></table></CardContent></Card>
    </div>
  );
}
