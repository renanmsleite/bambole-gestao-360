// Simuladores de expansão do Espaço dos Sócios — funções puras.
// Cada simulador transforma premissas próprias em um fluxo mensal comum (investimento, receita incremental,
// margem de contribuição, custos fixos adicionais e, se houver, financiamento), calculado em três cenários.
// Os resultados são estimativas a partir das premissas digitadas; não são previsão nem recomendação.

export type Scenario = "pessimista" | "base" | "otimista";
export const SCENARIOS: Scenario[] = ["pessimista", "base", "otimista"];
export const SCENARIO_LABEL: Record<Scenario, string> = { pessimista: "Pessimista", base: "Base", otimista: "Otimista" };

export type SimKind = "ampliacao_loja" | "contratacao" | "nova_unidade" | "estoque" | "marketing" | "ecommerce" | "financiamento";
export type FieldType = "money" | "pct" | "int";
export type SimField = { key: string; label: string; type: FieldType; hint?: string };
export type Inputs = Record<string, number>;
export type ScenarioInputs = Record<Scenario, Inputs>;

const fin: SimField[] = [
  { key: "financiado_pct", label: "Parte financiada do investimento", type: "pct" },
  { key: "taxa_mensal", label: "Juros do financiamento (a.m.)", type: "pct" },
  { key: "parcelas", label: "Parcelas", type: "int" },
];
const horizon: SimField = { key: "horizonte", label: "Horizonte da análise (meses)", type: "int" };

