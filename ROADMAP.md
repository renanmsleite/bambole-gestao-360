# ROADMAP.md — Etapas de desenvolvimento

## Fase 1 — Fundação ✅ (esta entrega, v0.1.0)
- Arquitetura Next.js 16 + Supabase, multiempresa/multiunidade
- Banco com RLS em todas as tabelas, auditoria, funções de negócio
- Autenticação (login, cadastro, recuperação, convite), onboarding
- Perfis e permissões por módulo/funcionalidade + exceções individuais
- Design system (claro/escuro, responsivo), navegação, cabeçalho completo
- Central de Comando com indicadores reais, gráficos, alertas
- Cadastro rápido: venda (gera recebíveis), conta a pagar/receber, tarefa
- Configurações: empresa, parâmetros, unidades, metas, canais, marcas, contas, usuários, permissões, auditoria
- Inteligência Bambolê (primeira versão: consultor com IA sobre os dados da Central; ampliada na v0.13.0)

## Fase 2a — Financeiro ✅ (v0.2.0)
- 14 submenus: visão, fluxo de caixa (projeções e calendário), contas a pagar/receber com pagamentos parciais e anexos, recebíveis de cartão (operadoras, taxas, divergências), contas bancárias, despesas, endividamento, renegociações, DRE competência/caixa, conciliação de extrato, planejamento (orçamento), 11 simuladores, relatórios Excel/CSV
- Importação CSV/XLSX com prévia e deduplicação; inteligência financeira com critérios verificáveis

## Fase 2c — Compras e Fornecedores ✅ (v0.3.0)
Fornecedores, representantes, marcas, pedidos com aprovação manual e integração às contas a pagar, entregas, coleções e calendário, negociações, orçamento e Open to Buy, indicadores por fornecedor, sugestões e IA de compras.
Pendências: importação de pedido por planilha do fornecedor; vínculo item ↔ produto automático (depende do módulo Estoque).

## Fase 2b — Comercial ✅ (v0.4.0)
Dashboard, canais, registro e importação de vendas, devoluções/trocas/cancelamentos, metas multidimensionais, calendário real, simulador, inteligência e relatórios.
Pendências: comissões calculadas; vendas com mais de uma forma de pagamento; conector de API do ERP (depende da escolha do ERP); custo médio automático pelo módulo Estoque.

## Fase 2e — Marketing Studio ✅ (v0.5.0)
Planejamento, campanhas (Kanban/lista/calendário), estúdio com IA, headlines PNG, influenciadoras, Grupo VIP, tráfego com margem, concorrência, identidade, biblioteca, radar semanal e relatórios.
Pendências: geração de imagens (depende de integração com ferramenta de imagem); importação automática de métricas do Meta/Google Ads; agendamento semanal automático das sugestões (cron + chave); publicação via API das redes (sempre com aprovação).

## Fase 2d — Central de Produtividade ✅ (v0.9.0)
Meu Dia, caixa de entrada com IA confirmada pelo usuário, agenda integrada a todos os módulos, tarefas completas em lista, Kanban e calendário, projetos com modelos, rotinas, anotações, lembretes, notificações no app e feed ICS para o Google Calendar.
Pendências:
- Cadastrar `CRON_SECRET` na Vercel (sem ele, os lembretes só são processados quando alguém navega).
- Sincronização nos dois sentidos com o Google Calendar (OAuth do Google; a coluna `google_event_id` já existe).
- Notificações por e-mail (SMTP próprio) e push (Web Push com service worker).
- Atualização em tempo real do Kanban (Realtime).

