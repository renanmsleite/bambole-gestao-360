# CHANGELOG.md

Formato baseado em [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/). Versionamento semântico.

## [0.25.0] — 30/12/2026 — ERP financeiro: avisos no celular e resultado simples

### Adicionado
- **Avisos de boletos no celular:** todo dia por volta das 8h, contas vencidas, de hoje e dos próximos 3 dias. Cada pessoa ativa no próprio aparelho pela Visão geral (no iPhone, com o app na tela de início). Também aparece no sino.
- **Resultado** (`/resultado`): entradas, mercadoria, despesas e lucro por mês, com a parte de cada grupo nas entradas. **Próximos meses** (`/fluxo`): contas lançadas, despesas estimadas e quanto precisa vender por dia.
- **Vendas mês a mês** (`/vendas/meses`), comparando os mesmos meses do ano anterior.
- **Fornecedores:** parcelas em aberto por mês e parte de cada um nas compras.
- **Conferência** (`/conferencia`): total de planilha lançado como conta, duplicados e saídas sem conta. Só muda algo com confirmação.

### Alterado (visão geral)
- O cartão "Vence em 7 dias" virou **"A vencer em (mês)"**: total das contas a vencer no mês escolhido, com o do mês seguinte quando não há nada.

### Adicionado (usuários)
- **Criar login** em Configurações › Usuários gera uma senha provisória na hora, com troca obrigatória no primeiro acesso. Substitui o convite por e-mail, cujo link não abria a sessão.

### Adicionado (controles à parte)
- **Controles de vendas à parte** no menu: caderno de vendas de alguém da equipe, com dia a dia e mês a mês. Não entra em vendas, balanço nem resultado, e tem permissão própria (`controles`). Banco: `20261230003600_sales_notebooks.sql`.

### Adicionado (fornecedores)
- **Um ícone por fornecedor no menu**, abaixo de Fornecedores (a lista pode ser recolhida), na ordem escolhida em Editar, campo "Posição no menu".
- **Página do fornecedor completa**: o que venceu, o que vai vencer, o que já foi pago, resumo mês a mês, todos os lançamentos e envio de notas fiscais, boletos e comprovantes, ligados ou não a um lançamento.

### Corrigido
- Total do mês lançado num único dia não vira mais "1 dia trabalhado" nem média por dia.

### Alterado
- **Novo ícone** do aplicativo, da aba do navegador e dos avisos: o B dourado da marca com o nome Bambolê, sobre amarelo-manteiga.
- **Novo visual** (direção definida pelo proprietário): Montserrat, paleta da marca, logo oficial, menu em Operação e Gestão, topo com contexto, cartões e tabelas padronizados. Vale para todas as telas.
- **Visão geral** (`/`): entradas, saídas, resultado e contas a vencer, evolução das vendas, meta do mês, o que pagar e o que precisa de atenção. Tarefas voltou ao menu; Balanço e Próximos meses ficam dentro de Resultado.
- Balanço usa o total de vendas do mês (categoria Vendas) quando não há dia a dia. Nunca soma os dois: vale o maior.

### Banco
- `20261230003300_store_erp.sql` (funções) e `20261230003400_bill_alerts.sql` (`push_subscriptions`, `push_keys`, `bill_alerts`).

### Atenção
- Os avisos exigem `CRON_SECRET` e `INTEGRATIONS_ENCRYPTION_KEY` na Vercel. Sem `CRON_SECRET` nenhuma rotina diária roda.

## [0.24.0] — 30/12/2026 — Gestor financeiro da loja

### Alterado
- **Menu:** Início, Vendas do dia, Contas da loja, Fornecedores, Balanço, Influencers + Configurações. Hoje (agora em `/hoje`), WhatsApp/Kommo, Conteúdo, Tráfego e Estoque crítico foram para **Configurações › Arquivo**, sem apagar nada.
- Cadastro rápido (+): só Conta ou boleto e Vendas do dia. Seletor de período só aparece nas telas antigas que o usam.
- Lançamentos: conta escolhida por grupo, campos raros em "Mais opções", linha digitável preenche valor e vencimento, arquivo do boleto já no cadastro (parcela única). Em "Todos", o que falta pagar vem primeiro.

### Adicionado
- **Início** (`/`): entradas líquidas, saídas pagas e lucro do mês, contas vencidas, próximos 7 e 30 dias com pagamento, cópia da linha digitável e boleto; aviso de dias sem vendas lançadas.
- **Vendas do dia** (`/vendas`), **Contas da loja** (`/contas`, por mês, ano e lançamentos), **Fornecedores** (`/fornecedores`) e **Balanço** (`/balanco`).
- Regras: pago conta no mês do pagamento; a pagar, no mês do vencimento. Lucro = (maquininhas líquido + dinheiro) − saídas pagas. Mês sem vendas não vira prejuízo.
- Funções para IAs: `save_daily_sales`, `get_store_balance`, `contas_a_vencer` (guia em `docs/API_IA.md`).

### Banco
- `20261230003200_store_finance.sql`: só acrescenta (`financial_groups`, `daily_sales`, colunas `group_id` e `position` em `financial_categories` e as funções acima).

### Atenção
- O DRE e as telas antigas do Financeiro não usam as Vendas do dia.

## [0.23.0] — 20/12/2026 — Cockpit diário

A Gestão 360° virou apoio de marketing, CRM/WhatsApp e tarefas. O operacional (produto, variação, estoque, pedido e financeiro) mora no ERP Tray; o atendimento no Kommo; a grade de posts na mLabs. A Gestão mostra o resumo e o que precisa de ação.

### Alterado
- **Menu principal com 5 telas + Configurações:** Hoje, WhatsApp/Kommo, Conteúdo, Tráfego e Estoque crítico. Os demais módulos (Central antiga, Financeiro, Comercial, Estoque, Compras, E-commerce, WhatsApp, Marketing Studio, Influencers, Clientes e CRM, Agenda, Equipe, Biblioteca, Sócios, Inteligência, Relatórios) saíram do menu, **sem apagar nada**: abrem em **Configurações › Arquivo**, pelo endereço e pela busca (Ctrl+K).
- Abas ocultas (continuam no Arquivo): Concorrência e Identidade visual (Marketing), Segmentos e RFM (Clientes), Anotações (Agenda), Templates e Respostas/etiquetas (WhatsApp). A antiga Central de Comando segue em `/central`.