export const SIMULATORS: Record<SimKind, { label: string; description: string; fields: SimField[]; defaults: ScenarioInputs }> = {
  ampliacao_loja: {
    label: "Ampliação da loja",
    description: "Obra/mobiliário para ganhar área de venda: compara o aumento de faturamento com o aluguel e custos extras.",
    fields: [
      { key: "investimento", label: "Investimento na obra e mobiliário", type: "money" },
      { key: "faturamento_atual", label: "Faturamento mensal atual da loja", type: "money" },
      { key: "aumento_faturamento_pct", label: "Aumento esperado do faturamento", type: "pct" },
      { key: "margem_contribuicao_pct", label: "Margem de contribuição", type: "pct", hint: "Venda − custo da mercadoria − taxas e comissões" },
      { key: "custo_fixo_adicional", label: "Aluguel e custos fixos adicionais por mês", type: "money" },
      { key: "meses_rampa", label: "Meses até o aumento completo", type: "int" },
      ...fin, horizon,
    ],
    defaults: tri({ investimento: 60000, faturamento_atual: 60000, aumento_faturamento_pct: 25, margem_contribuicao_pct: 40, custo_fixo_adicional: 3000, meses_rampa: 4, financiado_pct: 0, taxa_mensal: 2, parcelas: 24, horizonte: 24 },
      { aumento_faturamento_pct: 12, meses_rampa: 6, investimento: 70000 }, { aumento_faturamento_pct: 35, meses_rampa: 3 }),
  },
  contratacao: {
    label: "Contratação de colaboradores",
    description: "Custo total do novo colaborador contra as vendas adicionais que ele precisa gerar.",
    fields: [
      { key: "quantidade", label: "Quantidade de colaboradores", type: "int" },
      { key: "salario", label: "Salário mensal por colaborador", type: "money" },
      { key: "encargos_pct", label: "Encargos e provisões sobre o salário", type: "pct", hint: "Férias, 13º, FGTS e encargos do seu regime tributário" },
      { key: "beneficios", label: "Benefícios por colaborador (mês)", type: "money" },
      { key: "vendas_adicionais", label: "Vendas adicionais por colaborador (mês)", type: "money" },
      { key: "comissao_pct", label: "Comissão sobre as vendas adicionais", type: "pct" },
      { key: "margem_contribuicao_pct", label: "Margem de contribuição (antes da comissão)", type: "pct" },
      { key: "investimento", label: "Recrutamento, treinamento e uniforme", type: "money" },
      { key: "meses_rampa", label: "Meses até a produtividade plena", type: "int" },
      horizon,
    ],
    defaults: tri({ quantidade: 1, salario: 2000, encargos_pct: 70, beneficios: 400, vendas_adicionais: 18000, comissao_pct: 2, margem_contribuicao_pct: 42, investimento: 1500, meses_rampa: 3, horizonte: 12 },
      { vendas_adicionais: 10000, meses_rampa: 4 }, { vendas_adicionais: 25000, meses_rampa: 2 }),
  },
  nova_unidade: {
    label: "Abertura de nova unidade",
    description: "Investimento de abertura, estoque inicial e custos fixos da nova loja até a maturação.",
    fields: [
      { key: "investimento", label: "Obra, mobiliário e abertura", type: "money" },
      { key: "estoque_inicial", label: "Estoque inicial", type: "money" },
      { key: "faturamento_maduro", label: "Faturamento mensal após maturação", type: "money" },
      { key: "margem_contribuicao_pct", label: "Margem de contribuição", type: "pct" },
      { key: "custo_fixo", label: "Custos fixos mensais da unidade", type: "money", hint: "Aluguel, equipe, energia, sistemas" },
      { key: "meses_rampa", label: "Meses até a maturação", type: "int" },
      ...fin, horizon,
    ],
    defaults: tri({ investimento: 120000, estoque_inicial: 80000, faturamento_maduro: 70000, margem_contribuicao_pct: 40, custo_fixo: 18000, meses_rampa: 8, financiado_pct: 50, taxa_mensal: 1.8, parcelas: 36, horizonte: 36 },
      { faturamento_maduro: 45000, meses_rampa: 12 }, { faturamento_maduro: 90000, meses_rampa: 6 }),
  },
  estoque: {
    label: "Aumento de estoque",
    description: "Compra adicional: quanto vira venda, em quanto tempo, e quanto encalha.",
    fields: [
      { key: "investimento", label: "Compra adicional de estoque (custo)", type: "money" },
      { key: "markup", label: "Markup (preço ÷ custo)", type: "pct", hint: "Ex.: 120% de markup = vende por 2,2× o custo" },
      { key: "desconto_medio_pct", label: "Desconto médio na venda", type: "pct" },
      { key: "encalhe_pct", label: "Parte que encalha ou vai para liquidação a custo", type: "pct" },
      { key: "meses_giro", label: "Meses para vender o lote", type: "int" },
      { key: "despesas_variaveis_pct", label: "Taxas, comissões e impostos sobre a venda", type: "pct" },
      ...fin, horizon,
    ],
    defaults: tri({ investimento: 30000, markup: 120, desconto_medio_pct: 8, encalhe_pct: 10, meses_giro: 4, despesas_variaveis_pct: 12, financiado_pct: 0, taxa_mensal: 2, parcelas: 6, horizonte: 12 },
      { encalhe_pct: 25, meses_giro: 6, desconto_medio_pct: 15 }, { encalhe_pct: 5, meses_giro: 3 }),
  },
  marketing: {
    label: "Investimento em marketing",
    description: "Verba mensal de mídia e produção contra o faturamento atribuído (ROAS).",
    fields: [
      { key: "verba_mensal", label: "Verba mensal de mídia", type: "money" },
      { key: "producao_mensal", label: "Produção de conteúdo e influenciadoras (mês)", type: "money" },
      { key: "roas", label: "Retorno sobre a mídia (ROAS, em %)", type: "pct", hint: "300% = R$ 3 vendidos por R$ 1 investido" },
      { key: "margem_contribuicao_pct", label: "Margem de contribuição", type: "pct" },
      { key: "meses_rampa", label: "Meses até o ROAS estabilizar", type: "int" },
      horizon,
    ],
    defaults: tri({ verba_mensal: 3000, producao_mensal: 1500, roas: 400, margem_contribuicao_pct: 40, meses_rampa: 2, horizonte: 12 },
      { roas: 250, meses_rampa: 3 }, { roas: 600 }),
  },
  ecommerce: {
    label: "Expansão do e-commerce",
    description: "Pedidos online adicionais contra plataforma, fotos, mídia e custos de envio.",
    fields: [
      { key: "investimento", label: "Investimento inicial (fotos, layout, integração)", type: "money" },
      { key: "pedidos_mes", label: "Pedidos adicionais por mês", type: "int" },
      { key: "ticket_medio", label: "Ticket médio online", type: "money" },
      { key: "margem_contribuicao_pct", label: "Margem após custo da mercadoria", type: "pct" },
      { key: "custos_pedido_pct", label: "Frete subsidiado, taxas e embalagem por pedido", type: "pct" },
      { key: "custo_fixo", label: "Plataforma, mídia e atendimento (mês)", type: "money" },
      { key: "meses_rampa", label: "Meses até o volume esperado", type: "int" },
      horizon,
    ],
    defaults: tri({ investimento: 8000, pedidos_mes: 80, ticket_medio: 220, margem_contribuicao_pct: 50, custos_pedido_pct: 15, custo_fixo: 4000, meses_rampa: 6, horizonte: 18 },
      { pedidos_mes: 40, meses_rampa: 9 }, { pedidos_mes: 140, meses_rampa: 4 }),
  },
  financiamento: {
    label: "Necessidade de financiamento",
    description: "Parcela do empréstimo (tabela Price) contra a geração de caixa: quanto a empresa aguenta pagar.",
    fields: [
      { key: "valor", label: "Valor a financiar", type: "money" },
      { key: "taxa_mensal", label: "Juros (a.m.)", type: "pct" },
      { key: "parcelas", label: "Parcelas", type: "int" },
      { key: "carencia", label: "Carência (meses)", type: "int" },
      { key: "geracao_caixa", label: "Geração de caixa mensal disponível", type: "money", hint: "Resultado operacional menos retiradas e pró-labore" },
      { key: "limite_comprometimento_pct", label: "Limite de comprometimento da geração de caixa", type: "pct" },
      { key: "retorno_mensal", label: "Caixa adicional gerado pelo uso do dinheiro (mês)", type: "money" },
      horizon,
    ],
    defaults: tri({ valor: 50000, taxa_mensal: 2, parcelas: 24, carencia: 0, geracao_caixa: 8000, limite_comprometimento_pct: 30, retorno_mensal: 0, horizonte: 24 },
      { geracao_caixa: 5000, taxa_mensal: 2.5 }, { geracao_caixa: 11000, taxa_mensal: 1.6 }),
  },
};

