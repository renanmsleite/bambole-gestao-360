# Ativação da API oficial do WhatsApp Business

A central de WhatsApp da Bambolê - Gestão 360° funciona **em modo manual** até que todos os passos abaixo estejam concluídos. No modo manual, a equipe organiza atendimentos, funil, notas, etiquetas, oportunidades, campanhas e mensagens geradas, e envia pelo próprio WhatsApp (link `wa.me`), registrando o que foi enviado. Nada é enviado automaticamente.

A integração usa somente a **WhatsApp Business Platform (Cloud API) da Meta**. Não são usados aplicativos não oficiais, automação do WhatsApp Web, extensões de navegador ou disparadores em massa: além de violarem os termos do WhatsApp, eles colocam o número da loja em risco de bloqueio.

> As condições comerciais e técnicas da Meta (preços por conversa, limites de envio, versões da Graph API, regras de templates) mudam com frequência. Confira sempre a documentação oficial em developers.facebook.com/docs/whatsapp antes de cada etapa.

## 1. Pré-requisitos do negócio

1. **Conta no Meta Business Suite (Gerenciador de Negócios)** da Bambolê, com dois administradores (evita perder acesso).
2. **Verificação da empresa** no Business Manager (CNPJ, documentos e domínio `voudebambole.com.br`). Sem verificação, os limites de envio são baixos.
3. **Número de telefone dedicado**:
   - Um número usado na API **não** pode continuar ativo no aplicativo WhatsApp Business do celular ao mesmo tempo, salvo nos recursos de coexistência que a Meta oferecer na época. Decida antes se o número atual migra ou se será usado um número novo.
   - O número precisa receber SMS ou ligação para a verificação.
4. **Nome de exibição** aprovado pela Meta, de acordo com as diretrizes de nome.
5. **Política de privacidade** publicada no site, mencionando o atendimento por WhatsApp e o tratamento de dados (LGPD).
6. **Forma de pagamento** cadastrada na conta do WhatsApp Business, porque as conversas iniciadas pela empresa são cobradas.

## 2. App e credenciais na Meta

1. Em developers.facebook.com, crie um **App do tipo Empresa** e adicione o produto **WhatsApp**.
2. Vincule a **WhatsApp Business Account (WABA)** e o número.
3. Anote:
   - o **Phone Number ID**, que vai em `WHATSAPP_PHONE_NUMBER_ID`;
   - o **WhatsApp Business Account ID**, que vai em `WHATSAPP_WABA_ID`;
   - o **App Secret** (em Configurações do app › Básico), que vai em `WHATSAPP_APP_SECRET`.
4. Crie um **usuário do sistema** no Business Manager, dê a ele acesso ao app e à WABA, e gere um **token permanente** com as permissões `whatsapp_business_messaging` e `whatsapp_business_management`. Esse token vai em `WHATSAPP_ACCESS_TOKEN`. Não use o token temporário de 24 horas.
5. Invente um texto aleatório e longo para `WHATSAPP_VERIFY_TOKEN`; ele confirma o webhook.

## 3. Variáveis de ambiente (Vercel)

Em *Project › Settings › Environment Variables* (Production), configure:

| Variável | Valor |
|---|---|
| `WHATSAPP_ACCESS_TOKEN` | token permanente do usuário do sistema |
| `WHATSAPP_PHONE_NUMBER_ID` | ID do número |
| `WHATSAPP_WABA_ID` | ID da conta WhatsApp Business |
| `WHATSAPP_APP_SECRET` | App Secret, usado para validar a assinatura do webhook |
| `WHATSAPP_VERIFY_TOKEN` | texto aleatório criado por você |
| `WHATSAPP_ORG_ID` | ID da organização na plataforma (está em Configurações › Empresa) |
| `WHATSAPP_GRAPH_VERSION` | versão vigente da Graph API (ex.: `v21.0`) |
| `SUPABASE_SERVICE_ROLE_KEY` | já existente; usada só pelo webhook para gravar as mensagens recebidas |

Essas variáveis ficam **somente no servidor**. Nenhuma delas tem prefixo `NEXT_PUBLIC_` e nenhuma vai ao navegador. Depois de salvar, faça um novo deploy.

