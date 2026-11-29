/**
 * Inteligência financeira: alertas com critério explícito e verificável.
 * Entrada: retorno de public.get_finance_overview. Sem dados -> sem alerta (nunca inventa).
 */
import { formatBRL, formatDate, toNumber } from "@/lib/format";

type Num = number | string | null | undefined;
export interface FinanceOverview {
  today: string;
  cash: { saldo_disponivel: Num; saldo_projetado: Num; saldo_comprometido: Num; receber_incertos: Num;
          projecoes: { days: number; date: string; saldo: Num; receber: Num; pagar: Num }[] };
  margins: { month: string; receita_liquida: Num; lucro_bruto: Num; cmv_cobertura: Num; despesas_fixas: Num; parcial: boolean }[];
  expenses: { id: string; name: string; atual: Num; media_3m: Num; orcamento: Num }[];
  concentration: { total: Num; max_dia: Num; max_dia_data: string | null; max_semana: Num };
  divergences: { quantidade: number; valor: Num; cartao_vencido: number };
  working_capital: { receber: Num; pagar_operacional: Num; estoque_custo: Num; despesas_fixas_media: Num; receita_liquida_media: Num };
  debt: { now: Num; three_months_ago: Num };
  can_dre: boolean;
}

export type FinAlertLevel = "critico" | "atencao" | "info";
export interface FinAlert { id: string; level: FinAlertLevel; title: string; detail: string; criterion: string }

export const THRESHOLDS = {
  weekConcentration: 0.5, dayConcentration: 0.3, debtGrowth: 0.1, debtGrowthMin: 1000, marginDropPp: 3,
  coverageMin: 80, budgetOverrun: 0.1, expenseSpike: 0.3, expenseSpikeMin: 300,
};