function tri(base: Inputs, pess: Inputs, oti: Inputs): ScenarioInputs {
  return { pessimista: { ...base, ...pess }, base: { ...base }, otimista: { ...base, ...oti } };
}

export function defaultInputs(kind: SimKind): ScenarioInputs {
  return structuredClone(SIMULATORS[kind].defaults);
}

/** Normaliza premissas salvas (preenche faltantes com o padrão, descarta lixo). */
export function normalizeInputs(kind: SimKind, raw: unknown): ScenarioInputs {
  const def = SIMULATORS[kind].defaults;
  const out = {} as ScenarioInputs;
  const src = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  for (const s of SCENARIOS) {
    const sc = (src[s] && typeof src[s] === "object" ? src[s] : {}) as Record<string, unknown>;
    out[s] = {};
    for (const f of SIMULATORS[kind].fields) {
      const v = Number(sc[f.key]);
      out[s][f.key] = Number.isFinite(v) ? clampField(f, v) : def[s][f.key] ?? 0;
    }
  }
  return out;
}

function clampField(f: SimField, v: number) {
  if (f.type === "int") return Math.max(0, Math.min(600, Math.round(v)));
  if (f.type === "pct") return Math.max(0, Math.min(10000, v));
  return Math.max(0, Math.min(1e10, v));
}

/** Parcela pela tabela Price. */
export function pricePayment(principal: number, monthlyRatePct: number, n: number): number {
  if (principal <= 0 || n <= 0) return 0;
  const i = monthlyRatePct / 100;
  if (i === 0) return principal / n;
  return (principal * i) / (1 - Math.pow(1 + i, -n));
}

const ramp = (month: number, months: number) => (months <= 0 ? 1 : Math.min(1, month / months));
const r2 = (n: number) => Math.round(n * 100) / 100;

export type ScenarioResult = {
  investimento: number;
  financiado: number;
  parcela: number;
  /** Fluxo de caixa do mês (mês 0 = investimento) */
  fluxo: number[];
  acumulado: number[];
  /** Mês em que o acumulado fica ≥ 0 (null = não se paga no horizonte) */
  payback: number | null;
  /** Retorno do capital próprio no horizonte, em % (null sem capital próprio) */
  roi: number | null;
  /** Maior necessidade de caixa (menor acumulado, ≤ 0) */
  necessidade_caixa: number;
  resultado_mensal_maduro: number;
  receita_mensal_madura: number;
  /** Receita mensal para empatar os custos adicionais (quando faz sentido) */
  ponto_equilibrio: number | null;
  /** Só no simulador de financiamento */
  comprometimento_pct?: number | null;
  valor_maximo_financiavel?: number;
  cabe?: boolean;
  juros_totais?: number;
  alertas: string[];
};

