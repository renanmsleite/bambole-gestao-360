import type { Metadata } from "next";
import Link from "next/link";
import { AlertCircle, Info, TriangleAlert } from "lucide-react";
import { getSession } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { can } from "@/lib/permissions";
import { formatBRL, formatDate, formatMonthLabel, todayISO, toNumber } from "@/lib/format";
import { buildFinanceAlerts, type FinanceOverview, type FinAlertLevel } from "@/lib/finance/intelligence";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Kpi, SectionTitle } from "@/modules/central/kpi";
import { BalanceChart } from "@/modules/financeiro/ui/charts";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Visão financeira" };

const STYLE: Record<FinAlertLevel, { icon: typeof AlertCircle; cls: string; label: string }> = {
  critico: { icon: AlertCircle, cls: "border-danger/30 bg-danger/6 text-danger", label: "Crítico" },
  atencao: { icon: TriangleAlert, cls: "border-warning/30 bg-warning/6 text-warning", label: "Atenção" },
  info: { icon: Info, cls: "border-info/30 bg-info/6 text-info", label: "Informação" },
};

export default async function FinanceOverviewPage() {
  const s = await getSession();
  const supabase = await createClient();
  const today = todayISO();
  const { data, error } = await supabase.rpc("get_finance_overview", { p_org: s.org.id, p_unit: s.unitId, p_today: today });
  if (error || !data) return <EmptyState icon={AlertCircle} title="Não foi possível carregar a visão financeira" description="Confira se as migrations do Financeiro foram aplicadas." />;
  const o = data as FinanceOverview & { cash: { diario: { date: string; saldo: number }[]; futuro: { date: string; saldo: number }[]; receber_30: number } };
  const alerts = buildFinanceAlerts(o);
  const reserve = toNumber(o.working_capital.despesas_fixas_media);
  const p60 = o.cash.projecoes.find((p) => p.days === 60);
  const capacity = reserve > 0 && p60 ? toNumber(p60.saldo) - reserve : null;
  // Pouco histórico lançado: mostra o caminho para importar o passado da loja
  const { count: entriesCount } = await supabase.from("financial_entries").select("id", { count: "exact", head: true }).eq("org_id", s.org.id);
  const showImport = (entriesCount ?? 0) < 50 && can(s.permissions, "financeiro.importacao", "create");

  return (
    <div>
      {showImport && (
        <Link href="/financeiro/importar" className="mb-4 flex items-center justify-between gap-3 rounded-lg border border-border bg-accent px-4 py-3 text-[13px] text-accent-foreground hover:border-border-strong">
          <span><strong>Tem o histórico da loja em planilhas?</strong> Importe o que já foi pago e recebido desde a abertura para a DRE e o fluxo de caixa mostrarem o passado.</span>
          <span className="shrink-0 font-medium">Importar histórico →</span>
        </Link>
      )}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Kpi label="Saldo disponível" value={formatBRL(o.cash.saldo_disponivel)} tone={toNumber(o.cash.saldo_disponivel) < 0 ? "danger" : undefined} hint="contas + realizado" href="/financeiro/contas-bancarias" />
        <Kpi label="Saldo comprometido" value={formatBRL(o.cash.saldo_comprometido)} hint="a pagar vencido e até 30 dias" href="/financeiro/contas-a-pagar" />
        <Kpi label="A receber em 30 dias" value={formatBRL(o.cash.receber_30)} href="/financeiro/contas-a-receber" />
        <Kpi label="Saldo projetado (30 dias)" value={formatBRL(o.cash.saldo_projetado)} tone={toNumber(o.cash.saldo_projetado) < 0 ? "danger" : undefined} href="/financeiro/fluxo-de-caixa" />
        <Kpi label="Capacidade de compra (60 dias)" value={capacity === null ? "—" : formatBRL(Math.max(capacity, 0))}
          tone={capacity !== null && capacity <= 0 ? "danger" : undefined}
          hint={capacity === null ? "requer histórico de despesas fixas" : `após reserva de ${formatBRL(reserve)}`} />
      </div>

      <SectionTitle aside={<span className="text-[12px] text-subtle">Critérios verificáveis, calculados com os lançamentos reais</span>}>Inteligência financeira</SectionTitle>
      {alerts.length === 0 ? (
        <EmptyState compact title="Nenhum alerta no momento" description="Os alertas aparecem quando os dados indicam risco de caixa, concentração de vencimentos, alta de dívida, queda de margem, despesas fora do padrão ou divergências." />
      ) : (
        <div className="grid gap-2 md:grid-cols-2">
          {alerts.map((a) => {
            const st = STYLE[a.level];
            return (
              <details key={a.id} className={cn("group rounded-lg border px-4 py-3", st.cls)}>
                <summary className="flex cursor-pointer list-none gap-3">
                  <st.icon className="mt-0.5 size-4 shrink-0" aria-label={st.label} />
                  <div className="flex-1">
                    <p className="text-sm font-medium">{a.title}</p>
                    <p className="mt-0.5 text-[13px] text-foreground/75">{a.detail}</p>
                  </div>
                </summary>
                <p className="mt-2 border-t border-current/10 pt-2 text-[12px] text-foreground/60"><strong>Critério:</strong> {a.criterion}</p>
              </details>
            );
          })}
        </div>
      )}

      <div className="mt-6 grid gap-3 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader><div><CardTitle>Saldo realizado e projetado</CardTitle><CardDescription>Mês corrente e próximos 90 dias</CardDescription></div></CardHeader>
          <CardContent><BalanceChart realized={o.cash.diario} projected={o.cash.futuro} /></CardContent>
        </Card>
        <Card>
          <CardHeader><div><CardTitle>Projeções</CardTitle><CardDescription>Saldo atual + a receber − a pagar</CardDescription></div></CardHeader>
          <CardContent className="pt-2">
            <table className="w-full text-sm">
              <tbody className="divide-y divide-border">
                {o.cash.projecoes.map((p) => (
                  <tr key={p.days}><td className="py-2 text-muted">{p.days} dias <span className="text-[11px] text-subtle">({formatDate(p.date)})</span></td>
                    <td className={cn("py-2 text-right font-medium tabular", toNumber(p.saldo) < 0 && "text-danger")}>{formatBRL(p.saldo)}</td></tr>
                ))}
              </tbody>
            </table>
            {toNumber(o.cash.receber_incertos) > 0 && <p className="mt-3 text-[12px] text-warning">{formatBRL(o.cash.receber_incertos)} a receber vencidos há mais de 30 dias ficam fora da projeção (recebimento incerto).</p>}
          </CardContent>
        </Card>
      </div>

      {o.can_dre && o.margins.length > 0 && can(s.permissions, "financeiro.dre") && (
        <Card className="mt-3">
          <CardHeader><div><CardTitle>Margens recentes</CardTitle><CardDescription>Competência · detalhes no <Link href="/financeiro/dre" className="underline">DRE gerencial</Link></CardDescription></div></CardHeader>
          <CardContent className="overflow-x-auto pt-2">
            <table className="w-full text-sm">
              <thead className="text-left text-[12px] text-muted"><tr><th className="py-2 font-medium">Mês</th><th className="py-2 text-right font-medium">Receita líquida</th><th className="py-2 text-right font-medium">Lucro bruto</th><th className="py-2 text-right font-medium">Margem bruta</th><th className="py-2 text-right font-medium">Despesas fixas</th><th className="py-2 text-right font-medium">Custo informado</th></tr></thead>
              <tbody className="divide-y divide-border">
                {o.margins.map((m) => {
                  const rl = toNumber(m.receita_liquida);
                  return (
                    <tr key={m.month}>
                      <td className="py-2">{formatMonthLabel(m.month, "long")}{m.parcial && <span className="ml-1 text-[11px] text-subtle">(parcial)</span>}</td>
                      <td className="py-2 text-right tabular">{formatBRL(rl)}</td>
                      <td className="py-2 text-right tabular">{formatBRL(m.lucro_bruto)}</td>
                      <td className="py-2 text-right tabular">{rl > 0 ? `${((toNumber(m.lucro_bruto) / rl) * 100).toFixed(1).replace(".", ",")}%` : "—"}</td>
                      <td className="py-2 text-right tabular">{formatBRL(m.despesas_fixas)}</td>
                      <td className={cn("py-2 text-right tabular", m.cmv_cobertura !== null && toNumber(m.cmv_cobertura) < 80 && "text-warning")}>{m.cmv_cobertura === null ? "—" : `${toNumber(m.cmv_cobertura).toLocaleString("pt-BR")}%`}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
