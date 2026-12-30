import { describe, it, expect } from "vitest";
import { parseBoleto } from "@/lib/finance/boleto";
import { buildBalance, buildForecast, buildResult, monthDays, monthParam, shiftMonth, type BalanceRow } from "@/lib/finance/store";

const T = "2026-12-30";
const dv = (s: string) => { let t = 0; [...s].reverse().forEach((c, i) => { const n = Number(c) * (i % 2 ? 1 : 2); t += n > 9 ? n - 9 : n; }); return String((10 - (t % 10)) % 10); };
const line = (factor: string, cents: string) => { const f = ["001900000", "0123456789", "0123456789"]; return f.map((x) => x + dv(x)).join("") + "1" + factor + cents.padStart(10, "0"); };

describe("boleto", () => {
  it("lê valor e vencimento, antes e depois do reinício do fator (22/02/2025 = 1000)", () => {
    expect(parseBoleto(line("1000", "12345"), "2025-03-01")).toEqual({ kind: "bancario", amount: 123.45, dueDate: "2025-02-22" });
    expect(parseBoleto(line("9999", "100"), "2025-02-20")!.dueDate).toBe("2025-02-21");
    expect(parseBoleto(line("1691", "123456"), T)).toEqual({ kind: "bancario", amount: 1234.56, dueDate: "2027-01-14" });
  });
  it("exemplo real de linha digitável (dígitos conferem) e recusa número digitado errado", () => {
    const real = "00190.50095 40144.816069 06809.350314 3 37370000000100";
    expect(parseBoleto(real, "2008-01-01")).toEqual({ kind: "bancario", amount: 1, dueDate: "2007-12-31" });
    expect(parseBoleto(real.replace("50095", "50096"), T)).toBeNull();
    expect(parseBoleto("123", T)).toBeNull();
  });
  it("boleto sem vencimento ou valor não inventa dados", () => { expect(parseBoleto(line("0000", "0"), T)).toEqual({ kind: "bancario", amount: null, dueDate: null }); });
  it("conta de consumo traz o valor, sem vencimento", () => { expect(parseBoleto("836" + "0" + "00000015990" + "0".repeat(29), T)).toEqual({ kind: "convenio", amount: 159.9, dueDate: null }); });
});

describe("balanço da loja", () => {
  const row = (month: string, o: Partial<BalanceRow> = {}): BalanceRow => ({ month, card_gross: 0, card_net: 0, cash: 0, days_worked: 0, days_filled: 0, paid: 0, open: 0, monthly_net: 0, other_in: 0, ...o });
  const rows = [row("2025-12", { card_gross: 900, card_net: 850, cash: 100, days_worked: 20, days_filled: 20 }),
    ...Array.from({ length: 12 }, (_, i) => row(`2026-${String(i + 1).padStart(2, "0")}`))];
  rows[1] = row("2026-01", { card_gross: 1000, card_net: 940, cash: 200, days_worked: 10, days_filled: 12, paid: 700 });
  rows[2] = row("2026-02", { paid: 300 });
  rows[3] = row("2026-03", { card_gross: 500, card_net: 480, days_worked: 0, days_filled: 1 });
  const b = buildBalance(rows);
  it("calcula totais, médias, evolução e lucro como na planilha", () => {
    const j = b.months[0]!;
    expect(j).toMatchObject({ gross: 1200, net: 1140, avgGross: 120, avgNet: 114, result: 440 });
    expect(j.growth).toBeCloseTo(0.2); // janeiro compara com dezembro do ano anterior
    expect(b.months).toHaveLength(12);
    expect(b.total).toMatchObject({ gross: 1700, net: 1620, paid: 1000, result: 620, growth: null });
  });
  it("mês sem vendas não vira prejuízo nem 0%; os incompletos são avisados", () => {
    expect(b.months[1]).toMatchObject({ result: null, growth: null, avgGross: null });
    expect(b.months[2]!.growth).toBeNull(); // sem base no mês anterior
    expect(b.months[2]!.avgGross).toBeNull(); // sem dias trabalhados não divide por zero
    expect(b.missingSales).toEqual(["2026-02"]);
    expect(b.missingCosts).toEqual(["2026-03"]);
  });
  it("datas", () => {
    expect(shiftMonth("2026-01", -1)).toBe("2025-12");
    expect(monthDays("2028-02")).toHaveLength(29);
    expect(monthParam("2026-13", T)).toBe("2026-12");
  });
});