### Adicionado
- **Hoje** (`/`): vendas do dia com valor lançado (ERP/Tray ou, sem ele, vendas ganhas no Kommo, sem somar as duas), leads aguardando resposta, follow-ups, tarefas de hoje com conclusão em um toque, próximo post e próximo compromisso. Pensada para o celular.
- **WhatsApp/Kommo** (`/atendimento`): aguardando resposta (com tempo de espera e etapa), follow-ups atrasados/de hoje/próximos e conversões dos últimos 30 dias com preço, ticket médio e origem (anúncio). Não recria caixa de entrada.
- **Conteúdo** (`/conteudo`): grade da semana (navegável), o que falta gravar nos próximos 14 dias e o que performou no Instagram nos últimos 30 dias.
- **Tráfego** (`/trafego`): por campanha, gasto, conversas, custo por conversa e venda atribuída (pixel da Meta + vendas do Kommo com etiqueta de anúncio). ROAS só aparece quando há venda atribuída.
- **Estoque crítico** (`/estoque-critico`): só exceções: o que está acabando (abaixo do mínimo ou com menos de 15 dias de venda) e grades inteiras encalhadas (≥ 80% das variações com estoque, nenhuma venda em 90 dias, mais velhas que o limite de estoque parado).
- **Integração Kommo** (somente leitura): funis e etapas, leads (nome, preço, etapa, responsável, etiquetas, datas) e tarefas abertas, a cada 5 min ao abrir as telas e no cron. Configurável: etapas que contam como "aguardando" e etiquetas que indicam anúncio.
- **Meta Ads:** passa a guardar as conversas iniciadas por campanha (`ad_results.conversations`).
- Cada número mostra a fonte e quando foi atualizado. Sem fonte conectada ou sem registro aparece "Fonte não conectada" / "Sem dado", nunca 0.

### Banco
- `20261220003100_cockpit_kommo.sql`: só acrescenta (tabelas `kommo_stages`, `kommo_leads`, `kommo_tasks` com RLS por organização; coluna `ad_results.conversations`; `kommo` na lista de provedores). Nenhuma tabela, coluna ou dado é apagado ou renomeado.

### Sem mudança
- API para IAs (`/api/v1`, `/api/mcp`), chaves existentes, permissões e isolamento por organização/unidade.

### Testes
- `tests/unit/cockpit.test.ts` e `tests/db/cockpit-kommo.test.ts`. Suíte: 437 testes em 39 arquivos.

## [0.22.0] — 19/12/2026 — IAs conectadas por API

### Adicionado
- **Configurações › IAs e API:** chaves para conectar IAs (Claude, ChatGPT, Muse) e automações (n8n) direto aos dados, sem passar pelas telas. Cada chave tem nome, validade opcional e permissões por módulo (ver, criar, editar, excluir, exportar), com atalhos "só leitura" e "ler e escrever". A chave aparece uma única vez, junto com o passo a passo de conexão de cada IA. Mostra último uso, número de chamadas e as últimas chamadas; dá para mudar as permissões ou revogar a qualquer momento.
- **Conector MCP** em `/api/mcp` (chave no cabeçalho) e `/api/mcp/{chave}` (para conectores que só pedem a URL, como claude.ai e ChatGPT). Ferramentas: contexto, listar_tabelas, descrever_tabela, consultar, inserir, atualizar, excluir, listar_funcoes e executar_funcao.
- **API REST** em `/api/v1` (contexto, esquema, tabelas e funções, com a sintaxe de filtros do PostgREST) e especificação OpenAPI pública em `/api/v1/openapi.json` (GPTs personalizados, n8n).
- Guia em `docs/API_IA.md`.

### Segurança
- Cada chave é um usuário de integração próprio (`memberships.is_api`), com exceções de permissão iguais às da chave. Toda chamada passa pelo RLS e pelas funções do banco como uma pessoa com essas permissões; nada roda com a chave de serviço. A auditoria registra o que cada IA alterou.
- A chave nunca é guardada (só o hash SHA-256). A credencial do usuário de integração fica cifrada (AES-256-GCM, `INTEGRATIONS_ENCRYPTION_KEY`).
- Quem cria a chave não concede mais do que tem. IAs nunca recebem Usuários e permissões nem a Central de integrações, para não criar outras chaves nem ampliar o próprio acesso. O Espaço dos Sócios segue a regra própria dos sócios e não fica ao alcance das IAs.
- Vínculos e permissões de IA só mudam pela tela de chaves. Atualizar e excluir pela API exigem filtro.
- Usuários de integração não aparecem nas listas de pessoas (usuários, responsáveis, equipe, avisos do cron).

### Testes
- `tests/db/api-keys.test.ts` e `tests/unit/api-keys.test.ts`. Suíte: 425 testes em 37 arquivos.

## [0.21.0] — 05/12/2026 — Área própria das influencers

### Alterado
- **Influencers** virou um item próprio no menu lateral, fora do Marketing Studio, com duas abas: **Controle e permutas** (pacotes, divulgações, retiradas, saldo e importação) e **Cadastro e parcerias** (ficha completa, contratos e resultados). Os endereços antigos do Marketing Studio redirecionam para a nova área.
- Permissões: continuam as do Marketing (quem vê o Marketing vê as influencers).

### Adicionado
- **Central de Comando › Influencers:** quadro com o pacote do mês de cada influencer, permuta, retirado, divulgações no mês, última divulgação e saldo (verde = crédito dela, vermelho = devendo à loja), com total de quem está devendo e quem está sem pacote.

## [0.20.0] — 05/12/2026 — Importação do histórico de permutas

### Adicionado
- **Permutas das influencers › Importar dados antigos:** planilha (XLSX/CSV) com uma linha por pacote, divulgação, retirada ou crédito (colunas influencer, tipo, data, fim, valor, descricao, formato, link), com modelo para baixar, prévia validada e confirmação.
- Pacotes são gravados primeiro; divulgações, retiradas e créditos são ligados ao pacote da influencer que cobre a data. Influencer que não existe é cadastrada pelo nome. Linhas de divulgação sem pacote na data voltam listadas como erro.
- Reimportar a mesma planilha não duplica (chave por linha).

### Testes
- `tests/db/influencer-barter-import.test.ts`. Suíte: 415 testes em 35 arquivos.

## [0.19.0] — 05/12/2026 — Permutas das influencers

### Adicionado
- **Marketing › Permutas das influencers:** quadro com todas as influencers (pacote atual, permuta do mês, retirado no mês, última divulgação e saldo geral) e a ficha de cada uma.
- **Pacote mensal** com início, fim e valor da permuta (sugere o mês seguinte com o mesmo valor).
- **Divulgações** com a data e o que ela divulgou (formato e link opcionais), ligadas ao pacote do mês.
- **Retiradas de produtos** que descontam da permuta e **créditos extras**; **saldo** por pacote e geral: verde = crédito da influencer, vermelho = devendo à loja.
- Influencers cadastradas: Jéssica Tomé, Lilian Crispolini, Suelen Del Vecchio e Lari/Bárbara; botão "Nova influencer" para incluir outras.

### Testes
- `tests/db/influencer-barter.test.ts` e `tests/unit/barter.test.ts`. Suíte: 412 testes em 34 arquivos.

## [0.18.0] — 04/12/2026 — Importação do histórico financeiro

