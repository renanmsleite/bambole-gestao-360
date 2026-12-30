/** Cálculos do ERP da loja (funções puras). */
export interface BalanceRow {
  month: string; card_gross: number; card_net: number; cash: number; days_worked: number; days_filled: number; paid: number; open: number;
  /** Vendas lançadas como total do mês (categoria Vendas) e outras entradas. */
  monthly_net: number; other_in: number;
}
export interface BalanceMonth extends BalanceRow {
  hasSales: boolean;
  /** As vendas do mês vieram do total consolidado: não há bruto, dinheiro nem dias. */
  consolidated: boolean;
  /** O total do mês foi lançado como se fosse um único dia: há bruto e dinheiro, mas não dias nem média por dia. */
  singleDay: boolean;
  gross: number | null; net: number; avgGross: number | null; avgNet: number | null;
  /** Variação das vendas sobre o mês anterior (0.1 = +10%); null sem base de comparação. */
  growth: number | null;
  /** Entradas líquidas − saídas pagas; null enquanto não houver vendas lançadas no mês. */
  result: number | null;
}

/** Dia a dia e total do mês nunca se somam: vale o maior (um mês lançado pela metade não derruba o total já fechado). */
function salesOf(r: BalanceRow) {
  const daily = r.card_net + r.cash, consolidated = r.monthly_net > daily + 0.005;
  const singleDay = r.days_filled === 1 && r.monthly_net > 0 && Math.abs(r.monthly_net - daily) <= 0.005;
  return { hasSales: r.days_filled > 0 || r.monthly_net > 0, consolidated, singleDay, net: consolidated ? r.monthly_net : daily, gross: consolidated ? null : r.card_gross + r.cash };
}
const derive = (r: BalanceRow, prev: BalanceRow | null): BalanceMonth => {
  const s = salesOf(r), p = prev ? salesOf(prev) : null, days = s.consolidated || s.singleDay ? 0 : r.days_worked;
  // Compara bruto com bruto; se um dos meses só tem o líquido, compara líquido com líquido
  const [now, before] = p?.hasSales ? (s.gross !== null && p.gross !== null ? [s.gross, p.gross] : [s.net, p.net]) : [0, 0];
  return { ...r, ...s, avgGross: days && s.gross !== null ? s.gross / days : null, avgNet: days ? s.net / days : null,
    growth: s.hasSales && before ? now / before - 1 : null, result: s.hasSales ? s.net + r.other_in - r.paid : null };
};

/** Recebe dezembro do ano anterior + os 12 meses; devolve os 12 meses e o total do ano. */
export function buildBalance(rows: BalanceRow[]) {
  const months = rows.slice(1).map((r, i) => derive(r, rows[i]!));
  const sum = (k: Exclude<keyof BalanceRow, "month">) => rows.slice(1).reduce((a, r) => a + r[k], 0);
  const net = months.reduce((a, m) => a + m.net, 0), hasSales = months.some((m) => m.hasSales), consolidated = months.some((m) => m.consolidated), singleDay = months.some((m) => m.singleDay);
  const base = { month: "total", card_gross: sum("card_gross"), card_net: sum("card_net"), cash: sum("cash"), days_worked: sum("days_worked"), days_filled: sum("days_filled"),
    paid: sum("paid"), open: sum("open"), monthly_net: sum("monthly_net"), other_in: sum("other_in") };
  const gross = consolidated ? null : base.card_gross + base.cash;
  const total: BalanceMonth = { ...base, hasSales, consolidated, singleDay, net, gross, growth: null, result: hasSales ? net + base.other_in - base.paid : null,
    avgGross: gross !== null && !singleDay && base.days_worked ? gross / base.days_worked : null, avgNet: !consolidated && !singleDay && base.days_worked ? net / base.days_worked : null };
  /** Meses com só um dos lados lançado: o resultado do ano fica incompleto. */
  const missingSales = months.filter((m) => !m.hasSales && m.paid > 0).map((m) => m.month);
  const missingCosts = months.filter((m) => m.hasSales && m.paid === 0).map((m) => m.month);
  return { months, total, missingSales, missingCosts };
}

