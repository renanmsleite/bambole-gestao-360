import type { Metadata } from "next";
import Link from "next/link";
import { AlertCircle, Info, ShoppingBag, TriangleAlert, Megaphone } from "lucide-react";
import { getSession } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { can } from "@/lib/permissions";
import { resolvePeriod } from "@/lib/period";
import { computeGoalStatus, workingDaysInMonth } from "@/lib/goals";
import { buildAlerts, type AlertLevel } from "@/lib/alerts";
import { formatBRL, formatDate, formatNumber, formatPercent, todayISO, toNumber } from "@/lib/format";
import type { CommandCenterData } from "@/types/command-center";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Badge } from "@/components/ui/badge";
import { Kpi, NoAccess, SectionTitle } from "@/modules/central/kpi";
import { CashFlowChart, DailySalesChart, GoalTrackingChart, MonthlySalesChart, RankingBars } from "@/modules/central/charts";
import { PriorityTasks, UpcomingEntries } from "@/modules/central/lists";
import { InfluencersSummary } from "@/modules/central/influencers";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Central de Comando" };

const ALERT_STYLE: Record<AlertLevel, { icon: typeof AlertCircle; cls: string; label: string }> = {
  critico: { icon: AlertCircle, cls: "border-danger/30 bg-danger/6 text-danger", label: "Crítico" },
  atencao: { icon: TriangleAlert, cls: "border-warning/30 bg-warning/6 text-warning", label: "Atenção" },
  info: { icon: Info, cls: "border-info/30 bg-info/6 text-info", label: "Informação" },
};

