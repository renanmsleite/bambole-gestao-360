/**
 * Oportunidades comerciais por regra explícita (BUSINESS_RULES.md §26).
 * Cada sugestão traz o critério que a disparou; sem dados suficientes, nada é sugerido.
 */
import type { CommercialIntelligence } from "./types";
import { DOW_LONG } from "./types";
import { formatBRL } from "../format";

export type CommercialInsightKind = "ticket" | "pa" | "desconto" | "vendedor" | "marca" | "dia" | "horario" | "campanha" | "dados";
export interface CommercialInsight { id: string; kind: CommercialInsightKind; title: string; detail: string; criterion: string }

export const COMMERCIAL_RULES = { minSales: 20, lowPa: 1.8, singlePieceShare: 0.5, highDiscountPct: 10, sellerPaGap: 0.2, sellerMinSales: 10,
  weakDayRatio: 0.6, brandMarginGapPp: 10, brandLowShare: 0.1, peakHourShare: 0.25, coverageMin: 80 };

const n = (v: unknown) => (v === null || v === undefined ? null : Number(v));
const pct = (v: number) => `${(v * 100).toFixed(0)}%`;

export function buildCommercialInsights(i: CommercialIntelligence): CommercialInsight[] {
  const R = COMMERCIAL_RULES;
  const out: CommercialInsight[] = [];
  const total = n(i.total) ?? 0;
  if (i.vendas < R.minSales) {
    return [{ id: "poucos-dados", kind: "dados", title: "Ainda há poucas vendas para identificar padrões",
      detail: `${i.vendas} venda(s) no período. As oportunidades aparecem a partir de ${R.minSales} vendas registradas.`, criterion: `Mínimo de ${R.minSales} vendas no período.` }];
  }
  const pa = n(i.pa);
  const single = i.distribuicao_pecas.find((d) => d.pecas === 1);
  const singleShare = single ? single.vendas / i.vendas : 0;
  if (pa !== null && pa < R.lowPa && singleShare >= R.singlePieceShare) {
    out.push({ id: "pa-baixo", kind: "pa", title: "Vender a segunda peça",
      detail: `${pct(singleShare)} das vendas têm uma peça só (média ${pa.toFixed(2).replace(".", ",")} peças por atendimento). Kits, "complete o look" e sugestão de acessório no caixa atacam isso direto.`,
      criterion: `Peças por atendimento < ${String(R.lowPa).replace(".", ",")} e ≥ ${pct(R.singlePieceShare)} das vendas com 1 peça.` });
  }
  const ticket = n(i.ticket_medio);
  const bands = i.faixas_ticket;
  if (ticket && bands.length) {
    const top = [...bands].sort((a, b) => b.vendas - a.vendas)[0]!;
    const next = { "Até R$ 99": 100, "R$ 100 a 199": 200, "R$ 200 a 299": 300, "R$ 300 a 499": 500 }[top.faixa];
    if (next && top.vendas / i.vendas >= 0.35) {
      out.push({ id: "faixa-ticket", kind: "ticket", title: `Criar gatilho a partir de ${formatBRL(next)}`,
        detail: `${pct(top.vendas / i.vendas)} das vendas ficam na faixa ${top.faixa}. Brinde, frete grátis ou embalagem presente a partir de ${formatBRL(next)} puxa parte delas para a faixa seguinte.`,
        criterion: "Faixa de ticket com ≥ 35% das vendas." });
    }
  }
  const sellers = i.vendedores.filter((v) => v.vendas >= R.sellerMinSales && n(v.pa) !== null);
  if (pa !== null && sellers.length >= 2) {
    for (const v of sellers) {
      const vpa = n(v.pa)!;
      if (vpa < pa * (1 - R.sellerPaGap)) {
        out.push({ id: `vend-${v.seller_id ?? v.nome}`, kind: "vendedor", title: `Treinar venda adicional com ${v.nome}`,
          detail: `${vpa.toFixed(2).replace(".", ",")} peças por atendimento contra ${pa.toFixed(2).replace(".", ",")} da equipe, em ${v.vendas} vendas.`,
          criterion: `PA do vendedor ${pct(R.sellerPaGap)} abaixo da média, com ≥ ${R.sellerMinSales} vendas.` });
      }
      const d = n(v.desconto_pct);
      if (d !== null && d >= R.highDiscountPct) {
        out.push({ id: `desc-${v.seller_id ?? v.nome}`, kind: "desconto", title: `Rever descontos de ${v.nome}`,
          detail: `Desconto médio de ${d.toFixed(1).replace(".", ",")}% nas vendas dele(a). Defina alçada de desconto por vendedor.`,
          criterion: `Desconto médio do vendedor ≥ ${R.highDiscountPct}%.` });
      }
    }
  }
  const cost = n(i.cobertura.custo) ?? 0;
  if (cost >= R.coverageMin) {
    const brands = i.marcas.filter((b) => n(b.margem_bruta_pct) !== null && (n(b.faturamento) ?? 0) > 0);
    if (brands.length >= 3) {
      const avg = brands.reduce((a, b) => a + n(b.margem_bruta_pct)! * (n(b.faturamento) ?? 0), 0) / brands.reduce((a, b) => a + (n(b.faturamento) ?? 0), 0);
      for (const b of brands) {
        const share = (n(b.faturamento) ?? 0) / total;
        if (n(b.margem_bruta_pct)! >= avg + R.brandMarginGapPp && share < R.brandLowShare) {
          out.push({ id: `marca-${b.brand_id ?? b.nome}`, kind: "marca", title: `Dar mais vitrine para ${b.nome}`,
            detail: `Margem bruta de ${n(b.margem_bruta_pct)!.toFixed(1).replace(".", ",")}% (média ${avg.toFixed(1).replace(".", ",")}%) com só ${pct(share)} do faturamento.`,
            criterion: `Margem ≥ média + ${R.brandMarginGapPp} p.p. e participação < ${pct(R.brandLowShare)}.` });
        }
      }
    }
  } else if (i.marcas.length > 0) {
    out.push({ id: "custo", kind: "dados", title: "Informe o custo dos produtos",
      detail: `Só ${cost.toFixed(0)}% do faturamento tem custo informado. Sem custo, margem por marca e rentabilidade ficam indisponíveis.`,
      criterion: `Cobertura de custo < ${R.coverageMin}%.` });
  }
  const days = i.dias_semana.filter((d) => d.dias_abertos > 0 && n(d.media_dia) !== null);
  if (days.length >= 3) {
    const best = days.reduce((a, b) => (n(b.media_dia)! > n(a.media_dia)! ? b : a));
    const weak = days.filter((d) => n(d.media_dia)! < n(best.media_dia)! * R.weakDayRatio);
    for (const w of weak) {
      out.push({ id: `dia-${w.dow}`, kind: "dia", title: `Ação para ${DOW_LONG[w.dow]}`,
        detail: `Média de ${formatBRL(w.media_dia)} por ${DOW_LONG[w.dow]} aberto, contra ${formatBRL(best.media_dia)} na ${DOW_LONG[best.dow]}. Disparo no Grupo VIP ou live nesse dia testa a demanda.`,
        criterion: `Média do dia < ${pct(R.weakDayRatio)} do melhor dia da semana.` });
    }
  }
  const hours = new Map<number, number>();
  for (const h of i.horarios) hours.set(h.hora, (hours.get(h.hora) ?? 0) + h.vendas);
  const counted = [...hours.values()].reduce((a, b) => a + b, 0);
  if (counted >= R.minSales) {
    const [peak, cnt] = [...hours.entries()].sort((a, b) => b[1] - a[1])[0]!;
    const twoHours = cnt + (hours.get(peak + 1) ?? 0);
    if (twoHours / counted >= R.peakHourShare) {
      out.push({ id: "pico", kind: "horario", title: `Equipe completa entre ${peak}h e ${peak + 2}h`,
        detail: `${pct(twoHours / counted)} das vendas com horário registrado acontecem nessa janela. Evite intervalos e reposição nesse horário.`,
        criterion: `Janela de 2 horas com ≥ ${pct(R.peakHourShare)} das vendas.` });
    }
  }
  const camps = i.campanhas.filter((c) => n(c.retorno_sobre_verba) !== null && c.vendas > 0);
  if (camps.length >= 2) {
    const best = camps.reduce((a, b) => (n(b.retorno_sobre_verba)! > n(a.retorno_sobre_verba)! ? b : a));
    out.push({ id: `camp-${best.id}`, kind: "campanha", title: `Repetir o formato de "${best.nome}"`,
      detail: `Melhor retorno sobre a verba: ${n(best.retorno_sobre_verba)!.toFixed(1).replace(".", ",")}x (${formatBRL(best.faturamento)} em vendas atribuídas).`,
      criterion: "Maior faturamento atribuído ÷ verba entre as campanhas com vendas." });
  }
  return out;
}
