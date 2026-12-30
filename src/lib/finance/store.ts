/** Cálculos do balanço da loja (funções puras). */
export interface BalanceRow { month: string; card_gross: number; card_net: number; cash: number; days_worked: number; days_filled: number; paid: number; open: number }
export interface BalanceMonth extends BalanceRow {
  hasSales: boolean; gross: number; net: number; avgGross: number | null; avgNet: number | null;
  /** Variação do total bruto sobre o mês anterior (0.1 = +10%); null sem base de comparação. */
  growth: number | null;
  /** Entradas líquidas − saídas pagas; null enquanto não houver vendas lançadas no mês. */
  result: number | null;
}

const derive = (r: BalanceRow, prevGross: number | null): BalanceMonth => {
  const gross = r.card_gross + r.cash, net = r.card_net + r.cash, hasSales = r.days_filled > 0;
  return { ...r, hasSales, gross, net, avgGross: r.days_worked ? gross / r.days_worked : null, avgNet: r.days_worked ? net / r.days_worked : null,
    growth: hasSales && prevGross ? gross / prevGross - 1 : null, result: hasSales ? net - r.paid : null };
};

/** Recebe dezembro do ano anterior + os 12 meses; devolve os 12 meses e o total do ano. */
export function buildBalance(rows: BalanceRow[]) {
  const months = rows.slice(1).map((r, i) => derive(r, rows[i]!.days_filled > 0 ? rows[i]!.card_gross + rows[i]!.cash : null));
  const sum = (k: Exclude<keyof BalanceRow, "month">) => rows.slice(1).reduce((a, r) => a + r[k], 0);
  const total = derive({ month: "total", card_gross: sum("card_gross"), card_net: sum("card_net"), cash: sum("cash"), days_worked: sum("days_worked"),
    days_filled: sum("days_filled"), paid: sum("paid"), open: sum("open") }, null);
  /** Meses com só um dos lados lançado: o resultado do ano fica incompleto. */
  const missingSales = months.filter((m) => !m.hasSales && m.paid > 0).map((m) => m.month);
  const missingCosts = months.filter((m) => m.hasSales && m.paid === 0).map((m) => m.month);
  return { months, total, missingSales, missingCosts };
}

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
