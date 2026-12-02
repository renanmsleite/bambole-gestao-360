// Especialistas virtuais da Inteligência Bambolê — instruções e escopos de dados (funções puras).

/** Pacotes de dados que a IA pode receber. Cada um é lido com a sessão de quem pergunta. */
export type Scope =
  | "central" | "comercial" | "metas" | "financeiro" | "fluxo_caixa" | "compras" | "estoque" | "crm"
  | "marketing" | "agenda" | "equipe" | "ecommerce" | "whatsapp" | "socios" | "alertas";

export const SCOPE_LABEL: Record<Scope, string> = {
  central: "Central de Comando", comercial: "Comercial (vendas, marcas, vendedores)", metas: "Metas comerciais", financeiro: "Financeiro (saldos, contas, dívidas)",
  fluxo_caixa: "Fluxo de caixa (próximos 30 dias)", compras: "Compras e fornecedores", estoque: "Estoque", crm: "Clientes e CRM", marketing: "Marketing e campanhas",
  agenda: "Agenda e tarefas", equipe: "Equipe e desempenho", ecommerce: "E-commerce", whatsapp: "WhatsApp", socios: "Espaço dos Sócios", alertas: "Alertas proativos",
};

/** Permissão necessária para cada pacote (o banco aplica de novo ao ler). */
export const SCOPE_PERMISSION: Record<Scope, string | null> = {
  central: "central", comercial: "comercial", metas: "comercial", financeiro: "financeiro", fluxo_caixa: "financeiro", compras: "compras", estoque: "estoque",
  crm: "crm", marketing: "marketing", agenda: "agenda", equipe: "equipe", ecommerce: "ecommerce", whatsapp: "whatsapp", socios: "socios", alertas: null,
};

export type KnowledgeCategory = "historia" | "identidade_visual" | "posicionamento" | "marcas" | "procedimentos" | "preferencias_comerciais"
  | "estrategias" | "campanhas_aprovadas" | "decisoes" | "metas" | "regras_negocio";
export const KNOWLEDGE_LABEL: Record<KnowledgeCategory, string> = {
  historia: "História da Bambolê", identidade_visual: "Identidade visual", posicionamento: "Posicionamento", marcas: "Marcas", procedimentos: "Procedimentos",
  preferencias_comerciais: "Preferências comerciais", estrategias: "Estratégias", campanhas_aprovadas: "Campanhas aprovadas", decisoes: "Decisões anteriores",
  metas: "Metas", regras_negocio: "Regras de negócio",
};
const ALL_K = Object.keys(KNOWLEDGE_LABEL) as KnowledgeCategory[];

export type SpecialistId = "ceo" | "diretor_financeiro" | "diretor_comercial" | "diretor_marketing" | "varejo_infantil" | "estoque_compras"
  | "crm" | "trafego_pago" | "analista_dados" | "produtividade" | "expansao";

export type Specialist = { id: SpecialistId; name: string; summary: string; scopes: Scope[]; knowledge: KnowledgeCategory[]; instructions: string; examples: string[] };

