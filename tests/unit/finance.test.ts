import { describe, it, expect } from "vitest";
import ExcelJS from "exceljs";
import * as S from "@/lib/finance/simulators";
import { buildFinanceAlerts, rankObligations, type FinanceOverview } from "@/lib/finance/intelligence";
import { readSpreadsheet, validateTitles, validateStatement, parseAnyDate } from "@/lib/finance/import";

describe("simuladores", () => {
  it("precificação: custo 50, 30% de percentuais sobre a venda + 20% de margem → preço 100", () => {
    const r = S.pricing({ cost: 50, taxesPct: 6, cardFeePct: 4, commissionPct: 5, otherVariablePct: 5, fixedExpensePct: 10, desiredMarginPct: 20 });
    expect(r.price).toBe(100);
    expect(r.markup).toBe(2);
    expect(r.profit).toBe(20);
    expect(r.contributionMargin).toBe(30);
    expect(() => S.pricing({ cost: 10, taxesPct: 50, cardFeePct: 0, commissionPct: 0, otherVariablePct: 0, fixedExpensePct: 0, desiredMarginPct: 50 })).toThrow();
  });

  it("markup x margem", () => {
    expect(S.markupToMargin(2)).toBeCloseTo(50);
    expect(S.marginToMarkup(50)).toBeCloseTo(2);
    expect(S.markupFromPrice(40, 100).grossMarginPct).toBeCloseTo(60);
    expect(S.priceFromMarkup(40, 2.5).price).toBe(100);
  });

  it("margem de contribuição", () => {
    const r = S.contributionMargin(100, 45, 15, 10);
    expect(r.unit).toBe(40);
    expect(r.pct).toBeCloseTo(40);
    expect(r.total).toBe(400);
  });

  it("promoção: calcula resultado com desconto e desconto máximo para a margem desejada", () => {
    const r = S.promotion({ cost: 40, originalPrice: 100, discountPct: 20, taxesPct: 6, cardFeePct: 4, commissionPct: 0, otherVariablePct: 0, desiredMarginPct: 15 });
    expect(r.before.result).toBe(50);                // 100 - 40 - 10
    expect(r.after.price).toBe(80);
    expect(r.after.result).toBe(32);                 // 80 - 40 - 8
    expect(r.after.marginPct).toBeCloseTo(40);
    expect(r.minPrice).toBe(53.33);                  // 40 / (1 - 0,25)
    expect(r.maxDiscountPct).toBeCloseTo(46.67, 1);
    expect(r.volumeFactor).toBeCloseTo(50 / 32);
    const loss = S.promotion({ cost: 40, originalPrice: 100, discountPct: 60, taxesPct: 6, cardFeePct: 4, commissionPct: 0, otherVariablePct: 0, desiredMarginPct: 0 });
    expect(loss.losesMoney).toBe(true);
  });

  it("ponto de equilíbrio e meta de faturamento", () => {
    expect(S.breakEven(30000, 40, 25, 150)).toEqual({ revenue: 75000, perDay: 3000, sales: 500 });
    const m = S.revenueTarget({ fixedMonthly: 30000, desiredProfit: 10000, contributionMarginPct: 40, averageTicket: 200, workingDays: 25 });
    expect(m.revenue).toBe(100000);
    expect(m.sales).toBe(500);
    expect(m.salesPerDay).toBe(20);
  });

  it("empréstimo Price 10.000 a 2% a.m. em 12x: parcela 945,60 e CET maior com tarifa", () => {
    const r = S.loan({ principal: 10000, monthlyRatePct: 2, months: 12, system: "price", upfrontFees: 0 });
    expect(r.firstPayment).toBeCloseTo(945.6, 1);
    expect(r.schedule[11]!.balance).toBe(0);
    expect(r.cetMonthlyPct!).toBeCloseTo(2, 2);
    const withFee = S.loan({ principal: 10000, monthlyRatePct: 2, months: 12, system: "price", upfrontFees: 300 });
    expect(withFee.cetMonthlyPct!).toBeGreaterThan(2.4);
    const sac = S.loan({ principal: 12000, monthlyRatePct: 1, months: 12, system: "sac", upfrontFees: 0 });
    expect(sac.schedule[0]!.payment).toBe(1120);
    expect(sac.schedule[11]!.payment).toBe(1010);
  });

  it("antecipação de recebíveis: desconto pro rata e custo efetivo", () => {
    const r = S.anticipation([{ amount: 1000, days: 30 }, { amount: 1000, days: 60 }], 2);
    expect(r.discount).toBe(60);
    expect(r.net).toBe(1940);
    expect(r.avgDays).toBe(45);
    expect(r.effectiveMonthlyPct).toBeGreaterThan(2);
  });

  it("capital de giro: ciclo financeiro e necessidade", () => {
    const r = S.workingCapital({ monthlyRevenue: 90000, cmvPct: 50, receivableDays: 30, inventoryDays: 90, payableDays: 60, cash: 20000 });
    expect(r.cashCycle).toBe(60);
    expect(r.receivables).toBe(90000);
    expect(r.inventory).toBe(135000);
    expect(r.payables).toBe(90000);
    expect(r.need).toBe(135000);
    expect(r.gap).toBe(115000);
  });

  it("investimento: payback, VPL e TIR", () => {
    const r = S.investment({ amount: 12000, monthlyCashGain: 1000, months: 24, monthlyDiscountPct: 1 });
    expect(r.paybackMonths).toBe(12);
    expect(r.discountedPaybackMonths).toBe(13);
    expect(r.npv).toBeGreaterThan(0);
    expect(r.irrMonthlyPct!).toBeGreaterThan(1);
  });

  it("contratação: custo total e faturamento necessário", () => {
    const simples = S.hiring({ salary: 2000, regime: "simples", transportVoucher: 200, mealVoucher: 300, otherBenefits: 0, contributionMarginPct: 40 });
    expect(simples.items.fgts).toBe(160);
    expect(simples.items.vacation).toBe(222.22);
    expect(simples.items.thirteenth).toBe(166.67);
    expect(simples.items.benefits).toBe(380);       // VT 200 - desconto 120 + VR 300
    expect(simples.monthlyCost).toBeCloseTo(2000 + 160 + 222.22 + 166.67 + 31.11 + 380, 1);
    expect(simples.breakEvenRevenue).toBeCloseTo(simples.monthlyCost / 0.4, 1);
    const presumido = S.hiring({ salary: 2000, regime: "presumido", transportVoucher: 0, mealVoucher: 0, otherBenefits: 0, contributionMarginPct: 40 });
    expect(presumido.items.employerInss).toBeGreaterThan(600);
  });
});

