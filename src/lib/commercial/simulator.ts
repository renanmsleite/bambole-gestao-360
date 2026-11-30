/**
 * Simulador de metas (BUSINESS_RULES.md §25). Função pura: mesma entrada, mesmo resultado.
 * Premissas ausentes viram null — o simulador não inventa ticket nem margem.
 */
export interface GoalSimInput {
  goal: number;
  achieved: number;            // faturamento líquido do mês até agora
  openDaysTotal: number;       // dias de funcionamento do mês (calendário real)
  openDaysLeft: number;        // dias de funcionamento restantes, incluindo hoje
  openDaysElapsed: number;     // dias de funcionamento já encerrados
  salesCountMonth: number;     // vendas no mês até agora
  ticket: number | null;       // ticket médio de referência
  salesPerDay: number | null;  // ritmo de vendas por dia aberto
  mcPct: number | null;        // margem de contribuição % (após CMV, taxas e impostos)
  otherVariablePct: number;    // outras despesas variáveis % da receita (embalagens etc.)
  fixedCosts: number | null;   // despesas fixas do mês
}
export interface GoalSimResult {
  remaining: number;
  progress: number;
  dailyNeeded: number | null;
  currentDailyAvg: number | null;
  dailyIncreasePct: number | null;
  salesNeededMonth: number | null;
  salesNeededRemaining: number | null;
  salesNeededPerDay: number | null;
  ticketNeeded: number | null;
  projection: number | null;
  mcEstimated: number | null;
  operatingResult: number | null;
  breakEvenRevenue: number | null;
  missing: string[];
}

export const GOAL_PRESETS = [100000, 200000, 300000] as const;

export function simulateGoal(i: GoalSimInput): GoalSimResult {
  const missing: string[] = [];
  const remaining = Math.max(i.goal - i.achieved, 0);
  const progress = i.goal > 0 ? i.achieved / i.goal : 0;
  const dailyNeeded = remaining === 0 ? 0 : i.openDaysLeft > 0 ? remaining / i.openDaysLeft : null;
  const currentDailyAvg = i.openDaysElapsed > 0 ? i.achieved / i.openDaysElapsed : null;
  const dailyIncreasePct = dailyNeeded !== null && currentDailyAvg ? dailyNeeded / currentDailyAvg - 1 : null;
  const projection = currentDailyAvg !== null ? i.achieved + currentDailyAvg * i.openDaysLeft : null;

  let salesNeededMonth: number | null = null, salesNeededRemaining: number | null = null, salesNeededPerDay: number | null = null;
  if (i.ticket && i.ticket > 0) {
    salesNeededMonth = Math.ceil(i.goal / i.ticket);
    salesNeededRemaining = Math.ceil(remaining / i.ticket);
    salesNeededPerDay = i.openDaysLeft > 0 ? salesNeededRemaining / i.openDaysLeft : null;
  } else missing.push("ticket médio");

  let ticketNeeded: number | null = null;
  if (i.salesPerDay && i.salesPerDay > 0 && dailyNeeded !== null) ticketNeeded = dailyNeeded / i.salesPerDay;
  else if (!i.salesPerDay) missing.push("ritmo de vendas por dia");

  let mcEstimated: number | null = null, operatingResult: number | null = null, breakEvenRevenue: number | null = null;
  if (i.mcPct !== null) {
    const effective = i.mcPct / 100 - i.otherVariablePct / 100;
    mcEstimated = i.goal * effective;
    if (i.fixedCosts !== null) {
      operatingResult = mcEstimated - i.fixedCosts;
      breakEvenRevenue = effective > 0 ? i.fixedCosts / effective : null;
    } else missing.push("despesas fixas");
  } else missing.push("margem de contribuição");

  return { remaining, progress, dailyNeeded, currentDailyAvg, dailyIncreasePct, salesNeededMonth, salesNeededRemaining,
    salesNeededPerDay, ticketNeeded, projection, mcEstimated, operatingResult, breakEvenRevenue, missing };
}
