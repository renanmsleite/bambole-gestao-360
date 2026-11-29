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
- Inteligência Bambolê (consultor com IA sobre os dados da Central)

## Fase 2 — Financeiro, Comercial e Agenda
- Financeiro: listas de contas com filtros/paginação no servidor/exportação, anexos (boletos, NFs), conciliação de recebíveis de cartão em lote, fluxo de caixa projetado, DRE mensal, dívidas e renegociações, feriados no cálculo de dias úteis
- Comercial: lista de vendas, edição/cancelamento, trocas e devoluções, metas e comissões por vendedor, **importação de vendas do PDV/ERP atual**
- Agenda: quadro de tarefas, agenda compartilhada, recorrências
- Tipos TypeScript gerados do Supabase; testes E2E (Playwright) contra projeto de homologação

## Fase 3 — Estoque, Compras e CRM
- Produtos com grade (tamanho/cor), importação por planilha (compatível com o cadastro da Tray), estoque por unidade, curva ABC e giro por marca
- Fornecedores, pedidos por coleção, integração com contas a pagar, open-to-buy
- CRM: ficha com histórico, segmentação RFM, aniversários (com consentimento), exportação LGPD

## Fase 4 — Marketing Studio e WhatsApp
- Calendário editorial, campanhas com orçamento e retorno, influenciadoras, produção audiovisual, coleções
- WhatsApp Business API oficial (sem automações não oficiais), Grupo VIP, modelos, aprovação humana

## Fase 5 — E-commerce, Equipe, Biblioteca, Sócios e Relatórios
- Integração com voudebambole.com.br (pedidos, catálogo, estoque)
- Equipe (escalas, metas, treinamentos), Biblioteca (documentos com permissão), Espaço dos Sócios, Relatórios exportáveis (PDF/Excel)

## Débitos técnicos rastreados
- Limite de requisições na rota de IA
- Paginação no servidor nas listas grandes (por módulo)
- Monitoramento de erros (Sentry ou similar)
- Backup: ativar Point-in-Time Recovery no Supabase quando houver plano pago
