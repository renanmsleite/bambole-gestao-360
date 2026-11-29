type Num = number | string | null;
export interface SupplierMetric {
  supplier_id: string; name: string; brands: number;
  total_comprado: Num; pedidos_pendentes: Num; total_vendido: Num; pecas_vendidas: Num; cmv: Num; cobertura_custo: Num;
  margem_contribuicao: Num; margem_contribuicao_pct: Num; participacao_faturamento: Num; estoque_custo: Num; capital_investido: Num;
  giro_estoque: Num; cobertura_dias: Num; rentabilidade_pct: Num; prazo_medio_pagamento: Num; valor_em_aberto: Num; valor_vencido: Num;
  valor_pago_periodo: Num; indisponivel: Record<string, string>;
}
export interface SupplierMetricsResult { from: string; to: string; faturamento_total: Num; suppliers: SupplierMetric[] }
export interface OpenToBuy {
  start: string; end: string; months: number; mensal: { month: string; vendas_previstas: Num; fonte: "meta" | "media_3m" | "sem_dados" }[];
  vendas_previstas: Num; cmv_pct: Num; cmv_fonte: "historico" | "parametro"; vendas_previstas_custo: Num; estoque_atual_custo: Num;
  cobertura_meses: Num; estoque_final_desejado: Num; pedidos_pendentes: Num; otb_mercadoria: Num; capacidade_financeira: Num;
  reserva_minima: Num; otb_final: Num; limitado_por: "caixa" | "mercadoria"; orcamento: Num; comprometido: Num; avisos: string[];
}
export const PO_STATUS: Record<string, { label: string; v: "default" | "info" | "warning" | "success" | "outline" | "accent" | "danger" }> = {
  rascunho: { label: "Rascunho", v: "outline" }, aguardando_aprovacao: { label: "Aguardando aprovação", v: "warning" },
  aprovado: { label: "Aprovado", v: "info" }, parcialmente_recebido: { label: "Parcialmente recebido", v: "accent" },
  recebido: { label: "Recebido", v: "success" }, cancelado: { label: "Cancelado", v: "default" },
};
