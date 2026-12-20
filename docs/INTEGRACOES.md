# Central de integrações — guia de ativação

Fica em **Configurações › Integrações** e exige a permissão `integracoes` (proprietários e administradores). Cada integração mostra: finalidade, status, dados sincronizados, última sincronização, configurações, credenciais necessárias, erros, histórico de execução, limitações e sincronização manual.

Regras gerais:

- **Uma integração só fica "Conectada" depois que o servidor fala com a plataforma e recebe resposta válida.** O banco impede marcar a conexão pela interface.
- **Credenciais da empresa** são cifradas com AES-256-GCM. Configure antes `INTEGRATIONS_ENCRYPTION_KEY`, uma chave de 32 bytes em base64 que pode ser gerada com `openssl rand -base64 32`. Sem ela, nada é salvo.
- **Credenciais do aplicativo** (clientes OAuth, chaves de parceiro) ficam nas variáveis de ambiente da Vercel.
- **Endereço de retorno OAuth**, para Google e Canva: `https://SEU-DOMINIO/api/integracoes/oauth/callback`.
- **Sincronização automática:** diária às 07h pelo cron. Para mais frequência, agende no n8n um `POST https://SEU-DOMINIO/api/integracoes/tick` com o cabeçalho `Authorization: Bearer CRON_SECRET`.

| Integração | Como conecta | O que pedir | Situação nesta versão |
|---|---|---|---|
| ERP | Planilha (CSV/XLSX) ou eventos assinados | Nada; gere a chave de assinatura | Importação e entrada de eventos prontas. Não existe conector de um ERP específico, porque o ERP da Bambolê não foi identificado. |
| E-commerce (Tray) | OAuth de aplicativo parceiro | `TRAY_CONSUMER_KEY`, `TRAY_CONSUMER_SECRET`, `TRAY_WEBHOOK_TOKEN` | Pronta desde a v0.11.0; aguarda as chaves de parceiro. |
| WhatsApp Business | Cloud API e webhook | Variáveis `WHATSAPP_*` (veja `docs/WHATSAPP_ATIVACAO.md`) | Pronta desde a v0.8.0; o teste confirma o número na Meta. |
| Kommo (WhatsApp e CRM) | Token de longa duração (somente leitura) | Endereço da conta (ex.: `bambole.kommo.com`) e um token de longa duração criado em Kommo › Configurações › Integrações › Criar integração privada › Chaves e escopos | Funis, etapas, leads (preço, etapa, responsável, etiquetas) e tarefas abertas, para as telas Hoje, WhatsApp/Kommo e Tráfego. Opcional: etapas que contam como "aguardando" e etiquetas de anúncio. Nada é escrito no Kommo. |
| Instagram | Token do Login do Instagram para Empresas | Token de longa duração com `instagram_business_basic` e `instagram_business_manage_insights` | Publicações, métricas por publicação e alcance diário. Token renovado automaticamente. |
| Meta Ads | Token de usuário do sistema | Token com `ads_read` e o id `act_…` da conta | Campanhas e resultados diários com compras e receita atribuídas. |
| Google Drive | OAuth (`drive.file`) | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Exporta vendas, produtos e lançamentos para uma pasta própria. |
| Google Calendar | OAuth (`calendar.events`, `calendar.readonly`) | As mesmas variáveis do Google | Importação incremental (syncToken) e envio opcional dos eventos da Agenda. |
| Canva | OAuth com PKCE (Canva Connect) | `CANVA_CLIENT_ID`, `CANVA_CLIENT_SECRET` | Lista os designs. Autofill e exportação não foram habilitados. |
| Bancos | Arquivo OFX (ou CSV/XLSX na Conciliação) | Nada | Importação sem duplicidade (FITID). Open Finance exige instituição autorizada ou agregador contratado. |
| Operadoras de cartão | Relatório do portal (CSV/XLSX) | Nada | Importação, conciliação automática e baixa só com confirmação. APIs e EDI das operadoras exigem contrato. |
| Claude API | Chave no servidor | `ANTHROPIC_API_KEY` | Teste de conexão; custos em Inteligência › Configurações. |
| Geração de imagens | Chave da OpenAI (Images API) | Chave e modelo | Gera imagem a partir de descrição, para download. |
| n8n | Webhooks de entrada e saída; API opcional | URL do Webhook n8n e valor do Header Auth; opcionalmente a chave da API | Recebe eventos (alertas, relatórios, sincronizações) e envia tarefas, vendas, produtos e clientes. |

