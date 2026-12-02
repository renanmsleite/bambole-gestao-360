# Auditoria independente — v0.15.0 (02/12/2026)

Escopo: código (Next.js 16 / TypeScript), banco (26 migrações, RLS e funções), funcionalidades, cadeia financeira, integrações, IA e interface. Base auditada: v0.14.0 (commit `d848f16`). Método: leitura dirigida do código e das migrações, varreduras automatizadas, testes de regressão no PostgreSQL em memória (PGlite com as migrações reais) e consultas de verificação no banco de produção.

Classificação: **Crítico** (exploração imediata com dano grave) · **Alto** (falha de segurança ou de dado com caminho real de exploração) · **Médio** (risco relevante sob condições específicas) · **Baixo** (endurecimento, boa prática).

Não houve achado **Crítico**.

## Resumo

| ID | Severidade | Área | Achado | Situação |
|----|-----------|------|--------|----------|
| S1 | Alto | Segurança | 175 funções do schema `public` executáveis pelo papel `anon` (a chave pública do site) | Corrigido e verificado em produção |
| S2 | Alto | Segurança | Avaliação de desempenho podia ser movida para colaborador de **outra empresa** (WITH CHECK `true`) | Corrigido + teste |
| F1 | Alto | Financeiro | Vendas em dinheiro/PIX/transferência, estornos e reembolsos gravados **sem conta financeira**: o saldo por conta não refletia o dinheiro que entrou, e o fluxo de caixa divergia dos saldos | Corrigido + teste |
| S3 | Médio | Segurança | Cadastro público e criação de empresas abertos a qualquer pessoa | Corrigido (app + banco) + passo manual no Supabase |
| S5 | Médio | Segurança | Tokens da Tray gravados em texto puro | Corrigido (AES-256-GCM, leitura legada mantida) |
| S6 | Médio | IA / Segurança | Qualquer membro podia inserir registros em `ai_usage` e esgotar o orçamento da IA (negação de serviço) | Corrigido + teste |
| F2 | Médio | Financeiro | Pedidos do e-commerce não geram títulos nem entram no fluxo de caixa; Central e Comercial mostram só a loja física | Documentado (decisão de produto pendente) |
| V1 | Médio | Visual | Tabelas sem rolagem horizontal em ~18 telas estouravam a largura no celular | Corrigido (componente Card) |
| S4 | Baixo | Segurança | Sem HSTS nem CSP | Corrigido (HSTS + CSP mínima) |
| S7 | Baixo | Segurança | Conciliação de cartão sem trilha de auditoria | Corrigido |
| O1 | Baixo | Operação | `ANTHROPIC_API_KEY`, `CRON_SECRET` e `INTEGRATIONS_ENCRYPTION_KEY` ausentes em produção: IA, alertas automáticos e integrações por credencial estão desligados | Checklist de produção |

## Detalhes e evidências

### S1 — Funções executáveis sem login (Alto)
**Problema.** O Supabase concede `EXECUTE` ao papel `anon` por padrão. Várias funções `security definer` tratam `auth.uid() is null` como "rotina do servidor", o que, chamado com a chave pública, permitia: gerar checklists de todas as empresas (`generate_checklist_runs(null)`), processar lembretes de todos os usuários (`process_due_reminders`), ler orçamento e custo de IA de qualquer empresa pelo UUID (`ai_budget`). Além disso, usuários logados podiam rodar `seed_*_permissions` e recriar permissões padrão removidas.
**Correção.** Migração `20261202002500_hardening.sql`: preserva o `EXECUTE` de `authenticated` onde já existia, revoga de `PUBLIC` e `anon`, concede ao `service_role`, revoga as funções `seed_*` de `authenticated` e muda os privilégios padrão para que novas funções não nasçam abertas.
**Evidência.** Produção antes: `anon_exec = 175`. Produção depois: ver "Verificação em produção". Testes: `tests/db/hardening.test.ts` › S1 (3 casos). Nenhuma rota pública usa o cliente anônimo para RPC (webhooks e feed ICS usam o service role — conferido).