### Adicionado
- **Financeiro › Importar histórico** (também em destaque na Visão financeira enquanto houver pouco lançamento): importa por planilha (CSV/XLSX) tudo o que a loja já pagou (saídas) e recebeu (entradas) desde a abertura.
- Novas colunas na importação de contas a pagar/receber: `pago_em`/`recebido_em` (a linha entra **já liquidada**, sem virar atraso), `conta` (associada pelo nome) e `forma_pagamento`. O vencimento passa a ser opcional quando há data de pagamento.
- Escolha da conta para os valores sem coluna "conta"; prévia mostra categoria e data de liquidação de cada linha; modelos de planilha atualizados com exemplos de histórico.
- A página mostra o que já foi importado (quantidade, totais e período) e as orientações: saldo inicial das contas, nomes exatos das categorias e não importar vendas que já estão no Comercial.

### Alterado
- A confirmação grava o lote inteiro numa única chamada ao banco (`import_financial_titles`), em vez de uma chamada por linha: rápido para 2.000 linhas e sem estourar o tempo do servidor. Linhas já importadas continuam sendo ignoradas.

### Testes
- `tests/db/finance-history.test.ts` (5 casos) e novos casos em `tests/unit/finance.test.ts`. Suíte: 407 testes em 32 arquivos.

## [0.17.0] — 04/12/2026 — App instalável (PWA)

### Adicionado
- A Bambolê 360 pode ser instalada como app no celular (iPhone e Android) e no computador: ícone na tela inicial, abre em tela cheia direto no painel, atalhos para Vendas, Agenda e Financeiro (segurar o ícone no Android).
- "Instalar app" no menu do perfil: usa o convite do navegador no Chrome/Edge/Android e mostra o passo a passo do Safari no iPhone/iPad. Some quando o app já está instalado.
- Tela "Sem conexão com a internet" no lugar da página de erro do navegador, que recarrega sozinha quando a internet volta.
- Ícones da marca para tela inicial (incluindo versão "maskable" para Android e ícone do iPhone).

### Privacidade
- O service worker não guarda páginas nem dados da empresa no aparelho: só a tela sem conexão, os ícones e os arquivos estáticos versionados. Celular perdido não expõe dados além do que a sessão já permite (sair da conta encerra o acesso).

### Verificação
- Chromium: manifesto sem erros, zero impedimentos de instalação (`Page.getInstallabilityErrors`), service worker ativo e tela sem conexão exibida ao navegar offline.

## [0.16.0] — 03/12/2026 — Cashback de ponta a ponta (loja física)

### Adicionado
- **Uso do cashback no registro da venda:** ao escolher o cliente, o caixa mostra o saldo, o vencimento mais próximo e o máximo permitido naquela compra. O valor usado entra como desconto da venda; o financeiro recebe só o líquido e a DRE mostra o cashback em "Descontos".
- **Limite por compra** (`Uso máximo por compra (%)` do programa) validado na tela e no banco.
- **A parte paga com cashback não gera cashback novo.**
- **Cancelamento** estorna o cashback ganho e devolve ao cliente o que ele usou (novo prazo de validade). **Devolução parcial** faz o mesmo de forma proporcional ao valor devolvido.
- **Passivo de cashback** em Clientes › Fidelidade: total que a loja deve, clientes com saldo, quanto vence em 7 dias, concedido e usado no mês, e lista por cliente ordenada pelo vencimento com botão "Avisar no WhatsApp" (abre a conversa com a mensagem pronta; nada é enviado automaticamente).
- A venda mostra "Pago com cashback" e "Cashback gerado para o cliente".

### Corrigido
- **Saldo de cashback** agora é calculado por lotes com vencimento. Antes, usos de créditos que já venceram eram descontados dos créditos novos, e o cliente podia perder saldo válido.
- **Uso avulso de cashback** (registrado na ficha do cliente, fora de uma venda) foi removido: o desconto não aparecia na venda nem no financeiro.

### Testes
- `tests/db/cashback.test.ts` (9 casos). Suíte: 400 testes em 31 arquivos.

## [0.15.0] — 02/12/2026 — Auditoria independente e endurecimento

Relatório completo com severidades e evidências: `docs/AUDITORIA.md`. Checklist de implantação: `docs/CHECKLIST_PRODUCAO.md`.

### Segurança
- **(Alto) Funções sem login:** nenhuma função do schema `public` é mais executável pelo papel `anon` (eram 175 em produção). Funções de semeadura de permissões deixam de ser executáveis por usuários logados. Funções novas não nascem abertas.
- **(Alto) Avaliações entre empresas:** a política de atualização de avaliações tinha `WITH CHECK (true)`; agora exige as mesmas condições da leitura, o avaliador precisa ser membro e o colaborador avaliado é imutável.
- **(Médio) Cadastro fechado por padrão:** `ALLOW_PUBLIC_SIGNUP` controla a tela de cadastro; no banco, `platform_settings.allow_org_creation` impede criar uma segunda empresa pela API.
- **(Médio) Tokens da Tray cifrados** (AES-256-GCM) quando `INTEGRATIONS_ENCRYPTION_KEY` existe; tokens antigos continuam legíveis.
- **(Médio) Consumo da IA só registrado pelo servidor:** membros não conseguem mais inserir `ai_usage` e esgotar o orçamento.
- **(Baixo)** HSTS e CSP mínima; trilha de auditoria na conciliação de cartões.

### Financeiro
- **(Alto) Conta financeira nas vendas à vista:** dinheiro entra no caixa, PIX/transferência na conta bancária; estornos e reembolsos saem pela mesma conta da venda. Antes, o saldo por conta não refletia essas entradas e divergia do fluxo de caixa.
- Teste de ponta a ponta da cadeia venda → parcelas com taxa → pagamento parcial e juros → DRE competência × caixa → saldos → cancelamento com estorno e devolução de estoque.

### Interface
- Tabelas largas rolam dentro do card no celular (antes estouravam a largura em ~18 telas).

### Testes
- `tests/db/hardening.test.ts` (11 casos) e tokens selados em `tests/unit/integrations.test.ts`. Suíte: 391 testes em 30 arquivos, lint, typecheck e build sem erros.

## [0.14.0] — 02/12/2026 — Central de integrações

