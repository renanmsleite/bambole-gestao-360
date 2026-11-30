import type { Metadata } from "next";
import Link from "next/link";
import { Lightbulb, Sparkles } from "lucide-react";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { resolvePeriod } from "@/lib/period";
import { formatBRL, formatDate, todayISO, toNumber } from "@/lib/format";
import { DOW_LONG } from "@/lib/commercial/types";
import { buildCommercialInsights } from "@/lib/commercial/insights";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { SectionTitle } from "@/modules/central/kpi";
import { RankingBars } from "@/modules/central/charts";
import { loadIntelligence } from "@/modules/comercial/queries";
import { HourHeatmap } from "@/modules/comercial/ui/hour-heatmap";

export const metadata: Metadata = { title: "Inteligência comercial" };
const n = (v: unknown) => (v === null || v === undefined ? null : Number(v));
const pct = (v: unknown) => (v === null || v === undefined ? "—" : `${Number(v).toFixed(1).replace(".", ",")}%`);

function Table({ head, rows, right = [] }: { head: string[]; rows: React.ReactNode[][]; right?: number[] }) {
  return (
    <div className="overflow-x-auto"><table className="w-full text-sm">
      <thead className="text-left text-[12px] text-muted"><tr>{head.map((h, i) => <th key={h} className={`py-2 font-medium ${right.includes(i) ? "text-right" : ""}`}>{h}</th>)}</tr></thead>
      <tbody className="divide-y divide-border">{rows.map((r, k) => <tr key={k}>{r.map((c, i) => <td key={i} className={`py-2 ${right.includes(i) ? "text-right tabular" : ""}`}>{c}</td>)}</tr>)}</tbody>
    </table></div>
  );
}