export function buildFinanceAlerts(o: FinanceOverview): FinAlert[] {
  const out: FinAlert[] = [];
  const reserve = toNumber(o.working_capital.despesas_fixas_media);

  // 1) Risco de falta de caixa
  const negative = o.cash.projecoes.filter((p) => p.days <= 90).find((p) => toNumber(p.saldo) < 0);
  if (negative) {
    out.push({ id: "cash-risk", level: negative.days <= 30 ? "critico" : "atencao",
      title: `Risco de falta de caixa em até ${negative.days} dias`,
      detail: `Saldo projetado de ${formatBRL(negative.saldo)} em ${formatDate(negative.date)} (contas a pagar ${formatBRL(negative.pagar)} contra recebimentos ${formatBRL(negative.receber)}).`,
      criterion: "Saldo atual + contas a receber − contas a pagar com vencimento até a data fica negativo (horizontes de 7 a 90 dias)." });
  }

  // 2) Concentração de vencimentos
  const total = toNumber(o.concentration.total);
  if (total > 0) {
    const week = toNumber(o.concentration.max_semana) / total;
    const day = toNumber(o.concentration.max_dia) / total;
    if (week >= THRESHOLDS.weekConcentration || day >= THRESHOLDS.dayConcentration) {
      out.push({ id: "concentration", level: "atencao", title: "Vencimentos concentrados",
        detail: day >= THRESHOLDS.dayConcentration && o.concentration.max_dia_data
          ? `${Math.round(day * 100)}% dos ${formatBRL(total)} dos próximos 30 dias vencem em ${formatDate(o.concentration.max_dia_data)}.`
          : `${Math.round(week * 100)}% dos ${formatBRL(total)} dos próximos 30 dias vencem na mesma semana.`,
        criterion: `Uma semana concentra ≥ ${THRESHOLDS.weekConcentration * 100}% ou um dia ≥ ${THRESHOLDS.dayConcentration * 100}% das contas a pagar dos próximos 30 dias.` });
    }
  }

  // 3) Crescimento do endividamento
  const dNow = toNumber(o.debt.now), d3 = toNumber(o.debt.three_months_ago);
  if (dNow - d3 >= THRESHOLDS.debtGrowthMin && (d3 === 0 || (dNow - d3) / d3 >= THRESHOLDS.debtGrowth)) {
    out.push({ id: "debt-growth", level: "atencao", title: "Endividamento em alta",
      detail: `Saldo devedor foi de ${formatBRL(d3)} para ${formatBRL(dNow)} em 3 meses.`,
      criterion: `Saldo devedor (empréstimos, financiamentos, cartões e renegociações) cresceu ≥ ${THRESHOLDS.debtGrowth * 100}% e ≥ ${formatBRL(THRESHOLDS.debtGrowthMin)} em 90 dias.` });
  }

  // 4) Redução de margem (só com custo informado em ≥ 80% das vendas)
  const complete = o.margins.filter((m) => !m.parcial && toNumber(m.receita_liquida) > 0);
  if (o.can_dre && complete.length >= 3) {
    const gm = (m: FinanceOverview["margins"][number]) => (toNumber(m.lucro_bruto) / toNumber(m.receita_liquida)) * 100;
    const okCoverage = complete.slice(-3).every((m) => toNumber(m.cmv_cobertura) >= THRESHOLDS.coverageMin);
    if (okCoverage) {
      const last = complete[complete.length - 1]!;
      const prev = complete.slice(-3, -1);
      const avg = prev.reduce((a, m) => a + gm(m), 0) / prev.length;
      if (avg - gm(last) >= THRESHOLDS.marginDropPp) {
        out.push({ id: "margin-drop", level: "atencao", title: "Margem bruta em queda",
          detail: `Margem bruta de ${gm(last).toFixed(1).replace(".", ",")}% no último mês fechado contra ${avg.toFixed(1).replace(".", ",")}% nos dois anteriores.`,
          criterion: `Queda ≥ ${THRESHOLDS.marginDropPp} p.p. na margem bruta (competência), com custo informado em ≥ ${THRESHOLDS.coverageMin}% das vendas.` });
      }
    }
  }

  // 5) Despesas excessivas
  for (const e of o.expenses) {
    const now = toNumber(e.atual), avg = toNumber(e.media_3m), budget = e.orcamento === null ? null : toNumber(e.orcamento);
    if (budget !== null && budget > 0 && now > budget * (1 + THRESHOLDS.budgetOverrun)) {
      out.push({ id: `budget-${e.id}`, level: "atencao", title: `${e.name} acima do orçamento`,
        detail: `${formatBRL(now)} no mês contra orçamento de ${formatBRL(budget)}.`,
        criterion: `Despesa do mês (competência) supera o orçamento em mais de ${THRESHOLDS.budgetOverrun * 100}%.` });
    } else if (avg > 0 && now > avg * (1 + THRESHOLDS.expenseSpike) && now - avg >= THRESHOLDS.expenseSpikeMin) {
      out.push({ id: `spike-${e.id}`, level: "info", title: `${e.name} acima da média`,
        detail: `${formatBRL(now)} no mês contra média de ${formatBRL(avg)} nos 3 meses anteriores.`,
        criterion: `Despesa do mês ≥ ${THRESHOLDS.expenseSpike * 100}% acima da média dos 3 meses anteriores e diferença ≥ ${formatBRL(THRESHOLDS.expenseSpikeMin)}.` });
    }
  }

  // 6) Divergências de recebimento
  if (o.divergences.quantidade > 0) {
    out.push({ id: "divergences", level: "atencao", title: `${o.divergences.quantidade} recebimento(s) com divergência`,
      detail: `${formatBRL(o.divergences.valor)} recebidos a menor nos últimos 60 dias. Conteste com a operadora.`,
      criterion: "Recebíveis baixados com valor menor que o previsto (líquido de taxa) nos últimos 60 dias." });
  }
  if (o.divergences.cartao_vencido > 0) {
    out.push({ id: "card-overdue", level: "atencao", title: `${o.divergences.cartao_vencido} recebível(is) de cartão sem baixa`,
      detail: "A data prevista passou e o crédito não foi conciliado.", criterion: "Recebível de cartão em aberto com data prevista anterior a hoje." });
  }

  // 7) Capital de giro e 8) capacidade para novas compras
  if (reserve > 0) {
    const p30 = o.cash.projecoes.find((p) => p.days === 30);
    const p60 = o.cash.projecoes.find((p) => p.days === 60);
    if (p30 && toNumber(p30.saldo) < reserve) {
      out.push({ id: "working-capital", level: toNumber(p30.saldo) < 0 ? "critico" : "atencao", title: "Necessidade de capital de giro",
        detail: `Faltam ${formatBRL(reserve - toNumber(p30.saldo))} para manter em caixa, daqui a 30 dias, a reserva de 1 mês de despesas fixas (${formatBRL(reserve)}).`,
        criterion: "Saldo projetado em 30 dias menor que a média mensal de despesas fixas dos 3 últimos meses (reserva mínima)." });
    }
    if (p60) {
      const capacity = toNumber(p60.saldo) - reserve;
      out.push(capacity > 0
        ? { id: "purchase-capacity", level: "info", title: `Capacidade para novas compras: ${formatBRL(capacity)}`,
            detail: "Valor que pode ser comprometido em compras com vencimento em até 60 dias sem tocar a reserva mínima.",
            criterion: "Saldo projetado em 60 dias − reserva mínima (1 mês de despesas fixas)." }
        : { id: "purchase-capacity", level: "atencao", title: "Sem capacidade para novas compras",
            detail: `O saldo projetado em 60 dias (${formatBRL(p60.saldo)}) não cobre a reserva mínima de ${formatBRL(reserve)}.`,
            criterion: "Saldo projetado em 60 dias − reserva mínima ≤ 0." });
    }
  }

  const order: Record<FinAlertLevel, number> = { critico: 0, atencao: 1, info: 2 };
  return out.sort((a, b) => order[a.level] - order[b.level]);
}

