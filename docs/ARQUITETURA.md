# Análise técnica da arquitetura — Bambolê - Gestão 360°

Revisão de 02/12/2026, feita na versão 0.14.0. Números do repositório: 25 migrações SQL (cerca de 12,5 mil linhas), cerca de 180 funções `security definer`, cerca de 33 mil linhas de TypeScript, 170 páginas e 379 testes automatizados.

## 1. Como a plataforma é montada

| Camada | Escolha | Observação |
|---|---|---|
| Interface | Next.js 16 (App Router, componentes de servidor, Server Actions), Tailwind | Cada tela lê os dados no servidor. O navegador nunca recebe a chave de serviço. |
| Regras de negócio | Funções PL/pgSQL no Postgres (Supabase) | Os cálculos (DRE, metas, alertas, conciliações) ficam no banco e são testados com PGlite usando as migrações reais. |
| Autorização | RLS em todas as tabelas, mais `has_perm`, `is_partner` e `perm_of` | A mesma regra vale para tela, API e banco. Proprietário passa em `has_perm`; o Espaço dos Sócios usa uma regra própria. |
| Segredos | Variáveis de ambiente (chaves de aplicativo) e `integration_secrets` cifrada com AES-256-GCM (credenciais por empresa) | Nenhuma credencial é devolvida ao navegador. |
| Rotinas | Um cron diário na Vercel (07h) e o gatilho `/api/integracoes/tick` | Sem fila nem worker dedicado (veja o risco 1). |
| IA | Claude API pelo servidor, com orçamento, limite e registro | Os dados enviados à IA são lidos com a sessão de quem pergunta e minimizados antes do envio. |
| Integrações | Central em `/configuracoes/integracoes`, com conexões, execuções, eventos e mapa de registros | Veja `docs/INTEGRACOES.md`. |

## 2. Pontos fortes

1. **Permissão aplicada no banco, não só na tela.** Uma falha de interface não vaza dados de outra empresa nem de outro módulo, e os testes de RLS cobrem os casos sensíveis (sócios, IA, integrações, LGPD).
2. **Cálculos determinísticos e testáveis.** Relatórios, alertas, DRE, metas e conciliação não dependem de IA. A IA só comenta números que o banco calculou.
3. **Importações idempotentes.** Vendas usam (empresa, origem, documento); produtos usam id externo, código de barras ou SKU; extratos usam hash ou FITID; liquidações de cartão usam NSU, autorização e parcela. Reimportar não duplica.
4. **Nada aparece como conectado sem verificação.** O banco recusa que um usuário marque uma integração como "conectada"; só o servidor grava esse estado, depois de uma resposta válida da plataforma.
5. **Módulos plugáveis** (`src/lib/modules.ts`): cada módulo tem rota, permissão e documentação próprias.

## 3. Riscos e débitos, por prioridade

