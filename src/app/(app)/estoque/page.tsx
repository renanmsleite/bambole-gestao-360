import type { Metadata } from "next";
import Link from "next/link";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { formatBRL, formatDate, formatNumber, toNumber } from "@/lib/format";
import { AGE_BUCKETS } from "@/lib/stock";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Kpi } from "@/modules/central/kpi";
import { loadStockOptions } from "@/modules/estoque/queries";
import { UnitFilter } from "@/modules/estoque/ui/unit-filter";

export const metadata: Metadata = { title: "Estoque" };
type P = { product_id: string; name: string; sku: string | null; brand: string | null; size: string | null; qty: number; available?: number; min_qty?: number; sold_90: number;
  revenue_90?: number; coverage_days?: number | null; age_days?: number | null; last_sale?: string | null; abc?: string };
type O = {
  produtos: number; com_estoque: number; pecas: number; reservadas: number; negativos: number; sem_custo: number; sem_preco: number; custo_total: number | null; cobertura_custo_pct: number | null;
  venda_total: number; margem_potencial_pct: number | null; capital_parado_90: number | null; giro_12m: number | null; cmv_cobertura_pct: number | null; cobertura_dias: number | null;
  sell_through_90: number | null; vendidas_90: number; idade: { faixa: string; produtos: number; pecas: number; custo: number | null }[];
  abc: { classe: string; produtos: number; receita: number; pecas: number; custo: number | null }[]; mais_vendidos: P[]; menos_vendidos: P[]; insuficientes: P[];
  grades_incompletas: { model_code: string; nome: string; marca: string | null; com_estoque: string[]; faltando: string[]; vendidas_90: number }[];
  unidades: { unit_id: string; nome: string; pecas: number; reservadas: number; custo: number | null }[];
};
const pct = (v: number | null | undefined) => (v === null || v === undefined ? "—" : `${String(v).replace(".", ",")}%`);

