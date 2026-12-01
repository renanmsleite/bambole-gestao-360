import { describe, it, expect } from "vitest";
import { SIMULATORS, defaultInputs, normalizeInputs, pricePayment, simulate, simulateScenario, type SimKind } from "@/lib/partners/simulators";
import { stageChecks, stageProgress, bottleneck, monthsToTarget, avgGrowth, type Stage } from "@/lib/partners/growth";

describe("simuladores", () => {
  it("parcela Price bate com a fórmula conhecida", () => {
    expect(pricePayment(10000, 2, 12)).toBeCloseTo(945.6, 1);
    expect(pricePayment(1200, 0, 12)).toBe(100);
    expect(pricePayment(0, 2, 12)).toBe(0);
  });

  it("todos os simuladores rodam com os padrões e o otimista nunca fica pior que o pessimista", () => {
    for (const k of Object.keys(SIMULATORS) as SimKind[]) {
      const r = simulate(k, defaultInputs(k));
      expect(r.base.fluxo.length).toBeGreaterThan(1);
      const last = (s: keyof typeof r) => r[s].acumulado[r[s].acumulado.length - 1]!;
      if (k !== "financiamento") expect(last("otimista")).toBeGreaterThanOrEqual(last("pessimista"));
    }
  });

  it("marketing: ROAS 400%, margem 40%, verba 3k + produção 1,5k → 1.800/mês maduro", () => {
    const r = simulateScenario("marketing", { verba_mensal: 3000, producao_mensal: 1500, roas: 400, margem_contribuicao_pct: 40, meses_rampa: 0, horizonte: 12 });
    expect(r.resultado_mensal_maduro).toBe(300);
    expect(r.ponto_equilibrio).toBe(11250);
    expect(r.payback).toBe(1);
  });

  it("ampliação com payback calculado mês a mês e investimento no mês 0", () => {
    const r = simulateScenario("ampliacao_loja", { investimento: 12000, faturamento_atual: 50000, aumento_faturamento_pct: 10, margem_contribuicao_pct: 40, custo_fixo_adicional: 1000, meses_rampa: 0, financiado_pct: 0, taxa_mensal: 0, parcelas: 0, horizonte: 12 });
    expect(r.fluxo[0]).toBe(-12000);
    expect(r.fluxo[1]).toBe(1000);
    expect(r.payback).toBe(12);
    expect(r.necessidade_caixa).toBe(-12000);
  });

  it("financiamento: parcela, comprometimento, valor máximo e alerta", () => {
    const r = simulateScenario("financiamento", { valor: 10000, taxa_mensal: 2, parcelas: 12, carencia: 0, geracao_caixa: 2000, limite_comprometimento_pct: 30, retorno_mensal: 0, horizonte: 12 });
    expect(r.parcela).toBeCloseTo(945.6, 1);
    expect(r.comprometimento_pct).toBeCloseTo(47.28, 1);
    expect(r.cabe).toBe(false);
    expect(r.valor_maximo_financiavel).toBeCloseTo(6345, 0);
    expect(r.alertas.join(" ")).toMatch(/limite/);
  });

  it("estoque: encalhe liquidado a custo e venda distribuída no giro", () => {
    const r = simulateScenario("estoque", { investimento: 10000, markup: 100, desconto_medio_pct: 0, encalhe_pct: 0, meses_giro: 2, despesas_variaveis_pct: 0, financiado_pct: 0, taxa_mensal: 0, parcelas: 0, horizonte: 4 });
    expect(r.fluxo).toEqual([-10000, 10000, 10000, 0, 0]);
    expect(r.roi).toBe(100);
  });

  it("premissas salvas são normalizadas (faltantes viram padrão, negativos viram zero)", () => {
    const n = normalizeInputs("marketing", { base: { verba_mensal: -5, roas: "300" }, lixo: 1 });
    expect(n.base.verba_mensal).toBe(0);
    expect(n.base.roas).toBe(300);
    expect(n.otimista.roas).toBe(600);
  });
});

describe("jornada de crescimento", () => {
  const stage: Stage = { id: "1", position: 1, name: "Etapa 1", revenue_target: 50000, margin_target_pct: 10, stock_target: null, working_capital_target: 30000,
    capacity_target: null, team_target: 3, marketing_target: null, reached_on: null, notes: null };
  it("checa só indicadores com meta e aponta o gargalo", () => {
    const c = stageChecks(stage, { faturamento: 40000, margem_operacional: 12, estoque_custo: 50000, capital_de_giro: 6000, atendimentos_mes: 300, equipe: 3, marketing_mes: 1000 });
    expect(c.find((x) => x.key === "estoque")!.ok).toBeNull();
    expect(c.find((x) => x.key === "rentabilidade")!.ok).toBe(true);
    expect(bottleneck(c)!.key).toBe("capital_giro");
    expect(stageProgress(c)).toBe(Math.round((80 + 100 + 20 + 100) / 4));
  });
  it("meses até a meta e crescimento composto", () => {
    expect(monthsToTarget(50000, 75000, 5)).toBe(9);
    expect(monthsToTarget(80000, 75000, 5)).toBe(0);
    expect(monthsToTarget(50000, 75000, 0)).toBeNull();
    expect(avgGrowth([0, 100, 110, 121])).toBe(10);
  });
});