| # | Risco | Impacto | Recomendação |
|---|---|---|---|
| 1 | **Rotinas presas a um cron diário (Vercel Hobby) e sem fila.** Sincronizações rodam dentro de requisições com tempo máximo; uma falha só é tentada de novo no dia seguinte, a menos que o n8n chame `/api/integracoes/tick`. | Dados de anúncios, agenda e pedidos podem ficar até 24 h atrasados; um volume grande pode estourar o tempo limite. | Curto prazo: agendar o `tick` no n8n a cada 15–60 min. Médio prazo: plano Vercel Pro (cron por hora) ou `pg_cron` com fila (`pgmq`) e Edge Functions do Supabase. |
| 2 | **Credenciais fora do cofre cifrado.** Os tokens da Tray estão em `ecommerce_credentials` sem cifra (a tabela não tem políticas e só o servidor lê). O WhatsApp usa variáveis de ambiente de uma única empresa. | Um vazamento do banco expõe os tokens da Tray. O WhatsApp não funciona para mais de uma empresa. | Migrar os tokens da Tray para `integration_secrets` (cifrado) e o WhatsApp para credenciais por empresa. |
| 3 | **Migrações aplicadas à mão no SQL Editor.** Não há pipeline nem conferência automática do histórico. | Risco de esquecer uma migração ou aplicá-la fora de ordem, e de deriva entre o repositório e a produção. | `supabase db push` no CI, com a migração aplicada antes do deploy da aplicação. |
| 4 | **Funções redefinidas em várias migrações** (13 funções têm mais de uma versão, como `get_dre` e `dre_period`). | Difícil saber qual versão vale; risco de regressão ao editar. | Gerar periodicamente um esquema consolidado (`supabase db dump`) e manter um índice das funções vigentes. |
| 5 | **Sem testes de ponta a ponta da interface.** O erro React #130 de `/ecommerce/integracoes` só apareceu em produção. | Regressões visuais e de renderização passam pelos testes. | Playwright com as rotas principais e a busca de `data-dgst` no HTML, rodando no CI. |
| 6 | **Observabilidade mínima:** `console.error` e logs da Vercel. | Falhas silenciosas fora das integrações. | Sentry (ou log drain) com alerta. As integrações já têm histórico de execuções e podem avisar o n8n. |
| 7 | **Consultas pesadas por página.** Painel dos Sócios (12 meses × métricas), metas e indicadores fazem várias chamadas ao banco. | Lentidão quando os dados crescerem. | Visões materializadas mensais e cache por período fechado. |
| 8 | **Dependência de lançamentos.** Ainda não há fonte de vendas ativa: ERP não identificado e Tray sem chaves de parceiro. | IA, alertas, metas e relatórios ficam vazios. | Definir a fonte de vendas: exportação do ERP, eventos via n8n ou o PDV. Esta é a prioridade de negócio. |
| 9 | **LGPD e terceiros.** Dados de clientes vão minimizados para a IA, mas não há registro formal de operadores (Anthropic, OpenAI, Meta, Google) nem política de retenção. | Exposição regulatória. | Inventário de dados (ROPA), contratos e termos de processamento com os fornecedores e prazos de retenção dos logs (`ai_usage`, `integration_runs`, `integration_events`). |
| 10 | **Backup e recuperação.** O plano do Supabase em uso não garante restauração para um ponto no tempo. | Perda de dados em caso de erro grave. | Plano com PITR, ou exportação diária para armazenamento externo (o Drive já recebe exportações manuais). |

## 4. Decisões desta versão (Central de integrações)

- **Estado separado do segredo:** `integration_connections` (visível a quem tem `integracoes`) versus `integration_secrets` (sem políticas; só o servidor). O usuário vê apenas a dica (`…1234`) e a data.
- **Cifra AES-256-GCM** com `INTEGRATIONS_ENCRYPTION_KEY` (32 bytes). Sem essa chave, o servidor recusa salvar credenciais, para nunca gravar em texto claro.
- **Webhooks de entrada assinados** (HMAC-SHA256 de `timestamp.corpo`, janela de 5 minutos, chave de idempotência única por empresa e origem). Os eventos são executados por `integration_ingest` com as permissões de quem gerou a chave, nunca como superusuário.
- **Tentativas controladas:** repetições imediatas só para 408/425/429/5xx e falhas de rede, respeitando `Retry-After` (até 3 tentativas). Na sincronização automática, o reagendamento é progressivo (15 min, 1 h, 6 h, 24 h) e depois para, exigindo ação manual. Credencial recusada (401/403) não é repetida.
- **Sincronização incremental pelo mecanismo oficial de cada API:** `syncToken` no Google Calendar (410 leva a uma sincronização completa); janela de 3 dias para atribuição no Meta Ads; publicações novas e métricas de 30 dias no Instagram; `modified` desde a última execução na Tray.
- **Mapa de registros** (`integration_record_map`) para saber o que veio de fora e o que foi enviado. Ele impede o eco: um evento que a plataforma enviou ao Google não volta como importado.
- **Por arquivo quando não há API viável:** OFX ou CSV para bancos, relatório da operadora para cartões e planilha do ERP. Nesses casos a situação aparece como "Por arquivo", nunca como "Conectada".

## 5. Próximos passos técnicos (ordem sugerida)

1. Agendar o `tick` no n8n e cadastrar `INTEGRATIONS_ENCRYPTION_KEY`.
2. Migrar os tokens da Tray para o cofre cifrado.
3. CI com `supabase db push`, testes e Playwright.
4. Sentry ou log drain.
5. Visões materializadas para os painéis.
6. Política de retenção e inventário de dados (LGPD).