const baseOverview = (): FinanceOverview => ({
  today: "2026-11-30",
  cash: { saldo_disponivel: 5000, saldo_projetado: 1000, saldo_comprometido: 9000, receber_incertos: 0, projecoes: [
    { days: 7, date: "2026-12-07", saldo: 2000, receber: 1000, pagar: 4000 },
    { days: 15, date: "2026-12-15", saldo: -500, receber: 2000, pagar: 7500 },
    { days: 30, date: "2026-12-30", saldo: 1000, receber: 5000, pagar: 9000 },
    { days: 60, date: "2027-01-29", saldo: 9000, receber: 15000, pagar: 11000 },
    { days: 90, date: "2027-02-28", saldo: 12000, receber: 20000, pagar: 13000 },
    { days: 180, date: "2027-05-29", saldo: 15000, receber: 25000, pagar: 15000 } ] },
  margins: [
    { month: "2026-08-01", receita_liquida: 50000, lucro_bruto: 25000, cmv_cobertura: 95, despesas_fixas: 10000, parcial: false },
    { month: "2026-09-01", receita_liquida: 50000, lucro_bruto: 25000, cmv_cobertura: 95, despesas_fixas: 10000, parcial: false },
    { month: "2026-10-01", receita_liquida: 50000, lucro_bruto: 22000, cmv_cobertura: 92, despesas_fixas: 10000, parcial: false },
    { month: "2026-11-01", receita_liquida: 30000, lucro_bruto: 15000, cmv_cobertura: 90, despesas_fixas: 6000, parcial: true } ],
  expenses: [
    { id: "a", name: "Marketing e tráfego pago", atual: 4000, media_3m: 2000, orcamento: null },
    { id: "b", name: "Aluguel e condomínio", atual: 5000, media_3m: 5000, orcamento: 4000 } ],
  concentration: { total: 9000, max_dia: 4000, max_dia_data: "2026-12-10", max_semana: 5000 },
  divergences: { quantidade: 2, valor: 15.5, cartao_vencido: 1 },
  working_capital: { receber: 20000, pagar_operacional: 15000, estoque_custo: 0, despesas_fixas_media: 10000, receita_liquida_media: 50000 },
  debt: { now: 30000, three_months_ago: 20000 },
  can_dre: true,
});

