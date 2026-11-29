/** Contexto de Compras para a IA. Só dados que o usuário já pode ver; indicadores indisponíveis vão marcados. */
import type { OpenToBuy, SupplierMetricsResult } from "./types";
import type { PurchaseInsight } from "./insights";
import { formatBRL, formatDate, toNumber } from "../format";

const v = (x: unknown, f: (n: number) => string) => (x === null || x === undefined ? "indisponível" : f(toNumber(x as number)));
const pct = (n: number) => `${n.toFixed(1).replace(".", ",")}%`;

export function buildPurchasingAiContext(input: {
  metrics: SupplierMetricsResult | null; otb: OpenToBuy | null; insights: PurchaseInsight[];
  pending: { code: string; supplier: string; status: string; total: number; expected: string | null }[];
}): string {
  const out: string[] = ["COMPRAS E FORNECEDORES:"];
  const o = input.otb;
  if (o) {
    out.push(`Open to Buy ${formatDate(o.start)} a ${formatDate(o.end)}: final ${v(o.otb_final, formatBRL)} (limitado por ${o.limitado_por}); pela mercadoria ${v(o.otb_mercadoria, formatBRL)}; capacidade financeira ${v(o.capacidade_financeira, formatBRL)}; vendas previstas ${v(o.vendas_previstas, formatBRL)}; CMV ${v(o.cmv_pct, pct)} (${o.cmv_fonte}); estoque atual a custo ${v(o.estoque_atual_custo, formatBRL)}; pedidos aprovados não recebidos ${v(o.pedidos_pendentes, formatBRL)}; orçamento ${formatBRL(o.orcamento)}, comprometido ${formatBRL(o.comprometido)}.`);
    if (o.avisos.length) out.push("Avisos do OTB: " + o.avisos.join(" | "));
  } else out.push("Open to Buy: não calculado.");
  const m = input.metrics;
  if (m && m.suppliers.length) {
    out.push(`Indicadores por fornecedor de ${formatDate(m.from)} a ${formatDate(m.to)} (faturamento total ${v(m.faturamento_total, formatBRL)}):`);
    for (const s of m.suppliers.slice(0, 25)) {
      out.push(`- ${s.name}: comprado ${v(s.total_comprado, formatBRL)}; vendido ${v(s.total_vendido, formatBRL)}; margem de contribuição ${v(s.margem_contribuicao, formatBRL)} (${v(s.margem_contribuicao_pct, pct)}); participação ${v(s.participacao_faturamento, pct)}; giro ${v(s.giro_estoque, (n) => n.toFixed(1).replace(".", ",") + "x/ano")}; cobertura ${v(s.cobertura_dias, (n) => Math.round(n) + " dias")}; capital investido ${v(s.capital_investido, formatBRL)}; rentabilidade ${v(s.rentabilidade_pct, pct)}; prazo médio ${v(s.prazo_medio_pagamento, (n) => Math.round(n) + " dias")}; em aberto ${v(s.valor_em_aberto, formatBRL)}; vencido ${v(s.valor_vencido, formatBRL)}.`
        + (Object.keys(s.indisponivel ?? {}).length ? ` Indisponível: ${Object.values(s.indisponivel).join("; ")}.` : ""));
    }
  } else out.push("Indicadores de fornecedores: nenhum fornecedor com dados no período.");
  out.push(input.pending.length ? "Pedidos em andamento: " + input.pending.slice(0, 20).map((p) => `${p.code} ${p.supplier} ${p.status} ${formatBRL(p.total)}${p.expected ? ` entrega ${formatDate(p.expected)}` : ""}`).join("; ") + "." : "Pedidos em andamento: nenhum.");
  out.push(input.insights.length ? "Sinais calculados por regra: " + input.insights.map((i) => `[${i.kind}] ${i.title}: ${i.detail} (critério: ${i.criterion})`).join(" | ") : "Sinais calculados por regra: nenhum.");
  return out.join("\n");
}

export const PURCHASING_AI_RULES = `
Foco desta conversa: Compras e Fornecedores.
- Sugira reposições, renegociações, redução de compras e redistribuição de verba entre marcas, sempre citando o indicador e o valor que sustentam a sugestão.
- Respeite o Open to Buy: não recomende comprar acima dele sem dizer explicitamente o risco de caixa.
- Quando um indicador estiver "indisponível", diga o que precisa ser registrado (vendas por produto, custo, estoque) em vez de estimar.
- Você NÃO aprova pedidos, NÃO realiza pagamentos e NÃO altera cadastros. Toda decisão é humana e feita nas telas de Compras e Financeiro.`;