## 4. Webhook

1. No app da Meta, em *WhatsApp › Configuração › Webhook*, informe:
   - **URL de retorno:** `https://SEU-DOMINIO/api/whatsapp/webhook`
   - **Token de verificação:** o mesmo valor de `WHATSAPP_VERIFY_TOKEN`
2. Clique em verificar. A plataforma responde ao desafio e registra a data da verificação em *WhatsApp › Configuração*.
3. Assine o campo **messages**.
4. Cada evento recebido é aceito somente se a assinatura `X-Hub-Signature-256` bater com o App Secret e o `phone_number_id` for o configurado. Mensagens repetidas (reenvio da Meta) são ignoradas pelo `wamid`.

## 5. Templates (modelos de mensagem)

1. Na plataforma, em *WhatsApp › Templates*, crie os modelos com nome em minúsculas e sublinhado, categoria, texto com variáveis `{{1}}`, `{{2}}` e exemplos para cada variável.
2. Envie cada modelo para aprovação no **Gerenciador do WhatsApp** da Meta, com o mesmo nome, idioma, categoria e texto.
3. Volte à plataforma e use **Sincronizar com a Meta**: os status (em análise, aprovado, rejeitado, pausado) e o ID de cada modelo são atualizados. Também é possível marcar como aprovado manualmente, informando o ID do modelo na Meta.
4. Regras aplicadas pela plataforma:
   - Fora da janela de 24 horas desde a última mensagem do cliente, só é possível enviar template aprovado.
   - Template de **marketing** só vai para quem tem consentimento de WhatsApp registrado (Clientes › ficha › Consentimento). Quem respondeu "SAIR", "PARAR" ou "STOP" fica com recusa registrada automaticamente.
   - Template aprovado não pode ser editado; alterações exigem nova versão e nova aprovação.

## 6. Teste de ponta a ponta

1. Do celular de um colaborador, mande "Oi" para o número da loja. O atendimento deve aparecer na caixa de entrada com origem **API**.
2. Responda pelo atendimento, dentro da janela. A mensagem sai pela API e o status deve evoluir para enviada, entregue e lida.
3. Espere a janela fechar (ou use uma conversa antiga) e confirme que o texto livre é bloqueado e só o template aprovado é oferecido.
4. Teste o "SAIR" e confirme a recusa registrada na ficha do cliente.
5. Confira o painel: tempo de resposta e atendimentos por origem.

## 7. Operação e conformidade

- **Opt-in:** registre o consentimento antes de qualquer oferta (loja, formulário, mensagem do cliente), com a prova. Sem consentimento, o atendimento só pode tratar do que o cliente pediu.
- **Campanhas:** precisam ser aprovadas por quem tem a permissão `whatsapp.campanhas` (edição). O público é filtrado no banco: só entram clientes com consentimento atual e telefone válido. O envio é sempre iniciado por uma pessoa: manual, cliente a cliente, pelo link, ou pela API com template de marketing aprovado.
- **Qualidade do número:** acompanhe o *quality rating* no Gerenciador do WhatsApp. Bloqueios e denúncias reduzem os limites e podem suspender o número. Envie pouco e para quem pediu.
- **Grupos:** a plataforma **não** administra grupos nem envia mensagens a grupos. O Grupo VIP é planejado no Marketing Studio e as mensagens são publicadas manualmente no grupo.
- **LGPD:** mensagens são dados pessoais. A anonimização do cliente apaga o conteúdo das conversas dele. O acesso aos atendimentos é restrito: vendedoras veem os próprios atendimentos e os não atribuídos.

## 8. O que muda quando a API estiver ativa

| Recurso | Modo manual (hoje) | API ativa |
|---|---|---|
| Entrada de mensagens | cadastro manual do atendimento e registro do que o cliente disse | automática pelo webhook |
| Envio | link wa.me no WhatsApp da vendedora, depois "registrar como enviada" | botão Enviar, com regras de janela, template e consentimento |
| Status de entrega | não disponível | enviada, entregue, lida e falha |
| Tempo de resposta | calculado a partir dos horários registrados manualmente | exato |
| Campanhas | envio manual cliente a cliente | template aprovado pela API, ainda iniciado por uma pessoa |
