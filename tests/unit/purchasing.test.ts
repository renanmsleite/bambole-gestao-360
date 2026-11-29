import { describe, it, expect } from "vitest";
import { buildPurchaseInsights } from "@/lib/purchasing/insights";
import type { OpenToBuy, SupplierMetric } from "@/lib/purchasing/types";

const m = (over: Partial<SupplierMetric>): SupplierMetric => ({
  supplier_id: "s", name: "Fornecedor", brands: 1, total_comprado: 10000, pedidos_pendentes: 0, total_vendido: 20000, pecas_vendidas: 100,
  cmv: 9000, cobertura_custo: 95, margem_contribuicao: 7000, margem_contribuicao_pct: 35, participacao_faturamento: 20, estoque_custo: 8000,
  capital_investido: 8000, giro_estoque: 6, cobertura_dias: 60, rentabilidade_pct: 150, prazo_medio_pagamento: 60, valor_em_aberto: 5000,
  valor_vencido: 0, valor_pago_periodo: 3000, indisponivel: {}, ...over,
});
const otb = (over: Partial<OpenToBuy>): OpenToBuy => ({ start: "2026-12-01", end: "2027-02-28", months: 3, mensal: [], vendas_previstas: 90000, cmv_pct: 50,
  cmv_fonte: "historico", vendas_previstas_custo: 45000, estoque_atual_custo: 30000, cobertura_meses: 2, estoque_final_desejado: 30000,
  pedidos_pendentes: 10000, otb_mercadoria: 35000, capacidade_financeira: 20000, reserva_minima: 15000, otb_final: 20000, limitado_por: "caixa",
  orcamento: 0, comprometido: 0, avisos: [], ...over });

describe("sugestões de compras", () => {
  it("sugere reposição para marca com estoque curto e boa margem", () => {
    const r = buildPurchaseInsights([m({ supplier_id: "a", name: "Kyly", cobertura_dias: 18 })], null);
    expect(r.map((x) => x.id)).toContain("repo-a");
  });
  it("sugere reduzir compras com estoque parado", () => {
    const r = buildPurchaseInsights([m({ supplier_id: "b", cobertura_dias: 240, giro_estoque: 1.5 })], null);
    expect(r.map((x) => x.kind)).toContain("reducao");
  });
  it("prioriza renegociação de dívida vencida", () => {
    const r = buildPurchaseInsights([m({ supplier_id: "c", valor_vencido: 2500, margem_contribuicao_pct: 10 })], null);
    expect(r.find((x) => x.id === "reneg-c")).toBeDefined();
    expect(r.find((x) => x.id === "cost-c")).toBeUndefined();
  });
  it("sugere prazo maior quando o caixa financia o estoque", () => {
    const r = buildPurchaseInsights([m({ supplier_id: "d", prazo_medio_pagamento: 30, cobertura_dias: 90 })], null);
    expect(r.map((x) => x.id)).toContain("term-d");
  });
  it("sugere redistribuição entre a mais e a menos rentável", () => {
    const r = buildPurchaseInsights([m({ supplier_id: "x", name: "Milon", rentabilidade_pct: 220 }), m({ supplier_id: "y", name: "Lupo", rentabilidade_pct: 60 })], null);
    expect(r.find((x) => x.kind === "redistribuicao")!.title).toMatch(/de Lupo para Milon/);
  });
  it("não sugere nada sem dados (indicadores indisponíveis)", () => {
    const blank = m({ cobertura_dias: null, margem_contribuicao_pct: null, giro_estoque: null, rentabilidade_pct: null, prazo_medio_pagamento: null, valor_vencido: null, total_vendido: null });
    expect(buildPurchaseInsights([blank], null)).toEqual([]);
  });
  it("OTB: segura compras quando zerado e avisa limite de caixa", () => {
    expect(buildPurchaseInsights([], otb({ otb_final: 0 }))[0]!.id).toBe("otb-zero");
    expect(buildPurchaseInsights([], otb({}))[0]!.id).toBe("otb-cash");
  });
});

import { buildPurchasingAiContext, PURCHASING_AI_RULES } from "@/lib/purchasing/ai-context";
describe("contexto de compras para a IA", () => {
  it("marca indicadores sem dados como indisponíveis e nunca inventa zero", () => {
    const ctx = buildPurchasingAiContext({ otb: null, insights: [], pending: [], metrics: { from: "2026-01-01", to: "2026-11-29", faturamento_total: null,
      suppliers: [{ supplier_id: "s1", name: "Fornecedor X", brands: 1, total_comprado: 1000, pedidos_pendentes: 0, total_vendido: null, pecas_vendidas: null, cmv: null, cobertura_custo: null,
        margem_contribuicao: null, margem_contribuicao_pct: null, participacao_faturamento: null, estoque_custo: null, capital_investido: null, giro_estoque: null, cobertura_dias: null,
        rentabilidade_pct: null, prazo_medio_pagamento: null, valor_em_aberto: 0, valor_vencido: 0, valor_pago_periodo: 0, indisponivel: { vendas: "sem vendas por produto" } }] } });
    expect(ctx).toContain("vendido indisponível");
    expect(ctx).toContain("sem vendas por produto");
    expect(ctx).toContain("Open to Buy: não calculado");
  });
  it("regras proíbem aprovar pedidos e pagar", () => {
    expect(PURCHASING_AI_RULES).toMatch(/NÃO aprova pedidos/);
    expect(PURCHASING_AI_RULES).toMatch(/NÃO realiza pagamentos/);
  });
});
