/**
 * Registro central dos departamentos. Cada módulo novo entra aqui uma única vez:
 * menu, permissões, busca e roadmap leem desta lista.
 */
import {
  LayoutDashboard, Wallet, ShoppingBag, Megaphone, Users, MessageCircle, Package, Truck, Globe,
  UserCog, CalendarCheck, Library, Lock, Sparkles, ChartColumn, Settings, Star, type LucideIcon,
} from "lucide-react";

export type ModuleStatus = "ativo" | "parcial" | "planejado";

export interface AppModule {
  slug: string;
  href: string;
  label: string;
  permission: string;
  icon: LucideIcon;
  status: ModuleStatus;
  phase: number;
  summary: string;
  planned: string[];
}

export const MODULES: AppModule[] = [
  { slug: "central", href: "/", label: "Central de Comando", permission: "central", icon: LayoutDashboard, status: "ativo", phase: 1,
    summary: "Visão consolidada da operação em tempo real.", planned: [] },
  { slug: "financeiro", href: "/financeiro", label: "Financeiro", permission: "financeiro", icon: Wallet, status: "ativo", phase: 2,
    summary: "Contas a pagar e receber, fluxo de caixa, conciliação e DRE.",
    planned: ["Contas a pagar e a receber com anexos", "Conciliação de recebíveis de cartão", "Fluxo de caixa projetado", "DRE gerencial mensal", "Controle de dívidas e renegociações"] },
  { slug: "comercial", href: "/comercial", label: "Comercial", permission: "comercial", icon: ShoppingBag, status: "ativo", phase: 2,
    summary: "Vendas, metas, desempenho de vendedores e comissões.",
    planned: ["Lista de vendas com filtros e exportação", "Metas por vendedor e comissões", "Trocas e devoluções", "Importação de vendas do PDV/ERP"] },
  { slug: "marketing", href: "/marketing", label: "Marketing Studio", permission: "marketing", icon: Megaphone, status: "ativo", phase: 2,
    summary: "Campanhas, calendário editorial, criação, Grupo VIP e tráfego pago.",
    planned: ["Calendário editorial", "Campanhas com orçamento e ROI", "Gestão de influenciadoras", "Produção audiovisual", "Lançamento de coleções"] },
  { slug: "influencers", href: "/influencers", label: "Influencers", permission: "marketing", icon: Star, status: "ativo", phase: 5,
    summary: "Pacotes mensais de permuta, divulgações, retiradas e saldo de cada influencer.", planned: ["Retirada de permuta direto no caixa (baixa estoque e desconta a permuta)"] },
  { slug: "clientes", href: "/clientes", label: "Clientes e CRM", permission: "crm", icon: Users, status: "ativo", phase: 3,
    summary: "Relacionamento, recompra, fidelização, segmentos, RFM e LGPD.",
    planned: ["Ficha do cliente com histórico", "Segmentação RFM", "Fila diária de relacionamento", "Fidelidade com aprovação dos proprietários", "Consentimento e anonimização (LGPD)"] },
  { slug: "whatsapp", href: "/whatsapp", label: "WhatsApp", permission: "whatsapp", icon: MessageCircle, status: "ativo", phase: 4,
    summary: "Caixa de entrada, funil de vendas, pós-venda, reativação e Grupo VIP, pronta para a API oficial.",
    planned: ["Ativar a API oficial (docs/WHATSAPP_ATIVACAO.md)", "Gestão do Grupo VIP no Marketing Studio", "Templates aprovados e janela de 24h", "Sem disparo sem consentimento"] },
  { slug: "estoque", href: "/estoque", label: "Estoque", permission: "estoque", icon: Package, status: "ativo", phase: 3,
    summary: "Produtos e grades, movimentações rastreáveis, capital imobilizado, giro, ABC, marcas e reposição.",
    planned: ["Cadastro com grade (tamanho e cor)", "Inventário com leitor de código de barras", "Curva ABC, idade e giro por marca", "Sugestões de reposição, campanha e liquidação"] },
  { slug: "compras", href: "/compras", label: "Compras e Fornecedores", permission: "compras", icon: Truck, status: "ativo", phase: 3,
    summary: "Fornecedores, pedidos de coleção e prazos de pagamento.",
    planned: ["Cadastro de fornecedores/marcas", "Pedidos de compra por coleção", "Integração com contas a pagar", "Open-to-buy"] },
  { slug: "ecommerce", href: "/ecommerce", label: "E-commerce", permission: "ecommerce", icon: Globe, status: "ativo", phase: 5,
    summary: "Loja virtual (Tray): anúncios, fotos 1000×1000, descrições e SEO com IA, pedidos, pagamentos, envios, cupons, carrinhos e indicadores.",
    planned: ["Envio automático do SEO à Tray", "Recuperação de carrinho com dados do cliente"] },
  { slug: "equipe", href: "/equipe", label: "Equipe", permission: "equipe", icon: UserCog, status: "ativo", phase: 5,
    summary: "Fichas, cargos, escalas, jornada administrativa, folgas e férias, desempenho, comissões, Universidade Bambolê, avaliações, documentos, comunicados e checklists.", planned: ["Assinatura eletrônica de documentos", "Integração com sistema oficial de ponto"] },
  { slug: "agenda", href: "/agenda", label: "Agenda e Tarefas", permission: "agenda", icon: CalendarCheck, status: "ativo", phase: 2,
    summary: "Meu Dia, agenda integrada, tarefas em lista, Kanban e calendário, projetos, rotinas, anotações e lembretes.", planned: ["Sincronização nos dois sentidos com o Google Calendar", "Notificações por e-mail e push"] },
  { slug: "biblioteca", href: "/biblioteca", label: "Biblioteca", permission: "biblioteca", icon: Library, status: "ativo", phase: 5,
    summary: "Arquivos da empresa com pastas e permissões efetivas, versões, pesquisa, prévia e histórico.", planned: ["Sincronização com o Google Drive", "Busca no conteúdo de PDFs"] },
  { slug: "socios", href: "/socios", label: "Espaço dos Sócios", permission: "socios", icon: Lock, status: "ativo", phase: 5,
    summary: "Área exclusiva dos proprietários autorizados: painel consolidado, movimentações dos sócios, patrimônio, planejamento, jornada de crescimento, decisões e simulações.", planned: ["Atas de reunião de sócios", "Valuation"] },
  { slug: "inteligencia", href: "/inteligencia", label: "Inteligência Bambolê", permission: "ia", icon: Sparkles, status: "ativo", phase: 1,
    summary: "Conselho estratégico virtual: 11 especialistas, assistente global, conselho, relatórios executivos, alertas proativos e memória empresarial.", planned: ["Relatórios por e-mail", "Respostas com gráficos"] },
  { slug: "relatorios", href: "/relatorios", label: "Relatórios", permission: "relatorios", icon: ChartColumn, status: "planejado", phase: 5,
    summary: "Relatórios exportáveis por período, unidade e departamento.", planned: ["Relatórios gerenciais", "Exportação PDF/CSV/Excel"] },
  { slug: "configuracoes", href: "/configuracoes", label: "Configurações", permission: "configuracoes", icon: Settings, status: "ativo", phase: 1,
    summary: "Empresa, unidades, metas, usuários, permissões e auditoria.", planned: [] },
];