### S2 — Avaliação movida entre empresas (Alto)
**Problema.** `performance_reviews_update` tinha `WITH CHECK (true)`; o gatilho deriva `org_id` do colaborador. Quem avaliou podia trocar `employee_id` por um colaborador de outra empresa, gravando dado em outro tenant. Um avaliador removido da empresa continuava podendo editar.
**Correção.** WITH CHECK igual ao USING, avaliador precisa ser membro, `employee_id` imutável (gatilho `tg_review_immutable`).
**Evidência.** Teste "avaliação não pode ser movida para colaborador de outra empresa".

### F1 — Recebimentos à vista sem conta (Alto)
**Problema.** `create_sale_core` gravava o título já pago sem `account_id`; o pagamento automático herdava a conta nula. Resultado: "Caixa da loja" ficava sempre zerado, saldos por conta não fechavam com o extrato e o fluxo de caixa (que soma títulos) divergia dos saldos (que somam pagamentos por conta). O mesmo valia para estornos de cancelamento e reembolsos de devolução.
**Correção.** Gatilho `tg_entries_sale_account` (antes do insert): dinheiro → conta do tipo caixa (preferindo a da unidade); PIX/transferência/débito → banco ou carteira digital; estornos e reembolsos → a mesma conta por onde a venda entrou. Títulos avulsos não são tocados.
**Evidência.** Produção tinha 0 vendas à vista sem conta (base ainda sem vendas), então não há dado histórico a corrigir. Testes de ponta a ponta (abaixo).

### Cadeia financeira validada (teste `hardening.test.ts`)
Cenário com valores conferidos à mão:
- Venda de R$ 200 no crédito em 2×, adquirente com 30 dias e taxa de 3,5% → 2 parcelas líquidas de R$ 96,50, taxa de R$ 3,50 cada, vencimentos 10/12/2026 e 09/01/2027, competência 10/11/2026, conta da adquirente.
- PIX de R$ 100 → conta Banco; dinheiro de R$ 100 → Caixa da loja; saldos R$ 1.100 e R$ 100.
- Pagamento parcial de R$ 50 → status `parcial`; quitação de R$ 46,50 + R$ 2 de juros → `pago`.
- DRE competência nov/2026: receita R$ 400, CMV R$ 160, taxas R$ 7, aluguel R$ 300, resultado −R$ 67. DRE caixa nov: receita R$ 200, sem aluguel (vence em dez). DRE caixa dez: receita R$ 100, taxa R$ 3,50, receita financeira R$ 2.
- Cancelamento com estorno do PIX: estorno de R$ 100 pela mesma conta, estoque devolvido, DRE de competência volta para R$ 300 / CMV R$ 120.
Também conferidos no código: comissões usam vendas concluídas menos devoluções; pedidos do e-commerce não criam vendas nem títulos (sem dupla contagem interna).

### F2 — E-commerce fora do financeiro (Médio, não corrigido)
Pedidos da Tray ficam em `ecommerce_orders` e aparecem no consolidado dos Sócios e da IA, mas **não** geram contas a receber nem entram no fluxo de caixa, e a Central/Comercial mostram só a loja física. Se o ERP também importar as vendas do site, haverá dupla contagem no consolidado. Decisão necessária: o recebimento do site entra pelo extrato (importação bancária/conciliação) ou o pedido pago gera título? Não implementado para não criar lançamentos que o dono não validou.

### S3 — Cadastro aberto (Médio)
**Correção.** `ALLOW_PUBLIC_SIGNUP` (padrão fechado) no cadastro; tabela `platform_settings` com `allow_org_creation = false` e gatilho que bloqueia nova empresa depois da primeira. **Passo manual:** desligar "Allow new users to sign up" no Supabase Auth (fecha a criação de conta pela API pública).