describe("inteligência financeira", () => {
  it("gera alertas com critérios verificáveis", () => {
    const ids = buildFinanceAlerts(baseOverview()).map((a) => a.id);
    expect(ids[0]).toBe("cash-risk");
    for (const id of ["concentration", "debt-growth", "margin-drop", "budget-b", "spike-a", "divergences", "card-overdue", "working-capital", "purchase-capacity"]) {
      expect(ids).toContain(id);
    }
    expect(buildFinanceAlerts(baseOverview()).every((a) => a.criterion.length > 10)).toBe(true);
  });

  it("não acusa queda de margem quando o custo das vendas está incompleto", () => {
    const o = baseOverview();
    o.margins[2]!.cmv_cobertura = 40;
    expect(buildFinanceAlerts(o).some((a) => a.id === "margin-drop")).toBe(false);
  });

  it("sem dados não inventa alertas", () => {
    const o: FinanceOverview = { ...baseOverview(), cash: { ...baseOverview().cash, projecoes: [] }, margins: [], expenses: [],
      concentration: { total: 0, max_dia: 0, max_dia_data: null, max_semana: 0 }, divergences: { quantidade: 0, valor: 0, cartao_vencido: 0 },
      working_capital: { receber: 0, pagar_operacional: 0, estoque_custo: 0, despesas_fixas_media: null, receita_liquida_media: null },
      debt: { now: 0, three_months_ago: 0 } };
    expect(buildFinanceAlerts(o)).toEqual([]);
  });

  it("prioriza obrigação essencial atrasada sobre fornecedor sem juros com vencimento distante", () => {
    const ranked = rankObligations([
      { id: "1", description: "Boleto coleção verão", creditor: "Kyly", due_date: "2026-12-25", open_amount: 8000, category: "Compra de mercadorias", dre_group: "custo_mercadoria", monthly_rate: 0, fine_pct: 2, critical: false, is_debt: false, is_renegotiated: false, days_late: 0 },
      { id: "2", description: "Aluguel novembro", creditor: "Imobiliária", due_date: "2026-11-25", open_amount: 4000, category: "Aluguel e condomínio", dre_group: "despesa_fixa", monthly_rate: 1, fine_pct: 10, critical: false, is_debt: false, is_renegotiated: false, days_late: 5 },
      { id: "3", description: "Cartão de crédito empresarial", creditor: "Banco", due_date: "2026-12-05", open_amount: 3000, category: null, dre_group: null, monthly_rate: 12, fine_pct: 2, critical: false, is_debt: true, is_renegotiated: false, days_late: 0 },
    ], "2026-11-30");
    expect(ranked[0]!.id).toBe("2");
    expect(ranked[ranked.length - 1]!.id).toBe("1");
    expect(ranked[0]!.reasons.join(" ")).toMatch(/atraso/);
  });
});

