/**
 * Simuladores financeiros — funções puras e testadas (tests/unit/finance.test.ts).
 * Convenção: percentuais em "pontos" (4.5 = 4,5%), valores em reais.
 * Todos os percentuais variáveis incidem sobre o PREÇO DE VENDA.
 */

const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const pct = (n: number) => n / 100;

export class SimulationError extends Error {}

// ------------------------------------------------------------------ Precificação
export interface PricingInput {
  cost: number; taxesPct: number; cardFeePct: number; commissionPct: number; otherVariablePct: number;
  fixedExpensePct: number; desiredMarginPct: number;
}
/** Preço = custo ÷ (1 − Σ percentuais sobre a venda). */
export function pricing(i: PricingInput) {
  const sum = i.taxesPct + i.cardFeePct + i.commissionPct + i.otherVariablePct + i.fixedExpensePct + i.desiredMarginPct;
  if (sum >= 100) throw new SimulationError("A soma de impostos, taxas, despesas e margem precisa ser menor que 100%.");
  if (i.cost <= 0) throw new SimulationError("Informe o custo.");
  const price = i.cost / (1 - pct(sum));
  const variable = price * pct(i.taxesPct + i.cardFeePct + i.commissionPct + i.otherVariablePct);
  return {
    price: r2(price), markup: price / i.cost,
    taxes: r2(price * pct(i.taxesPct)), cardFee: r2(price * pct(i.cardFeePct)), commission: r2(price * pct(i.commissionPct)),
    otherVariable: r2(price * pct(i.otherVariablePct)), fixedShare: r2(price * pct(i.fixedExpensePct)),
    profit: r2(price * pct(i.desiredMarginPct)), contributionMargin: r2(price - i.cost - variable),
  };
}

// ------------------------------------------------------------------ Markup
export function markupFromPrice(cost: number, price: number) {
  if (cost <= 0 || price <= 0) throw new SimulationError("Informe custo e preço.");
  return { markup: price / cost, grossMarginPct: ((price - cost) / price) * 100, grossProfit: r2(price - cost) };
}
export function priceFromMarkup(cost: number, markup: number) {
  if (cost <= 0 || markup <= 0) throw new SimulationError("Informe custo e markup.");
  const price = cost * markup;
  return { price: r2(price), grossMarginPct: ((price - cost) / price) * 100 };
}
export const markupToMargin = (markup: number) => (1 - 1 / markup) * 100;
export const marginToMarkup = (marginPct: number) => {
  if (marginPct >= 100) throw new SimulationError("Margem deve ser menor que 100%.");
  return 1 / (1 - pct(marginPct));
};

// ------------------------------------------------------------------ Margem de contribuição
export function contributionMargin(price: number, cost: number, variablePct: number, quantity = 1) {
  if (price <= 0) throw new SimulationError("Informe o preço.");
  const variable = price * pct(variablePct);
  const unit = price - cost - variable;
  return { unit: r2(unit), pct: (unit / price) * 100, total: r2(unit * quantity), variable: r2(variable) };
}

// ------------------------------------------------------------------ Promoção / desconto
export interface PromoInput {
  cost: number; originalPrice: number; discountPct: number; taxesPct: number; cardFeePct: number;
  commissionPct: number; otherVariablePct: number; desiredMarginPct: number;
}
export function promotion(i: PromoInput) {
  if (i.originalPrice <= 0 || i.cost < 0) throw new SimulationError("Informe custo e preço original.");
  if (i.discountPct < 0 || i.discountPct >= 100) throw new SimulationError("Desconto entre 0% e 99%.");
  const varPct = i.taxesPct + i.cardFeePct + i.commissionPct + i.otherVariablePct;
  const calc = (price: number) => {
    const variable = price * pct(varPct);
    const result = price - i.cost - variable;
    return { price: r2(price), variable: r2(variable), result: r2(result), marginPct: price > 0 ? (result / price) * 100 : 0 };
  };
  const before = calc(i.originalPrice);
  const after = calc(i.originalPrice * (1 - pct(i.discountPct)));
  // Preço mínimo que ainda entrega a margem desejada: custo ÷ (1 − variáveis − margem)
  const denom = 1 - pct(varPct + i.desiredMarginPct);
  const minPrice = denom > 0 ? i.cost / denom : Infinity;
  const maxDiscountPct = Number.isFinite(minPrice) ? Math.max(0, (1 - minPrice / i.originalPrice) * 100) : 0;
  // Quantas vezes mais é preciso vender para manter o mesmo resultado total
  const volumeFactor = after.result > 0 ? before.result / after.result : null;
  return { before, after, minPrice: Number.isFinite(minPrice) ? r2(minPrice) : null, maxDiscountPct,
    volumeFactor, meetsMargin: after.marginPct + 1e-9 >= i.desiredMarginPct, losesMoney: after.result < 0 };
}

