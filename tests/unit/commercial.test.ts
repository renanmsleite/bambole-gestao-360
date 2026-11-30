import { describe, it, expect } from "vitest";
import { simulateGoal, type GoalSimInput } from "@/lib/commercial/simulator";
import { buildSalesPreview, parsePaymentMethod, parseTime } from "@/lib/commercial/import";
import { buildCommercialInsights } from "@/lib/commercial/insights";
import { variation, type CommercialIntelligence } from "@/lib/commercial/types";

const base: GoalSimInput = { goal: 100000, achieved: 40000, openDaysTotal: 25, openDaysLeft: 10, openDaysElapsed: 15, salesCountMonth: 200,
  ticket: 200, salesPerDay: 200 / 15, mcPct: 40, otherVariablePct: 2, fixedCosts: 25000 };

describe("simulador de metas", () => {
  it("calcula diária, vendas, ticket necessário, margem e resultado", () => {
    const r = simulateGoal(base);
    expect(r.remaining).toBe(60000);
    expect(r.dailyNeeded).toBe(6000);
    expect(r.currentDailyAvg).toBeCloseTo(2666.67, 2);
    expect(r.salesNeededMonth).toBe(500);
    expect(r.salesNeededRemaining).toBe(300);
    expect(r.salesNeededPerDay).toBe(30);
    expect(r.ticketNeeded).toBeCloseTo(450, 5);           // 6.000 ÷ 13,33 vendas/dia
    expect(r.mcEstimated).toBeCloseTo(38000, 5);          // 100.000 × (40% − 2%)
    expect(r.operatingResult).toBeCloseTo(13000, 5);
    expect(r.breakEvenRevenue).toBeCloseTo(65789.47, 2);
    expect(r.projection).toBeCloseTo(66666.67, 2);
    expect(r.missing).toEqual([]);
  });
  it("meta batida: diária zero; sem ticket e sem margem não inventa números", () => {
    const r = simulateGoal({ ...base, achieved: 120000, ticket: null, salesPerDay: null, mcPct: null, fixedCosts: null });
    expect(r.dailyNeeded).toBe(0);
    expect(r.salesNeededMonth).toBeNull();
    expect(r.mcEstimated).toBeNull();
    expect(r.missing).toEqual(["ticket médio", "ritmo de vendas por dia", "margem de contribuição"]);
  });
  it("sem dias restantes, a diária é indisponível", () => {
    expect(simulateGoal({ ...base, openDaysLeft: 0 }).dailyNeeded).toBeNull();
  });
});

describe("importação de vendas", () => {
  const rows: Record<string, string>[] = [
    { documento: "123", data: "29/11/2026", hora: "15:42", vendedor: "Ana", forma_pagamento: "Cartão de Crédito", parcelas: "3", produto: "Body", marca: "Kyly", quantidade: "2", preco_unitario: "59,90", desconto_venda: "9,80" },
    { documento: "123", data: "29/11/2026", produto: "Meia", quantidade: "1", preco_unitario: "20,00", desconto: "5,00" },
    { documento: "124", data: "30/11/2026", forma_pagamento: "Bitcoin", produto: "Vestido", quantidade: "1", preco_unitario: "150" },
    { documento: "125", data: "31/02/2026", forma_pagamento: "pix", produto: "Saia", quantidade: "1", preco_unitario: "80" },
  ];
  it("agrupa itens por documento, aplica desconto de item e da venda", () => {
    const { sales } = buildSalesPreview(rows);
    const s = sales.find((x) => x.key === "123")!;
    expect(s.status).toBe("ok");
    expect(s.sale!.payment_method).toBe("cartao_credito");
    expect(s.sale!.installments).toBe(3);
    expect(s.sale!.items[1]).toMatchObject({ unit_price: 15, list_price: 20 });
    expect(s.total).toBeCloseTo(119.8 + 15 - 9.8, 2);
  });
  it("aponta forma de pagamento desconhecida e data inválida; marca duplicados", () => {
    const { sales } = buildSalesPreview(rows, new Set(["123"]));
    expect(sales.find((x) => x.key === "124")!.errors[0]).toMatch(/não reconhecida/);
    expect(sales.find((x) => x.key === "125")!.errors[0]).toMatch(/Data/);
    expect(sales.find((x) => x.key === "123")!.status).toBe("duplicado");
  });
  it("sem coluna de documento, avisa que não há proteção contra duplicidade", () => {
    const { warnings, sales } = buildSalesPreview([{ data: "01/11/2026", forma_pagamento: "pix", produto: "Body", preco_unitario: "50" }]);
    expect(warnings[0]).toMatch(/duplicidade/);
    expect(sales[0]!.sale!.external_id).toBeNull();
  });
  it("reconhece formas de pagamento e horas do Excel", () => {
    expect(parsePaymentMethod("Débito Visa")).toBe("cartao_debito");
    expect(parsePaymentMethod("Crediário próprio")).toBe("crediario");
    expect(parseTime("0.5")).toBe("12:00");
    expect(parseTime("9:05")).toBe("09:05");
  });
});

describe("variação entre períodos", () => {
  it("sem base anterior não há percentual", () => {
    expect(variation(100, 0)).toBeNull();
    expect(variation(150, 100)).toBeCloseTo(0.5);
  });
});

describe("oportunidades comerciais", () => {
  const intel = (over: Partial<CommercialIntelligence>): CommercialIntelligence => ({
    from: "2026-09-01", to: "2026-11-30", total: 30000, vendas: 150, ticket_medio: 200, pa: 1.5, marcas: [], horarios: [], horarios_cobertura: 100,
    dias_semana: [], melhores_dias: [], vendedores: [], categorias: [], categorias_cobertura: 100, campanhas: [], sem_campanha: 30000,
    distribuicao_pecas: [{ pecas: 1, vendas: 90, faturamento: 12000 }, { pecas: 2, vendas: 60, faturamento: 18000 }],
    faixas_ticket: [{ faixa: "R$ 200 a 299", vendas: 70, faturamento: 17000 }, { faixa: "Até R$ 99", vendas: 80, faturamento: 13000 }],
    cobertura: { marca: 100, custo: 100, vendedor: 100, campanha: 0 }, ...over,
  });
  it("PA baixo com muitas vendas de 1 peça sugere segunda peça; faixa dominante sugere gatilho", () => {
    const ids = buildCommercialInsights(intel({})).map((x) => x.id);
    expect(ids).toContain("pa-baixo");
    expect(ids).toContain("faixa-ticket");
  });
  it("com poucas vendas não sugere nada além de registrar mais dados", () => {
    expect(buildCommercialInsights(intel({ vendas: 5 })).map((x) => x.kind)).toEqual(["dados"]);
  });
  it("vendedor com PA 20% abaixo da equipe e desconto alto gera duas ações", () => {
    const r = buildCommercialInsights(intel({ vendedores: [
      { nome: "Ana", seller_id: "a", faturamento: 20000, vendas: 100, ticket: 200, pecas: 180, pa: 1.8, desconto_pct: 2, devolucoes: 0 },
      { nome: "Bia", seller_id: "b", faturamento: 10000, vendas: 50, ticket: 200, pecas: 50, pa: 1.0, desconto_pct: 12, devolucoes: 0 },
    ] }));
    expect(r.map((x) => x.id)).toEqual(expect.arrayContaining(["vend-b", "desc-b"]));
    expect(r.map((x) => x.id)).not.toContain("vend-a");
  });
});
