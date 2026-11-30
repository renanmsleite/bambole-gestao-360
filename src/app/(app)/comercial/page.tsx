import type { Metadata } from "next";
import Link from "next/link";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { resolvePeriod } from "@/lib/period";
import { formatBRL, formatDate, formatNumber, toNumber } from "@/lib/format";
import { computeGoalStatus } from "@/lib/goals";
import { CHANNEL_KIND, variation, type SalesWindow } from "@/lib/commercial/types";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { SectionTitle } from "@/modules/central/kpi";
import { GoalTrackingChart } from "@/modules/central/charts";
import { TwoSeriesBars } from "@/modules/financeiro/ui/charts";
import { loadOverview } from "@/modules/comercial/queries";
import { CompareKpi } from "@/modules/comercial/ui/compare-kpi";

export const metadata: Metadata = { title: "Comercial" };
const brl = (v: unknown) => (v === null || v === undefined ? null : formatBRL(v));
const dec = (v: unknown) => (v === null || v === undefined ? null : Number(v).toFixed(2).replace(".", ","));
const pct = (v: unknown) => (v === null || v === undefined ? null : `${Number(v).toFixed(1).replace(".", ",")}%`);

export default async function CommercialDashboard({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const s = await getSession();
  const sp = await searchParams;
  const p = resolvePeriod(sp);
  const o = await loadOverview(s.org.id, s.unitId, p.from, p.to);
  if (!o) return <EmptyState title="Não foi possível carregar os indicadores" description="Tente novamente em instantes." />;
  if (!o.has_any) {
    return (
      <EmptyState title="Nenhuma venda registrada ainda" description="Registre a primeira venda ou importe o histórico do ERP para ver faturamento, metas, canais e inteligência comercial."
        action={<div className="flex gap-2">{can(s.permissions, "comercial", "create") && <Button asChild><Link href="/comercial/vendas/nova">Registrar venda</Link></Button>}
          {can(s.permissions, "comercial.importacao", "create") && <Button asChild variant="outline"><Link href="/comercial/importacao">Importar do ERP</Link></Button>}</div>} />
    );
  }
  const r = o.reference;
  const goal = o.meta_mes === null ? null : toNumber(o.meta_mes);
  const g = computeGoalStatus({ goal, achieved: toNumber(o.mes.faturamento), today: r.today, monthStart: r.month_start, weekdays: [], openDays: o.dias_abertos_mes });
  const P = o.periodo, PA = o.periodo_anterior;
  const ch = (k: keyof SalesWindow, a: SalesWindow = P, b: SalesWindow = PA) => variation(a[k] as number, b[k] as number);
  const totalCh = o.canais.reduce((a, c) => a + toNumber(c.faturamento), 0);
  return (
    <div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <CompareKpi label="Vendas de hoje" value={formatBRL(o.hoje.faturamento)} change={variation(o.hoje.faturamento as number, o.hoje_anterior.faturamento as number)} changeLabel="vs. mesmo dia da semana passada" hint={`${o.hoje.vendas} venda(s)`} />
        <CompareKpi label="Vendas da semana" value={formatBRL(o.semana.faturamento)} change={variation(o.semana.faturamento as number, o.semana_anterior.faturamento as number)} changeLabel="vs. semana passada até o mesmo dia" />
        <CompareKpi label="Vendas do mês" value={formatBRL(o.mes.faturamento)} change={variation(o.mes.faturamento as number, o.mes_anterior.faturamento as number)} changeLabel="vs. mês passado até o mesmo dia" />
        <CompareKpi label="Vendas do ano" value={formatBRL(o.ano.faturamento)} change={variation(o.ano.faturamento as number, o.ano_anterior.faturamento as number)} changeLabel="vs. ano passado até a mesma data" />
      </div>

      <div className="mt-3 grid gap-3 lg:grid-cols-[1fr_380px]">
        <Card>
          <CardHeader><div><CardTitle>Meta do mês</CardTitle><CardDescription>{g.workingDaysTotal} dias de funcionamento no mês (calendário real) · {g.workingDaysLeft} restante(s), contando hoje</CardDescription></div>
            {can(s.permissions, "comercial.metas", "create") && <Button asChild size="sm" variant="outline"><Link href="/comercial/metas">{goal ? "Metas" : "Definir meta"}</Link></Button>}</CardHeader>
          <CardContent>
            <GoalTrackingChart daily={o.diario_mes.map((d) => ({ date: d.date, total: d.faturamento ?? 0 }))} goal={goal} today={r.today} workingDays={o.dias_abertos_mes} />
          </CardContent>
        </Card>
        <div className="grid grid-cols-2 content-start gap-3">
          <CompareKpi label="Meta mensal" value={goal ? formatBRL(goal) : null} reason="nenhuma meta cadastrada para o mês" />
          <CompareKpi label="% atingido" value={goal ? `${(g.progress * 100).toFixed(1).replace(".", ",")}%` : null} reason="sem meta"
            hint={goal ? `esperado até hoje ${(g.expectedByNow * 100).toFixed(0)}%` : undefined} tone={goal ? (g.pace === "abaixo" ? "danger" : g.pace === "acima" ? "success" : undefined) : undefined} />
          <CompareKpi label="Meta necessária por dia" value={goal ? (g.dailyNeeded === null ? null : formatBRL(g.dailyNeeded)) : null}
            reason={goal ? "não há dias de funcionamento restantes" : "sem meta"} hint={goal && g.remaining > 0 ? `faltam ${formatBRL(g.remaining)}` : goal ? "meta batida" : undefined} />
          <CompareKpi label="Projeção no ritmo atual" value={g.projection === null ? null : formatBRL(g.projection)} reason="ainda sem dias decorridos" />
        </div>
      </div>

      <SectionTitle aside={<span className="text-[12px] text-subtle">{p.label} ({formatDate(p.from)} a {formatDate(p.to)}) vs. {formatDate(r.prev_from)} a {formatDate(r.prev_to)}</span>}>Indicadores do período</SectionTitle>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <CompareKpi label="Faturamento líquido" value={formatBRL(P.faturamento)} change={ch("faturamento")} hint={toNumber(P.devolucoes) > 0 ? `${formatBRL(P.devolucoes)} em devoluções` : undefined} />
        <CompareKpi label="Ticket médio" value={brl(P.ticket_medio)} reason="sem vendas no período" change={ch("ticket_medio")} />
        <CompareKpi label="Número de vendas" value={formatNumber(P.vendas)} change={ch("vendas")} />
        <CompareKpi label="Peças vendidas" value={formatNumber(P.pecas)} change={ch("pecas")} />
        <CompareKpi label="Peças por atendimento" value={dec(P.pecas_por_atendimento)} reason="sem vendas no período" change={ch("pecas_por_atendimento")} />
        <CompareKpi label="Desconto médio" value={pct(P.desconto_medio_pct)} reason="sem vendas no período" change={ch("desconto_medio_pct")} invert
          hint={P.indisponivel.desconto_item ? "só desconto da venda" : undefined} />
        <CompareKpi label="Margem de contribuição" value={brl(P.margem_contribuicao)} reason={P.indisponivel.margem} change={ch("margem_contribuicao")}
          hint={P.margem_contribuicao_pct !== null ? `${pct(P.margem_contribuicao_pct)} do faturamento` : undefined} />
        <CompareKpi label="Taxa de conversão" value={pct(P.taxa_conversao)} reason={P.indisponivel.conversao} change={ch("taxa_conversao")}
          hint={P.atendimentos !== null ? `${P.atendimentos} atendimentos em ${P.dias_com_fluxo} dia(s)` : undefined} />
      </div>
      <p className="mt-2 text-[12px] text-subtle">Faturamento líquido = vendas concluídas (já com descontos) − devoluções do período. Comparação com o período imediatamente anterior de mesma duração.</p>

      <SectionTitle aside={<Link href="/comercial/canais" className="text-[13px] underline">Detalhar canais</Link>}>Canais comerciais</SectionTitle>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {o.canais.map((c) => (
          <CompareKpi key={c.kind} label={CHANNEL_KIND[c.kind]} value={formatBRL(c.faturamento)} change={variation(c.faturamento as number, c.faturamento_anterior as number)}
            hint={`${totalCh > 0 ? ((toNumber(c.faturamento) / totalCh) * 100).toFixed(0) : 0}% · ${c.vendas} venda(s)`} href="/comercial/canais" />
        ))}
      </div>

      <SectionTitle>Últimos 12 meses</SectionTitle>
      <Card><CardContent className="pt-5">
        <TwoSeriesBars data={o.mensal_12.map((m) => ({ month: m.month, atual: toNumber(m.faturamento), anterior: toNumber(m.ano_anterior) }))}
          a={{ key: "atual", label: "Faturamento líquido", color: "var(--chart-1)" }} b={{ key: "anterior", label: "Mesmo mês do ano anterior (bruto)", color: "var(--chart-4)" }} />
      </CardContent></Card>
      {o.periodo_ano_anterior.vendas > 0 && (
        <p className="mt-2 text-[12px] text-subtle">
          Mesmo período do ano passado: {formatBRL(o.periodo_ano_anterior.faturamento)} <Badge variant="outline">{(() => { const v = variation(P.faturamento as number, o.periodo_ano_anterior.faturamento as number); return v === null ? "—" : `${v > 0 ? "+" : ""}${(v * 100).toFixed(1).replace(".", ",")}%`; })()}</Badge>
        </p>
      )}
    </div>
  );
}
