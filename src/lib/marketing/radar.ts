/**
 * Radar semanal do marketing por regra explícita (BUSINESS_RULES.md §28).
 * Antes de sugerir promoção: estoque, margem, desconto máximo, público, meta e caixa.
 */
import { datesInRange, type CommercialDate } from "./calendar";
import { formatBRL, formatDate } from "../format";

type Num = number | string | null;
export interface MarketingRadar {
  today: string; min_margin_pct: Num; stale_days: number; store_anniversary: string | null;
  estoque_disponivel: boolean | null;
  estoque_parado: { id: string; nome: string; sku: string | null; marca: string | null; categoria: string | null; qtd: number; custo: Num; preco: Num; valor_custo: Num;
    ultima_venda: string | null; margem_pct: Num; desconto_maximo_pct: Num; clientes_da_marca: number }[] | null;
  marcas_paradas: { marca: string; produtos: number; qtd: number; valor_custo: Num }[] | null;
  meta: { meta: Num; realizado: Num; margem_pct: Num; desconto_medio_pct: Num; dias_restantes: number; dias_mes: number } | null;
  caixa_30d: Num;
  plano: { id: string; title: string; budget: Num; comprometido: Num; inicio: string; fim: string } | null;
  publico: { clientes: number; com_consentimento: number; inativos_90d: number } | null;
  campanhas_vigentes: { name: string; starts_on: string; ends_on: string | null; conditions: string | null; max_discount_pct: Num }[];
  colecoes: { name: string; launch_date: string }[] | null;
  vip: { ultimo_envio: string | null; proximos: number };
  posts_7d: number; entregas_atrasadas: number; campanhas_sem_analise: number;
  trafego_abaixo_equilibrio: { name: string; gasto: Num; receita: Num }[];
}
export type SuggestionKind = "promocao" | "data" | "conteudo" | "vip" | "relacionamento" | "alerta" | "dados";
export interface RadarSuggestion { id: string; kind: SuggestionKind; priority: 1 | 2 | 3; title: string; detail: string; basis: string }

const n = (v: Num) => (v === null || v === undefined ? null : Number(v));

