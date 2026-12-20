// Catálogo da Central de integrações: o que cada conexão faz, o que pede e o que NÃO faz.
// Fontes: documentação oficial de cada plataforma (links em `docs`), conferida em 02/12/2026.

export type ProviderId = "erp" | "ecommerce" | "whatsapp" | "instagram" | "meta_ads" | "google_drive" | "google_calendar" | "canva" | "bancos" | "adquirentes" | "claude" | "imagens" | "n8n" | "kommo";
export type Mode = "api" | "oauth" | "webhook_entrada" | "webhook_saida" | "arquivo";
export type Field = { name: string; label: string; secret?: boolean; required?: boolean; placeholder?: string; hint?: string; type?: "text" | "select" | "checkbox"; options?: [string, string][] };

export type Provider = {
  id: ProviderId; name: string; category: "Vendas" | "Marketing" | "Produtividade" | "Financeiro" | "Inteligência" | "Automação";
  purpose: string;
  /** Dados que entram (→ plataforma) e saem (plataforma →). */
  dataIn: string[]; dataOut: string[];
  modes: Mode[];
  /** Variáveis de ambiente do servidor (credenciais do aplicativo, comuns à empresa). */
  env: { name: string; required: boolean; description: string }[];
  /** Credenciais da empresa, cifradas no banco. Só o necessário. */
  credentials: Field[];
  settings: Field[];
  /** Importação assistida por arquivo disponível (CSV/XLSX/OFX). */
  fileImport: { targets: string[]; formats: string[]; where?: string } | null;
  manualSync: boolean;
  webhooks: string;
  incremental: string;
  limitations: string[];
  docs: { label: string; url: string }[];
  /** Onde a integração é operada quando já existia em outro módulo. */
  managedAt?: string;
};

