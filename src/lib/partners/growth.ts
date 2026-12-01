// Jornada de crescimento: compara o retrato atual com as metas de cada etapa.

export type Stage = {
  id: string; position: number; name: string; revenue_target: number;
  margin_target_pct: number | null; stock_target: number | null; working_capital_target: number | null;
  capacity_target: number | null; team_target: number | null; marketing_target: number | null; reached_on: string | null; notes: string | null;
};
export type Current = {
  faturamento: number; margem_operacional: number | null; estoque_custo: number; capital_de_giro: number;
  atendimentos_mes: number; equipe: number; marketing_mes: number;
};
export type Check = { key: string; label: string; target: number | null; actual: number | null; unit: "moeda" | "percentual" | "numero"; ok: boolean | null; pct: number | null };

const pct = (a: number | null, t: number | null) => (a === null || t === null || t <= 0 ? null : Math.round((1000 * a) / t) / 10);

export function stageChecks(s: Stage, c: Current): Check[] {
  const row = (key: string, label: string, target: number | null, actual: number | null, unit: Check["unit"]): Check => ({
    key, label, target, actual, unit, ok: target === null || actual === null ? null : actual >= target, pct: pct(actual, target),
  });
  return [
    row("faturamento", "Faturamento mensal (média 3 meses)", s.revenue_target, c.faturamento, "moeda"),
    row("rentabilidade", "Margem operacional", s.margin_target_pct, c.margem_operacional, "percentual"),
    row("estoque", "Estoque a custo", s.stock_target, c.estoque_custo, "moeda"),
    row("capital_giro", "Capital de giro", s.working_capital_target, c.capital_de_giro, "moeda"),
    row("capacidade", "Capacidade de atendimento (atendimentos/mês)", s.capacity_target, c.atendimentos_mes, "numero"),
    row("equipe", "Equipe ativa", s.team_target, c.equipe, "numero"),
    row("marketing", "Investimento em marketing (mês)", s.marketing_target, c.marketing_mes, "moeda"),
  ];
}

/** Progresso da etapa: média dos indicadores com meta, cada um limitado a 100%. */
export function stageProgress(checks: Check[]): number {
  const v = checks.filter((c) => c.pct !== null).map((c) => Math.min(100, Math.max(0, c.pct!)));
  return v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : 0;
}

/** Gargalo: o indicador com meta mais distante de ser atingido. */
export function bottleneck(checks: Check[]): Check | null {
  return checks.filter((c) => c.pct !== null && c.ok === false).sort((a, b) => a.pct! - b.pct!)[0] ?? null;
}

/** Meses até a meta de faturamento num ritmo de crescimento mensal constante. */
export function monthsToTarget(current: number, target: number, monthlyGrowthPct: number): number | null {
  if (current >= target) return 0;
  if (current <= 0 || monthlyGrowthPct <= 0) return null;
  return Math.ceil(Math.log(target / current) / Math.log(1 + monthlyGrowthPct / 100));
}

/** Crescimento médio mensal composto de uma série (ignora meses zerados no início). */
export function avgGrowth(series: number[]): number | null {
  const s = series.slice(series.findIndex((v) => v > 0));
  if (s.length < 2 || s[0]! <= 0 || s[s.length - 1]! <= 0) return null;
  return Math.round((Math.pow(s[s.length - 1]! / s[0]!, 1 / (s.length - 1)) - 1) * 1000) / 10;
}