describe("ERP da loja", () => {
  const row = (month: string, o: Partial<BalanceRow> = {}): BalanceRow => ({ month, card_gross: 0, card_net: 0, cash: 0, days_worked: 0, days_filled: 0, paid: 0, open: 0, monthly_net: 0, other_in: 0, ...o });
  it("total do mês lançado num único dia mantém o valor, mas não vira dia trabalhado", () => {
    const b = buildBalance([row("2025-12"), row("2026-01", { monthly_net: 1500, card_gross: 1500, card_net: 1400, cash: 100, days_worked: 1, days_filled: 1, paid: 400 })]);
    expect(b.months[0]).toMatchObject({ net: 1500, gross: 1600, consolidated: false, singleDay: true, avgNet: null, avgGross: null, result: 1100 });
    expect(b.total).toMatchObject({ net: 1500, singleDay: true, avgNet: null, avgGross: null });
  });
  it("mês lançado pelo total entra no balanço, sem inventar bruto, e nunca soma com o dia a dia", () => {
    const b = buildBalance([row("2025-12", { monthly_net: 1000 }), row("2026-01", { monthly_net: 1500, paid: 400, other_in: 50 }),
      row("2026-02", { monthly_net: 900, card_gross: 100, card_net: 95, days_worked: 1, days_filled: 1 }), row("2026-03", { monthly_net: 900, card_gross: 1100, card_net: 1000, days_worked: 20, days_filled: 20 })]);
    expect(b.months[0]).toMatchObject({ net: 1500, gross: null, consolidated: true, result: 1150, avgNet: null });
    expect(b.months[0]!.growth).toBeCloseTo(0.5);
    expect(b.months[1]).toMatchObject({ net: 900, consolidated: true, avgNet: null }); // mês pela metade: vale o total
    expect(b.months[2]).toMatchObject({ net: 1000, gross: 1100, consolidated: false, avgNet: 50 });
    expect(b.months[2]!.growth).toBeCloseTo(1000 / 900 - 1); // líquido com líquido
    expect(b.total).toMatchObject({ net: 3400, gross: null, result: 3050 });
  });
  it("resultado: cada conta entra em um bloco e a última linha fecha com o balanço", () => {
    const src = [["Impostos", "deducao", "i"], ["Produtos", "custo_mercadoria", "p"], ["Fixas", "despesa_fixa", "f"], ["Melhorias", "investimento", "m"], ["Sem conta", "outros", null]]
      .map(([name, dre, id]) => ({ name: name!, dre: dre!, category_ids: [id as string | null] }));
    const cells = [["i", 10], ["p", 40], ["f", 20], ["m", 100], [null, 5]].map(([category_id, paid]) => ({ category_id: category_id as string | null, month: "2026-01", paid: paid as number }));
    const r = buildResult(["2026-01"], [100], [8], src, cells);
    expect([r.income, r.margin, r.operating, r.final].map((x) => x[0])).toEqual([108, 58, 38, -67]);
    expect(r.final[0]).toBe(108 - 175);
  });
  it("previsão completa só o que falta das despesas recorrentes", () => {
    const f = buildForecast(["2027-01", "2027-02"], [{ month: "2027-01", open: 300, recurring: true, goods: false }, { month: "2027-01", open: 500, recurring: false, goods: true }, { month: "2027-02", open: 1200, recurring: true, goods: false }], 1000, 2000);
    expect(f[0]).toMatchObject({ goods: 500, bills: 300, estimated: 700, out: 1500, balance: 500 });
    expect(f[1]).toMatchObject({ estimated: 0, out: 1200, balance: 800 });
    expect(buildForecast(["2027-01"], [], 0, null)[0]!.balance).toBeNull();
  });
});