## Fase 4 — Central de WhatsApp ✅ (v0.8.0)
Caixa de entrada, distribuição, funil com motivos de perda, notas, etiquetas, respostas rápidas, templates, oportunidades, histórico de compras, produtos disponíveis, IA de respostas, campanhas com consentimento, recuperação, painel e Grupo VIP integrado ao Marketing. Integração oficial preparada (webhook assinado, envio com regras no banco, sincronização de templates).
Pendências:
- Ativar a API seguindo `docs/WHATSAPP_ATIVACAO.md`: conta Meta verificada, número dedicado, token permanente e variáveis na Vercel.
- Mídias recebidas (baixar pelo `media_id`).
- Envio de campanha pela API em lote com controle de ritmo.
- Atualização em tempo real da caixa de entrada (Realtime).
- Respostas automáticas fora do horário, só com texto aprovado pela loja.

## Fase 3b — Estoque Inteligente ✅ (v0.7.0)
Cadastro e grades, livro de movimentações único, custo médio, reservas, inventário com leitor, indicadores (ABC, idade, giro, cobertura, sell-through), análise por marca e sugestões cruzadas com Financeiro, CRM, Comercial e Marketing; importação sem duplicidade.
Pendências: conexão via API com o ERP e com a loja virtual (aguardando credenciais e documentação dos sistemas); publicação automática do disponível no site; etiquetas com código de barras; giro pelo saldo médio histórico (hoje usa o saldo atual); custos ocultos também na leitura direta da tabela de movimentos para quem não tem `estoque.custos` (hoje a restrição é na interface e nas funções de indicadores).

## Fase 3a — CRM ✅ (v0.6.0)
Cadastro e perfil inteligente, segmentos automáticos e personalizados, RFM, oportunidades cruzadas com estoque, fila diária, pós-venda automático, contato por link do WhatsApp com IA, fidelidade com aprovação dos proprietários, importação com deduplicação e LGPD (consentimento por canal, dados mínimos de crianças, anonimização).
Pendências: WhatsApp Business API oficial (com modelos aprovados e aprovação humana); integração direta com o e-commerce; vincular resgate de fidelidade ao formulário de venda (hoje registrado no CRM e aplicado como desconto); geração automática diária da fila (exige agendador); exportação dos dados do titular em um clique (portabilidade).

## Fase 2d — Agenda
- Pendências do Financeiro: despesas recorrentes automáticas, feriados nos dias úteis, OFX no extrato, antecipação de recebíveis registrada (hoje só simulada), conciliação de cartão em lote via arquivo da operadora
- Tipos TypeScript gerados do Supabase; testes E2E (Playwright) contra projeto de homologação

## Fase 3 — Estoque e CRM
- Fornecedores, pedidos por coleção, integração com contas a pagar, open-to-buy

## Fase 5a — Gestão de Pessoas ✅ (v0.10.0)
Fichas, cargos, escalas, jornada administrativa, folgas e férias, metas, desempenho comercial, comissões com fechamento, Universidade Bambolê, avaliações, documentos confidenciais, comunicados e checklists operacionais.
Pendências:
- Se a loja precisar de controle de ponto oficial: contratar um sistema homologado (REP-P) e, se fizer sentido, importar os registros para a comparação com a escala.
- Registrar os atendimentos por vendedor todo dia (sem isso a conversão por vendedor fica vazia).
- Assinatura eletrônica de documentos e termos.
- Exportar os dados do titular (portabilidade LGPD) e definir prazos de retenção após o desligamento.
- Fotos nos itens de checklist (ex.: vitrine), com armazenamento privado.

## Fase 5b — E-commerce (Tray) e Biblioteca ✅ (v0.11.0)
Integração preparada com a API oficial da Tray (OAuth, pedidos, estoque, catálogo, categorias, cupons, carrinhos e notificações), conteúdo com IA restrita ao cadastro, fotos 1000×1000, indicadores, e a Biblioteca com permissões efetivas no armazenamento, versões e histórico.
Pendências:
- **Ativar a Tray:** cadastro de parceiro, aplicativo com as URLs de retorno e notificação, e as chaves na Vercel. Sem isso, nada sincroniza.
- Envio automático do SEO à Tray (confirmar o formato do campo de metatags do produto na API).
- Carrinho abandonado com dados do cliente: a listagem `/carts` da Tray devolve só a sessão; avaliar o recurso nativo da Tray.
- Consolidar o faturamento online nos painéis gerais (Central de Comando e Comercial), que hoje mostram só as vendas registradas na loja.
- Google Drive (OAuth `drive.file`) e busca no conteúdo de PDFs.