// ------------------------------------------------------------------ Ponto de equilíbrio e meta
export function breakEven(fixedMonthly: number, contributionMarginPct: number, workingDays = 26, averageTicket?: number) {
  if (contributionMarginPct <= 0) throw new SimulationError("Margem de contribuição precisa ser positiva.");
  const revenue = fixedMonthly / pct(contributionMarginPct);
  return { revenue: r2(revenue), perDay: r2(revenue / workingDays), sales: averageTicket ? Math.ceil(revenue / averageTicket) : null };
}
export function revenueTarget(i: { fixedMonthly: number; desiredProfit: number; contributionMarginPct: number; averageTicket?: number; workingDays?: number }) {
  if (i.contributionMarginPct <= 0) throw new SimulationError("Margem de contribuição precisa ser positiva.");
  const revenue = (i.fixedMonthly + i.desiredProfit) / pct(i.contributionMarginPct);
  const days = i.workingDays ?? 26;
  return { revenue: r2(revenue), perDay: r2(revenue / days), sales: i.averageTicket ? Math.ceil(revenue / i.averageTicket) : null,
    salesPerDay: i.averageTicket ? Math.ceil(revenue / i.averageTicket / days) : null };
}

// ------------------------------------------------------------------ Empréstimo (Price / SAC) + CET
export interface LoanRow { n: number; payment: number; interest: number; principal: number; balance: number }
export function loanSchedule(principal: number, monthlyRatePct: number, months: number, system: "price" | "sac" = "price"): LoanRow[] {
  if (principal <= 0 || months < 1) throw new SimulationError("Informe valor e prazo.");
  const i = pct(monthlyRatePct);
  const pmt = i === 0 ? principal / months : (principal * i) / (1 - Math.pow(1 + i, -months));
  const rows: LoanRow[] = [];
  let bal = principal;
  for (let n = 1; n <= months; n++) {
    const interest = r2(bal * i);
    let amort = system === "sac" ? r2(principal / months) : r2(pmt - interest);
    if (n === months) amort = r2(bal);
    bal = r2(bal - amort);
    rows.push({ n, payment: r2(amort + interest), interest, principal: amort, balance: Math.max(bal, 0) });
  }
  return rows;
}
/** Taxa interna de retorno mensal por bissecção. cashflows[0] no instante zero. */
export function irr(cashflows: number[], lo = -0.99, hi = 1): number | null {
  const npv = (r: number) => cashflows.reduce((a, c, t) => a + c / Math.pow(1 + r, t), 0);
  let fLo = npv(lo), fHi = npv(hi);
  if (fLo * fHi > 0) return null;
  for (let k = 0; k < 200; k++) {
    const mid = (lo + hi) / 2, f = npv(mid);
    if (Math.abs(f) < 1e-9) return mid;
    if (fLo * f < 0) { hi = mid; fHi = f; } else { lo = mid; fLo = f; }
  }
  return (lo + hi) / 2;
}
export function loan(i: { principal: number; monthlyRatePct: number; months: number; system: "price" | "sac"; upfrontFees: number }) {
  const schedule = loanSchedule(i.principal, i.monthlyRatePct, i.months, i.system);
  const totalInterest = r2(schedule.reduce((a, r) => a + r.interest, 0));
  const flows = [i.principal - i.upfrontFees, ...schedule.map((r) => -r.payment)];
  const cetMonthly = irr(flows);
  return { schedule, totalInterest, totalPaid: r2(totalInterest + i.principal + i.upfrontFees),
    firstPayment: schedule[0]!.payment, lastPayment: schedule[schedule.length - 1]!.payment,
    cetMonthlyPct: cetMonthly === null ? null : cetMonthly * 100,
    cetYearlyPct: cetMonthly === null ? null : (Math.pow(1 + cetMonthly, 12) - 1) * 100 };
}

// ------------------------------------------------------------------ Antecipação de recebíveis
/** Desconto simples pro rata (prática das adquirentes): valor × taxa mensal × dias ÷ 30. */
export function anticipation(items: { amount: number; days: number }[], monthlyRatePct: number) {
  const rows = items.map((it) => {
    const discount = r2(it.amount * pct(monthlyRatePct) * (it.days / 30));
    return { ...it, discount, net: r2(it.amount - discount) };
  });
  const gross = r2(rows.reduce((a, r) => a + r.amount, 0));
  const discount = r2(rows.reduce((a, r) => a + r.discount, 0));
  const avgDays = gross > 0 ? rows.reduce((a, r) => a + r.amount * r.days, 0) / gross : 0;
  // Custo efetivo mensal equivalente (juros compostos sobre o prazo médio)
  const effectiveMonthlyPct = gross > discount && avgDays > 0 ? (Math.pow(gross / (gross - discount), 30 / avgDays) - 1) * 100 : 0;
  return { rows, gross, discount, net: r2(gross - discount), avgDays, effectiveMonthlyPct };
}