export function moduleBySlug(slug: string) {
  return MODULES.find((m) => m.slug === slug);
}

// ---------------------------------------------------------------------------
// Navegação principal: ERP da loja (vendas, contas, compras, caixa e resultado). Produtos e estoque moram na Tray. Os demais módulos continuam existindo
// (rotas, dados, API) e ficam em Configurações → Arquivo e na busca (Ctrl+K).
// ---------------------------------------------------------------------------
export interface NavItem { slug: string; href: string; label: string; icon: LucideIcon; anyOf: string[]; section: string; /** Telas que também acendem este item. */ also?: string[] }

export const MAIN_NAV: NavItem[] = [
  { slug: "inicio", href: "/", label: "Visão geral", icon: LayoutDashboard, anyOf: ["financeiro"], section: "Operação" },
  { slug: "vendas", href: "/vendas", label: "Vendas", icon: ShoppingBag, anyOf: ["financeiro"], section: "Operação" },
  { slug: "contas", href: "/contas", label: "Contas da loja", icon: Wallet, anyOf: ["financeiro"], section: "Operação", also: ["/conferencia"] },
  { slug: "fornecedores", href: "/fornecedores", label: "Fornecedores", icon: Truck, anyOf: ["financeiro"], section: "Operação" },
  { slug: "resultado", href: "/resultado", label: "Resultado", icon: ChartColumn, anyOf: ["financeiro"], section: "Gestão", also: ["/balanco", "/fluxo"] },
  { slug: "influencers", href: "/influencers", label: "Influencers", icon: Star, anyOf: ["marketing"], section: "Gestão" },
  { slug: "agenda", href: "/agenda", label: "Tarefas", icon: CalendarCheck, anyOf: ["agenda"], section: "Gestão" },
];
export const SETTINGS_NAV: NavItem = { slug: "configuracoes", href: "/configuracoes", label: "Configurações", icon: Settings, section: "Gestão",
  anyOf: ["configuracoes", "configuracoes.metas", "configuracoes.usuarios", "configuracoes.auditoria", "integracoes"] };