### S5, S6, S7, S4
- S5: `sealToken`/`openToken` cifram os tokens da Tray quando `INTEGRATIONS_ENCRYPTION_KEY` existe; tokens antigos em texto continuam legíveis e são cifrados na próxima renovação.
- S6: política de INSERT em `ai_usage` removida; o servidor registra com o service role (`logUsage`).
- S7: gatilho `tg_audit` em `card_settlements`.
- S4: `Strict-Transport-Security` (2 anos) e CSP `frame-ancestors 'none'; base-uri 'self'; object-src 'none'`. Sem `form-action`: a conexão da Tray é um formulário que redireciona ao domínio da loja. Scripts não foram restringidos (exigiria nonce no Next.js) — risco residual aceito.

## Varreduras que passaram
- Todas as tabelas com RLS; as três sem política (`ecommerce_credentials`, `ecommerce_oauth_states`, `integration_secrets`) são intencionais (só servidor).
- Todas as funções `security definer` fixam `search_path`.
- 24 rotas de API checam sessão, segredo ou assinatura, mais permissão.
- Buckets privados com políticas de storage.
- Links internos: 202 rotas, nenhum `href` para rota inexistente.
- Botões: 51 botões sem `onClick` revisados — todos são gatilhos de diálogo/formulário; nenhum botão fictício. Sem textos "em breve"/TODO na interface (o único "Em breve" é o indicador de módulo planejado no menu).
- Botões só com ícone têm `aria-label`; foco visível global; tema escuro com variáveis próprias; `loading.tsx`, `error.tsx` e `not-found.tsx` presentes.
- IA: prompts proíbem inventar dados e tratam DADOS/MEMÓRIA como dados, não instruções; sanitização remove telefone, e-mail, CPF, endereço, tokens e salários antes do envio; tarefas sugeridas exigem confirmação; orçamento mensal e limite diário aplicados no banco.

## Limitações desta auditoria
- Não houve teste de invasão externo nem revisão das configurações do painel do Supabase/Vercel além do que o SQL mostra (2FA, retenção de logs, PITR) — itens no `CHECKLIST_PRODUCAO.md`.
- A qualidade das respostas da IA não pôde ser avaliada em produção porque a `ANTHROPIC_API_KEY` não está configurada.
- Verificação visual foi por varredura de código e build; não houve teste em dispositivos reais.

## Verificação em produção (02/12/2026)
Migração `20261202002500_hardening.sql` aplicada pelo SQL editor a partir do commit `5f3737a` (8.725 bytes conferidos). Deploy da Vercel concluído com sucesso.

| Verificação | Antes | Depois |
|---|---|---|
| Funções de `public` executáveis por `anon` | 175 | **0** |
| Funções `seed_*` executáveis por `authenticated` | — | **0** |
| `register_sale` / `has_perm` executáveis por `authenticated` | sim | sim (uso normal preservado) |
| `platform_settings.allow_org_creation` | — | `false` |
| Políticas de INSERT em `ai_usage` | 1 | **0** |
| WITH CHECK de `performance_reviews_update` | `true` | mesma regra do USING |
| Gatilhos novos (auditoria, conta, trava de empresa, avaliação) | — | 4 de 4 |
| Vendas à vista sem conta / tokens Tray em texto | 0 / 0 (sem dados) | — |

Aplicação em produção (sessão autenticada): `/`, `/financeiro`, `/comercial`, `/equipe/avaliacoes`, `/inteligencia`, `/inteligencia/configuracoes`, `/configuracoes/integracoes`, `/socios`, `/estoque`, `/clientes`, `/ecommerce/integracoes` e `/configuracoes/sobre` respondem 200 sem erro de servidor; "Sobre" mostra 0.15.0; cabeçalhos HSTS e CSP presentes; webhook sem identificação é rejeitado (400/401).

Pendências manuais do dono (não executáveis por aqui): desligar "Allow new users to sign up" no Supabase Auth e cadastrar `CRON_SECRET`, `INTEGRATIONS_ENCRYPTION_KEY` e, se for usar IA, `ANTHROPIC_API_KEY` na Vercel.