type Flow = { invest: number; financed: number; rate: number; n: number; grace: number; horizon: number; monthly: (m: number) => number; matureRevenue: number; matureResult: number; breakEven: number | null };

function model(kind: SimKind, x: Inputs): Flow {
  const g = (k: string) => x[k] ?? 0;
  const mc = g("margem_contribuicao_pct") / 100;
  const horizonM = Math.max(1, Math.min(120, g("horizonte") || 24));
  const financedOf = (inv: number) => (inv * Math.min(100, g("financiado_pct"))) / 100;
  switch (kind) {
    case "ampliacao_loja": {
      const extra = (g("faturamento_atual") * g("aumento_faturamento_pct")) / 100;
      const inv = g("investimento");
      return { invest: inv, financed: financedOf(inv), rate: g("taxa_mensal"), n: g("parcelas"), grace: 0, horizon: horizonM,
        monthly: (m) => extra * ramp(m, g("meses_rampa")) * mc - g("custo_fixo_adicional"),
        matureRevenue: extra, matureResult: extra * mc - g("custo_fixo_adicional"), breakEven: mc > 0 ? g("custo_fixo_adicional") / mc : null };
    }
    case "contratacao": {
      const q = g("quantidade");
      const cost = q * (g("salario") * (1 + g("encargos_pct") / 100) + g("beneficios"));
      const sales = q * g("vendas_adicionais");
      const m2 = mc - g("comissao_pct") / 100;
      return { invest: g("investimento") * q, financed: 0, rate: 0, n: 0, grace: 0, horizon: horizonM,
        monthly: (m) => sales * ramp(m, g("meses_rampa")) * m2 - cost,
        matureRevenue: sales, matureResult: sales * m2 - cost, breakEven: m2 > 0 && q > 0 ? cost / m2 / q : null };
    }
    case "nova_unidade": {
      const inv = g("investimento") + g("estoque_inicial");
      return { invest: inv, financed: financedOf(inv), rate: g("taxa_mensal"), n: g("parcelas"), grace: 0, horizon: horizonM,
        monthly: (m) => g("faturamento_maduro") * ramp(m, g("meses_rampa")) * mc - g("custo_fixo"),
        matureRevenue: g("faturamento_maduro"), matureResult: g("faturamento_maduro") * mc - g("custo_fixo"), breakEven: mc > 0 ? g("custo_fixo") / mc : null };
    }
    case "estoque": {
      const inv = g("investimento");
      const sold = inv * (1 - g("encalhe_pct") / 100);
      const revenue = sold * (1 + g("markup") / 100) * (1 - g("desconto_medio_pct") / 100);
      const net = revenue * (1 - g("despesas_variaveis_pct") / 100) + (inv - sold); // encalhe liquidado a custo
      const months = Math.max(1, g("meses_giro"));
      return { invest: inv, financed: financedOf(inv), rate: g("taxa_mensal"), n: g("parcelas"), grace: 0, horizon: horizonM,
        monthly: (m) => (m <= months ? net / months : 0),
        matureRevenue: revenue / months, matureResult: (net - inv) / months, breakEven: null };
    }
    case "marketing": {
      const spend = g("verba_mensal") + g("producao_mensal");
      const rev = (g("verba_mensal") * g("roas")) / 100;
      return { invest: 0, financed: 0, rate: 0, n: 0, grace: 0, horizon: horizonM,
        monthly: (m) => rev * ramp(m, g("meses_rampa")) * mc - spend,
        matureRevenue: rev, matureResult: rev * mc - spend, breakEven: mc > 0 ? spend / mc : null };
    }
    case "ecommerce": {
      const rev = g("pedidos_mes") * g("ticket_medio");
      const m2 = mc - g("custos_pedido_pct") / 100;
      return { invest: g("investimento"), financed: 0, rate: 0, n: 0, grace: 0, horizon: horizonM,
        monthly: (m) => rev * ramp(m, g("meses_rampa")) * m2 - g("custo_fixo"),
        matureRevenue: rev, matureResult: rev * m2 - g("custo_fixo"), breakEven: m2 > 0 ? g("custo_fixo") / m2 : null };
    }
    case "financiamento": {
      return { invest: g("valor"), financed: g("valor"), rate: g("taxa_mensal"), n: g("parcelas"), grace: g("carencia"), horizon: horizonM,
        monthly: () => g("retorno_mensal"), matureRevenue: 0, matureResult: g("retorno_mensal"), breakEven: null };
    }
  }
}