### Adicionado — Central de integrações (`/configuracoes/integracoes`)
- **13 integrações** com página própria mostrando finalidade, status, dados sincronizados, última sincronização, configurações, credenciais necessárias (variáveis do servidor e credenciais da empresa), erros, histórico de execução, limitações, documentação oficial e sincronização manual: ERP, E-commerce (Tray), WhatsApp Business, Instagram, Meta Ads, Google Drive, Google Calendar, Canva, Bancos, Operadoras de cartão, Claude API, Geração de imagens (OpenAI) e n8n.
- **Nenhuma integração simulada:** o banco impede marcar "conectada" pela interface; só o servidor grava esse estado depois de uma resposta válida da plataforma. Integrações por arquivo aparecem como "Por arquivo"; variáveis ausentes, como "faltam variáveis no servidor".
- **Autenticação segura:** credenciais da empresa cifradas com AES-256-GCM (`INTEGRATIONS_ENCRYPTION_KEY`) numa tabela sem acesso de usuários; o usuário vê só a dica `…1234`. OAuth (Google e Canva com PKCE) com estado cifrado em cookie de 10 minutos, conferência de pessoa e empresa e revogação no Google ao desconectar.
- **Conectores reais conforme a documentação oficial:** Meta Ads (Insights por campanha e dia, compras e receita atribuídas), Instagram (publicações, métricas por tipo de mídia, alcance diário e renovação do token), Google Calendar (syncToken incremental, sincronização completa em 410, importação privada e envio opcional), Google Drive (exportação de vendas, produtos e lançamentos para pasta própria com escopo `drive.file`), Canva Connect (designs), OpenAI Images (geração para download), Claude e WhatsApp (teste de conexão).
- **Webhooks:** entrada assinada para ERP e n8n (HMAC-SHA256 de `timestamp.corpo`, janela de 5 minutos, idempotência) com eventos `vendas.importar`, `produtos.importar`, `clientes.importar` e `tarefa.criar`, executados com as permissões de quem gerou a chave. Saída para o n8n (alerta aberto, relatório pronto, sincronização concluída ou com falha) com Header Auth e assinatura.
- **Importação assistida:** extrato OFX (SGML e XML, chave pelo FITID, prévia e duplicados riscados) e relatórios de operadoras de cartão em CSV/XLSX (reconhecimento automático de colunas, mapeamento manual, prévia).
- **Conciliação de cartões:** liquidações importadas casam com recebíveis por data (±2 dias), operadora e valor (líquido, bruto ou bruto − taxa); situação conciliado, divergente ou sem correspondência; baixa dos conciliados só com confirmação, com diferença a menor registrada como divergência.
- **Sincronização incremental e anti-duplicidade:** mapa de registros externos (`integration_record_map`), chaves únicas por origem, upsert por campanha e dia, sem eco entre importado e exportado.
- **Logs e recuperação:** histórico de execuções e eventos; até 3 repetições imediatas para 429, 5xx e rede respeitando `Retry-After`; reagendamento automático em 15 min, 1 h, 6 h e 24 h; credencial recusada não é repetida.
- **Gatilho de sincronização** `/api/integracoes/tick` (Bearer `CRON_SECRET`) para o n8n agendar com mais frequência; o cron diário roda as sincronizações automáticas devidas e envia eventos ao n8n.
- **Análise técnica da arquitetura** em `docs/ARQUITETURA.md` e guia de ativação em `docs/INTEGRACOES.md`.

### Alterado
- Agenda e Biblioteca apontam para a central nas integrações com Google.

### Banco
- Migração `20261202002400_integrations.sql`.

### Testes
- `tests/db/integrations.test.ts` (5) e `tests/unit/integrations.test.ts` (14). Suíte: 379 testes em 29 arquivos.

## [0.13.0] — 02/12/2026 — Inteligência Bambolê

### Adicionado — Inteligência Bambolê (`/inteligencia`)
- **11 especialistas virtuais** com instruções próprias: CEO Estratégico, Diretor Financeiro, Diretor Comercial, Diretor de Marketing, Especialista em Varejo Infantil, Especialista em Estoque e Compras, Especialista em CRM, Gestor de Tráfego Pago, Analista de Dados, Gestor de Produtividade e Consultor de Expansão. Cada um tem pacotes de dados e categorias de memória definidos.
- **Assistente global** no cabeçalho de todas as páginas: perguntas livres são roteadas por regras ao especialista certo (as 12 perguntas de exemplo têm teste); também é possível conversar direto com um especialista. Conversas salvas, privadas de cada pessoa.
- **Dados com as permissões de quem pergunta:** cada pacote (Central, Comercial, Metas, Financeiro, Fluxo de caixa, Compras, Estoque, CRM, Marketing, Agenda, Equipe, E-commerce, WhatsApp, Sócios, Alertas) é lido com a sessão da pessoa; o banco recusa o que ela não pode ver. Antes do envio, contatos, documentos, ids e segredos são removidos, nomes de clientes são abreviados e listas são encurtadas.
- **Regras da IA:** nunca inventar dados; etiquetas [Fato], [Estimativa], [Hipótese] e [Recomendação]; fonte e data de cada dado; nenhuma ação executada; postura de consultor que questiona premissas; conteúdo dos dados tratado como dado, nunca como instrução.
- **Conselho estratégico:** escolha de problema (11 tipos) e de 2 a 6 especialistas; resposta em diagnóstico, dados utilizados, problemas, riscos, oportunidades, recomendações, prioridades, plano de ação e indicadores, mais divergências e lacunas de dados.
- **Relatórios executivos diário e semanal:** números calculados por regras no banco (situação financeira, contas a vencer, recebimentos previstos, desempenho comercial, meta do dia, oportunidades, campanhas, pendências, riscos; e resumo, vendas, financeiro, marketing, estoque, clientes e equipe da semana) e análise opcional da IA. Rotina automática às 07h quando configurada, botão "gerar agora" e aviso aos destinatários.
- **Alertas proativos por regras sobre dados reais:** insuficiência de caixa, fornecedores vencidos, compras acima do orçamento, queda de faturamento, meta em risco, margem reduzida, estoque parado, estoque insuficiente, clientes inativos, campanhas próximas, tarefas atrasadas e recebimentos divergentes. Abrem, atualizam e se resolvem sozinhos; cada pessoa vê só os dos módulos do seu perfil.
- **Recomendação → tarefa só com confirmação:** do assistente, do conselho, dos relatórios e dos alertas, com revisão de título, prazo, responsável e área e marcação explícita de confirmação.
- **Memória empresarial:** história, identidade visual, posicionamento, marcas, procedimentos, preferências comerciais, estratégias, campanhas aprovadas, decisões, metas e regras de negócio; editar, marcar como desatualizado, validade, itens restritos e exclusão.
- **Custos, limites e registro:** orçamento mensal em US$, limite diário de consultas por pessoa, modelo e preços configuráveis, registro de cada chamada (quem, recurso, trecho da pergunta, tokens, custo, situação). As chamadas de IA já existentes (marketing, CRM, WhatsApp, agenda e e-commerce) passaram pelo mesmo controle.

### Alterado
- A rota antiga `/api/ai` foi substituída por `/api/ia/chat` e `/api/ia/council`.
- O cron diário passou a atualizar alertas e gerar os relatórios configurados (`maxDuration` 300 s).

### Banco
- Migração `20261202002300_intelligence.sql`.

### Testes
- `tests/db/intelligence.test.ts` (12) e `tests/unit/intelligence.test.ts` (21). Suíte: 360 testes em 27 arquivos.

## [0.12.0] — 01/12/2026 — Espaço dos Sócios

