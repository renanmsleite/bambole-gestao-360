import type { Metadata } from "next";
import Link from "next/link";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { formatBRL, formatDate, toNumber } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { loadStockOptions } from "@/modules/estoque/queries";
import { UnitFilter } from "@/modules/estoque/ui/unit-filter";

export const metadata: Metadata = { title: "Inteligência de estoque" };
type R = Record<string, any>;
const n = (v: unknown, suf = "") => (v === null || v === undefined ? "—" : `${String(v).replace(".", ",")}${suf}`);

export default async function StockIntelligencePage({ searchParams }: { searchParams: Promise<{ unidade?: string }> }) {
  const { unidade } = await searchParams;
  const s = await getSession();
  const supabase = await createClient();
  const [{ data, error }, opts] = await Promise.all([supabase.rpc("get_stock_intelligence", { p_org: s.org.id, p_unit: unidade ?? null }), loadStockOptions(s.org.id)]);
  if (error || !data) return <EmptyState title="Não foi possível calcular as sugestões" />;
  const d = data as R;
  const p = d.parametros as R, vc = p.custos_variaveis as { pct: number | null; origem: string };
  const costs = can(s.permissions, "estoque.custos");
  const repoTotal = toNumber(d.reposicao_custo_total);
  const link = (x: R) => <Link href={`/estoque/produtos/${x.product_id}`} className="font-medium hover:underline">{x.name}</Link>;
  const sub = (x: R) => <span className="block text-[11px] text-muted">{[x.brand, x.size && `tam. ${x.size}`, x.sku].filter(Boolean).join(" · ")}</span>;
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2"><UnitFilter units={opts.units} value={unidade ?? null} />
        <p className="text-[12px] text-muted">Cobertura alvo {p.cobertura_alvo} dias · prazo de reposição {p.prazo_reposicao} dias · margem mínima {n(p.margem_minima, "%")} · custos variáveis {vc.pct === null ? "não informados" : `${n(vc.pct, "%")} (${vc.origem === "configuracao" ? "configurado" : "DRE 90 dias"})`} · <Link href="/estoque/configuracoes" className="underline">Regras</Link></p></div>
      {vc.pct === null && <p className="rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-[13px]">Sem custos variáveis (impostos, taxas de cartão, comissões) não há como garantir a margem de contribuição de um desconto. Informe o percentual em Regras ou registre o DRE no Financeiro; até lá, nenhuma liquidação recebe desconto sugerido.</p>}

      <Card><CardHeader><div><CardTitle>Reposição ({d.reposicao.length})</CardTitle>
        <CardDescription>Produtos que vendem (2+ em 90 dias) com cobertura menor que o prazo de reposição + 15 dias, ou abaixo do mínimo. Sugerido = demanda × (cobertura alvo + prazo) − disponível − já pedido em compras aprovadas.</CardDescription></div></CardHeader>
        <CardContent className="pt-2">
          {costs && repoTotal > 0 && <p className="mb-2 text-[13px]">Investimento estimado: <strong>{formatBRL(repoTotal)}</strong>{d.caixa !== null && d.caixa !== undefined ? <> · saldo em contas hoje: <strong className={toNumber(d.caixa) < repoTotal ? "text-danger" : ""}>{formatBRL(d.caixa)}</strong>{toNumber(d.caixa) < repoTotal ? " — o caixa não cobre toda a reposição: priorize a curva A e negocie prazo (veja Compras › Open to Buy)." : ""}</> : null}</p>}
          {d.reposicao.length === 0 ? <p className="text-[13px] text-muted">Nenhum produto precisa de reposição pelas regras atuais.</p> : (
            <table className="w-full text-[13px]"><thead className="text-left text-[12px] text-muted"><tr><th className="py-1.5 font-medium">Produto</th><th className="py-1.5 font-medium">ABC</th><th className="py-1.5 text-right font-medium">Disponível</th><th className="py-1.5 text-right font-medium">Vendas 90d</th><th className="py-1.5 text-right font-medium">Cobertura</th><th className="py-1.5 text-right font-medium">Já pedido</th><th className="py-1.5 text-right font-medium">Sugerido</th>{costs && <th className="py-1.5 text-right font-medium">Custo est.</th>}</tr></thead>
              <tbody className="divide-y divide-border">{d.reposicao.map((x: R) => <tr key={x.product_id}><td className="py-2">{link(x)}{sub(x)}</td><td className="py-2"><Badge variant={x.abc === "A" ? "success" : x.abc === "B" ? "info" : "outline"}>{x.abc}</Badge></td>
                <td className="py-2 text-right tabular">{x.available}{x.min_qty ? <span className="text-muted"> / mín {x.min_qty}</span> : null}</td><td className="py-2 text-right tabular">{x.sold_90}</td><td className="py-2 text-right tabular">{x.coverage_days === null ? "—" : `${x.coverage_days}d`}</td>
                <td className="py-2 text-right tabular">{x.pedido || "—"}</td><td className="py-2 text-right font-medium tabular">{x.sugerido}</td>{costs && <td className="py-2 text-right tabular">{x.custo_estimado === null ? "—" : formatBRL(x.custo_estimado)}</td>}</tr>)}</tbody></table>)}
        </CardContent></Card>

      <div className="grid gap-3 lg:grid-cols-2">
        <Card><CardHeader><div><CardTitle>Para campanhas ({d.campanhas.length})</CardTitle><CardDescription>Estoque saudável (31–120 dias, 3+ peças, cobertura acima do alvo) com margem acima do mínimo e fora de campanha ativa. Priorizados por clientes que preferem a marca e o tamanho e aceitam ofertas (CRM).</CardDescription></div></CardHeader>
          <CardContent className="pt-2">{d.campanhas.length === 0 ? <p className="text-[13px] text-muted">Nenhum candidato.</p> : (
            <ul className="divide-y divide-border">{d.campanhas.map((x: R) => <li key={x.product_id} className="flex items-center justify-between gap-3 py-2 text-[13px]"><span>{link(x)}{sub(x)}</span>
              <span className="text-right text-[12px] tabular">{x.qty} peças · {x.age_days}d{x.mc_pct !== null ? ` · MC ${n(x.mc_pct, "%")}` : ""}<span className="block text-muted">{x.clientes_interessados} cliente(s) interessado(s)</span></span></li>)}</ul>)}
            {d.campanhas.length > 0 && <p className="mt-2 text-[12px] text-muted">Leve ao <Link href="/marketing/campanhas" className="underline">Marketing</Link> como produtos participantes; o público consentido sai de <Link href="/clientes/segmentos" className="underline">Clientes › Segmentos</Link>.</p>}</CardContent></Card>
        <Card><CardHeader><div><CardTitle>Venda complementar ({d.complementar.length})</CardTitle><CardDescription>Pares comprados juntos em 2+ vendas nos últimos 12 meses, com o complemento em estoque.</CardDescription></div></CardHeader>
          <CardContent className="pt-2">{d.complementar.length === 0 ? <p className="text-[13px] text-muted">Ainda não há vendas suficientes com mais de um produto vinculado.</p> : (
            <ul className="divide-y divide-border">{d.complementar.map((x: R, i: number) => <li key={i} className="py-2 text-[13px]">Quem leva <Link href={`/estoque/produtos/${x.a_id}`} className="font-medium hover:underline">{x.a_nome}</Link> também levou{" "}
              <Link href={`/estoque/produtos/${x.b_id}`} className="font-medium hover:underline">{x.b_nome}{x.b_tamanho ? ` (${x.b_tamanho})` : ""}</Link> <span className="text-muted">· {x.vezes} vendas · {x.b_estoque} em estoque</span></li>)}</ul>)}</CardContent></Card>
      </div>

      <Card><CardHeader><div><CardTitle>Para liquidação ({d.liquidacao.length})</CardTitle><CardDescription>Mais de 90 dias desde a entrada, ou sem venda em 90 dias e mais de {p.dias_parado} dias parado. Desconto máximo = o maior que ainda deixa a margem de contribuição em {n(p.margem_minima, "%")}; sugerido limitado a 25% (91–180 dias) ou 40% (mais de 180 dias).</CardDescription></div></CardHeader>
        <CardContent className="pt-2">{d.liquidacao.length === 0 ? <p className="text-[13px] text-muted">Nenhum produto parado pelas regras atuais.</p> : (
          <table className="w-full text-[13px]"><thead className="text-left text-[12px] text-muted"><tr><th className="py-1.5 font-medium">Produto</th><th className="py-1.5 text-right font-medium">Peças</th><th className="py-1.5 text-right font-medium">Idade</th><th className="py-1.5 text-right font-medium">Última venda</th>{costs && <th className="py-1.5 text-right font-medium">Capital</th>}<th className="py-1.5 text-right font-medium">MC a preço cheio</th><th className="py-1.5 text-right font-medium">Desc. máximo</th><th className="py-1.5 text-right font-medium">Sugerido</th></tr></thead>
            <tbody className="divide-y divide-border">{d.liquidacao.map((x: R) => <tr key={x.product_id}><td className="py-2">{link(x)}{sub(x)}{x.alerta && <span className="block text-[11px] text-warning">{x.alerta}</span>}</td>
              <td className="py-2 text-right tabular">{x.qty}</td><td className="py-2 text-right tabular">{x.age_days}d</td><td className="py-2 text-right tabular">{x.last_sale ? formatDate(x.last_sale) : "nunca"}</td>
              {costs && <td className="py-2 text-right tabular">{x.capital === null ? "—" : formatBRL(x.capital)}</td>}<td className="py-2 text-right tabular">{n(x.mc_cheia, "%")}</td><td className="py-2 text-right tabular">{n(x.desconto_maximo_pct, "%")}</td>
              <td className="py-2 text-right font-medium tabular">{x.desconto_sugerido_pct === null ? "—" : `${n(x.desconto_sugerido_pct, "%")}`}{x.desconto_sugerido_pct !== null && x.price ? <span className="block text-[11px] font-normal text-muted">{formatBRL(toNumber(x.price) * (1 - toNumber(x.desconto_sugerido_pct) / 100))}</span> : null}</td></tr>)}</tbody></table>)}</CardContent></Card>

      <div className="grid gap-3 lg:grid-cols-2">
        <Card><CardHeader><div><CardTitle>Marcas que merecem mais investimento</CardTitle><CardDescription>Vendendo nos últimos 90 dias, sell-through ≥ 35%, menos de 20% das peças paradas e margem acima do mínimo.</CardDescription></div></CardHeader>
          <CardContent className="pt-2">{d.marcas_investir.length === 0 ? <p className="text-[13px] text-muted">Nenhuma marca atende a todos os critérios ainda.</p> : (
            <ul className="divide-y divide-border">{d.marcas_investir.map((b: R) => <li key={b.brand_id} className="flex items-center justify-between py-2 text-[13px]"><Link href={`/estoque/produtos?marca=${b.brand_id}`} className="font-medium hover:underline">{b.marca}</Link>
              <span className="text-[12px] tabular text-muted">sell-through {n(b.sell_through_90, "%")} · margem {n(b.margem_pct, "%")} · GMROI {n(b.gmroi)}{b.repor_pecas ? ` · repor ${b.repor_pecas}` : ""}</span></li>)}</ul>)}</CardContent></Card>
        <Card><CardHeader><div><CardTitle>Marcas para revisar compras</CardTitle><CardDescription>35%+ das peças paradas, margem abaixo do mínimo, giro abaixo de 1,5 ao ano ou estoque sem venda em 90 dias.</CardDescription></div></CardHeader>
          <CardContent className="pt-2">{d.marcas_revisar.length === 0 ? <p className="text-[13px] text-muted">Nenhuma marca com sinal de alerta.</p> : (
            <ul className="divide-y divide-border">{d.marcas_revisar.map((b: R) => <li key={b.brand_id} className="py-2 text-[13px]"><Link href={`/estoque/produtos?marca=${b.brand_id}`} className="font-medium hover:underline">{b.marca}</Link>
              <span className="block text-[12px] text-warning">{(b.motivos as string[]).join(" · ")}</span></li>)}</ul>)}
            <p className="mt-2 text-[12px] text-muted">Cruze com <Link href="/compras" className="underline">Compras</Link> (OTB e indicadores do fornecedor) antes do próximo pedido.</p></CardContent></Card>
      </div>
    </div>
  );
}