export function simulateScenario(kind: SimKind, x: Inputs): ScenarioResult {
  const f = model(kind, x);
  const alertas: string[] = [];
  const financed = Math.min(f.financed, f.invest);
  const n = Math.max(0, Math.round(f.n));
  const grace = Math.max(0, Math.round(f.grace));
  // Na carência os juros são incorporados ao saldo (capitalização simples mensal)
  const principalAfterGrace = financed * Math.pow(1 + f.rate / 100, grace);
  const parcela = financed > 0 ? (n > 0 ? pricePayment(principalAfterGrace, f.rate, n) : 0) : 0;
  if (financed > 0 && n === 0) alertas.push("Informe o número de parcelas do financiamento.");
  const own = f.invest - financed;
  const fluxo: number[] = [kind === "financiamento" ? 0 : -own];
  for (let m = 1; m <= f.horizon; m++) {
    const pay = financed > 0 && m > grace && m <= grace + n ? parcela : 0;
    fluxo.push(f.monthly(m) - pay);
  }
  if (kind === "financiamento") fluxo[0] = 0;
  const acumulado: number[] = [];
  fluxo.reduce((a, v, i) => ((acumulado[i] = a + v), a + v), 0);
  const firstPositive = acumulado.findIndex((v, i) => i > 0 && v >= 0 && acumulado.slice(i).every((w) => w >= 0));
  const payback = own > 0 || kind !== "financiamento" ? (firstPositive === -1 ? null : firstPositive) : null;
  const last = acumulado[acumulado.length - 1] ?? 0;
  const capital = Math.max(own, -Math.min(0, ...acumulado));
  const roi = capital > 0 ? r2((100 * last) / capital) : null;
  const res: ScenarioResult = {
    investimento: r2(f.invest), financiado: r2(financed), parcela: r2(parcela),
    fluxo: fluxo.map(r2), acumulado: acumulado.map(r2), payback, roi,
    necessidade_caixa: r2(Math.min(0, ...acumulado)),
    resultado_mensal_maduro: r2(f.matureResult), receita_mensal_madura: r2(f.matureRevenue),
    ponto_equilibrio: f.breakEven === null ? null : r2(f.breakEven), alertas,
  };
  if (kind === "financiamento") {
    const geracao = x.geracao_caixa ?? 0;
    const limite = (x.limite_comprometimento_pct ?? 0) / 100;
    res.comprometimento_pct = geracao > 0 ? r2((100 * parcela) / geracao) : null;
    // Maior valor cuja parcela cabe no limite: inverso da Price
    const maxPmt = geracao * limite;
    const i = (x.taxa_mensal ?? 0) / 100;
    const pv = n <= 0 ? 0 : i === 0 ? maxPmt * n : (maxPmt * (1 - Math.pow(1 + i, -n))) / i;
    res.valor_maximo_financiavel = r2(pv / Math.pow(1 + i, grace));
    res.cabe = geracao > 0 && parcela <= maxPmt + 0.005;
    res.juros_totais = r2(parcela * n - financed);
    res.payback = null;
    res.roi = null;
    if (geracao <= 0) alertas.push("Sem geração de caixa positiva, qualquer parcela sai do capital de giro.");
    else if (!res.cabe) alertas.push("A parcela passa do limite de comprometimento definido.");
  } else {
    if (res.resultado_mensal_maduro <= 0) alertas.push("Mesmo maduro, o resultado mensal é negativo nestas premissas.");
    if (res.payback === null && res.resultado_mensal_maduro > 0) alertas.push("Não se paga dentro do horizonte analisado.");
    if (parcela > 0 && res.resultado_mensal_maduro < parcela) alertas.push("O resultado maduro não cobre a parcela do financiamento.");
  }
  return res;
}

export function simulate(kind: SimKind, inputs: ScenarioInputs): Record<Scenario, ScenarioResult> {
  return { pessimista: simulateScenario(kind, inputs.pessimista), base: simulateScenario(kind, inputs.base), otimista: simulateScenario(kind, inputs.otimista) };
}

export function isSimKind(k: string): k is SimKind {
  return k in SIMULATORS;
}