### Adicionado — Espaço dos Sócios (`/socios`)
- **Acesso exclusivo:** só proprietários ativos que estejam na lista de sócios autorizados (`partner_access`). A matriz de permissões não abre o módulo: um administrador com permissão total, ou um proprietário não autorizado, não vê nada. Um sócio autoriza outro proprietário; o último sócio não pode ser removido; quem deixa de ser proprietário perde o acesso na hora. Proprietários existentes entraram autorizados.
- **Proteção em três camadas:** layout e ações do servidor checam `is_partner`; todas as tabelas do módulo têm RLS por `is_partner(org_id)`; as funções do painel validam o mesmo antes de calcular. Auditoria própria (`partner_audit`), legível só pelos sócios.
- **Painel dos Sócios:** faturamento consolidado (loja − devoluções + pedidos online pagos/enviados), resultado operacional antes da remuneração dos sócios, resultado após pró-labore, resultado líquido, patrimônio líquido cadastrado, endividamento, investimentos, capital de giro, aportes, retiradas, pró-labore, distribuições, saldo por sócio, série de 12 meses e seletor de período.
- **Movimentações dos sócios separadas das despesas:** cadastro de sócios e participações (soma máxima 100%); registro de aporte, retirada, pró-labore, distribuição, empréstimo do sócio e devolução; opção de lançar o título no Financeiro em categorias próprias de sócios (já pago, com conta). Títulos lançados direto no Financeiro em categorias de sócios aparecem no painel como "sem sócio".
- **Patrimônio e dívidas:** bens cadastrados por categoria (valor de aquisição e atual, alerta de avaliação com mais de 1 ano), posição de caixa, recebíveis, estoque a custo e obrigações; dívidas ativas do Financeiro com saldo em aberto, parcelas restantes e próximo vencimento.
- **Planejamento estratégico:** objetivos por perspectiva (financeira, clientes, processos, pessoas), metas anuais, trimestrais e mensais com realizado automático (faturamento, resultado, margem, ticket, pedidos online) ou manual, indicadores-chave automáticos ou lançados mês a mês, planos de ação 5W2H, análise SWOT com impacto e várias análises, projetos de crescimento e de expansão vinculados a etapas e simulações.
- **Plano de crescimento:** jornada configurável, criada com as etapas de R$ 50 mil, 75 mil, 100 mil, 150 mil, 200 mil e 300 mil mensais. Cada etapa tem metas de faturamento, rentabilidade, estoque, capital de giro, capacidade de atendimento, equipe e marketing, comparadas ao retrato atual; progresso, gargalo e meses até a próxima etapa no ritmo dos últimos 6 meses.
- **Diário de decisões:** decisão, data, contexto, justificativa, dados utilizados, investimento, riscos, resultado esperado, prazo de avaliação e resultado efetivo; avaliação (acertou, parcial, não deu certo) com aviso no painel quando o prazo vence; filtros e etiquetas.
- **Expansão:** 7 simuladores (ampliação da loja, contratação, nova unidade, aumento de estoque, marketing, e-commerce e necessidade de financiamento) com cenários pessimista, base e otimista e premissas editáveis, resultado recalculado na hora: investimento, parcela Price, resultado mensal maduro, ponto de equilíbrio, payback, maior necessidade de caixa, ROI, caixa acumulado em gráfico e alertas. O de financiamento calcula o comprometimento da geração de caixa e o valor máximo que cabe no limite.

### Banco
- Migração `20261201002200_partners.sql`.

### Testes
- `tests/db/partners.test.ts` (12) e `tests/unit/partners.test.ts` (9). Suíte: 327 testes em 25 arquivos.

## [0.11.0] — 01/12/2026 — E-commerce (Tray) e Biblioteca Bambolê

### Adicionado — E-commerce (`/ecommerce`)
- **Plataforma identificada:** o voudebambole.com.br roda na **Tray** (Commerce Suite). A integração segue a API oficial: OAuth do aplicativo (`POST {api}/auth`, renovação por `refresh_token`), `access_token` em todas as chamadas, limite de 180 requisições/min e listagens paginadas de 50 em 50.
- **13 ambientes:** Painel, Produtos, Fotografias, Descrições, SEO, Categorias, Pedidos, Pagamentos, Envios, Cupons, Carrinhos abandonados, Relatórios e Integrações.
- **Anúncios:**
  - Agrupam as variações de um modelo do estoque (cor e tamanho), criados um a um ou em lote pelo campo Modelo.
  - Cada anúncio tem nome, descrição curta e completa, características, título SEO, meta description, URL amigável, palavras-chave, categoria, produtos relacionados, status e prévia de como aparece no Google.
- **Assistente de conteúdo com IA:**
  - Sugere nome, descrição, título SEO, meta description, características e produtos relacionados usando **apenas os dados cadastrados** (nome, marca, categoria, cores, tamanhos, coleção e descrição registrada).
  - Uma checagem no servidor remove frases que citem tecido, composição, medidas, peso ou percentuais sem fonte; descarta características sem correspondência no cadastro e relacionados fora do catálogo; corta título e meta nos tamanhos ideais.
  - Os avisos de remoção aparecem na tela. Nada é gravado sem a escolha explícita dos campos.
  - Sem chave da Anthropic, a sugestão é montada por regras a partir dos mesmos fatos.
- **Ferramenta de fotos 1000×1000:**
  - Converte no navegador, com enquadramento "inteira com margem" ou "preencher com foco", fundo branco, JPEG a 88% e nome padronizado (`modelo-cor-01.jpg`), e avisa sobre baixa resolução.
  - Permite baixar a versão convertida.
  - O servidor confere as dimensões de cada arquivo antes de aceitar.
  - A galeria tem capa, ordem e texto alternativo.
- **Pedidos:**
  - Sincronização pela visão completa da Tray e pelas notificações (webhook), com grupos de status configuráveis.
  - Baixa de estoque pelo núcleo `apply_stock` quando o pedido fica pago e estorno se for cancelado depois, sem duplicar.
  - Vínculo dos itens com o estoque pela variação, pelo produto ou pelo SKU, e alerta para itens sem vínculo.
  - Página do pedido com lucro bruto estimado.
- **Pagamentos:** totais por forma de pagamento, taxas estimadas (percentual configurável por forma) e lista de pedidos aguardando pagamento.
- **Envios:** fila de pedidos pagos sem rastreio, custo real do frete (base da rentabilidade), comparação entre frete cobrado e custo real, e envio do rastreio à Tray.
- **Cupons:** cadastro, publicação e atualização na Tray, importação dos cupons existentes, e usos e receita por cupom a partir dos pedidos pagos.
- **Carrinhos:** sessões sincronizadas, conversão marcada quando chega um pedido da mesma sessão, taxa de abandono e registro de contato.
- **Indicadores:** faturamento online, ticket médio, pedidos, conversão (com as sessões registradas a partir do Google Analytics), abandono de carrinho, custo de envio, rentabilidade (receita − custo dos produtos − frete real − taxas, marcada como parcial quando falta custo) e produtos mais vendidos. Os relatórios comparam com o período anterior.
- **Sincronização de estoque:** a loja publica na Tray o saldo da unidade configurada menos uma reserva de segurança, apenas para as variações que mudaram. É manual por padrão, com opção de envio diário automático.
- **Integrações:** passo a passo de ativação, conexão OAuth com proteção por estado (cookie e hash no banco), tokens só no servidor, renovação automática, importação de catálogo, categorias, cupons e carrinhos, histórico de sincronizações e de notificações. O cron diário sincroniza os pedidos de cada loja conectada.
- Botão para criar as categorias do menu atual do site (Bebê, Menina, Menino, Futebol, Saída Maternidade, Acessórios, Brinquedos, Unissex).