/** Telas internas que saíram das abas dos módulos (continuam acessíveis pelo endereço e pelo Arquivo). */
export const HIDDEN_SCREENS: { href: string; label: string; module: string; permission: string; why: string }[] = [
  { href: "/hoje", label: "Hoje (resumo do dia anterior)", module: "Cockpit", permission: "central", why: "Substituída pelo Início financeiro" },
  { href: "/atendimento", label: "WhatsApp/Kommo", module: "Cockpit", permission: "whatsapp", why: "Atendimento fica no Kommo" },
  { href: "/conteudo", label: "Conteúdo", module: "Cockpit", permission: "marketing", why: "Fora do ERP da loja" },
  { href: "/trafego", label: "Tráfego", module: "Cockpit", permission: "marketing", why: "Fora do ERP da loja" },
  { href: "/estoque-critico", label: "Estoque crítico", module: "Cockpit", permission: "estoque", why: "Fora do ERP da loja" },
  { href: "/marketing/concorrencia", label: "Concorrentes detalhados", module: "Marketing Studio", permission: "marketing", why: "Pouco uso no dia a dia" },
  { href: "/marketing/identidade", label: "Diretrizes de marca e identidade visual", module: "Marketing Studio", permission: "marketing", why: "Referência, não rotina" },
  { href: "/agenda/anotacoes", label: "Notas soltas (anotações)", module: "Agenda e Tarefas", permission: "agenda", why: "Tarefas cobrem o dia a dia" },
  { href: "/clientes/segmentos", label: "Segmentos e RFM", module: "Clientes e CRM", permission: "crm", why: "Duplica segmentos do Kommo" },
  { href: "/whatsapp/templates", label: "Modelos (templates) de WhatsApp", module: "WhatsApp", permission: "whatsapp", why: "Duplica o Kommo" },
  { href: "/whatsapp/respostas", label: "Respostas e etiquetas de WhatsApp", module: "WhatsApp", permission: "whatsapp", why: "Duplica o Kommo" },
  { href: "/configuracoes/integracoes/instagram", label: "Métricas diárias do Instagram", module: "Integrações", permission: "integracoes", why: "O que importa está em Conteúdo → O que performou" },
];

/** Por que cada módulo saiu do menu principal (mostrado em Configurações → Arquivo). */
export const ARCHIVE_REASON: Record<string, string> = {
  central: "Substituída pelo Início financeiro",
  financeiro: "Telas avançadas (DRE, conciliação, dívidas). Não usam as Vendas do dia", comercial: "Pedidos e vendas moram no ERP Tray", estoque: "Catálogo e estoque moram na Tray",
  compras: "Pedidos de coleção (boletos ficam em Fornecedores)", ecommerce: "Produtos e pedidos moram na Tray", whatsapp: "Atendimento mora no Kommo ",
  relatorios: "Ainda não construído", marketing: "Ferramentas de criação",
  clientes: "Apoio de CRM (o funil mora no Kommo)", equipe: "Apoio", biblioteca: "Apoio",
  socios: "Área restrita dos proprietários", inteligencia: "Assistente e relatórios de IA",
};