// ------------------------------------------------------------------ Capital de giro
export function workingCapital(i: { monthlyRevenue: number; cmvPct: number; receivableDays: number; inventoryDays: number; payableDays: number; cash: number }) {
  const dailyRevenue = i.monthlyRevenue / 30;
  const dailyCmv = dailyRevenue * pct(i.cmvPct);
  const receivables = dailyRevenue * i.receivableDays;
  const inventory = dailyCmv * i.inventoryDays;
  const payables = dailyCmv * i.payableDays;
  const need = receivables + inventory - payables;
  return { operatingCycle: i.receivableDays + i.inventoryDays, cashCycle: i.receivableDays + i.inventoryDays - i.payableDays,
    receivables: r2(receivables), inventory: r2(inventory), payables: r2(payables), need: r2(need), gap: r2(need - i.cash) };
}

// ------------------------------------------------------------------ Investimentos
export function investment(i: { amount: number; monthlyCashGain: number; months: number; monthlyDiscountPct: number }) {
  if (i.amount <= 0 || i.months < 1) throw new SimulationError("Informe investimento e horizonte.");
  const r = pct(i.monthlyDiscountPct);
  let acc = -i.amount, accDisc = -i.amount, payback: number | null = null, discPayback: number | null = null, npv = -i.amount;
  for (let t = 1; t <= i.months; t++) {
    acc += i.monthlyCashGain;
    const disc = i.monthlyCashGain / Math.pow(1 + r, t);
    accDisc += disc; npv += disc;
    if (payback === null && acc >= 0) payback = t;
    if (discPayback === null && accDisc >= 0) discPayback = t;
  }
  const rate = irr([-i.amount, ...Array(i.months).fill(i.monthlyCashGain)]);
  return { paybackMonths: payback, discountedPaybackMonths: discPayback, npv: r2(npv),
    irrMonthlyPct: rate === null ? null : rate * 100, roiPct: ((i.monthlyCashGain * i.months - i.amount) / i.amount) * 100 };
}

// ------------------------------------------------------------------ Contratação
/**
 * Custo mensal de um colaborador CLT. Percentuais padrão são PREMISSAS editáveis:
 * Simples Nacional (comércio, Anexo I): sem INSS patronal (CPP no DAS).
 * Lucro Presumido/Real: INSS patronal 20% + RAT/terceiros ~7,8%.
 */
export function hiring(i: { salary: number; regime: "simples" | "presumido"; transportVoucher: number; mealVoucher: number;
  otherBenefits: number; contributionMarginPct: number; expectedExtraRevenue?: number }) {
  if (i.salary <= 0) throw new SimulationError("Informe o salário.");
  const fgts = i.salary * 0.08;
  const vacation = i.salary * (1 + 1 / 3) / 12;           // férias + 1/3 provisionadas
  const thirteenth = i.salary / 12;                         // 13º provisionado
  const fgtsProvisions = (vacation + thirteenth) * 0.08;
  const employerInss = i.regime === "presumido" ? (i.salary + vacation + thirteenth) * 0.278 : 0;
  const vtDiscount = Math.min(i.salary * 0.06, i.transportVoucher); // desconto legal de até 6%
  const benefits = i.transportVoucher - vtDiscount + i.mealVoucher + i.otherBenefits;
  const total = i.salary + fgts + vacation + thirteenth + fgtsProvisions + employerInss + benefits;
  const breakEvenRevenue = i.contributionMarginPct > 0 ? total / pct(i.contributionMarginPct) : null;
  return {
    items: { salary: r2(i.salary), fgts: r2(fgts), vacation: r2(vacation), thirteenth: r2(thirteenth),
      fgtsProvisions: r2(fgtsProvisions), employerInss: r2(employerInss), benefits: r2(benefits) },
    monthlyCost: r2(total), yearlyCost: r2(total * 12), multiplier: total / i.salary,
    breakEvenRevenue: breakEvenRevenue === null ? null : r2(breakEvenRevenue),
    extraResult: i.expectedExtraRevenue !== undefined ? r2(i.expectedExtraRevenue * pct(i.contributionMarginPct) - total) : null,
  };
}