### Adicionado — Biblioteca Bambolê (`/biblioteca`)
- **Estrutura e organização:**
  - Pastas em árvore, com uma estrutura sugerida em que Contratos e Notas fiscais nascem restritos a administradores e financeiro.
  - 17 categorias (logos, identidade visual, fotos da loja e de produtos, artes, vídeos, roteiros, copys, catálogos, contratos, documentos, notas fiscais, embalagens, etiquetas, manuais, treinamentos e outros).
  - Organização por departamento, pasta, categoria, marca, campanha, data, etiquetas e responsável.
- **Pesquisa e acesso:**
  - Pesquisa sem acento por título, descrição, etiquetas e nome do arquivo.
  - Pré-visualização de imagem, PDF, vídeo, áudio e texto.
  - Download por link temporário de 60 segundos.
  - Envio de vários arquivos de uma vez, até 100 MB cada; executáveis, scripts e páginas HTML são bloqueados.
- **Versões:** numeradas, com nota do que mudou; é possível restaurar qualquer versão como atual.
- **Permissões efetivas:** pasta restrita por perfil ou por pessoa, herdada pelas subpastas, e arquivo privado (responsável e pessoas escolhidas). A regra vale **no armazenamento**: a política do bucket privado `library` pergunta ao banco, a cada leitura, se a pessoa pode ver aquela versão.
- **Histórico de alterações** gravado por gatilhos: envio, edição (com os campos alterados), nova versão, restauração, movimentação, arquivamento, exclusão, mudança de permissão, download e visualização.
- **Google Drive:** colunas de vínculo já criadas e passos de ativação documentados (OAuth com escopo `drive.file`). Nenhum botão aparece enquanto a integração não estiver configurada.

### Segurança
- Novas permissões: `ecommerce.integracoes` e `biblioteca.gestao`.
- Tokens da Tray em tabela sem políticas de acesso (só o service role a lê).
- As funções de importação de pedido e de estoque a publicar só podem ser executadas pelo service role.
- O webhook é protegido por token comparado em tempo constante e identifica a loja pelo `seller_id`.
- Minimização (LGPD): dos pedidos online ficam nome, e-mail, cidade e UF. CPF, telefone e endereço completo continuam só na Tray.
- Fotos de produto em bucket privado; a Tray recebe links temporários na publicação.

## [0.10.0] — 01/12/2026 — Gestão de Pessoas e Produtividade da Equipe

### Adicionado
- **Módulo Equipe** (`/equipe`), com 15 seções: visão geral, colaboradores, cargos e permissões, escalas, jornada, folgas e férias, desempenho comercial, comissões, metas, Universidade Bambolê, avaliações, documentos, comunicados, checklists e tarefas (que levam às tarefas da equipe na Agenda).
- **Ficha do colaborador:**
  - Dados profissionais, cargo e responsabilidades, gestor direto e vínculo com o usuário da plataforma e com o vendedor do Comercial.
  - Metas, histórico de desempenho (faturamento dos últimos 12 meses e avaliações), documentos autorizados, ausências e tarefas abertas.
  - Dados pessoais e remuneração em blocos separados e restritos.
  - Botão para criar as fichas a partir dos usuários já cadastrados.
- **Cargos** com responsabilidades e perfil de acesso sugerido. O painel de permissões aponta para a matriz de Configurações, que continua sendo o único lugar onde as permissões são definidas.
- **Escalas:** grade semanal com turnos, folgas e treinamentos; bloqueio de sobreposição; total de horas da semana comparado com a carga prevista; botão "copiar semana anterior"; ausências aprovadas aparecem na grade.
- **Controle administrativo de jornada:**
  - A pessoa registra a própria entrada, intervalo e saída, sempre com o horário do servidor e na sequência válida.
  - A gestão lança ajustes com motivo obrigatório e anula registros com motivo; nada é editado ou apagado.
  - A tela compara o previsto na escala com o registrado.
  - Um aviso fixo informa que a tela não substitui um sistema de registro de ponto que atenda à Portaria MTP 671/2021.
- **Folgas, férias, compensações e afastamentos:**
  - Fluxo de pedido e aprovação: o pedido avisa a gestão e a decisão avisa o colaborador.
  - Ausências aprovadas não podem se sobrepor, e o colaborador pode cancelar um pedido ainda pendente.
  - Resumo informativo das férias tiradas nos últimos 12 meses.
- **Metas individuais** além das metas de venda; o colaborador atualiza apenas o progresso da própria meta.
- **Desempenho comercial por vendedor:**
  - Faturamento, quantidade de vendas, ticket médio, peças por atendimento, conversão na loja (a partir dos atendimentos registrados por dia) e conversão no WhatsApp.
  - Meta e atingimento, metas mensais batidas, comissão estimada e evolução mensal em 12 meses, todos na mesma escala.
- **Comissões:**
  - Base = vendas concluídas menos devoluções do mês; bônus percentual quando a meta mensal do vendedor é batida.
  - O fechamento mensal congela os valores e pode gerar a conta a pagar em Financeiro › Comissões de vendas.
  - Só dá para desfazer um fechamento enquanto ele não estiver pago.
- **Universidade Bambolê:**
  - Trilhas organizadas pelos 11 temas pedidos, com aulas em texto, vídeo (YouTube ou Vimeo incorporados), documentos anexos e encontros presenciais ou ao vivo.
  - Progresso por aula, provas corrigidas no servidor (o gabarito nunca chega ao navegador), atribuição com prazo, trilhas obrigatórias por cargo e acompanhamento da equipe.
- **Avaliações de desempenho:** notas de 1 a 5 em 7 critérios, com média calculada no banco, pontos fortes, pontos a desenvolver e plano de ação. O rascunho só aparece para quem avalia; depois de compartilhada, o colaborador pode registrar ciência e comentário.
- **Documentos dos colaboradores** num bucket privado próprio (`hr-documents`), com a política de acesso conferida documento a documento, links de download temporários de 60 segundos e alerta de vencimento. Atestados, advertências, documentos de identificação e de desligamento são sempre confidenciais.
- **Comunicados internos** para toda a equipe, por cargo ou por unidade, com opção de fixar no topo e de exigir confirmação de leitura. Publicar avisa o público pelo sino de notificações, e a gestão vê quantas pessoas leram ou confirmaram.
- **Checklists operacionais configuráveis:**
  - 8 modelos sugeridos: abertura, fechamento, araras, limpeza, reposição, conferência de caixa, recebimento de mercadorias e atendimento digital.
  - Itens obrigatórios e opcionais; execuções agendadas ou sob demanda; responsável padrão que pode ser trocado.
  - Execução item a item com autor e horário, conclusão bloqueada enquanto faltar item obrigatório, motivo exigido para "não realizado", marcação de atraso e taxa de cumprimento dos últimos 14 dias.
