/**
 * Métricas de tráfego pago (BUSINESS_RULES.md §29). ROAS sozinho engana:
 * a campanha só se paga quando a margem de contribuição da receita atribuída supera o gasto.
 */
export interface AdTotals { spend: number; reach: number | null; impressions: number | null; clicks: number | null; leads: number | null; conversions: number | null; revenue: number | null }
export interface AdMetrics { ctr: number | null; cpc: number | null; cpm: number | null; cpl: number | null; cac: number | null; roas: number | null;
  breakEvenRoas: number | null; contribution: number | null; resultAfterAds: number | null; verdict: "lucro" | "prejuizo" | "sem_dados" }

export function adMetrics(t: AdTotals, mcPct: number | null): AdMetrics {
  const div = (a: number | null, b: number | null) => (a === null || b === null || !b ? null : a / b);
  const roas = div(t.revenue, t.spend);
  const breakEvenRoas = mcPct && mcPct > 0 ? 100 / mcPct : null;
  const contribution = t.revenue !== null && mcPct !== null ? (t.revenue * mcPct) / 100 : null;
  const resultAfterAds = contribution !== null ? contribution - t.spend : null;
  return {
    ctr: div(t.clicks, t.impressions) === null ? null : div(t.clicks, t.impressions)! * 100,
    cpc: div(t.spend, t.clicks), cpm: div(t.spend, t.impressions) === null ? null : div(t.spend, t.impressions)! * 1000,
    cpl: div(t.spend, t.leads), cac: div(t.spend, t.conversions), roas, breakEvenRoas, contribution, resultAfterAds,
    verdict: resultAfterAds === null ? "sem_dados" : resultAfterAds >= 0 ? "lucro" : "prejuizo",
  };
}

export function sumResults(rows: { spend: number | string; reach: number | null; impressions: number | null; clicks: number | null; leads: number | null; conversions: number | null; revenue: number | string | null }[]): AdTotals {
  const s = (k: keyof AdTotals) => { const v = rows.map((r) => r[k as keyof typeof r]).filter((x) => x !== null && x !== undefined); return v.length ? v.reduce((a: number, b) => a + Number(b), 0) : null; };
  return { spend: rows.reduce((a, r) => a + Number(r.spend), 0), reach: s("reach"), impressions: s("impressions"), clicks: s("clicks"), leads: s("leads"), conversions: s("conversions"), revenue: s("revenue") };
}
