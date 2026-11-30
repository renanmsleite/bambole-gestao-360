/** Contexto comercial para a IA: só dados que o usuário já pode ver; indisponíveis vão marcados. */
import type { CommercialIntelligence, CommercialOverview, SalesWindow } from "./types";
import { CHANNEL_KIND, DOW_LONG } from "./types";
import type { CommercialInsight } from "./insights";
import { formatBRL, formatDate, toNumber } from "../format";

const v = (x: unknown, f: (n: number) => string) => (x === null || x === undefined ? "indisponível" : f(toNumber(x)));
const pct = (n: number) => `${n.toFixed(1).replace(".", ",")}%`;
const w = (label: string, s: SalesWindow) =>
  `${label}: faturamento líquido ${formatBRL(s.faturamento)} (devoluções ${formatBRL(s.devolucoes)}), ${s.vendas} vendas, ticket ${v(s.ticket_medio, formatBRL)}, ${s.pecas} peças, ${v(s.pecas_por_atendimento, (n) => n.toFixed(2))} peças/atendimento, desconto médio ${v(s.desconto_medio_pct, pct)}, margem de contribuição ${v(s.margem_contribuicao, formatBRL)}${s.indisponivel.margem ? ` (${s.indisponivel.margem})` : ""}, conversão ${v(s.taxa_conversao, pct)}.`;

export function buildCommercialAiContext(o: CommercialOverview | null, i: CommercialIntelligence | null, insights: CommercialInsight[]): string {
  const out = ["COMERCIAL:"];
  if (o) {
    out.push(w("Hoje", o.hoje), w("Semana", o.semana), w("Mês até hoje", o.mes), w("Mês anterior até o mesmo dia", o.mes_anterior), w("Ano", o.ano), w("Ano anterior até a mesma data", o.ano_anterior));
    out.push(o.meta_mes ? `Meta do mês: ${formatBRL(o.meta_mes)}; dias de funcionamento no mês: ${o.dias_abertos_mes.length} (${o.dias_abertos_mes.filter((d) => d >= o.reference.today).length} restantes contando hoje).` : "Meta do mês: não cadastrada.");
    out.push("Canais no mês: " + o.canais.map((c) => `${CHANNEL_KIND[c.kind]} ${formatBRL(c.faturamento)} (${c.vendas} vendas)`).join("; ") + ".");
  }
  if (i) {
    out.push(`Inteligência de ${formatDate(i.from)} a ${formatDate(i.to)} (${i.vendas} vendas): cobertura de custo ${v(i.cobertura.custo, pct)}, marca ${v(i.cobertura.marca, pct)}, vendedor ${v(i.cobertura.vendedor, pct)}, horário ${v(i.horarios_cobertura, pct)}.`);
    out.push("Marcas (faturamento, peças, margem bruta %): " + i.marcas.slice(0, 12).map((b) => `${b.nome} ${formatBRL(b.faturamento)} ${b.pecas}pç ${v(b.margem_bruta_pct, pct)}`).join("; ") + ".");
    out.push("Vendedores (faturamento, vendas, ticket, PA, desconto): " + i.vendedores.map((s) => `${s.nome} ${formatBRL(s.faturamento)} ${s.vendas} ${v(s.ticket, formatBRL)} ${v(s.pa, (n) => n.toFixed(2))} ${v(s.desconto_pct, pct)}`).join("; ") + ".");
    out.push("Dias da semana (média por dia aberto): " + i.dias_semana.filter((d) => d.dias_abertos > 0).map((d) => `${DOW_LONG[d.dow]} ${v(d.media_dia, formatBRL)}`).join("; ") + ".");
    out.push("Categorias (peças): " + i.categorias.slice(0, 10).map((c) => `${c.nome} ${c.pecas}`).join("; ") + ".");
    out.push("Campanhas: " + (i.campanhas.length ? i.campanhas.map((c) => `${c.nome} ${formatBRL(c.faturamento)} em ${c.vendas} vendas, retorno sobre verba ${v(c.retorno_sobre_verba, (n) => n.toFixed(1) + "x")}`).join("; ") : "nenhuma com vendas atribuídas") + ".");
    out.push("Faixas de ticket: " + i.faixas_ticket.map((f) => `${f.faixa} ${f.vendas}`).join("; ") + ". Peças por venda: " + i.distribuicao_pecas.map((d) => `${d.pecas >= 5 ? "5+" : d.pecas}pç ${d.vendas}`).join("; ") + ".");
  }
  out.push(insights.length ? "Oportunidades calculadas por regra: " + insights.map((x) => `${x.title}: ${x.detail} (critério: ${x.criterion})`).join(" | ") : "Oportunidades calculadas por regra: nenhuma.");
  return out.join("\n");
}

export const COMMERCIAL_AI_RULES = `
Foco desta conversa: Comercial (vendas, ticket médio, peças por atendimento, canais, vendedores, metas e campanhas).
- Priorize ações que aumentem faturamento com margem: ticket médio, peças por atendimento, conversão e recorrência, antes de desconto.
- Cite sempre o indicador e o valor que sustentam cada recomendação. Quando um dado estiver "indisponível", diga o que precisa ser registrado.
- Não estime vendas, margens ou conversões que não estão no contexto.
- Você não registra vendas, não altera metas e não fala com clientes; apenas analisa e recomenda.`;