// ------------------------------------------------------------------ Prioridades de pagamento
export interface Obligation {
  id: string; description: string; creditor: string | null; due_date: string; open_amount: Num; category: string | null;
  dre_group: string | null; monthly_rate: Num; fine_pct: Num; critical: boolean; is_debt: boolean; is_renegotiated: boolean; days_late: number;
}
const OPERATIONAL = [/aluguel/i, /folha/i, /sal[aá]rio/i, /imposto/i, /tribut/i, /energia/i, /pr[oó]-labore/i];

/**
 * Pontuação 0–100 (maior = pagar primeiro). Critérios:
 *  risco operacional (até 40): obrigação crítica marcada, folha, aluguel, tributos, energia, mercadoria;
 *  vencimento (até 30): atrasado > vence em 7 dias > 15 > 30;
 *  custo financeiro (até 30): juros mensais + multa; renegociação descumprida pesa mais.
 */
export function rankObligations(list: Obligation[], today: string) {
  return list.map((o) => {
    const reasons: string[] = [];
    let risk = 0;
    if (o.critical) { risk = 40; reasons.push("marcada como crítica"); }
    else if (OPERATIONAL.some((r) => r.test(`${o.category ?? ""} ${o.description}`))) { risk = 35; reasons.push("essencial à operação"); }
    else if (o.dre_group === "custo_mercadoria") { risk = 25; reasons.push("fornecedor de mercadoria"); }
    else if (o.is_renegotiated) { risk = 30; reasons.push("acordo de renegociação"); }
    else risk = 10;

    const days = Math.round((new Date(o.due_date + "T12:00:00Z").getTime() - new Date(today + "T12:00:00Z").getTime()) / 86400000);
    let due = 0;
    if (days < 0) { due = 30; reasons.push(`${-days} dia(s) em atraso`); }
    else if (days <= 7) { due = 22; reasons.push(`vence em ${days} dia(s)`); }
    else if (days <= 15) due = 14;
    else if (days <= 30) due = 8;
    else due = 3;

    const rate = toNumber(o.monthly_rate), fine = toNumber(o.fine_pct);
    const cost = Math.min(30, rate * 5 + fine * 2 + (o.is_renegotiated && days < 0 ? 10 : 0));
    if (rate > 0) reasons.push(`juros de ${rate.toLocaleString("pt-BR")}% a.m.`);
    return { ...o, score: Math.round(risk + due + cost), reasons };
  }).sort((a, b) => b.score - a.score || a.due_date.localeCompare(b.due_date));
}
