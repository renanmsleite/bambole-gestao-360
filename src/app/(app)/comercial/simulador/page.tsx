import type { Metadata } from "next";
import { getSession } from "@/lib/session";
import { todayISO, toNumber } from "@/lib/format";
import { EmptyState } from "@/components/ui/empty-state";
import { loadOverview } from "@/modules/comercial/queries";
import { GoalSimulator, type SimDefaults } from "@/modules/comercial/ui/goal-simulator";

export const metadata: Metadata = { title: "Simulador de metas" };
const n = (v: unknown) => (v === null || v === undefined ? null : Number(v));

export default async function SimulatorPage() {
  const s = await getSession();
  const today = todayISO();
  const o = await loadOverview(s.org.id, s.unitId, today.slice(0, 8) + "01", today);
  if (!o) return <EmptyState title="Não foi possível carregar os dados do simulador" />;
  const days = o.dias_abertos_mes;
  const elapsed = days.filter((d) => d < today).length, left = days.filter((d) => d >= today).length;
  const b = o.base_90d;
  const baseDays = b.vendas > 0 ? Math.max(1, Math.round((days.length / 30) * 90)) : 0;
  const fees = n(b.taxas_cartao), fat = toNumber(b.faturamento);
  const feePct = fees !== null && fat > 0 ? (100 * fees) / fat : null;
  const varPct = n(o.despesas_variaveis_pct);
  const d: SimDefaults = {
    goal: n(o.meta_mes), achieved: toNumber(o.mes.faturamento), openDaysTotal: days.length, openDaysLeft: left, openDaysElapsed: elapsed,
    salesCountMonth: o.mes.vendas,
    ticket: n(b.ticket_medio) ?? n(o.mes.ticket_medio),
    salesPerDay: b.vendas > 0 ? b.vendas / baseDays : elapsed > 0 && o.mes.vendas > 0 ? o.mes.vendas / elapsed : null,
    mcPct: n(b.margem_contribuicao_pct),
    otherVariablePct: varPct !== null && feePct !== null ? Math.max(varPct - feePct, 0) : 0,
    fixedCosts: n(o.despesas_fixas_media) ? n(o.despesas_fixas_media) : null,
    sources: {
      ticket: b.ticket_medio !== null ? "Média dos últimos 90 dias." : o.mes.ticket_medio !== null ? "Média do mês." : "Sem vendas registradas: informe uma premissa.",
      salesPerDay: b.vendas > 0 ? `${b.vendas} vendas nos últimos 90 dias ÷ ~${baseDays} dias de funcionamento.` : "Sem histórico: informe uma premissa.",
      mcPct: b.margem_contribuicao_pct !== null ? "Últimos 90 dias, após custo, taxas e impostos." : `Indisponível nos dados: ${b.indisponivel.margem ?? "sem vendas"}. Informe uma premissa.`,
      otherVariablePct: varPct !== null ? "Despesas variáveis do DRE (3 meses) sem as taxas de cartão." : "Sem DRE disponível: considere embalagens, comissões etc.",
      fixedCosts: n(o.despesas_fixas_media) ? "Média mensal dos 3 últimos meses no DRE." : o.despesas_fixas_media === null ? "Sem acesso ao DRE: informe uma premissa." : "Nenhuma despesa fixa lançada nos 3 últimos meses: informe uma premissa.",
      calendar: "dias da semana configurados, menos feriados e mais aberturas especiais do calendário",
    },
  };
  return <GoalSimulator d={d} />;
}