export default async function IntelligencePage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const s = await getSession();
  const sp = await searchParams;
  const today = todayISO();
  const p = sp.periodo ? resolvePeriod(sp) : { from: new Date(Date.parse(today + "T12:00:00Z") - 89 * 864e5).toISOString().slice(0, 10), to: today, label: "Últimos 90 dias" };
  const i = await loadIntelligence(s.org.id, s.unitId, p.from, p.to);
  if (!i) return <EmptyState title="Não foi possível carregar a inteligência comercial" />;
  if (i.vendas === 0) return <EmptyState title="Sem vendas no período" description="A inteligência comercial usa somente vendas registradas. Mude o período ou registre/importe vendas." />;
  const insights = buildCommercialInsights(i);
  const total = toNumber(i.total);
  const costOk = (n(i.cobertura.custo) ?? 0) >= 80;
  const profitable = [...i.marcas].filter((b) => n(b.margem_bruta_pct) !== null).sort((a, b) => n(b.margem_bruta_pct)! - n(a.margem_bruta_pct)!);
  const days = i.dias_semana.filter((d) => d.dias_abertos > 0);
  const bestDay = days.length ? days.reduce((a, b) => (toNumber(b.media_dia) > toNumber(a.media_dia) ? b : a)) : null;
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <p className="text-[12px] text-subtle">{p.label}: {formatDate(p.from)} a {formatDate(p.to)} · {i.vendas} vendas · {formatBRL(i.total)} · ticket {formatBRL(i.ticket_medio)} · {String(n(i.pa)?.toFixed(2) ?? "—").replace(".", ",")} peças por atendimento</p>
        {can(s.permissions, "ia") && <Button asChild size="sm" variant="outline"><Link href="/inteligencia?tema=comercial"><Sparkles />Perguntar à IA</Link></Button>}
      </div>

      <Card>
        <CardHeader><div><CardTitle>Oportunidades</CardTitle><CardDescription>Regras objetivas sobre os dados do período, cada uma com o critério que a disparou.</CardDescription></div></CardHeader>
        <CardContent className="pt-2">
          {insights.length === 0 ? <p className="text-[13px] text-muted">Nenhuma oportunidade clara pelas regras atuais. Isso não significa que não exista: significa que os dados não mostram um desvio relevante.</p> : (
            <ul className="grid gap-3 md:grid-cols-2">{insights.map((x) => (
              <li key={x.id} className="rounded-md border border-border p-3 text-[13px]">
                <p className="flex items-center gap-1.5 font-medium"><Lightbulb className="size-4 text-mustard" />{x.title}</p>
                <p className="mt-1 text-muted">{x.detail}</p><p className="mt-1 text-[11px] text-subtle">Critério: {x.criterion}</p>
              </li>
            ))}</ul>
          )}
        </CardContent>
      </Card>

      <div className="mt-3 grid gap-3 lg:grid-cols-2">
        <Card><CardHeader><div><CardTitle>Marcas mais vendidas</CardTitle><CardDescription>Faturamento com desconto rateado · cobertura de marca {pct(i.cobertura.marca)}</CardDescription></div></CardHeader>
          <CardContent className="pt-2"><RankingBars items={i.marcas.slice(0, 10).map((b) => ({ name: b.nome, total: b.faturamento ?? 0 }))} /></CardContent></Card>
        <Card><CardHeader><div><CardTitle>Marcas mais rentáveis</CardTitle><CardDescription>Margem bruta (venda − custo das peças) · custo informado em {pct(i.cobertura.custo)} do faturamento</CardDescription></div></CardHeader>
          <CardContent className="pt-2">
            {profitable.length === 0 ? <p className="text-[13px] text-muted">Indisponível: nenhuma marca tem custo informado em pelo menos 80% das vendas. Preencha o custo dos produtos ou importe o custo do ERP.</p> : (
              <Table head={["Marca", "Faturamento", "Margem bruta", "%"]} right={[1, 2, 3]}
                rows={profitable.slice(0, 10).map((b) => [b.nome, formatBRL(b.faturamento), formatBRL(b.margem_bruta), pct(b.margem_bruta_pct)])} />
            )}
            {!costOk && profitable.length > 0 && <p className="mt-2 text-[11px] text-warning">Marcas com menos de 80% de custo informado ficaram de fora.</p>}
          </CardContent></Card>
      </div>

      <SectionTitle>Quando a loja vende</SectionTitle>
      <div className="grid gap-3 lg:grid-cols-[1fr_380px]">
        <Card><CardHeader><div><CardTitle>Horários de maior movimento</CardTitle><CardDescription>{pct(i.horarios_cobertura)} das vendas têm horário registrado (importações sem hora ficam de fora)</CardDescription></div></CardHeader>
          <CardContent className="pt-2"><HourHeatmap cells={i.horarios} /></CardContent></Card>
        <Card><CardHeader><div><CardTitle>Dias da semana</CardTitle><CardDescription>Média por dia de funcionamento{bestDay ? ` · melhor: ${DOW_LONG[bestDay.dow]}` : ""}</CardDescription></div></CardHeader>
          <CardContent className="pt-2">
            <Table head={["Dia", "Dias abertos", "Média/dia", "Vendas"]} right={[1, 2, 3]}
              rows={i.dias_semana.map((d) => [DOW_LONG[d.dow], d.dias_abertos, d.media_dia === null ? (toNumber(d.faturamento) > 0 ? "aberto fora do calendário" : "fechado") : formatBRL(d.media_dia), d.vendas])} />
          </CardContent></Card>
      </div>
      <Card className="mt-3"><CardHeader><CardTitle>Dias com melhor desempenho</CardTitle></CardHeader>
        <CardContent className="pt-2"><Table head={["Data", "Dia", "Faturamento", "Vendas"]} right={[2, 3]}
          rows={i.melhores_dias.map((d) => [formatDate(d.data), DOW_LONG[(new Date(d.data + "T12:00:00Z").getUTCDay() || 7)], formatBRL(d.faturamento), d.vendas])} /></CardContent></Card>

      <SectionTitle>Equipe, categorias e campanhas</SectionTitle>
      <Card><CardHeader><div><CardTitle>Desempenho por vendedor</CardTitle><CardDescription>{pct(i.cobertura.vendedor)} das vendas com vendedor da equipe identificado</CardDescription></div></CardHeader>
        <CardContent className="pt-2"><Table head={["Vendedor", "Faturamento", "Vendas", "Ticket", "Peças/atend.", "Desconto", "Devoluções"]} right={[1, 2, 3, 4, 5, 6]}
          rows={i.vendedores.map((v) => [v.nome, formatBRL(v.faturamento), v.vendas, formatBRL(v.ticket), String(n(v.pa)?.toFixed(2) ?? "—").replace(".", ","), pct(v.desconto_pct), formatBRL(v.devolucoes)])} /></CardContent></Card>
      <div className="mt-3 grid gap-3 lg:grid-cols-2">
        <Card><CardHeader><div><CardTitle>Categorias com maior demanda</CardTitle><CardDescription>Peças vendidas · {pct(i.categorias_cobertura)} das peças com categoria</CardDescription></div></CardHeader>
          <CardContent className="pt-2"><Table head={["Categoria", "Peças", "Faturamento", "Preço médio"]} right={[1, 2, 3]}
            rows={i.categorias.slice(0, 12).map((c) => [c.nome, c.pecas, formatBRL(c.faturamento), formatBRL(c.preco_medio)])} /></CardContent></Card>
        <Card><CardHeader><div><CardTitle>Campanhas</CardTitle><CardDescription>Vendas marcadas com a campanha · {formatBRL(i.sem_campanha)} sem campanha</CardDescription></div></CardHeader>
          <CardContent className="pt-2">
            {i.campanhas.length === 0 ? <p className="text-[13px] text-muted">Nenhuma campanha com vendas atribuídas no período. Marque a campanha ao registrar a venda para medir a eficiência.</p> : (
              <Table head={["Campanha", "Faturamento", "Vendas", "Ticket", "Retorno/verba"]} right={[1, 2, 3, 4]}
                rows={i.campanhas.map((c) => [c.nome, formatBRL(c.faturamento), c.vendas, c.ticket === null ? "—" : formatBRL(c.ticket),
                  c.retorno_sobre_verba === null ? <span key="x" className="text-subtle" title="Cadastre a verba da campanha">sem verba</span> : `${Number(c.retorno_sobre_verba).toFixed(1).replace(".", ",")}x`])} />
            )}
          </CardContent></Card>
      </div>

      <SectionTitle>Ticket médio</SectionTitle>
      <div className="grid gap-3 lg:grid-cols-2">
        <Card><CardHeader><CardTitle>Vendas por faixa de valor</CardTitle></CardHeader>
          <CardContent className="pt-2"><Table head={["Faixa", "Vendas", "% das vendas", "Faturamento"]} right={[1, 2, 3]}
            rows={i.faixas_ticket.map((f) => [f.faixa, f.vendas, `${((f.vendas / i.vendas) * 100).toFixed(0)}%`, formatBRL(f.faturamento)])} /></CardContent></Card>
        <Card><CardHeader><CardTitle>Peças por venda</CardTitle></CardHeader>
          <CardContent className="pt-2"><Table head={["Peças", "Vendas", "% das vendas", "Ticket médio"]} right={[1, 2, 3]}
            rows={i.distribuicao_pecas.map((d) => [d.pecas >= 5 ? "5 ou mais" : d.pecas, d.vendas, `${((d.vendas / i.vendas) * 100).toFixed(0)}%`, formatBRL(toNumber(d.faturamento) / d.vendas)])} /></CardContent></Card>
      </div>
      <p className="mt-3 text-[12px] text-subtle">Tudo nesta página vem de vendas registradas. Onde a cobertura de um dado é baixa (marca, custo, vendedor, horário), o indicador é mostrado com a cobertura ou como indisponível. <Badge variant="outline">{formatBRL(total)} analisados</Badge></p>
    </div>
  );
}
