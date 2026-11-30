# CHANGELOG.md

Formato baseado em [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/). Versionamento semântico.

## [0.5.0] — 30/11/2026 — Bambolê Marketing Studio

### Adicionado
- Departamento Marketing Studio com 16 ambientes: dashboard, planejamento, calendário editorial, campanhas, estúdio criativo, copys, roteiros, storyboards, headlines, influenciadoras, Grupo VIP, tráfego pago, concorrência, identidade visual, biblioteca e relatórios.
- Planejamento mensal, trimestral e anual cruzando calendário comercial brasileiro (datas móveis calculadas), sazonalidade do varejo infantil, aniversário da loja, lançamentos de coleção, metas do Comercial, estoque parado e orçamento de marketing.
- Campanhas com objetivo, período, público, marcas e produtos (com preço promocional), condições comerciais, desconto máximo, investimento, meta, responsáveis, cronograma, materiais, peças, artes, aprovação e resultados (vendas atribuídas, margem, tráfego, influenciadoras, ROAS e resultado após marketing). Visualização em Kanban, lista e calendário com os 8 status pedidos.
- Estúdio criativo com IA: copys (Instagram, tráfego, WhatsApp, Grupo VIP), roteiros (Reels, influenciadora, institucional), storyboards e carrosséis estruturados, headlines, briefings de arte, descrições de produto e campanhas completas. Seleção de objetivo, público, tom, estilo (9 estilos), duração, formato, marca, produto, campanha e CTA. Usa identidade visual, biblioteca (inclusive imagens de referência), estoque e margem do produto e somente condições vigentes.
- Banco de headlines com exportação em PNG transparente (renderização de texto com a fonte e as cores da marca, sem IA de imagem).
- Influenciadoras com público, nicho, valores, permutas, contratos (arquivos), parcerias, entregas com prazo, resultados e histórico.
- Grupo VIP: planejamento e histórico de mensagens, calendário de ofertas e lançamentos, validade da oferta, indicadores de membros, cliques, pedidos e receita, sugestões por regra e estratégias de aquisição.
- Tráfego pago com CTR, CPC, CPM, CAC, ROAS, ROAS de equilíbrio e resultado após anúncios pela margem de contribuição.
- Concorrência com observações datadas e validade (promoção vencida não vira referência atual).
- Identidade visual: guia da marca, paleta, fontes, upload de logo, fontes, referências, fotos e materiais aprovados; padrões de formato (Feed 1080×1350, Stories/Reels 1080×1920, e-commerce 1000×1000, headline PNG, A4).
- Radar semanal por regra (datas sem campanha, estoque parado com desconto máximo que preserva a margem mínima, meta, caixa, verba, reativação de clientes, cadência do VIP, tráfego abaixo do equilíbrio) e sugestões semanais com IA salvas.
- Relatórios Excel/CSV de campanhas, tráfego, conteúdos, peças, influenciadoras e Grupo VIP.

### Segurança e governança
- Nada é publicado ou enviado automaticamente. Publicar/enviar é marcação manual e o banco recusa sem aprovação prévia; aprovar exige a permissão `marketing.aprovacao`; campanha só é agendada ou iniciada depois de aprovada.

## [0.4.0] — 30/11/2026 — Comercial