// --- Resultado (DRE em regime de caixa) -------------------------------------
export interface ResultLine { name: string; values: number[] }
export interface CostSource { name: string; dre: string; category_ids: (string | null)[] }
const INVEST = ["investimento"], FINANCE = ["amortizacao", "retirada_socios", "outros", "captacao"];
/**
 * Entradas por mês e contas pagas viram as linhas do resultado. Cada conta paga entra em um único bloco,
 * então a última linha é sempre igual ao lucro/prejuízo do balanço.
 */
export function buildResult(months: string[], sales: number[], other: number[], sources: CostSource[], cells: { category_id: string | null; month: string; paid: number }[]) {
  const line = (src: CostSource): ResultLine => ({ name: src.name, values: months.map((m) => cells.filter((c) => c.month === m && src.category_ids.includes(c.category_id)).reduce((a, c) => a + c.paid, 0)) });
  const pick = (f: (dre: string) => boolean) => sources.filter((x) => f(x.dre)).map(line).filter((l) => l.values.some((v) => v !== 0));
  const total = (ls: ResultLine[]) => months.map((_, i) => ls.reduce((a, l) => a + l.values[i]!, 0));
  const taxes = pick((d) => d === "deducao"), goods = pick((d) => d === "custo_mercadoria"), invest = pick((d) => INVEST.includes(d)), finance = pick((d) => FINANCE.includes(d));
  const expenses = pick((d) => d !== "deducao" && d !== "custo_mercadoria" && !INVEST.includes(d) && !FINANCE.includes(d));
  const income = months.map((_, i) => sales[i]! + other[i]!);
  const [t, g, e, v, f] = [taxes, goods, expenses, invest, finance].map(total) as [number[], number[], number[], number[], number[]];
  const margin = income.map((x, i) => x - t[i]! - g[i]!), operating = margin.map((x, i) => x - e[i]!), final = operating.map((x, i) => x - v[i]! - f[i]!);
  return { income, taxes, goods, expenses, invest, finance, margin, operating, final };
}

// --- Fluxo de caixa previsto ------------------------------------------------
export interface ForecastMonth { month: string; goods: number; bills: number; estimated: number; out: number; sales: number | null; balance: number | null }
/**
 * Próximos meses: o que já está lançado + a parte das despesas recorrentes que ainda não foi lançada
 * (média dos últimos meses fechados). A venda prevista é a média dos mesmos meses, só como referência.
 */
export function buildForecast(months: string[], open: { month: string; recurring: boolean; goods: boolean; open: number }[], avgRecurring: number, avgSales: number | null): ForecastMonth[] {
  return months.map((month) => {
    const c = open.filter((x) => x.month === month), sum = (f: (x: (typeof c)[number]) => boolean) => c.filter(f).reduce((a, x) => a + x.open, 0);
    const goods = sum((x) => x.goods), bills = sum((x) => !x.goods), estimated = Math.max(0, avgRecurring - sum((x) => x.recurring)), out = goods + bills + estimated;
    return { month, goods, bills, estimated, out, sales: avgSales, balance: avgSales === null ? null : avgSales - out };
  });
}
export const isRecurring = (dre: string) => ["despesa_fixa", "despesa_variavel", "despesa_operacional", "deducao"].includes(dre);
export const average = (v: number[]) => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : null);

export const monthParam = (v: string | undefined, today: string) => (v && /^\d{4}-(0[1-9]|1[0-2])$/.test(v) ? v : today.slice(0, 7));
export const yearParam = (v: string | undefined, today: string) => (v && /^20\d{2}$/.test(v) ? Number(v) : Number(today.slice(0, 4)));
export function shiftMonth(ym: string, n: number) {
  const [y, m] = ym.split("-").map(Number);
  return new Date(Date.UTC(y!, m! - 1 + n, 1)).toISOString().slice(0, 7);
}
export function monthDays(ym: string): string[] {
  const [y, m] = ym.split("-").map(Number);
  return Array.from({ length: new Date(Date.UTC(y!, m!, 0)).getUTCDate() }, (_, i) => `${ym}-${String(i + 1).padStart(2, "0")}`);
}
export function addDays(iso: string, n: number) { return new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10); }
