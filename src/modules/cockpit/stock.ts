// Classificação do estoque crítico (função pura, testada em tests/unit/cockpit.test.ts).
export type StockMetricLite = { qty: number; min_qty: number; sold_30: number; sold_90: number; age_days: number | null; coverage_days: number | null; active: boolean };

/** Acabando: tem estoque, mas abaixo do mínimo ou com cobertura curta para o ritmo de venda. */
export function isEndingSoon(m: StockMetricLite, coverageDays = 15) {
  if (!m.active || m.qty <= 0) return false;
  if (m.min_qty > 0 && m.qty <= m.min_qty) return true;
  if (m.sold_30 <= 0) return false;
  return (m.coverage_days !== null && m.coverage_days <= coverageDays) || m.qty <= 2;
}
/** Encalhado: tem estoque, está na loja há mais de `staleDays` e não vendeu nada em 90 dias. */
export function isStale(m: StockMetricLite, staleDays = 60) {
  return m.qty > 0 && m.sold_90 === 0 && (m.age_days ?? 0) > staleDays;
}

export type StockVariant = StockMetricLite & { product_id: string; name: string; model_code: string | null; size: string | null; color: string | null; price: number | null; promo_price: number | null; last_sale: string | null };
export type StaleModel = { key: string; name: string; variants: number; inStock: number; qty: number; value: number; ageDays: number; lastSale: string | null; sizes: string[] };

/**
 * Encalhado com grade cheia: o modelo (mesmo `model_code`, ou mesmo nome quando não há código) tem pelo menos
 * 2 variações, todas (ou quase: ≥ 80%) ainda com estoque, nenhuma vendeu em 90 dias e está na loja há mais de `staleDays`.
 * Um modelo que vendeu alguns tamanhos não entra: só a grade que ficou inteira parada.
 */
export function staleFullGrid(rows: StockVariant[], staleDays = 60, fullRatio = 0.8): StaleModel[] {
  const groups = new Map<string, StockVariant[]>();
  for (const r of rows) {
    if (!r.active) continue;
    const key = (r.model_code || r.name).trim().toLowerCase();
    groups.set(key, [...(groups.get(key) ?? []), r]);
  }
  const out: StaleModel[] = [];
  for (const [key, vs] of groups) {
    if (vs.length < 2) continue;
    const inStock = vs.filter((v) => v.qty > 0);
    if (inStock.length / vs.length < fullRatio) continue;
    if (vs.some((v) => v.sold_90 > 0)) continue;
    const age = Math.min(...inStock.map((v) => v.age_days ?? 0));
    if (age <= staleDays) continue;
    const qty = inStock.reduce((x, v) => x + v.qty, 0);
    out.push({ key, name: vs[0]!.name, variants: vs.length, inStock: inStock.length, qty, ageDays: age,
      value: inStock.reduce((x, v) => x + v.qty * Number(v.promo_price ?? v.price ?? 0), 0),
      lastSale: vs.reduce<string | null>((x, v) => (v.last_sale && (!x || v.last_sale > x) ? v.last_sale : x), null),
      sizes: [...new Set(inStock.map((v) => v.size).filter(Boolean) as string[])] });
  }
  return out.sort((a, b) => b.value - a.value);
}