describe("importação de planilhas", () => {
  it("CSV com ; e padrão brasileiro: valida, aponta erros e duplicadas no arquivo", async () => {
    const csv = "Descrição;Valor;Vencimento;Fornecedor;Documento\nBoleto Kyly;1.234,56;10/12/2026;Kyly;NF 123\nSem valor;;10/12/2026;;\nBoleto Kyly;1.234,56;10/12/2026;Kyly;NF 123\nData ruim;10;31/02/2026;;";
    const rows = await readSpreadsheet("contas.csv", new TextEncoder().encode(csv).buffer as ArrayBuffer);
    const v = validateTitles(rows, "pagar");
    expect(v.map((x) => x.status)).toEqual(["ok", "erro", "duplicado", "erro"]);
    expect(v[0]!.data).toMatchObject({ amount: 1234.56, due_date: "2026-12-10", counterparty: "Kyly", document_number: "NF 123" });
    expect(v[3]!.errors.join()).toMatch(/vencimento/);
  });

  it("XLSX com datas reais do Excel", async () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("Contas");
    ws.addRow(["descricao", "valor", "vencimento", "categoria"]);
    ws.addRow(["Energia", 412.37, new Date(Date.UTC(2026, 11, 18)), "Energia, água e internet"]);
    const buf = await wb.xlsx.writeBuffer();
    const rows = await readSpreadsheet("contas.xlsx", buf as ArrayBuffer);
    const v = validateTitles(rows, "pagar");
    expect(v[0]).toMatchObject({ status: "ok", data: { amount: 412.37, due_date: "2026-12-18", category: "Energia, água e internet" } });
  });

  it("extrato: crédito/débito em colunas separadas e lançamentos idênticos com hash distinto", async () => {
    const csv = "data,historico,credito,debito\n2026-11-03,TARIFA,,12.90\n2026-11-03,TARIFA,,12.90\n2026-11-04,PIX RECEBIDO,250.00,";
    const v = validateStatement(await readSpreadsheet("extrato.csv", new TextEncoder().encode(csv).buffer as ArrayBuffer), "acc");
    expect(v.map((x) => x.data?.amount)).toEqual([-12.9, -12.9, 250]);
    expect(v[0]!.data!.hash).not.toBe(v[1]!.data!.hash);
  });

  it("datas aceitas", () => {
    expect(parseAnyDate("05/01/2027")).toBe("2027-01-05");
    expect(parseAnyDate("2027-01-05T00:00:00")).toBe("2027-01-05");
    expect(parseAnyDate("46392")).toBe("2027-01-05");
    expect(parseAnyDate("abc")).toBeNull();
  });
});

describe("histórico financeiro na planilha (v0.18.0)", () => {
  it("pago_em vira liquidado; vencimento opcional; forma e conta reconhecidas", async () => {
    const { validateTitles } = await import("@/lib/finance/import");
    const [a, b, c] = validateTitles([
      { descricao: "Aluguel", valor: "3.200,00", pago_em: "10/03/2025", conta: "Banco do Brasil", forma_pagamento: "PIX" },
      { descricao: "Luz", valor: "410,90", vencimento: "15/03/2025", data_pagamento: "16/03/2025", forma_pagamento: "Cartão de crédito" },
      { descricao: "Fornecedor", valor: "100,00", pago_em: "32/13/2025" },
    ], "pagar");
    expect([a!.status, a!.data!.due_date, a!.data!.paid_at, a!.data!.account, a!.data!.payment_method]).toEqual(["ok", "2025-03-10", "2025-03-10", "Banco do Brasil", "pix"]);
    expect([b!.data!.due_date, b!.data!.paid_at, b!.data!.payment_method]).toEqual(["2025-03-15", "2025-03-16", "cartao_credito"]);
    expect(c!.status).toBe("erro");
  });
  it("mesma linha paga e em aberto geram chaves diferentes; forma desconhecida é erro", async () => {
    const { validateTitles } = await import("@/lib/finance/import");
    const [x, y, z] = validateTitles([
      { descricao: "Boleto", valor: "50,00", vencimento: "01/04/2025" },
      { descricao: "Boleto", valor: "50,00", vencimento: "01/04/2025", pago_em: "01/04/2025" },
      { descricao: "Outro", valor: "10,00", vencimento: "01/04/2025", forma_pagamento: "cheque" },
    ], "pagar");
    expect(x!.data!.hash).not.toBe(y!.data!.hash);
    expect(z!.status).toBe("erro");
  });
});