### Adicionado
- Departamento Comercial com 9 ambientes: dashboard, vendas, canais, metas, simulador de metas, inteligência, relatórios, importação e cadastros.
- Dashboard: vendas de hoje, semana, mês e ano comparadas com o período anterior equivalente; meta mensal, % atingido, meta necessária por dia e projeção pelo calendário real; ticket médio, número de vendas, peças, peças por atendimento, desconto médio, margem de contribuição e taxa de conversão, cada um com comparação e indisponibilidade explícita.
- Canais agrupados em loja física, WhatsApp, e-commerce e outros (classificação editável).
- Registro de venda com cliente, vendedor, canal, campanha, produtos, quantidades, preço vendido e de tabela, custo, descontos, forma de pagamento, parcelamento e vale-troca. Gera financeiro e baixa estoque na mesma transação.
- Devoluções e trocas com valor rateado pelo desconto, reembolso no financeiro, vale-troca com saldo e retorno ao estoque; cancelamento com estorno do valor recebido e devolução ao estoque.
- Movimentos de estoque rastreáveis (`stock_movements`).
- Metas diárias, semanais, mensais e anuais, para a loja toda ou por vendedor, canal, marca e campanha, com ritmo e valor diário necessário.
- Calendário de funcionamento (dias da semana, feriados, aberturas especiais) e registro de fluxo de clientes para a conversão.
- Simulador de metas (R$ 100 mil, 200 mil, 300 mil ou personalizado): faturamento diário, vendas e ticket necessários, margem de contribuição, resultado operacional e ponto de equilíbrio.
- Inteligência comercial: marcas mais vendidas e mais rentáveis, mapa de horários, dias da semana, melhores dias, vendedores, categorias, campanhas, faixas de ticket e oportunidades por regra explícita; tema "Comercial" na Inteligência Bambolê.
- Relatórios Excel/CSV diários, semanais e mensais (abas por canal, vendedor, marca, categoria e dia da semana), vendas detalhadas, itens e devoluções.
- Importação de vendas do ERP por planilha com prévia, reconhecimento de colunas, proteção contra duplicidade por documento e escolha de gerar ou não financeiro e estoque; arquitetura de adaptador para futura integração via API.

### Alterado
- Faturamento da Central e do DRE passa a descontar devoluções; estornos de cancelamento não contam duas vezes; CMV desconta peças devolvidas.
- Metas saíram de Configurações e foram para Comercial › Metas (a meta mensal geral continua alimentando Central, Open to Buy e Planejamento).
- Vendas não podem mais ser inseridas direto na tabela: só pelas funções que integram financeiro e estoque.

### Corrigido
- Listas que mostram nomes de usuários (equipe, vendedor na venda, auditoria) vinham vazias em produção: faltava o vínculo `memberships → profiles` usado pela API (migração 0014).

## [0.3.0] — 29/11/2026 — Compras e Fornecedores

### Adicionado
- Departamento Compras e Fornecedores com 11 ambientes: dashboard, fornecedores, representantes, marcas, pedidos de compra, coleções e calendário, entregas, negociações, obrigações financeiras, orçamento e Open to Buy, relatórios.
- Cadastro completo de fornecedor (razão social, nome comercial, CNPJ, marcas, representantes, contatos e WhatsApp, condições comerciais, prazos, pedido mínimo, exclusividade regional, documentos) e ficha com histórico, pedidos em andamento, valores pagos/a vencer/vencidos e negociações.
- Pedidos de compra com itens, grade de tamanhos, cores, custo, desconto, frete, previsão de entrega e prazos; fluxo rascunho → aguardando aprovação → aprovado → recebido; aprovação sempre manual, com a permissão `compras.aprovacao`.
- Pedido aprovado gera as parcelas em contas a pagar (categoria custo de mercadoria), com índice único por pedido e parcela que impede duplicidade. Com prazo contado da entrega, as parcelas são redatadas pela data real do primeiro recebimento.
- Recebimento de entregas (parcial ou total), conferência da nota com sinalização de divergência e entrada no estoque para itens vinculados a produto.
- Calendário de compras e lançamentos (lançamentos, janelas de compra, pedidos, entregas previstas, pagamentos).
- Open to Buy com a composição linha a linha, limitado pela capacidade de caixa; orçamento de compras por mês e marca contra o comprometido.
- Indicadores por fornecedor (comprado, vendido, margem de contribuição, giro, cobertura, prazo médio de pagamento, em aberto, participação, capital investido, rentabilidade) com indisponibilidade explícita e motivo quando faltam dados.
- Sugestões por regra (reposição, redução, renegociação, redistribuição entre marcas, caixa) e tema "Compras e fornecedores" na Inteligência Bambolê. A IA nunca aprova pedidos nem paga.
- Relatórios Excel/CSV: pedidos, itens por tamanho, indicadores por fornecedor, entregas, obrigações.

### Alterado
- Anexos passaram a ser genéricos (`src/modules/shared/attachments.ts`) para títulos, fornecedores e pedidos.
- Busca global inclui pedidos de compra e representantes.

## [0.2.0] — 29/11/2026 — Financeiro

