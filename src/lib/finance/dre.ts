/** Estrutura das linhas do DRE gerencial (usada na tela e na exportação). */
export interface DreLine { key: string; label: string; kind: "total" | "minus" | "plus" | "sub"; caixaLabel?: string }

export const DRE_LINES: DreLine[] = [
  { key: "receita_bruta", label: "Receita bruta", kind: "total" },
  { key: "descontos", label: "(−) Descontos concedidos", kind: "minus" },
  { key: "impostos", label: "(−) Impostos sobre vendas", kind: "minus" },
  { key: "devolucoes", label: "(−) Devoluções e estornos", kind: "minus" },
  { key: "receita_liquida", label: "Receita líquida", kind: "total" },
  { key: "cmv", label: "(−) Custo das mercadorias vendidas", kind: "minus", caixaLabel: "(−) Compras de mercadoria pagas" },
  { key: "lucro_bruto", label: "Lucro bruto", kind: "total" },
  { key: "despesas_variaveis", label: "(−) Despesas variáveis", kind: "minus" },
  { key: "taxas_cartao", label: "    das quais taxas de cartão", kind: "sub" },
  { key: "margem_contribuicao", label: "Margem de contribuição", kind: "total" },
  { key: "despesas_fixas", label: "(−) Despesas fixas", kind: "minus" },
  { key: "resultado_operacional", label: "Resultado operacional", kind: "total" },
  { key: "receitas_financeiras", label: "(+) Receitas financeiras", kind: "plus" },
  { key: "despesas_financeiras", label: "(−) Despesas financeiras", kind: "minus" },
  { key: "resultado_liquido", label: "Resultado líquido", kind: "total" },
];

export const DRE_MEMO: { key: string; label: string }[] = [
  { key: "compras_mercadoria", label: "Compras de mercadoria (vão para o estoque)" },
  { key: "amortizacao_principal", label: "Amortização de principal de dívidas" },
  { key: "investimentos", label: "Investimentos" },
  { key: "retiradas_socios", label: "Retiradas de sócios" },
  { key: "captacoes", label: "Captações (empréstimos e aportes)" },
];

export type DreMonth = Record<string, unknown> & { month?: string; fora_do_resultado: Record<string, number | string>; cmv_cobertura: number | string | null; sem_categoria: number | string };