## Passo a passo

### Google (Drive e Calendar)

1. No Google Cloud, crie um projeto e ative a Google Drive API e a Google Calendar API.
2. Configure a tela de consentimento OAuth: interna, se a conta for Google Workspace; senão, externa em modo de teste, com os e-mails da equipe como testadores.
3. Crie uma credencial OAuth do tipo "Aplicativo da Web", com o redirecionamento `https://SEU-DOMINIO/api/integracoes/oauth/callback`.
4. Cadastre `GOOGLE_CLIENT_ID` e `GOOGLE_CLIENT_SECRET` na Vercel e faça um novo deploy.
5. Na central, clique em **Conectar** em cada integração (Drive e Calendar são autorizações separadas).

### Meta Ads

1. No Gerenciador de Negócios, crie um usuário do sistema e atribua a conta de anúncios com permissão de leitura.
2. Gere o token com o escopo `ads_read`.
3. Na central, informe o id `act_…`, salve as configurações e cole o token.

### Instagram

1. No app da Meta, adicione o produto Instagram com Login do Instagram para Empresas.
2. Gere um token de longa duração da conta @voudebambole com `instagram_business_basic` e `instagram_business_manage_insights`.
3. Cole o token na central. Ele é renovado sozinho a cada 30 dias.

### Canva

1. No Portal de Desenvolvedores do Canva, crie uma integração com os escopos `design:meta:read` e `profile:read`.
2. Use o redirecionamento acima.
3. Cadastre `CANVA_CLIENT_ID` e `CANVA_CLIENT_SECRET` na Vercel.

### n8n

1. **Saída** (plataforma → n8n): crie um nó Webhook com Header Auth (nome `X-Bambole-Token`). Cole a URL e o valor na central e clique em **Enviar evento de teste**.
2. **Entrada** (n8n → plataforma): gere a chave de assinatura na central. No n8n, use um nó Code ou Crypto para calcular `sha256=` + HMAC-SHA256 em hexadecimal de `{timestamp}.{corpo}`. Envie por HTTP Request com os cabeçalhos `x-bambole-org`, `x-bambole-timestamp`, `x-bambole-signature` e `x-idempotency-key`.
3. **Agenda de sincronização:** POST em `/api/integracoes/tick` com `Authorization: Bearer CRON_SECRET`.

### ERP por eventos

O ERP, ou um automatizador, envia os mesmos eventos do n8n para `/api/integracoes/entrada/erp`:

- `vendas.importar`: mesmo formato da importação por planilha.
- `produtos.importar`
- `clientes.importar`
- `tarefa.criar`

Os eventos rodam com as permissões de quem gerou a chave. Se essa pessoa perder o acesso, o evento é recusado e fica no histórico.

## Tratamento de erros

- **Falhas transitórias** (429, 5xx, rede): até 3 tentativas com espera crescente, respeitando `Retry-After`.
- **Sincronização automática com falha:** novas tentativas em 15 min, 1 h, 6 h e 24 h. Depois disso ela para e fica "Com erro" até alguém agir.
- **Credencial recusada** (401/403): não há nova tentativa. Gere outra credencial e salve de novo.
- **Eventos com a mesma chave de idempotência:** devolvem o resultado anterior, sem reprocessar.
- Toda execução fica em **Histórico de execução**, com início, tipo, origem, situação, resultado e duração.