## Fase 5j — Permutas das influencers ✅ (v0.19.0)
- Pacote mensal, divulgações com data e conteúdo, retiradas descontando a permuta e saldo por influencer.

## Fase 5i — Importação do histórico financeiro ✅ (v0.18.0)

## Fase 5h — App instalável ✅ (v0.17.0)
- PWA com ícone, tela cheia, atalhos e tela sem conexão.
- **Próximo:** notificações no celular (Web Push: alertas, tarefas, cashback vencendo), com consentimento por usuário.
- **Não planejado:** publicar a ferramenta interna na App Store/Google Play (custo e revisão sem benefício para uso interno). Um app nas lojas só faz sentido para clientes.

## Fase 5g — Cashback ✅ (v0.16.0)
- Uso no caixa com limite por compra, base sem cashback, estorno/devolução em cancelamentos e devoluções, passivo e avisos de vencimento.
- **Pendente:** cashback no e-commerce (Tray); envio automático de aviso de vencimento pelo WhatsApp (exige modelo de mensagem aprovado pela Meta e consentimento do cliente); pontos ainda usam o cálculo de saldo antigo (programa de pontos não está em uso).

## Fase 5f — Auditoria e endurecimento ✅ (v0.15.0)
- Correções de segurança (funções sem login, avaliações entre empresas, cadastro, tokens, consumo da IA, cabeçalhos), conta financeira nas vendas à vista e rolagem de tabelas no celular. Ver `docs/AUDITORIA.md`.
- **Pendente (decisão do dono):** levar os pedidos do e-commerce ao financeiro (título por pedido pago ou entrada só pela conciliação bancária) e unificar a receita da Central com o site.
- **Pendente:** CSP com nonce para scripts; teste de invasão externo; testes visuais automatizados (Playwright) nas telas principais.

## Fase 5e — Central de integrações ✅ (v0.14.0)
- 13 integrações com status real, credenciais cifradas, OAuth, webhooks assinados, sincronização incremental, logs e recuperação
- Conectores: Meta Ads, Instagram, Google Calendar, Google Drive, Canva, OpenAI Images, n8n; importação OFX e conciliação de cartões
- Próximos: migrar tokens da Tray para o cofre cifrado, conector do ERP quando ele for definido, sincronização Biblioteca ↔ Drive, publicação no Instagram com aprovação, CI com migrações e testes de interface (ver docs/ARQUITETURA.md)

## Fase 5d — Inteligência Bambolê ✅ (v0.13.0)
- 11 especialistas, assistente global, conselho estratégico, relatórios diário e semanal, alertas proativos, memória empresarial, custos e registro
- Próximos: envio dos relatórios por e-mail, respostas com gráficos, busca semântica na memória e na Biblioteca

## Fase 5c — Espaço dos Sócios ✅ (v0.12.0)
- Acesso exclusivo de proprietários autorizados, protegido no banco
- Painel consolidado, movimentações dos sócios separadas, patrimônio e dívidas
- Planejamento estratégico (objetivos, metas, KPIs, 5W2H, SWOT, projetos), jornada de crescimento, diário de decisões
- 7 simuladores de expansão com três cenários
- Próximos: atas de reunião de sócios, valuation, exigir verificação em duas etapas para sócios, relatório anual em PDF

## Fase 5 — Relatórios
- Relatórios exportáveis (PDF/Excel)

## Débitos técnicos rastreados
- Limite de requisições na rota de IA
- Paginação no servidor nas listas grandes (por módulo)
- Monitoramento de erros (Sentry ou similar)
- Backup: ativar Point-in-Time Recovery no Supabase quando houver plano pago