export default async function CommandCenterPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const s = await getSession();
  const sp = await searchParams;
  const today = todayISO();
  const period = resolvePeriod(sp, today);
  const supabase = await createClient();

  if (!can(s.permissions, "central")) {
    return <EmptyState title="Sem acesso à Central de Comando" description="Peça a um proprietário para liberar o acesso." />;
  }

  const { data, error } = await supabase.rpc("get_command_center", {
    p_org: s.org.id, p_unit: s.unitId, p_today: today, p_from: period.from, p_to: period.to,
  });
  if (error || !data) {
    return <EmptyState icon={AlertCircle} title="Não foi possível carregar a Central" description="Verifique a conexão e recarregue a página. Se persistir, confira se as migrations do banco foram aplicadas." />;
  }
  const d = data as CommandCenterData;
  const goal = computeGoalStatus({
    goal: d.goal ? toNumber(d.goal.amount) : null, achieved: toNumber(d.sales?.month), today,
    monthStart: d.reference.month_start, weekdays: d.working_weekdays, openDays: d.open_days_month,
  });
  const alerts = buildAlerts(d, goal);
  const ticket = d.sales && d.sales.month_count > 0 ? toNumber(d.sales.month) / d.sales.month_count : null;
  const hasSales = Boolean(d.sales?.has_any);
  const firstName = s.user.name.split(" ")[0];

  // Resultado operacional do mês (BUSINESS_RULES §4)
  const opResult = d.sales && d.finance ? (() => {
    const revenue = toNumber(d.sales.month), cogs = toNumber(d.sales.cogs_month);
    const fees = toNumber(d.finance.card_fees_month), expenses = toNumber(d.finance.expenses_month);
    // Preferência: resultado operacional do DRE gerencial (mesma regra da tela de DRE)
    const fromDre = d.finance.operating_result_month;
    return { revenue, cogs, fees, expenses, result: fromDre !== null && fromDre !== undefined ? toNumber(fromDre) : revenue - cogs - fees - expenses };
  })() : null;

  return (
    <div>
      <div className="mb-6 flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-[22px] font-bold tracking-tight sm:text-[25px]">Olá, {firstName}</h1>
          <p className="text-sm text-muted">
            {formatDate(today)} · {s.unitId ? s.units.find((u) => u.id === s.unitId)?.name : s.units.length > 1 ? "Todas as unidades" : s.units[0]?.name}
            {" · "}Período: {period.preset === "personalizado" ? `${formatDate(period.from)} a ${formatDate(period.to)}` : period.label}
          </p>
        </div>
      </div>

      {alerts.length > 0 && (
        <section aria-label="Alertas estratégicos" className="mb-6 grid gap-2 md:grid-cols-2">
          {alerts.slice(0, 6).map((a) => {
            const st = ALERT_STYLE[a.level];
            const inner = (
              <div className={cn("flex h-full gap-3 rounded-lg border px-4 py-3", st.cls)}>
                <st.icon className="mt-0.5 size-4 shrink-0" aria-label={st.label} />
                <div>
                  <p className="text-sm font-medium">{a.title}</p>
                  <p className="mt-0.5 text-[13px] text-foreground/75">{a.detail}</p>
                </div>
              </div>
            );
            return a.href ? <Link key={a.id} href={a.href}>{inner}</Link> : <div key={a.id}>{inner}</div>;
          })}
        </section>
      )}

      {/* ----------------------------------------------------- Faturamento */}
      <SectionTitle>Faturamento</SectionTitle>
      {!d.sales ? (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {["Hoje", "Semana", "Mês", "Ano"].map((l) => <NoAccess key={l} label={`Faturamento · ${l}`} />)}
        </div>
      ) : !hasSales ? (
        <EmptyState icon={ShoppingBag} title="Nenhuma venda registrada ainda"
          description="Os indicadores de faturamento, ticket médio, metas e gráficos são calculados a partir das vendas. Registre a primeira em Novo › Venda." />
      ) : (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Kpi label="Hoje" value={formatBRL(d.sales.today)} />
          <Kpi label="Semana" value={formatBRL(d.sales.week)} hint={`desde ${formatDate(d.reference.week_start)}`} />
          <Kpi label="Mês" value={formatBRL(d.sales.month)} hint={`${formatNumber(d.sales.month_count)} vendas`} />
          <Kpi label="Ano" value={formatBRL(d.sales.year)} />
        </div>
      )}

      {/* ----------------------------------------------------- Meta */}
      {d.sales && (
        <div className="mt-3 grid gap-3 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <CardHeader>
              <div>
                <CardTitle>Meta mensal</CardTitle>
                <CardDescription>{d.goal ? `${formatBRL(d.goal.amount)} · ${goal.workingDaysLeft} dia(s) útil(eis) restante(s)` : "Nenhuma meta cadastrada para este mês"}</CardDescription>
              </div>
              {d.goal && (
                <Badge variant={goal.pace === "abaixo" ? "warning" : goal.pace === "acima" ? "success" : "default"}>
                  {goal.pace === "abaixo" ? "Abaixo do ritmo" : goal.pace === "acima" ? "Acima do ritmo" : "No ritmo"}
                </Badge>
              )}
            </CardHeader>
            <CardContent>
              {d.goal ? (
                <>
                  <div className="flex flex-wrap items-end gap-x-8 gap-y-3">
                    <div><p className="text-[12px] text-muted">Atingido</p><p className="text-2xl font-semibold tabular">{formatPercent(goal.progress)}</p></div>
                    <div><p className="text-[12px] text-muted">Falta</p><p className="text-lg font-semibold tabular">{formatBRL(goal.remaining)}</p></div>
                    <div><p className="text-[12px] text-muted">Meta diária necessária</p><p className="text-lg font-semibold tabular">{goal.dailyNeeded === null ? "—" : formatBRL(goal.dailyNeeded)}</p></div>
                    <div><p className="text-[12px] text-muted">Projeção no ritmo atual</p><p className="text-lg font-semibold tabular">{goal.projection === null ? "—" : formatBRL(goal.projection)}</p></div>
                  </div>
                  <div className="relative mt-4 h-2.5 rounded-full bg-surface-2" role="progressbar" aria-valuenow={Math.round(goal.progress * 100)} aria-valuemin={0} aria-valuemax={100} aria-label="Progresso da meta">
                    <div className="h-full rounded-full bg-primary" style={{ width: `${Math.min(goal.progress, 1) * 100}%` }} />
                    <div className="absolute -top-1 h-4.5 w-0.5 bg-foreground/50" style={{ left: `${goal.expectedByNow * 100}%` }} title="Esperado até hoje" />
                  </div>
                  <p className="mt-2 text-[12px] text-subtle">Marcador: esperado até hoje ({formatPercent(goal.expectedByNow)}), considerando os dias de funcionamento.</p>
                  <div className="mt-4"><GoalTrackingChart daily={d.sales.daily_month} goal={goal.goal} today={today}
                    workingDays={d.open_days_month ?? workingDaysInMonth(d.reference.month_start, d.working_weekdays)} /></div>
                </>
              ) : (
                <EmptyState compact title="Cadastre a meta do mês" description="Com a meta, a Central calcula percentual atingido, meta diária necessária e ritmo."
                  action={can(s.permissions, "comercial.metas", "create") ? <Link href="/comercial/metas" className="text-sm font-medium underline">Cadastrar meta</Link> : undefined} />
              )}
            </CardContent>
          </Card>
          <div className="grid gap-3">
            <Kpi label="Ticket médio (mês)" value={ticket === null ? "—" : formatBRL(ticket)} hint={ticket === null ? "Sem vendas no mês" : `${d.sales.month_count} vendas`} />
            <Kpi label={`Faturamento no período`} value={formatBRL(d.sales.period)} hint={`${formatNumber(d.sales.period_count)} vendas · ${period.label.toLowerCase()}`} />
            {d.customers ? (
              <Kpi label="Clientes ativos" value={formatNumber(d.customers.active)} hint={`compraram nos últimos ${d.customers.active_days} dias · ${formatNumber(d.customers.total)} cadastrados`} />
            ) : <NoAccess label="Clientes ativos" />}
          </div>
        </div>
      )}

      {/* ----------------------------------------------------- Financeiro */}
      <SectionTitle>Financeiro</SectionTitle>
      {!d.finance ? (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-6">
          {["Saldo", "Contas a pagar", "Contas a receber", "Recebíveis de cartão", "Dívidas em atraso", "Resultado operacional"].map((l) => <NoAccess key={l} label={l} />)}
        </div>
      ) : (
        <>
          {!d.finance.has_any && (
            <p className="mb-3 text-[13px] text-muted">Nenhum lançamento financeiro ainda. Vendas geram recebíveis automaticamente; despesas entram por Novo › Conta a pagar. Para o saldo refletir a realidade, informe o saldo inicial das contas em Configurações.</p>
          )}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-6">
            <Kpi label="Saldo financeiro" value={formatBRL(d.finance.balance)} tone={toNumber(d.finance.balance) < 0 ? "danger" : undefined} hint="saldo inicial + realizado" />
            <Kpi label="Contas a pagar" value={formatBRL(d.finance.payable_pending)} hint={`${d.finance.payable_count} em aberto · ${formatBRL(d.finance.payable_next7)} em 7 dias`} />
            <Kpi label="Contas a receber" value={formatBRL(d.finance.receivable_pending)} hint="exceto cartões" />
            <Kpi label="Recebíveis de cartão" value={formatBRL(d.finance.card_receivables)} hint="líquido de taxas" />
            <Kpi label="Dívidas em atraso" value={formatBRL(d.finance.overdue_total)} tone={toNumber(d.finance.overdue_total) > 0 ? "danger" : undefined} hint={`${d.finance.overdue_count} conta(s)`} />
            <Kpi label="Resultado operacional (mês)" value={opResult ? formatBRL(opResult.result) : "—"}
              tone={opResult && opResult.result < 0 ? "danger" : opResult && opResult.result > 0 ? "success" : undefined}
              hint={d.sales?.cogs_coverage !== null && d.sales?.cogs_coverage !== undefined ? `custo informado em ${toNumber(d.sales.cogs_coverage).toLocaleString("pt-BR")}% das vendas` : "requer vendas e despesas"} />
          </div>
          <div className="mt-3 grid gap-3 lg:grid-cols-2">
            <Card>
              <CardHeader><div><CardTitle>Fluxo de caixa realizado</CardTitle><CardDescription>Entradas e saídas pagas, últimos 6 meses</CardDescription></div></CardHeader>
              <CardContent>{d.finance.has_any ? <CashFlowChart months={d.finance.cash_flow_6m} /> : <EmptyState compact title="Sem movimentação registrada" />}</CardContent>
            </Card>
            <Card>
              <CardHeader><div><CardTitle>Próximos vencimentos</CardTitle><CardDescription>Atrasados e próximos 7 dias</CardDescription></div></CardHeader>
              <CardContent className="pt-2"><UpcomingEntries items={d.finance.upcoming} today={today} canSettle={can(s.permissions, "financeiro", "edit")} /></CardContent>
            </Card>
          </div>
        </>
      )}

      {/* ----------------------------------------------------- Vendas */}
      {d.sales && hasSales && (
        <>
          <SectionTitle>Desempenho comercial</SectionTitle>
          <div className="grid gap-3 lg:grid-cols-2">
            <Card>
              <CardHeader><div><CardTitle>Vendas por dia</CardTitle><CardDescription>Mês corrente</CardDescription></div></CardHeader>
              <CardContent><DailySalesChart daily={d.sales.daily_month} today={today} /></CardContent>
            </Card>
            <Card>
              <CardHeader><div><CardTitle>Evolução de vendas</CardTitle><CardDescription>Últimos 12 meses</CardDescription></div></CardHeader>
              <CardContent><MonthlySalesChart months={d.sales.monthly_12} /></CardContent>
            </Card>
            <Card>
              <CardHeader><div><CardTitle>Vendas por canal</CardTitle><CardDescription>{period.label}</CardDescription></div></CardHeader>
              <CardContent>{d.sales.by_channel.length ? <RankingBars items={d.sales.by_channel} /> : <EmptyState compact title="Sem vendas no período" />}</CardContent>
            </Card>
            <Card>
              <CardHeader><div><CardTitle>Vendas por marca</CardTitle><CardDescription>{period.label} · desconto rateado entre os itens</CardDescription></div></CardHeader>
              <CardContent>{d.sales.by_brand.length ? <RankingBars items={d.sales.by_brand} color="var(--chart-2)" /> : <EmptyState compact title="Sem vendas no período" />}</CardContent>
            </Card>
          </div>
          <Card className="mt-3">
            <CardHeader><div><CardTitle>Vendedores</CardTitle><CardDescription>{period.label}</CardDescription></div></CardHeader>
            <CardContent className="overflow-x-auto pt-2">
              {d.sales.by_seller.length === 0 ? <EmptyState compact title="Sem vendas no período" /> : (
                <table className="w-full text-sm">
                  <thead className="text-left text-[12px] text-muted"><tr>
                    <th className="py-2 font-medium">Vendedor(a)</th><th className="py-2 text-right font-medium">Vendas</th>
                    <th className="py-2 text-right font-medium">Ticket médio</th><th className="py-2 text-right font-medium">Faturamento</th>
                    <th className="py-2 text-right font-medium">Participação</th></tr></thead>
                  <tbody className="divide-y divide-border">
                    {d.sales.by_seller.map((v) => (
                      <tr key={v.user_id ?? "none"}>
                        <td className="py-2.5">{v.name}</td>
                        <td className="py-2.5 text-right tabular">{formatNumber(v.count)}</td>
                        <td className="py-2.5 text-right tabular">{formatBRL(v.ticket)}</td>
                        <td className="py-2.5 text-right font-medium tabular">{formatBRL(v.total)}</td>
                        <td className="py-2.5 text-right tabular text-muted">{formatPercent(toNumber(v.total) / (toNumber(d.sales!.period) || 1))}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </CardContent>
          </Card>
        </>
      )}

      {/* ----------------------------------------------------- Influencers */}
      {can(s.permissions, "marketing") && (
        <>
          <SectionTitle>Influencers</SectionTitle>
          <InfluencersSummary orgId={s.org.id} today={today} />
        </>
      )}

      {/* ----------------------------------------------------- Operação */}
      <SectionTitle>Operação</SectionTitle>
      <div className="grid gap-3 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader><div><CardTitle>Tarefas prioritárias</CardTitle><CardDescription>Abertas, por prioridade e prazo</CardDescription></div></CardHeader>
          <CardContent className="pt-2"><PriorityTasks tasks={d.tasks} today={today} canEdit={can(s.permissions, "agenda", "edit")} userId={s.user.id} /></CardContent>
        </Card>
        <div className="grid content-start gap-3">
          {d.stock ? (
            toNumber(d.stock.units) > 0 ? (<>
              <Kpi label="Estoque a preço de custo" value={formatBRL(d.stock.cost)} hint={d.stock.missing_cost ? `${d.stock.missing_cost} item(ns) sem custo` : `${formatNumber(d.stock.units)} peças`} />
              <Kpi label="Estoque a preço de venda" value={formatBRL(d.stock.sale)} hint={`${formatNumber(d.stock.skus)} SKUs`} />
            </>) : (
              <EmptyState compact title="Estoque ainda não cadastrado" description="Os valores de estoque a custo e a venda aparecem quando o módulo Estoque (fase 3) receber os produtos." />
            )
          ) : <><NoAccess label="Estoque a preço de custo" /><NoAccess label="Estoque a preço de venda" /></>}
          {d.campaigns ? (
            <Card>
              <CardHeader className="pb-0"><CardTitle className="flex items-center gap-2"><Megaphone className="size-4 text-muted" />Campanhas em andamento</CardTitle></CardHeader>
              <CardContent className="pt-3">
                {d.campaigns.length === 0 ? <p className="text-[13px] text-muted">Nenhuma campanha ativa hoje.</p> : (
                  <ul className="space-y-2">{d.campaigns.map((c) => (
                    <li key={c.id} className="text-sm">{c.name}<span className="block text-[12px] text-subtle">{formatDate(c.starts_on)}{c.ends_on ? ` a ${formatDate(c.ends_on)}` : ""}</span></li>
                  ))}</ul>
                )}
              </CardContent>
            </Card>
          ) : <NoAccess label="Campanhas em andamento" />}
        </div>
      </div>
    </div>
  );
}