export function buildWeeklySuggestions(r: MarketingRadar, mcPct: number | null): RadarSuggestion[] {
  const out: RadarSuggestion[] = [];
  const t = r.today;
  const in45 = new Date(Date.parse(t + "T12:00:00Z") + 45 * 864e5).toISOString().slice(0, 10);
  const dates: (CommercialDate & { prepStart: string })[] = datesInRange(t, in45, r.store_anniversary);
  const hasCampaign = (d: CommercialDate & { prepStart: string }) => r.campanhas_vigentes.some((c) => c.starts_on <= (d.end ?? d.date) && (c.ends_on ?? c.starts_on) >= d.prepStart);
  for (const d of dates) {
    if (d.prepStart <= t && (d.end ?? d.date) >= t && !hasCampaign(d)) {
      out.push({ id: `data-${d.name}`, kind: "data", priority: d.relevance === "muito_alta" ? 1 : 2, title: `${d.name}: preparo já deveria ter começado`,
        detail: `${formatDate(d.date)}${d.end ? ` a ${formatDate(d.end)}` : ""}. ${d.note} Nenhuma campanha agendada cobre essa data.`, basis: `Antecedência recomendada de ${d.leadDays} dias.` });
    } else if (d.prepStart > t && !hasCampaign(d)) {
      out.push({ id: `data-${d.name}`, kind: "data", priority: 3, title: `Planejar ${d.name}`, detail: `${formatDate(d.date)}. Comece a produção até ${formatDate(d.prepStart)}. ${d.note}`, basis: "Calendário comercial do varejo infantil." });
    }
  }
  const capOk = n(r.caixa_30d) === null ? null : n(r.caixa_30d)! >= 0; // zero (sem lançamentos) não é caixa negativo
  if (r.estoque_disponivel === false || r.estoque_parado === null) {
    out.push({ id: "sem-estoque", kind: "dados", priority: 2, title: "Promoções sem base de estoque", detail: "O estoque ainda não está cadastrado. Sem ele não dá para saber o que está parado nem quanto desconto cabe; qualquer promoção agora é chute.", basis: "Estoque disponível é pré-requisito para recomendar promoção." });
  } else if (r.estoque_parado.length > 0) {
    const top = r.estoque_parado.filter((p) => n(p.desconto_maximo_pct) !== null).slice(0, 5);
    const value = r.estoque_parado.reduce((a, p) => a + (n(p.valor_custo) ?? 0), 0);
    if (top.length) {
      out.push({ id: "parado", kind: "promocao", priority: capOk === false ? 1 : 2, title: `Girar ${formatBRL(value)} de estoque parado`,
        detail: `${top.map((p) => `${p.nome} (${p.qtd} un., desconto máx. ${String(n(p.desconto_maximo_pct)).replace(".", ",")}%${p.clientes_da_marca ? `, ${p.clientes_da_marca} clientes já compraram a marca` : ""})`).join("; ")}. Comece pelo Grupo VIP e por quem já comprou a marca antes de abrir para todos.`,
        basis: `Sem venda há ${r.stale_days}+ dias; desconto máximo preserva margem mínima de ${String(n(r.min_margin_pct)).replace(".", ",")}%.` });
    }
    const noRoom = r.estoque_parado.filter((p) => n(p.desconto_maximo_pct) === 0).length;
    if (noRoom) out.push({ id: "sem-margem", kind: "alerta", priority: 2, title: `${noRoom} produto(s) parado(s) sem espaço para desconto`, detail: "A margem já está abaixo do mínimo. Use kit, brinde ou conteúdo (look completo) em vez de preço.", basis: "Desconto máximo calculado igual a zero." });
  }
  if (r.meta && n(r.meta.meta)) {
    const gap = n(r.meta.meta)! - (n(r.meta.realizado) ?? 0);
    if (gap > 0 && r.meta.dias_restantes > 0) {
      out.push({ id: "meta", kind: "promocao", priority: 1, title: `Faltam ${formatBRL(gap)} para a meta do mês`, detail: `${formatBRL(gap / r.meta.dias_restantes)} por dia nos ${r.meta.dias_restantes} dias restantes. Priorize ações de giro rápido (Grupo VIP, stories com produto e preço, reativação de clientes) antes de desconto geral.`, basis: "Meta comercial do mês × faturamento líquido." });
    }
    if (n(r.meta.desconto_medio_pct) !== null && n(r.meta.desconto_medio_pct)! > 10) {
      out.push({ id: "desconto", kind: "alerta", priority: 2, title: `Desconto médio de ${String(n(r.meta.desconto_medio_pct)!.toFixed(1)).replace(".", ",")}% no mês`, detail: "Novas promoções em cima disso corroem a margem. Prefira valor percebido (kit, brinde, embalagem) a mais preço.", basis: "Desconto médio > 10%." });
    }
  }
  if (capOk === false) out.push({ id: "caixa", kind: "alerta", priority: 1, title: "Caixa projetado negativo em 30 dias", detail: "Evite investimento novo em mídia paga e influenciadoras pagas; priorize canais próprios (Grupo VIP, WhatsApp, Instagram orgânico) e giro de estoque.", basis: "Projeção do fluxo de caixa no Financeiro." });
  if (r.plano && n(r.plano.budget)) {
    const left = n(r.plano.budget)! - (n(r.plano.comprometido) ?? 0);
    if (left < 0) out.push({ id: "verba", kind: "alerta", priority: 1, title: `Verba do plano estourada em ${formatBRL(-left)}`, detail: `Plano "${r.plano.title}": campanhas comprometem ${formatBRL(r.plano.comprometido)} de ${formatBRL(r.plano.budget)}.`, basis: "Orçamento do planejamento vigente." });
  }
  if (r.publico && r.publico.inativos_90d > 0) {
    out.push({ id: "reativacao", kind: "relacionamento", priority: 2, title: `Reativar ${r.publico.inativos_90d} cliente(s) sem compra há 90 dias`, detail: `${r.publico.com_consentimento} de ${r.publico.clientes} clientes autorizaram comunicação de marketing; mensagem só para quem consentiu (LGPD).`, basis: "CRM: última compra > 90 dias." });
  }
  const lastVip = r.vip.ultimo_envio ? Math.floor((Date.parse(t + "T12:00:00Z") - Date.parse(r.vip.ultimo_envio)) / 864e5) : null;
  if (r.vip.proximos === 0 && (lastVip === null || lastVip >= 4)) {
    out.push({ id: "vip", kind: "vip", priority: 2, title: "Grupo VIP sem mensagem planejada para os próximos 7 dias", detail: `${lastVip === null ? "Nenhum envio registrado ainda." : `Último envio há ${lastVip} dias.`} Grupo parado esfria: planeje ao menos 2 mensagens (uma de valor, uma de oferta).`, basis: "Cadência mínima sugerida: 2 a 3 mensagens por semana." });
  }
  if (r.posts_7d < 3) out.push({ id: "conteudo", kind: "conteudo", priority: 3, title: `Só ${r.posts_7d} post(s) planejado(s) para os próximos 7 dias`, detail: "Planeje ao menos 3 conteúdos: um de produto com preço, um de bastidores/loja e um de prova social (cliente usando).", basis: "Calendário editorial." });
  for (const c of r.colecoes ?? []) out.push({ id: `col-${c.name}`, kind: "conteudo", priority: 2, title: `Lançamento da coleção ${c.name}`, detail: `Previsto para ${formatDate(c.launch_date)}. Prepare pré-venda no Grupo VIP, teaser nos stories e fotos de e-commerce 1000×1000.`, basis: "Planejamento de coleções (Compras)." });
  if (r.entregas_atrasadas) out.push({ id: "infl", kind: "alerta", priority: 2, title: `${r.entregas_atrasadas} entrega(s) de influenciadora atrasada(s)`, detail: "Cobre antes de liberar nova permuta.", basis: "Entregas pendentes com prazo vencido." });
  if (r.campanhas_sem_analise) out.push({ id: "analise", kind: "dados", priority: 3, title: `${r.campanhas_sem_analise} campanha(s) finalizada(s) sem análise`, detail: "Registre o resultado e o aprendizado para não repetir o que não funcionou.", basis: "Campanha finalizada há mais de 7 dias." });
  if (mcPct) {
    for (const a of r.trafego_abaixo_equilibrio) {
      const roas = n(a.receita) !== null && n(a.gasto) ? n(a.receita)! / n(a.gasto)! : null;
      if (roas !== null && roas < 100 / mcPct) out.push({ id: `ads-${a.name}`, kind: "alerta", priority: 1, title: `Tráfego "${a.name}" abaixo do equilíbrio`, detail: `ROAS ${roas.toFixed(2).replace(".", ",")} contra equilíbrio de ${(100 / mcPct).toFixed(2).replace(".", ",")} com margem de ${mcPct.toFixed(0)}%: cada real investido devolve menos margem do que custa.`, basis: "Receita atribuída × margem de contribuição − gasto (30 dias)." });
    }
  }
  return out.sort((a, b) => a.priority - b.priority);
}