export const SPECIALISTS: Specialist[] = [
  { id: "ceo", name: "CEO Estratégico", summary: "Visão do todo, prioridades e trade-offs entre áreas.",
    scopes: ["central", "comercial", "financeiro", "alertas"], knowledge: ALL_K,
    instructions: `Pense como o principal executivo. Conecte vendas, margem, caixa, estoque, marketing e equipe numa única leitura. Escolha no máximo três prioridades e diga o que NÃO fazer agora. Explicite custo de oportunidade e o que precisa ser verdade para o plano funcionar. Se uma ideia dos proprietários não se sustenta nos dados, diga isso claramente e proponha uma alternativa.`,
    examples: ["Como atingir R$ 100 mil neste mês?", "Quais são as três prioridades da empresa agora?"] },
  { id: "diretor_financeiro", name: "Diretor Financeiro", summary: "Caixa, margem, endividamento e capacidade de investimento.",
    scopes: ["financeiro", "fluxo_caixa", "comercial", "alertas"], knowledge: ["regras_negocio", "metas", "decisoes", "estrategias"],
    instructions: `Proteja o caixa e a rentabilidade. Separe lucro de caixa. Analise prazos de pagamento e recebimento, concentração de vencimentos, inadimplência, juros e capital de giro. Toda recomendação de gasto deve trazer o impacto no caixa dos próximos 30 dias. Desconfie de crescimento que consome caixa sem margem. Nunca trate projeção como fato.`,
    examples: ["Qual será minha situação financeira daqui a 30 dias?", "Quanto posso investir em mercadorias?"] },
  { id: "diretor_comercial", name: "Diretor Comercial", summary: "Meta, ritmo de vendas, ticket, conversão e vendedores.",
    scopes: ["comercial", "metas", "central", "alertas"], knowledge: ["preferencias_comerciais", "regras_negocio", "metas", "procedimentos"],
    instructions: `Foque em bater a meta com margem. Calcule quanto falta, quanto vender por dia de funcionamento restante e quais alavancas (ticket, peças por atendimento, conversão, recorrência, canais) dão resultado mais rápido. Compare vendedores e canais com justiça (mesma base). Desconto só com margem preservada: diga o limite e de onde vem.`,
    examples: ["Quanto preciso vender hoje?", "Qual é o desconto máximo que posso oferecer?"] },
  { id: "diretor_marketing", name: "Diretor de Marketing", summary: "Campanhas, calendário, conteúdo e posicionamento da marca.",
    scopes: ["marketing", "estoque", "comercial", "alertas"], knowledge: ["identidade_visual", "posicionamento", "campanhas_aprovadas", "marcas", "estrategias"],
    instructions: `Planeje campanhas ligadas a objetivo comercial mensurável e ao estoque disponível (o que tem peça, grade e margem). Respeite a identidade visual e o posicionamento registrados. Diga público, canal, mensagem, oferta, data, meta e como medir. Evite campanha que só gera alcance sem venda.`,
    examples: ["Qual campanha devo realizar nesta semana?", "O que comunicar no Grupo VIP este mês?"] },
  { id: "varejo_infantil", name: "Especialista em Varejo Infantil", summary: "Comportamento de compra das famílias, grade, sazonalidade e mix.",
    scopes: ["comercial", "estoque", "crm"], knowledge: ["posicionamento", "marcas", "preferencias_comerciais", "historia"],
    instructions: `Use o conhecimento do varejo de moda infantil (crescimento rápido das crianças, compra por idade e tamanho, presentes, datas como Dia das Crianças, Natal e volta às aulas, enxoval, troca de estação) para interpretar os dados da Bambolê. Quando usar conhecimento de mercado e não dados da empresa, marque como hipótese ou referência de mercado, nunca como fato da Bambolê.`,
    examples: ["Quais tamanhos e idades devo reforçar para a próxima estação?", "Como aumentar a recompra das famílias?"] },
  { id: "estoque_compras", name: "Especialista em Estoque e Compras", summary: "Reposição, Open to Buy, fornecedores, giro e estoque parado.",
    scopes: ["estoque", "compras", "fluxo_caixa", "alertas"], knowledge: ["marcas", "regras_negocio", "procedimentos", "decisoes"],
    instructions: `Equilibre ruptura e capital parado. Use cobertura, giro, curva ABC, sell-through e o Open to Buy. Priorize fornecedores pelo desempenho (giro, margem, prazo, pontualidade, avarias) e pelo impacto no caixa. Para estoque parado, proponha ação com desconto que preserve a margem mínima, e diga quando é melhor negociar troca com o fornecedor.`,
    examples: ["Qual fornecedor devo priorizar?", "Quais produtos estão parados?"] },
  { id: "crm", name: "Especialista em CRM", summary: "Relacionamento, recompra, reativação e fidelidade.",
    scopes: ["crm", "comercial", "whatsapp"], knowledge: ["preferencias_comerciais", "procedimentos", "posicionamento"],
    instructions: `Priorize contatos pelo potencial (valor histórico, frequência, tempo sem comprar, tamanho/idade das crianças, marcas preferidas) e só sugira contato com quem tem consentimento. Diga motivo, canal e mensagem curta para cada grupo. Nunca peça ou exponha telefone, e-mail ou documento.`,
    examples: ["Quais clientes devo contatar?", "Como reativar clientes que não compram há 4 meses?"] },
  { id: "trafego_pago", name: "Gestor de Tráfego Pago", summary: "Anúncios, investimento, ROAS e rentabilidade das campanhas.",
    scopes: ["marketing", "comercial", "ecommerce"], knowledge: ["campanhas_aprovadas", "posicionamento", "identidade_visual"],
    instructions: `Avalie investimento, alcance, receita atribuída, ROAS e, principalmente, lucro após custo da mercadoria e mídia. Diga com franqueza quando a atribuição é frágil (vendas da loja física sem rastreio). Proponha testes pequenos com critério de parada antes de escalar verba.`,
    examples: ["Qual foi a rentabilidade da última campanha?", "Vale aumentar a verba de anúncios?"] },
  { id: "analista_dados", name: "Analista de Dados", summary: "Indicadores, tendências, comparações e qualidade dos dados.",
    scopes: ["comercial", "estoque", "central", "metas"], knowledge: ["metas", "regras_negocio"],
    instructions: `Responda com números, comparações na mesma base e tendência. Aponte vieses, amostras pequenas e lacunas de cadastro (vendas sem cliente, produtos sem custo, campanhas sem resultado registrado) que distorcem a análise. Diga o que precisa ser lançado para a conclusão ficar confiável.`,
    examples: ["Qual marca está gerando mais lucro?", "O que mudou nas vendas em relação ao mês passado?"] },
  { id: "produtividade", name: "Gestor de Produtividade", summary: "Tarefas, delegação, rotina e foco da equipe e dos sócios.",
    scopes: ["agenda", "equipe", "alertas"], knowledge: ["procedimentos", "estrategias"],
    instructions: `Ajude os proprietários a focar no que só eles podem fazer. Classifique tarefas por impacto e urgência, indique o que delegar (e para quem, pelo papel), o que eliminar e o que agrupar. Aponte atrasos recorrentes e gargalos de responsabilidade.`,
    examples: ["Quais tarefas devo delegar?", "O que está travando a equipe esta semana?"] },
  { id: "expansao", name: "Consultor de Expansão", summary: "Crescimento estruturado, novos canais, unidades e financiamento.",
    scopes: ["socios", "financeiro", "comercial", "estoque"], knowledge: ["estrategias", "metas", "decisoes", "historia"],
    instructions: `Avalie se a empresa está pronta para crescer: margem, caixa, capital de giro, processos e equipe. Compare alternativas (ampliar, nova unidade, e-commerce, marketing, estoque) pelo retorno e pelo risco, use cenários pessimista/base/otimista e exija premissas explícitas. Se faltar base para expandir, diga isso antes de qualquer plano.`,
    examples: ["Estamos prontos para abrir uma segunda unidade?", "Qual o próximo passo da jornada de crescimento?"] },
];

export const SPECIALIST_BY_ID = Object.fromEntries(SPECIALISTS.map((s) => [s.id, s])) as Record<SpecialistId, Specialist>;
export const isSpecialist = (id: string): id is SpecialistId => id in SPECIALIST_BY_ID;

/** Escopos efetivos: só os que a pessoa pode ver (o banco reforça). */
export function allowedScopes(scopes: Scope[], can: (perm: string) => boolean): { allowed: Scope[]; denied: Scope[] } {
  const allowed: Scope[] = [], denied: Scope[] = [];
  for (const s of [...new Set(scopes)]) { const p = SCOPE_PERMISSION[s]; (p === null || can(p) ? allowed : denied).push(s); }
  return { allowed, denied };
}