export const PROVIDERS: Provider[] = [
  {
    id: "erp", name: "ERP", category: "Vendas",
    purpose: "Trazer vendas, produtos, estoque e clientes do sistema de gestão/PDV usado na loja, sem digitação dupla.",
    dataIn: ["Vendas com itens, pagamentos, vendedor e cliente", "Produtos, preços, custos e saldos", "Clientes"], dataOut: [],
    modes: ["arquivo", "webhook_entrada"], env: [],
    credentials: [], settings: [{ name: "erp_name", label: "Nome do ERP usado", placeholder: "Ex.: o sistema do caixa", hint: "Só para identificação. Não há conector pronto de nenhum ERP específico." }],
    fileImport: { targets: ["vendas", "produtos", "clientes"], formats: ["CSV", "XLSX"] }, manualSync: true,
    webhooks: "Entrada assinada (HMAC-SHA256) para o ERP ou um automatizador (n8n) enviar vendas, produtos e clientes.",
    incremental: "Por documento: o mesmo número de venda/SKU nunca é importado duas vezes; reenviar um período atualiza sem duplicar.",
    limitations: ["O ERP da Bambolê não foi identificado: não existe conector direto. Use exportação em planilha ou envio por webhook/n8n.",
      "Eventos entram com as permissões de quem gerou a chave; se essa pessoa perder acesso, são recusados."],
    docs: [],
  },
  {
    id: "ecommerce", name: "E-commerce (Tray)", category: "Vendas",
    purpose: "Pedidos, catálogo, cupons e carrinhos do voudebambole.com.br, com baixa e envio de estoque.",
    dataIn: ["Pedidos e itens", "Produtos e categorias", "Cupons", "Carrinhos abandonados"], dataOut: ["Saldo de estoque", "Rastreio", "Cupons", "Anúncios (texto e SEO)"],
    modes: ["oauth", "webhook_entrada"], env: [{ name: "TRAY_CONSUMER_KEY", required: true, description: "Chave do aplicativo parceiro Tray" }, { name: "TRAY_CONSUMER_SECRET", required: true, description: "Segredo do aplicativo parceiro Tray" }, { name: "TRAY_WEBHOOK_TOKEN", required: true, description: "Token do webhook de notificações" }],
    credentials: [], settings: [], fileImport: null, manualSync: true,
    webhooks: "Notificações da Tray (pedido, produto, estoque) com token.", incremental: "Pedidos alterados desde a última sincronização; deduplicação por id do pedido.",
    limitations: ["Exige o cadastro de um aplicativo parceiro na Tray (chaves acima).", "Limite de 180 requisições por minuto; listagens de 50 em 50.", "Sessões do site não vêm pela API (conversão depende de registro manual)."],
    docs: [{ label: "Tray Developers", url: "https://developers.tray.com.br/" }], managedAt: "/ecommerce/integracoes",
  },
  {
    id: "whatsapp", name: "WhatsApp Business (Cloud API)", category: "Vendas",
    purpose: "Atendimentos, mensagens e modelos aprovados do número oficial da loja.",
    dataIn: ["Mensagens recebidas", "Status de entrega"], dataOut: ["Mensagens e modelos aprovados (com ação humana)"],
    modes: ["api", "webhook_entrada"], env: [{ name: "WHATSAPP_ACCESS_TOKEN", required: true, description: "Token de usuário do sistema" }, { name: "WHATSAPP_PHONE_NUMBER_ID", required: true, description: "Id do número" },
      { name: "WHATSAPP_WABA_ID", required: true, description: "Id da conta WhatsApp Business" }, { name: "WHATSAPP_APP_SECRET", required: true, description: "Segredo do app (valida assinatura)" },
      { name: "WHATSAPP_VERIFY_TOKEN", required: true, description: "Token de verificação do webhook" }, { name: "WHATSAPP_ORG_ID", required: true, description: "Empresa que recebe as mensagens" }],
    credentials: [], settings: [], fileImport: null, manualSync: false,
    webhooks: "Webhook oficial da Meta com verificação e assinatura X-Hub-Signature-256.", incremental: "Tempo real pelo webhook; mensagens deduplicadas pelo id.",
    limitations: ["Fora da janela de 24 h só modelos aprovados.", "Disparos em massa dependem de consentimento e de modelos aprovados pela Meta."],
    docs: [{ label: "WhatsApp Cloud API", url: "https://developers.facebook.com/docs/whatsapp/cloud-api" }], managedAt: "/whatsapp",
  },
  {
    id: "instagram", name: "Instagram", category: "Marketing",
    purpose: "Publicações e métricas do perfil profissional @voudebambole para o Marketing Studio.",
    dataIn: ["Publicações (tipo, legenda, link, data, curtidas, comentários)", "Métricas por publicação (alcance, visualizações, salvamentos, compartilhamentos)", "Alcance diário do perfil"], dataOut: [],
    modes: ["api"], env: [],
    credentials: [{ name: "access_token", label: "Token de acesso do Instagram (longa duração)", secret: true, required: true, hint: "Gerado no app da Meta com Login do Instagram para Empresas e permissões instagram_business_basic e instagram_business_manage_insights. Vale 60 dias e é renovado automaticamente." }],
    settings: [], fileImport: null, manualSync: true,
    webhooks: "Não utilizado: o webhook de métricas não é suportado no Login do Instagram (documentação da Meta).", incremental: "Novas publicações desde a última; métricas das publicações dos últimos 30 dias são atualizadas.",
    limitations: ["Só contas profissionais (Empresa ou Criador).", "Este modo não acessa anúncios nem marcações; métricas totais com impulsionamento só existem no Login com Facebook.",
      "Métricas de stories expiram em 24 h.", "Publicação de conteúdo não foi habilitada: a plataforma não publica sem aprovação humana."],
    docs: [{ label: "Instagram API com Login do Instagram", url: "https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login" }, { label: "Insights", url: "https://developers.facebook.com/docs/instagram-platform/insights" }],
  },
  {
    id: "meta_ads", name: "Meta Ads", category: "Marketing",
    purpose: "Investimento, alcance, cliques e compras atribuídas das campanhas do Facebook/Instagram Ads.",
    dataIn: ["Campanhas", "Resultados diários por campanha (investimento, alcance, impressões, cliques, compras, receita atribuída)"], dataOut: [],
    modes: ["api"], env: [],
    credentials: [{ name: "access_token", label: "Token de usuário do sistema (System User)", secret: true, required: true, hint: "Criado no Gerenciador de Negócios com permissão ads_read na conta de anúncios. Não expira." }],
    settings: [{ name: "ad_account_id", label: "Id da conta de anúncios", required: true, placeholder: "act_1234567890" }],
    fileImport: null, manualSync: true,
    webhooks: "Não há webhook de resultados; a sincronização é agendada ou manual.", incremental: "Reprocessa os últimos 3 dias (janela de atribuição) e avança dia a dia; upsert por campanha e dia, sem duplicar.",
    limitations: ["Receita atribuída é a informada pela Meta (pixel/API de conversões), não a venda conferida no caixa.", "O endpoint de insights pode limitar consultas em períodos de alta carga."],
    docs: [{ label: "Insights API", url: "https://developers.facebook.com/docs/marketing-api/insights" }, { label: "Autenticação (System User)", url: "https://developers.facebook.com/docs/marketing-api/get-started/authentication" }],
  },
  {
    id: "google_drive", name: "Google Drive", category: "Produtividade",
    purpose: "Enviar exportações da plataforma (vendas, financeiro, produtos) para uma pasta do Drive da empresa.",
    dataIn: [], dataOut: ["Planilhas CSV de exportação numa pasta própria"],
    modes: ["oauth"], env: [{ name: "GOOGLE_CLIENT_ID", required: true, description: "Cliente OAuth do Google Cloud" }, { name: "GOOGLE_CLIENT_SECRET", required: true, description: "Segredo do cliente OAuth" }],
    credentials: [], settings: [], fileImport: null, manualSync: true,
    webhooks: "Não utilizado.", incremental: "Cada exportação gera um arquivo datado; nada é sobrescrito.",
    limitations: ["Escopo drive.file: a plataforma só enxerga os arquivos e a pasta que ela mesma criou (privacidade).", "A Biblioteca continua usando o armazenamento próprio; a sincronização da Biblioteca com o Drive não foi ativada."],
    docs: [{ label: "Drive API", url: "https://developers.google.com/workspace/drive/api/guides/about-sdk" }, { label: "Escopos", url: "https://developers.google.com/workspace/drive/api/guides/api-specific-auth" }],
  },
  {
    id: "google_calendar", name: "Google Calendar", category: "Produtividade",
    purpose: "Trazer compromissos de uma agenda do Google para a Agenda e enviar os eventos criados na plataforma.",
    dataIn: ["Eventos da agenda escolhida (como privados de quem conectou)"], dataOut: ["Eventos da Agenda criados na plataforma"],
    modes: ["oauth"], env: [{ name: "GOOGLE_CLIENT_ID", required: true, description: "Cliente OAuth do Google Cloud" }, { name: "GOOGLE_CLIENT_SECRET", required: true, description: "Segredo do cliente OAuth" }],
    credentials: [], settings: [{ name: "calendar_id", label: "Agenda", placeholder: "primary", hint: "Use primary para a agenda principal ou o id da agenda." }, { name: "export", label: "Enviar eventos da plataforma para o Google", type: "checkbox" }],
    fileImport: null, manualSync: true,
    webhooks: "Notificações push existem na API, mas não foram ativadas (exigem renovação de canais); usa sincronização incremental.", incremental: "syncToken oficial: só mudanças desde a última vez; token inválido (410) dispara nova sincronização completa.",
    limitations: ["Eventos importados ficam privados de quem conectou.", "Eventos recorrentes são trazidos como ocorrências individuais."],
    docs: [{ label: "Sincronização incremental", url: "https://developers.google.com/calendar/api/guides/sync" }, { label: "Push notifications", url: "https://developers.google.com/calendar/api/guides/push" }],
  },
  {
    id: "canva", name: "Canva", category: "Marketing",
    purpose: "Listar os designs da conta para vincular às peças e campanhas do Marketing Studio.",
    dataIn: ["Designs (título, miniatura, links de edição e visualização)"], dataOut: [],
    modes: ["oauth"], env: [{ name: "CANVA_CLIENT_ID", required: true, description: "Cliente da integração Canva Connect" }, { name: "CANVA_CLIENT_SECRET", required: true, description: "Segredo da integração" }],
    credentials: [], settings: [], fileImport: null, manualSync: true,
    webhooks: "Não utilizado.", incremental: "Atualiza por id do design; sem duplicidade.",
    limitations: ["Exige criar uma integração no Portal de Desenvolvedores do Canva (OAuth com PKCE).", "Modelos de marca e preenchimento automático (autofill) dependem de plano Pro, Teams ou Enterprise e não foram habilitados.",
      "Exportação de designs não foi habilitada nesta versão."],
    docs: [{ label: "Canva Connect APIs", url: "https://www.canva.dev/docs/connect/" }, { label: "Autofill", url: "https://www.canva.dev/docs/connect/autofill-guide/" }],
  },
  {
    id: "bancos", name: "Bancos (extratos)", category: "Financeiro",
    purpose: "Importar extratos bancários para a conciliação do Financeiro.",
    dataIn: ["Lançamentos do extrato (data, valor, descrição, documento)"], dataOut: [],
    modes: ["arquivo"], env: [], credentials: [], settings: [],
    fileImport: { targets: ["extrato"], formats: ["OFX", "CSV", "XLSX"] }, manualSync: true,
    webhooks: "Não se aplica.", incremental: "Cada linha tem chave única (FITID do banco no OFX); reimportar o mesmo extrato não duplica.",
    limitations: ["Conexão direta com bancos (Open Finance) só é possível por instituição autorizada pelo Banco Central ou por agregador contratado; não há contrato, então não foi implementada.",
      "Use o OFX exportado pelo internet banking: é o formato mais confiável."],
    docs: [{ label: "Open Finance Brasil (Banco Central)", url: "https://www.bcb.gov.br/estabilidadefinanceira/openfinance" }],
  },
  {
    id: "adquirentes", name: "Operadoras de cartão", category: "Financeiro",
    purpose: "Conferir o que a operadora pagou contra os recebíveis de cartão e Pix registrados nas vendas.",
    dataIn: ["Liquidações (data, bruto, taxa, líquido, NSU, autorização, bandeira, parcela)"], dataOut: [],
    modes: ["arquivo"], env: [], credentials: [], settings: [{ name: "acquirers", label: "Operadoras usadas", placeholder: "Cielo, Stone, Rede…" }],
    fileImport: { targets: ["liquidacoes_cartao"], formats: ["CSV", "XLSX"] }, manualSync: true,
    webhooks: "Não se aplica.", incremental: "Chave por NSU/autorização/parcela; reimportar não duplica. Conciliação marca conciliado, divergente ou sem correspondência; a baixa só acontece com confirmação.",
    limitations: ["APIs e arquivos EDI das operadoras (ex.: Extrato Eletrônico Cielo) exigem cadastro/contrato com cada operadora; não foram implementados.",
      "Use o relatório de recebimentos exportado do portal da operadora."],
    docs: [{ label: "Cielo – Extrato Eletrônico (EDI)", url: "https://developercielo.github.io/en/tutorial/edi-extrato-eletronico" }],
  },
  {
    id: "claude", name: "Claude API", category: "Inteligência",
    purpose: "Motor da Inteligência Bambolê e das sugestões de IA dos módulos.",
    dataIn: [], dataOut: ["Perguntas com dados minimizados (sem contatos e documentos)"],
    modes: ["api"], env: [{ name: "ANTHROPIC_API_KEY", required: true, description: "Chave da Claude API" }, { name: "ANTHROPIC_MODEL", required: false, description: "Modelo padrão" }],
    credentials: [], settings: [], fileImport: null, manualSync: false,
    webhooks: "Não se aplica.", incremental: "Não se aplica.",
    limitations: ["Orçamento, limites e registro de uso ficam em Inteligência › Configurações."],
    docs: [{ label: "Claude API", url: "https://docs.claude.com/en/api/overview" }], managedAt: "/inteligencia/configuracoes",
  },
  {
    id: "imagens", name: "Geração de imagens (OpenAI)", category: "Inteligência",
    purpose: "Gerar imagens de apoio (fundos, cenários, rascunhos de peças) a partir de descrição, sem usar fotos de clientes.",
    dataIn: ["Imagem gerada (download)"], dataOut: ["Descrição em texto (prompt)"],
    modes: ["api"], env: [],
    credentials: [{ name: "api_key", label: "Chave da API da OpenAI", secret: true, required: true }],
    settings: [{ name: "model", label: "Modelo", placeholder: "gpt-image-1", hint: "Confira os modelos disponíveis na sua conta." }],
    fileImport: null, manualSync: false,
    webhooks: "Não se aplica.", incremental: "Não se aplica.",
    limitations: ["Cada imagem tem custo cobrado pela OpenAI na sua conta.", "Não substitui fotos reais dos produtos: o e-commerce não aceita características inventadas.", "Não gerar pessoas reais nem crianças identificáveis."],
    docs: [{ label: "Image generation", url: "https://developers.openai.com/api/docs/guides/image-generation" }],
  },
  {
    id: "kommo", name: "Kommo (WhatsApp e CRM)", category: "Vendas",
    purpose: "Leads aguardando atendimento, follow-ups e conversões com valor do Kommo, para o cockpit de WhatsApp e a tela Hoje.",
    dataIn: ["Funis e etapas", "Leads (nome, valor, etapa, responsável, etiquetas, datas)", "Tarefas abertas (follow-ups)"], dataOut: [],
    modes: ["api"], env: [],
    credentials: [{ name: "access_token", label: "Token de longa duração do Kommo", secret: true, required: true,
      hint: "No Kommo: Configurações › Integrações › Criar integração (privada) › Chaves e escopos › Gerar token de longa duração." }],
    settings: [
      { name: "subdomain", label: "Endereço da conta Kommo", placeholder: "bambole.kommo.com", required: true, hint: "O endereço que aparece no navegador quando você abre o Kommo." },
      { name: "waiting_stages", label: "Etapas que contam como \"aguardando\" (opcional)", placeholder: "Leads de entrada, Novo contato", hint: "Nomes separados por vírgula. Em branco: a entrada e a primeira etapa de cada funil." },
      { name: "ad_tags", label: "Etiquetas de lead vindo de anúncio (opcional)", placeholder: "anuncio, trafego, meta ads", hint: "Vendas ganhas com essas etiquetas contam como venda atribuída ao tráfego." },
    ],
    fileImport: null, manualSync: true,
    webhooks: "Não utilizado: a plataforma lê o Kommo (sem alterar nada lá).",
    incremental: "Leads alterados desde a última sincronização (120 dias na primeira); tarefas abertas recarregadas a cada vez. O cockpit atualiza sozinho quando os dados têm mais de 5 minutos.",
    limitations: ["Somente leitura: mensagens, respostas e mudanças de etapa continuam no Kommo.", "Limite da API do Kommo: 7 requisições por segundo.",
      "\"Aguardando\" é por etapa do funil; o Kommo não informa pela API quem mandou a última mensagem."],
    docs: [{ label: "API do Kommo", url: "https://developers.kommo.com/reference/kommo-api-reference" }, { label: "Token de longa duração", url: "https://developers.kommo.com/docs/long-lived-token" }],
  },
  {
    id: "n8n", name: "n8n", category: "Automação",
    purpose: "Automatizar fluxos com outros sistemas: receber eventos da plataforma e enviar dados/tarefas para ela.",
    dataIn: ["Tarefas", "Vendas, produtos e clientes (mesmo formato do ERP)"], dataOut: ["Eventos: alertas, relatórios prontos, sincronizações concluídas"],
    modes: ["webhook_entrada", "webhook_saida"], env: [],
    credentials: [{ name: "outbound_secret", label: "Valor do cabeçalho de autenticação do seu Webhook n8n", secret: true, hint: "No nó Webhook do n8n, use Header Auth com o nome X-Bambole-Token e este valor." },
      { name: "api_key", label: "Chave da API do n8n (opcional, só para testar a conexão)", secret: true, hint: "Settings › n8n API. Enviada no cabeçalho X-N8N-API-KEY." }],
    settings: [{ name: "outbound_url", label: "URL do Webhook do n8n que recebe os eventos", placeholder: "https://seu-n8n/webhook/…" }, { name: "base_url", label: "Endereço da instância n8n (para a API)", placeholder: "https://seu-n8n" }],
    fileImport: null, manualSync: true,
    webhooks: "Entrada assinada (HMAC-SHA256) e saída com cabeçalho de autenticação.", incremental: "Eventos de entrada com chave de idempotência; reenvio não duplica.",
    limitations: ["A plataforma não executa pagamentos, compras ou disparos vindos do n8n; só os eventos listados.", "A API do n8n não está disponível no período de teste do n8n Cloud."],
    docs: [{ label: "Webhook node", url: "https://docs.n8n.io/integrations/builtin/core-nodes/n8n-nodes-base.webhook" }, { label: "API do n8n", url: "https://docs.n8n.io/api/authentication/" }],
  },
];

export const PROVIDER_BY_ID = Object.fromEntries(PROVIDERS.map((p) => [p.id, p])) as Record<ProviderId, Provider>;
export const isProvider = (v: string): v is ProviderId => v in PROVIDER_BY_ID;

export const STATUS_LABEL: Record<string, string> = {
  nao_configurada: "Não configurada", aguardando_autorizacao: "Aguardando primeira comunicação", conectada: "Conectada", erro: "Com erro", desativada: "Desativada",
};

/** Variáveis obrigatórias de ambiente ausentes (nada é "conectado" sem elas). */
export function missingEnv(p: Provider, env: Record<string, string | undefined> = process.env): string[] {
  return p.env.filter((e) => e.required && !env[e.name]).map((e) => e.name);
}

/** Eventos aceitos na entrada assinada. */
export const INBOUND_EVENTS = ["vendas.importar", "produtos.importar", "clientes.importar", "tarefa.criar"] as const;
/** Eventos enviados ao n8n. */
export const OUTBOUND_EVENTS = ["alerta.aberto", "relatorio.pronto", "sincronizacao.concluida", "sincronizacao.falhou", "teste"] as const;