- **Integração:** o cron diário gera os checklists do dia, e o Meu Dia mostra os checklists de cada pessoa e os pedidos de folga ou férias a decidir.

### Segurança e LGPD
- Novas permissões: `equipe.gestao`, `equipe.dados_pessoais`, `equipe.remuneracao`, `equipe.avaliacoes` e `equipe.universidade`.
- CPF e contatos pessoais ficam em `employee_private`, e salários em `employee_compensation`. Só a própria pessoa e quem tem a permissão específica leem essas tabelas. O CPF é exibido mascarado.
- A auditoria das tabelas confidenciais registra quem alterou e quais campos mudaram, nunca os valores.

### Corrigido
- O teste do Open to Buy dependia do relógio e passou a falhar quando novembro virou mês fechado. Agora a origem esperada do CMV é calculada pelo próprio teste. A função em si não mudou.

## [0.9.0] — 30/11/2026 — Central de Produtividade

### Adicionado
- **Agenda e Tarefas** (`/agenda`) virou uma central de produtividade com 11 ambientes: Meu Dia, caixa de entrada, agenda, minhas tarefas, tarefas da equipe, projetos, rotinas recorrentes, calendário empresarial, anotações, lembretes e integrações.
- **Tarefas completas:** título, descrição, departamento, projeto, responsável, criação, prazo (data e hora), prioridade, 7 status (caixa de entrada, a fazer, em andamento, aguardando, em revisão, concluída, cancelada), subtarefas, checklist, anexos, comentários, dependências e recorrência.
- **Visualizações** em lista, Kanban (arrastar entre status) e calendário (arrastar muda o prazo), com filtros por status, prioridade, departamento, projeto e responsável.
- **Regras no banco:**
  - Dependência aberta bloqueia iniciar, revisar ou concluir. Ao liberar, o responsável é avisado.
  - A tarefa-mãe só conclui com as subtarefas fechadas.
  - Não há ciclos de dependência.
  - Ao concluir uma tarefa recorrente, a próxima é criada uma única vez, com o checklist zerado.
- **Agenda integrada** (`get_agenda`): eventos (com recorrência), tarefas, vencimentos financeiros, início e fim de campanhas, entregas previstas de pedidos de compra, posts do calendário editorial, lembretes e datas comemorativas. Cada fonte respeita a permissão do usuário. Eventos privados só aparecem para o criador e os participantes.
- **Meu Dia:** compromissos de hoje, tarefas prioritárias, pendências (atrasadas, aguardando, caixa de entrada, WhatsApp sem resposta, contas vencidas), contas que vencem hoje, metas comerciais com valor diário necessário, campanhas em andamento, oportunidades do CRM e decisões pendentes (pedidos, peças, campanhas de WhatsApp, fidelidade, revisões).
- **Caixa de entrada inteligente:** captura rápida no cabeçalho. A IA (ou regras, sem chave) sugere tipo, título, departamento, prioridade, responsável, projeto e prazo. Nada é criado sem a confirmação do usuário.
- **Projetos** com 8 modelos (Campanha de Natal, Black Bambolê, Nova coleção, Organização financeira, Reforma, Expansão, E-commerce, Treinamento). Cada modelo cria as tarefas com prazos relativos e dependências.
- **Rotinas recorrentes** (diária, semanal por dia, mensal, anual, com data final), **anotações** pessoais ou compartilhadas com salvamento automático e **lembretes** pessoais.
- **Notificações reais no app:** atribuição, comentário, revisão, tarefa liberada, lembretes e resumo diário. Os lembretes vencidos são processados a cada navegação e por um cron diário na Vercel (`/api/cron/daily`, protegido por `CRON_SECRET`).
- **Google Calendar (leitura):** assinatura de um feed ICS pessoal, com token revogável (só o hash fica no banco).

### Segurança
- O feed ICS e o resumo diário rodam só com o service role. O cron exige o segredo, compara-o em tempo constante e responde 503 se o segredo não estiver configurado.

## [0.8.0] — 30/11/2026 — Central de WhatsApp

### Adicionado
- **Central de WhatsApp** (`/whatsapp`) com 9 ambientes: painel, caixa de entrada, atendimento, funil, recuperação, campanhas, Grupo VIP, templates, respostas e etiquetas, integração.
- **Atendimento:**
  - Caixa de entrada centralizada com filtros (meus, aguardando resposta, sem responsável, etapa, etiqueta) e pesquisa por nome, telefone, interesse ou texto da conversa.
  - Distribuição manual ou automática por menor carga entre vendedores disponíveis.
  - Vendedoras veem só os próprios atendimentos e os não atribuídos.
- **Funil:** novo contato, em atendimento, identificação, produtos apresentados, aguardando resposta, negociação, venda concluída, venda perdida (motivo obrigatório) e pós-venda. Histórico de etapas.
- **Dentro do atendimento:**
  - Timeline de mensagens com notas internas, respostas rápidas por atalho e templates aprovados com variáveis.
  - Sugestões de resposta por IA, só com produtos em estoque e condições vigentes.
  - Busca de produtos disponíveis.
  - Oportunidade com interesse, valor estimado, produtos apresentados e data de retomada.
  - Histórico de compras, pendências de pós-venda do CRM, vínculo com a venda e consentimento do cliente.
- **Modo manual** enquanto a API não está ativa: registrar o que o cliente escreveu, abrir a resposta no WhatsApp da vendedora (wa.me) e registrar como enviada.
- **Integração oficial preparada** (WhatsApp Business Platform, Cloud API):
  - Webhook com verificação do desafio e da assinatura HMAC (App Secret).
  - Deduplicação por `wamid`, status de entrega e lida, e registro de "SAIR" como recusa.
  - Envio pela API conferindo, no banco, a janela de 24h, o template aprovado e o consentimento para marketing.
  - Sincronização do status dos templates com a Meta.
  - Credenciais só em variáveis de ambiente do servidor.
- **Campanhas de reativação, pós-venda e recuperação:**
  - Público vindo dos segmentos do CRM; o banco mantém só quem tem consentimento atual e telefone válido.
  - Aprovação obrigatória; texto, template e público travados depois de aprovados.
  - Envio manual cliente a cliente, registrado no histórico do CRM.
- **Recuperação de oportunidades:** atendimentos parados em etapas abertas ou com retomada vencida.
- **Painel:**
  - Atendimentos por origem.
  - Tempo médio da primeira resposta e percentual dentro da meta.
  - Conversão.
  - Vendas originadas no WhatsApp (canal ou venda vinculada).
  - Pendentes, sem responsável e valor em negociação.
  - Funil, motivos de perda e desempenho por vendedor.
- **Grupo VIP:** materiais (artes, vídeos) nas mensagens do Marketing Studio e uma tela de mensagens aprovadas prontas para publicação manual, com cópia do texto e bloqueio de oferta vencida. Nada administra grupos pela API.
- **Guia de ativação:** `docs/WHATSAPP_ATIVACAO.md`.