export default async function StockDashboard({ searchParams }: { searchParams: Promise<{ unidade?: string }> }) {
  const { unidade } = await searchParams;
  const s = await getSession();
  const supabase = await createClient();
  const [{ data, error }, opts] = await Promise.all([supabase.rpc("get_stock_overview", { p_org: s.org.id, p_unit: unidade ?? null }), loadStockOptions(s.org.id)]);
  if (error || !data) return <EmptyState title="Não foi possível carregar o estoque" description="Tente novamente em instantes." />;
  const o = data as O;
  const costs = can(s.permissions, "estoque.custos");
  if (o.produtos === 0 && o.pecas === 0) return (
    <EmptyState title="Nenhum produto cadastrado" description="Cadastre produtos e grades, importe a planilha do ERP ou receba um pedido de compra com produtos vinculados. Os indicadores aparecem a partir dos dados reais."
      action={<div className="flex gap-3"><Link href="/estoque/produtos" className="underline">Cadastrar produtos</Link><Link href="/estoque/importacao" className="underline">Importar planilha</Link></div>} />
  );
  const maxAge = Math.max(1, ...o.idade.map((i) => i.pecas));
  const ages = AGE_BUCKETS.map((f) => o.idade.find((i) => i.faixa === f) ?? { faixa: f, produtos: 0, pecas: 0, custo: 0 });
  const abcTotal = o.abc.reduce((a, x) => a + toNumber(x.receita), 0);
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2"><UnitFilter units={opts.units} value={unidade ?? null} />
        {(o.sem_custo > 0 || o.negativos > 0 || o.sem_preco > 0) && <p className="text-[12px] text-warning">
          {[o.sem_custo ? `${o.sem_custo} produto(s) com estoque sem custo` : "", o.sem_preco ? `${o.sem_preco} sem preço` : "", o.negativos ? `${o.negativos} com saldo negativo` : ""].filter(Boolean).join(" · ")}: os indicadores de valor ficam incompletos.</p>}
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Peças em estoque" value={formatNumber(o.pecas)} hint={`${o.com_estoque} produtos · ${o.reservadas} reservadas`} href="/estoque/produtos" />
        <Kpi label="Estoque a preço de custo" value={costs ? (o.custo_total === null ? "—" : formatBRL(o.custo_total)) : "Restrito"} hint={costs && o.cobertura_custo_pct !== null && o.cobertura_custo_pct < 100 ? `custo conhecido em ${pct(o.cobertura_custo_pct)} das peças` : "capital imobilizado"} />
        <Kpi label="Estoque a preço de venda" value={formatBRL(o.venda_total)} hint={costs ? `margem potencial ${pct(o.margem_potencial_pct)}` : undefined} />
        <Kpi label="Capital parado (+90 dias)" value={costs ? formatBRL(o.capital_parado_90 ?? 0) : "Restrito"} hint={costs && o.custo_total ? `${Math.round((100 * toNumber(o.capital_parado_90)) / toNumber(o.custo_total))}% do estoque a custo` : undefined}
          tone={costs && toNumber(o.capital_parado_90) > 0 ? "warning" : undefined} href="/estoque/inteligencia" />
        <Kpi label="Giro (12 meses)" value={o.giro_12m === null ? "—" : `${String(o.giro_12m).replace(".", ",")}×`} hint={o.giro_12m === null ? (costs ? "exige custo em 80% das vendas" : "restrito") : "CMV 12m ÷ estoque atual a custo"} />
        <Kpi label="Cobertura" value={o.cobertura_dias === null ? "—" : `${o.cobertura_dias} dias`} hint={o.cobertura_dias === null ? "sem vendas em 90 dias" : "estoque ÷ venda média diária (90d)"} />
        <Kpi label="Sell-through (90 dias)" value={pct(o.sell_through_90)} hint={`${formatNumber(o.vendidas_90)} peças vendidas ÷ (vendidas + estoque)`} />
        <Kpi label="Estoque insuficiente" value={String(o.insuficientes.length)} hint={`${o.grades_incompletas.length} grade(s) incompleta(s)`} tone={o.insuficientes.length ? "warning" : undefined} href="/estoque/inteligencia" />
      </div>

      <div className="grid gap-3 lg:grid-cols-2">
        <Card><CardHeader><div><CardTitle>Tempo de permanência</CardTitle><CardDescription>Dias desde a última entrada de cada produto com estoque.</CardDescription></div></CardHeader>
          <CardContent className="pt-2"><table className="w-full text-[13px]"><thead className="text-left text-[12px] text-muted"><tr><th className="py-1.5 font-medium">Faixa</th><th className="py-1.5 font-medium" /><th className="py-1.5 text-right font-medium">Produtos</th><th className="py-1.5 text-right font-medium">Peças</th>{costs && <th className="py-1.5 text-right font-medium">Custo</th>}</tr></thead>
            <tbody className="divide-y divide-border">{ages.map((a, i) => <tr key={a.faixa}><td className="py-2">{a.faixa}</td>
              <td className="w-1/3 py-2"><div className="h-2 rounded-full bg-surface-2"><div className={`h-2 rounded-full ${i >= 3 ? "bg-warning" : "bg-primary"}`} style={{ width: `${(100 * a.pecas) / maxAge}%` }} /></div></td>
              <td className="py-2 text-right tabular">{a.produtos}</td><td className="py-2 text-right tabular">{a.pecas}</td>{costs && <td className="py-2 text-right tabular">{formatBRL(a.custo ?? 0)}</td>}</tr>)}</tbody></table></CardContent></Card>
        <Card><CardHeader><div><CardTitle>Curva ABC (receita 12 meses)</CardTitle><CardDescription>A = 80% da receita, B = 15%, C = 5% e sem venda.</CardDescription></div></CardHeader>
          <CardContent className="pt-2"><table className="w-full text-[13px]"><thead className="text-left text-[12px] text-muted"><tr><th className="py-1.5 font-medium">Classe</th><th className="py-1.5 text-right font-medium">Produtos</th><th className="py-1.5 text-right font-medium">Receita</th><th className="py-1.5 text-right font-medium">Peças em estoque</th>{costs && <th className="py-1.5 text-right font-medium">Custo em estoque</th>}</tr></thead>
            <tbody className="divide-y divide-border">{o.abc.map((a) => <tr key={a.classe}><td className="py-2"><Link className="font-medium hover:underline" href={`/estoque/produtos?abc=${a.classe}`}>{a.classe}</Link></td>
              <td className="py-2 text-right tabular">{a.produtos}</td><td className="py-2 text-right tabular">{formatBRL(a.receita)}{abcTotal > 0 && <span className="ml-1 text-[11px] text-muted">{Math.round((100 * toNumber(a.receita)) / abcTotal)}%</span>}</td>
              <td className="py-2 text-right tabular">{a.pecas}</td>{costs && <td className="py-2 text-right tabular">{formatBRL(a.custo ?? 0)}</td>}</tr>)}</tbody></table>
            {abcTotal === 0 && <p className="mt-2 text-[12px] text-muted">Sem vendas com produto vinculado nos últimos 12 meses: todos ficam em C.</p>}</CardContent></Card>
      </div>

      <div className="grid gap-3 lg:grid-cols-2">
        <ListCard title="Mais vendidos (90 dias)" empty="Nenhuma venda com produto vinculado." rows={o.mais_vendidos}
          right={(p) => <span className="tabular">{p.sold_90} un. · {formatBRL(p.revenue_90 ?? 0)}<span className="block text-[11px] text-muted">estoque {p.qty}{p.coverage_days ? ` · ${p.coverage_days} dias` : ""}</span></span>} />
        <ListCard title="Menos vendidos (com estoque há +30 dias)" empty="Nada parado há mais de 30 dias." rows={o.menos_vendidos}
          right={(p) => <span className="tabular">{p.sold_90} vendidas · {p.qty} em estoque<span className="block text-[11px] text-muted">{p.age_days} dias{p.last_sale ? ` · última venda ${formatDate(p.last_sale)}` : " · nunca vendeu"}</span></span>} />
      </div>
      <div className="grid gap-3 lg:grid-cols-2">
        <ListCard title="Estoque insuficiente" empty="Nenhum produto abaixo do mínimo ou com cobertura menor que o prazo de reposição." rows={o.insuficientes}
          right={(p) => <span className="tabular">disp. {p.available} / mín. {p.min_qty}<span className="block text-[11px] text-muted">{p.coverage_days !== null && p.coverage_days !== undefined ? `${p.coverage_days} dias de cobertura` : "sem cobertura calculada"} · classe {p.abc}</span></span>} />
        <Card><CardHeader><div><CardTitle>Grades incompletas</CardTitle><CardDescription>Modelos com parte dos tamanhos zerada.</CardDescription></div></CardHeader>
          <CardContent className="pt-2">{o.grades_incompletas.length === 0 ? <p className="text-[13px] text-muted">Nenhuma grade incompleta (ou produtos sem código de modelo).</p> : (
            <ul className="divide-y divide-border">{o.grades_incompletas.map((g) => <li key={g.model_code} className="py-2 text-[13px]">
              <div className="flex items-center justify-between"><Link href={`/estoque/produtos?modelo=${encodeURIComponent(g.model_code)}`} className="font-medium hover:underline">{g.nome} <span className="text-muted">· {g.model_code}</span></Link><span className="text-[12px] text-muted">{g.marca} · {g.vendidas_90} vendidas/90d</span></div>
              <div className="mt-1 flex flex-wrap gap-1">{g.com_estoque.map((x) => <Badge key={x} variant="outline">{x}</Badge>)}{g.faltando.map((x) => <Badge key={x} variant="danger">{x} zerado</Badge>)}</div></li>)}</ul>)}</CardContent></Card>
      </div>
      {o.unidades.length > 1 && <Card><CardHeader><CardTitle>Disponibilidade por unidade</CardTitle></CardHeader>
        <CardContent className="pt-2"><ul className="divide-y divide-border">{o.unidades.map((u) => <li key={u.unit_id} className="flex items-center justify-between py-1.5 text-[13px]">
          <Link href={`/estoque?unidade=${u.unit_id}`} className="hover:underline">{u.nome}</Link><span className="tabular text-muted">{u.pecas} peças · {u.reservadas} reservadas{costs && u.custo !== null ? ` · ${formatBRL(u.custo)}` : ""}</span></li>)}</ul></CardContent></Card>}
    </div>
  );
}

function ListCard({ title, rows, right, empty }: { title: string; rows: P[]; right: (p: P) => React.ReactNode; empty: string }) {
  return (
    <Card><CardHeader><CardTitle>{title}</CardTitle></CardHeader>
      <CardContent className="pt-2">{rows.length === 0 ? <p className="text-[13px] text-muted">{empty}</p> : (
        <ul className="divide-y divide-border">{rows.map((p) => <li key={p.product_id} className="flex items-center justify-between gap-3 py-2 text-[13px]">
          <Link href={`/estoque/produtos/${p.product_id}`} className="min-w-0 hover:underline"><span className="font-medium">{p.name}</span>
            <span className="block truncate text-[11px] text-muted">{[p.brand, p.size ? `tam. ${p.size}` : null, p.sku].filter(Boolean).join(" · ")}</span></Link>
          <span className="shrink-0 text-right text-[12px]">{right(p)}</span></li>)}</ul>)}</CardContent></Card>
  );
}
