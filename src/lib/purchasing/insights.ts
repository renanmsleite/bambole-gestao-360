/**
 * Sugestões de compras com critério explícito. São recomendações:
 * nenhuma aprova pedido, cancela compra ou movimenta dinheiro.
 */
import { formatBRL, toNumber } from "@/lib/format";
import type { OpenToBuy, SupplierMetric } from "./types";

export type InsightKind = "reposicao" | "renegociacao" | "reducao" | "redistribuicao" | "caixa";
export interface PurchaseInsight { id: string; kind: InsightKind; level: "atencao" | "info"; title: string; detail: string; criterion: string; supplierId?: string }

export const PURCHASE_RULES = { lowCoverageDays: 30, highCoverageDays: 150, healthyMcPct: 25, lowMcPct: 15, slowTurn: 2, redistributionGapPp: 50 };
const has = (v: unknown) => v !== null && v !== undefined;
const pct = (n: number) => `${n.toFixed(1).replace(".", ",")}%`;

export function buildPurchaseInsights(metrics: SupplierMetric[], otb: OpenToBuy | null): PurchaseInsight[] {
  const out: PurchaseInsight[] = [];
  const R = PURCHASE_RULES;

  for (const m of metrics) {
    const cov = has(m.cobertura_dias) ? toNumber(m.cobertura_dias) : null;
    const mc = has(m.margem_contribuicao_pct) ? toNumber(m.margem_contribuicao_pct) : null;
    const turn = has(m.giro_estoque) ? toNumber(m.giro_estoque) : null;
    const pmp = has(m.prazo_medio_pagamento) ? toNumber(m.prazo_medio_pagamento) : null;
    const overdue = toNumber(m.valor_vencido);

    if (cov !== null && cov < R.lowCoverageDays && mc !== null && mc >= R.healthyMcPct && toNumber(m.total_vendido) > 0) {
      out.push({ id: `repo-${m.supplier_id}`, kind: "reposicao", level: "atencao", supplierId: m.supplier_id, title: `Avaliar reposição: ${m.name}`,
        detail: `Estoque cobre só ${cov} dias de vendas, com margem de contribuição de ${pct(mc)}.`,
        criterion: `Cobertura < ${R.lowCoverageDays} dias e margem de contribuição ≥ ${R.healthyMcPct}%.` });
    }
    if ((cov !== null && cov > R.highCoverageDays) || (turn !== null && turn < R.slowTurn)) {
      out.push({ id: `red-${m.supplier_id}`, kind: "reducao", level: "atencao", supplierId: m.supplier_id, title: `Reduzir novas compras: ${m.name}`,
        detail: cov !== null && cov > R.highCoverageDays ? `Estoque para ${cov} dias de venda: dinheiro parado em mercadoria.` : `Giro de ${turn!.toFixed(1).replace(".", ",")}x ao ano.`,
        criterion: `Cobertura > ${R.highCoverageDays} dias ou giro anual < ${R.slowTurn}x.` });
    }
    if (overdue > 0) {
      out.push({ id: `reneg-${m.supplier_id}`, kind: "renegociacao", level: "atencao", supplierId: m.supplier_id, title: `Renegociar dívida vencida: ${m.name}`,
        detail: `${formatBRL(overdue)} vencidos. Proponha novo prazo antes de novos pedidos.`, criterion: "Contas a pagar vencidas com o fornecedor." });
    } else if (mc !== null && mc < R.lowMcPct) {
      out.push({ id: `cost-${m.supplier_id}`, kind: "renegociacao", level: "atencao", supplierId: m.supplier_id, title: `Negociar custo ou desconto: ${m.name}`,
        detail: `Margem de contribuição de ${pct(mc)} nas vendas das marcas deste fornecedor.`, criterion: `Margem de contribuição < ${R.lowMcPct}%.` });
    } else if (pmp !== null && cov !== null && pmp < cov && pmp < 60) {
      out.push({ id: `term-${m.supplier_id}`, kind: "renegociacao", level: "info", supplierId: m.supplier_id, title: `Negociar prazo maior: ${m.name}`,
        detail: `Você paga em ${pmp} dias, mas a mercadoria leva ${cov} dias para vender: o caixa financia o estoque.`,
        criterion: "Prazo médio de pagamento menor que a cobertura de estoque (e menor que 60 dias)." });
    }
  }

  // Redistribuição entre marcas/fornecedores pela rentabilidade do estoque
  const ranked = metrics.filter((m) => has(m.rentabilidade_pct)).sort((a, b) => toNumber(b.rentabilidade_pct) - toNumber(a.rentabilidade_pct));
  if (ranked.length >= 2) {
    const best = ranked[0]!, worst = ranked[ranked.length - 1]!;
    const gap = toNumber(best.rentabilidade_pct) - toNumber(worst.rentabilidade_pct);
    if (gap >= R.redistributionGapPp) {
      out.push({ id: "redistribute", kind: "redistribuicao", level: "info", title: `Redistribuir investimento: de ${worst.name} para ${best.name}`,
        detail: `Retorno anual sobre o estoque: ${pct(toNumber(best.rentabilidade_pct))} contra ${pct(toNumber(worst.rentabilidade_pct))}. Teste deslocar parte do orçamento da próxima coleção.`,
        criterion: `Diferença ≥ ${R.redistributionGapPp} p.p. no retorno anual sobre o estoque (margem de contribuição ÷ estoque a custo).` });
    }
  }

  if (otb) {
    const final = has(otb.otb_final) ? toNumber(otb.otb_final) : null;
    if (final !== null && final <= 0) {
      out.push({ id: "otb-zero", kind: "caixa", level: "atencao", title: "Segurar novos pedidos",
        detail: otb.limitado_por === "caixa" ? "A capacidade de caixa no horizonte não comporta novas compras." : "Estoque e pedidos pendentes já cobrem as vendas previstas mais a cobertura desejada.",
        criterion: "Open to Buy final ≤ 0." });
    } else if (final !== null && otb.limitado_por === "caixa") {
      out.push({ id: "otb-cash", kind: "caixa", level: "info", title: `Compras limitadas pelo caixa: até ${formatBRL(final)}`,
        detail: `Pela mercadoria caberiam ${formatBRL(otb.otb_mercadoria)}, mas o caixa projetado menos a reserva só comporta ${formatBRL(final)}.`,
        criterion: "Capacidade financeira menor que o OTB de mercadoria." });
    }
  }
  return out;
}
