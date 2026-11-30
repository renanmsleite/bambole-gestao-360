type Num = number | string | null;

/** Indicadores de uma janela de datas (RPC sales_window). Campos nulos = indisponíveis. */
export interface SalesWindow {
  from: string; to: string;
  faturamento: Num; bruto: Num; devolucoes: Num; devolucoes_qtd: number;
  vendas: number; pecas: number; clientes: number;
  ticket_medio: Num; pecas_por_atendimento: Num; desconto_total: Num; desconto_medio_pct: Num;
  cmv: Num; cobertura_custo: Num; taxas_cartao: Num; margem_contribuicao: Num; margem_contribuicao_pct: Num;
  atendimentos: number | null; taxa_conversao: Num; dias_com_fluxo: number;
  indisponivel: Partial<Record<"margem" | "conversao" | "desconto_item", string>>;
}
export type ChannelKind = "loja_fisica" | "whatsapp" | "ecommerce" | "outro";
export const CHANNEL_KIND: Record<ChannelKind, string> = { loja_fisica: "Loja física", whatsapp: "WhatsApp", ecommerce: "E-commerce", outro: "Outros canais" };

export interface ChannelGroup {
  kind: ChannelKind; faturamento: Num; vendas: number; ticket_medio: Num; pecas: Num; faturamento_anterior: Num;
  canais: { id: string; name: string; faturamento: Num; vendas: number }[];
}
export interface CommercialOverview {
  reference: { today: string; week_start: string; month_start: string; year_start: string; from: string; to: string; prev_from: string; prev_to: string };
  hoje: SalesWindow; hoje_anterior: SalesWindow; semana: SalesWindow; semana_anterior: SalesWindow;
  mes: SalesWindow; mes_anterior: SalesWindow; ano: SalesWindow; ano_anterior: SalesWindow;
  periodo: SalesWindow; periodo_anterior: SalesWindow; periodo_ano_anterior: SalesWindow;
  meta_mes: Num; dias_abertos_mes: string[]; canais: ChannelGroup[];
  diario_mes: { date: string; faturamento: Num; anterior: Num }[];
  mensal_12: { month: string; faturamento: Num; ano_anterior: Num }[];
  base_90d: SalesWindow; despesas_fixas_media: Num; despesas_variaveis_pct: Num; has_any: boolean;
}

export interface CommercialIntelligence {
  from: string; to: string; total: Num; vendas: number; ticket_medio: Num; pa: Num;
  marcas: { nome: string; brand_id: string | null; faturamento: Num; pecas: number; cmv: Num; cobertura_custo: Num; margem_bruta: Num; margem_bruta_pct: Num }[];
  horarios: { dow: number; hora: number; vendas: number; faturamento: Num }[];
  horarios_cobertura: Num;
  dias_semana: { dow: number; dias_abertos: number; faturamento: Num; vendas: number; media_dia: Num }[];
  melhores_dias: { data: string; faturamento: Num; vendas: number }[];
  vendedores: { nome: string; seller_id: string | null; faturamento: Num; vendas: number; ticket: Num; pecas: number; pa: Num; desconto_pct: Num; devolucoes: Num }[];
  categorias: { nome: string; pecas: number; faturamento: Num; preco_medio: Num }[];
  categorias_cobertura: Num;
  campanhas: { id: string; nome: string; starts_on: string; ends_on: string | null; budget: Num; faturamento: Num; vendas: number; ticket: Num; retorno_sobre_verba: Num; dias: number }[];
  sem_campanha: Num;
  distribuicao_pecas: { pecas: number; vendas: number; faturamento: Num }[];
  faixas_ticket: { faixa: string; vendas: number; faturamento: Num }[];
  cobertura: { marca: Num; custo: Num; vendedor: Num; campanha: Num };
}

export interface GoalProgress {
  id: string; unit_id: string | null; period_type: "dia" | "semana" | "mes" | "ano"; period_start: string; period_end: string;
  dimension: "geral" | "vendedor" | "canal" | "marca" | "campanha"; seller_id: string | null; channel_id: string | null; brand_id: string | null; campaign_id: string | null;
  amount: Num; notes: string | null; alvo: string | null; realizado: Num; dias_abertos: number; dias_decorridos: number; dias_restantes: number;
}
export const PERIOD_LABEL = { dia: "Diária", semana: "Semanal", mes: "Mensal", ano: "Anual" } as const;
export const DIMENSION_LABEL = { geral: "Loja toda", vendedor: "Vendedor", canal: "Canal", marca: "Marca", campanha: "Campanha" } as const;
export const DOW = ["", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];
export const DOW_LONG = ["", "segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado", "domingo"];

/** Variação percentual; null quando a base é zero (não há comparação honesta). */
export function variation(cur: Num, prev: Num): number | null {
  const c = Number(cur ?? 0), p = Number(prev ?? 0);
  if (!p) return null;
  return (c - p) / Math.abs(p);
}