### Adicionado
- Departamento Financeiro com 14 submenus e permissões por funcionalidade (`financeiro.dre`, `financeiro.endividamento`, `financeiro.conciliacao`, `financeiro.importacao`).
- Pagamentos integrais e parciais com juros, multa, desconto, estorno; status automáticos (a vencer, vence hoje, vencida, parcialmente paga, paga, renegociada, cancelada); valor atualizado por multa e juros de mora.
- Contas a pagar com fornecedor, emissão, parcelas, código de barras, documento, comprovante (anexos no Storage), centro de custo, competência.
- Recebíveis de cartão por operadora, bandeira e parcelas; valor bruto/taxa/líquido/data prevista/recebido; divergências.
- Fluxo de caixa: saldos inicial/final/disponível/comprometido/projetado, projeções de 7 a 180 dias, gráfico realizado x projetado, calendário financeiro.
- Contas bancárias com saldo por conta e transferências.
- Endividamento: dívidas Price/SAC/sem juros com cronograma, saldo devedor, evolução, juros a pagar e ranking de prioridades; renegociações com custo e taxa implícita.
- DRE gerencial mensal/anual em competência e caixa, com movimentos fora do resultado e alerta de cobertura de custo.
- Conciliação de extrato (importação, sugestões, conciliação automática de correspondências exatas).
- Planejamento: orçamento por categoria, resultado esperado e ponto de equilíbrio.
- 11 simuladores com dados reais como padrão.
- Inteligência financeira com 9 alertas de critério explícito.
- Importação CSV/XLSX com prévia, validação e prevenção de duplicidades; relatórios Excel/CSV.
- Venda v2: taxa por operadora/bandeira/parcela e conta de depósito.
- Testes: 28 novos testes de banco e 29 novos testes unitários (simuladores, alertas, prioridades, importação, renderização). Total: 97.

### Alterado
- Central de Comando: saldo, contas e fluxo calculados a partir dos pagamentos; resultado operacional igual ao do DRE.
- Categorias padrão reclassificadas para o DRE (dedução, variável, fixa, amortização, captação).

## [0.1.0] — 29/11/2026 — Fundação

### Adicionado
- Projeto Next.js 16 (App Router, TypeScript estrito, Tailwind 4, `proxy.ts` de sessão).
- Banco Supabase em 5 migrations: núcleo multiempresa/multiunidade, tabelas de negócio, auditoria, RLS, RPCs e Storage.
- Perfis Proprietário, Administrador, Financeiro, Marketing, Vendedor e Colaborador, com matriz por módulo/funcionalidade e exceções individuais; regras de governança no banco.
- Autenticação: login, cadastro com aceite LGPD, recuperação e redefinição de senha, convite por e-mail, onboarding da empresa.
- Layout: barra lateral recolhível (16 módulos, filtrada por permissão), menu móvel, busca global (Ctrl K), seletor de período, seletor de unidade, notificações, cadastro rápido, acesso à IA, perfil com troca de tema e de empresa.
- Central de Comando: faturamento hoje/semana/mês/ano/período, meta com ritmo, meta diária e projeção, ticket médio, clientes ativos, saldo, contas a pagar/receber, recebíveis de cartão, dívidas em atraso, resultado operacional, estoque, campanhas, vendedores, tarefas prioritárias, próximos vencimentos com baixa, alertas estratégicos e gráficos (meta, vendas por dia, 12 meses, fluxo de caixa, canal, marca).
- Venda integrada ao financeiro (recebíveis por forma de pagamento, parcelas e taxas de cartão).
- Configurações: empresa, parâmetros operacionais, unidades, metas, canais e marcas, contas e saldos, usuários, permissões, auditoria (com exportação), sobre/roadmap.
- Inteligência Bambolê via Claude API (servidor), restrita aos dados visíveis ao usuário.
- Design system com tokens claro/escuro e paleta de gráficos validada para contraste e daltonismo.
- Testes: 23 de banco (PGlite com migrations reais) e 17 unitários.
- Documentação: README, PROJECT, DATABASE, BUSINESS_RULES, ROADMAP, CHANGELOG, docs/DESIGN_SYSTEM.