### Segurança e LGPD
- O webhook é a única rota pública e só aceita corpo assinado. A ingestão roda com service role, que usuários não conseguem chamar.
- Usuários não registram mensagens como se fossem da API.
- Template aprovado exige o ID da Meta e não pode ser editado.
- A anonimização do cliente apaga o conteúdo das conversas, notas e telefone.

## [0.7.0] — 30/11/2026 — Estoque Inteligente

### Adicionado
- Departamento **Estoque Inteligente** (`/estoque`) com 9 ambientes: painel, produtos, ficha do produto, movimentações, inventário, reservas, marcas, inteligência, importação e regras.
- Cadastro completo: nome, SKU, código de barras (único), marca, fornecedor, coleção, categoria, subcategoria, tamanho, cor, código do modelo (grade), custo, preço de venda, preço promocional com validade, localização por unidade, estoque mínimo, data de entrada, fotos (Storage) e descrição. Criação de grade tamanho × cor com SKUs derivados.
- Operações rastreáveis: entrada (com custo e documento), saída com motivo, transferência entre unidades, devolução ao fornecedor, devolução de cliente sem venda registrada, troca e ajuste com motivo. Cada operação tem cabeçalho (quem, quando, por quê, documento) e cada movimento grava saldo após e custo unitário.
- Custo médio ponderado atualizado a cada entrada com custo (inclusive recebimento de compras e importação).
- Reservas por unidade com validade (cliente, pedido do site, condicional, vitrine); disponível = saldo − reservas ativas; saídas e transferências respeitam o disponível.
- Inventário completo ou parcial (marca/categoria) com leitor de código de barras, divergências e fechamento que preserva vendas feitas durante a contagem.
- Indicadores: peças, estoque a custo e a venda, capital imobilizado e parado, margem potencial, giro 12 meses, cobertura, sell-through 90 dias, curva ABC, mais e menos vendidos, estoque insuficiente, grades incompletas e tempo de permanência (até 30, 31–60, 61–90, 91–180, mais de 180 dias), por unidade.
- Análise por marca (todas as cadastradas, inclusive Mini&Co, Milon, Pulla Bulla, Ogochi, Kyly, Gabriela Aquarela, Puket e Lupo): investimento, compras, faturamento, lucro bruto, margem, giro, GMROI, sell-through, demanda, cobertura, estoque parado, reposição necessária e clientes que preferem a marca.
- Inteligência: reposição (descontando o que já foi pedido em Compras e comparando com o caixa), produtos para campanhas (margem acima do mínimo, fora de campanha ativa, priorizados por clientes interessados do CRM), liquidação com desconto máximo que preserva a margem de contribuição, venda complementar por compras conjuntas, marcas para investir e marcas para revisar compras.
- Importação em massa por CSV/XLSX com prévia, validação e três modos de saldo (definir, somar como entrada, ignorar); identificação por id externo → código de barras → SKU, sem duplicar. Estrutura de integração com ERP e e-commerce (`product_external_refs`, `CatalogAdapter`).

### Alterado
- `apply_stock` passou a ser o único caminho de saldo: vendas, devoluções, cancelamentos, recebimentos de compras, operações, inventários e importações gravam movimento com saldo e custo. Alteração direta do saldo vira ajuste registrado automaticamente.
- Recebimento de compras entra com o custo líquido do pedido.
- Vendedor passa a poder registrar reservas. Custos e margens ficam restritos à nova permissão `estoque.custos`; ajustes e inventários a `estoque.ajuste`; importação a `estoque.importacao`.
- Produto com movimentações ou vendas não pode ser excluído (inativar).

## [0.6.0] — 30/11/2026 — CRM de moda infantil

### Adicionado
- Departamento **Clientes e CRM** (`/clientes`) com 10 ambientes: painel, fila do dia, clientes, ficha, oportunidades, segmentos e RFM, pós-venda, fidelidade, importação e regras.
- Cadastro ampliado: responsável, WhatsApp, e-mail, cidade, Instagram, data de cadastro, canal de aquisição, marcas preferidas, tamanhos usuais, categorias de interesse, forma de contato preferida e observações. Deduplicação por telefone (com ou sem 55) e e-mail no cadastro manual e na importação.
- Perfil inteligente calculado no banco: total gasto (líquido de devoluções), compras, ticket médio, frequência média entre compras, primeira e última compra, dias sem comprar, gasto e compras em 12 meses, marcas, categorias e tamanhos mais comprados (com data da última compra do tamanho) e canal preferido.
- Segmentos automáticos (novos, VIP, recorrentes, alto valor, potenciais, inativos 30/60/90/180 dias), filtros por marca, tamanho, categoria, cidade e faixa de gasto, segmentos personalizados salvos e análise RFM (quintis, 9 grupos com ação sugerida e matriz R×F).
- Oportunidades cruzadas com o estoque real: recompra (pelo intervalo médio do cliente), reativação, novidades da marca preferida (recebidas ou cadastradas nos últimos 30 dias), oferta personalizada de estoque parado com desconto máximo que preserva a margem mínima, venda complementar, upgrade de tamanho (tamanho comprado há 5+ meses → próximo tamanho em estoque) e fidelização (segunda compra e quase-VIP).
- Fila diária de relacionamento: até 30 contatos/dia, um por cliente, com produtos sugeridos em estoque, responsável pela última venda e aniversários do mês (dado opcional da criança).
- Pós-venda automático: toda venda com cliente cria tarefa de agradecimento e de satisfação (prazos configuráveis); vendas importadas antigas não geram tarefas; cancelamento cancela as pendentes.
- Contato preparado: texto-base ou sugestão da IA (`/api/crm/approach`, só com dados do cliente, peças em estoque e condições vigentes), edição livre e abertura no WhatsApp da vendedora por link; depois ela registra o resultado, que vira atendimento no histórico.
- Fidelidade configurável: pontos (por R$, valor do ponto, validade, resgate mínimo), cashback (%, validade, compra mínima), limite de uso por compra, benefícios VIP, regulamento, cupons (percentual, valor, brinde; validade, limite de usos, pessoal ou por segmento) e extrato por cliente. Acúmulo automático na venda e estorno no cancelamento.
- Importação de clientes por planilha com prévia, validação, deduplicação no arquivo e na base, modo mesclar/ignorar e consentimento só quando explícito.
- Exportação do público consentido (para Marketing) a partir de qualquer filtro.

### Segurança e LGPD
- Consentimento por canal e finalidade com registro imutável (prova); o último registro vale; "não quer contato" vira recusa formal.
- Ofertas só para quem consentiu no canal (regra na interface e na rota da IA); pós-venda de compra feita não depende de consentimento de marketing.
- Dados de crianças opcionais e mínimos (apelido, mês/ano de nascimento, tamanho), com finalidade declarada e consentimento específico do responsável exigido pelo banco; dia de nascimento é recusado. Anonimização apaga crianças, preferências e resumos de atendimento.
- Benefícios financeiros só ativam com proprietário (gatilho no banco); alterar valores de programa ativo sem ser proprietário o devolve para aprovação; cupom ativo só é alterado por proprietário.
- Nenhuma mensagem é enviada pela plataforma.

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
