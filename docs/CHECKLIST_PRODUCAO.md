# Checklist de implantação em produção

Marque cada item antes de considerar a instalação pronta. Itens com ⚠️ estavam pendentes em 02/12/2026.

## 1. Configurações (Vercel › Settings › Environment Variables, ambiente Production)
- [ ] `NEXT_PUBLIC_SUPABASE_URL` e `NEXT_PUBLIC_SUPABASE_ANON_KEY` (públicas por natureza; o RLS protege os dados)
- [ ] `SUPABASE_SERVICE_ROLE_KEY` — **somente servidor**; nunca com prefixo `NEXT_PUBLIC_`. Sem ela não há convites, cron, registro de uso da IA nem integrações.
- [ ] `NEXT_PUBLIC_SITE_URL` = URL final (usada nos e-mails e callbacks)
- [ ] ⚠️ `CRON_SECRET` (`openssl rand -hex 32`) — sem ele `/api/cron/daily` e `/api/integracoes/tick` respondem 503 (alertas, relatórios e sincronizações não rodam)
- [ ] ⚠️ `INTEGRATIONS_ENCRYPTION_KEY` (`openssl rand -base64 32`) — cifra credenciais e tokens. **Guarde uma cópia fora da Vercel**: se perder a chave, todas as credenciais precisam ser cadastradas de novo.
- [ ] ⚠️ `ANTHROPIC_API_KEY` — só se a IA for usada; defina antes o orçamento em Inteligência › Configurações
- [ ] `ALLOW_PUBLIC_SIGNUP` **ausente** (cadastro fechado). Só defina `true` temporariamente para criar a primeira conta de uma instalação nova.
- [ ] Integrações opcionais conforme `docs/INTEGRACOES.md`: `GOOGLE_CLIENT_ID/SECRET`, `CANVA_CLIENT_ID/SECRET`, `TRAY_CONSUMER_KEY/SECRET`, `TRAY_WEBHOOK_TOKEN`, `META_GRAPH_VERSION`, WhatsApp (a chave da OpenAI para imagens é cadastrada por empresa, cifrada, na própria Central de integrações)
- [ ] Nenhuma chave secreta com prefixo `NEXT_PUBLIC_` (`grep -r NEXT_PUBLIC_ .env*` só pode listar URL, anon key e site URL)

## 2. Credenciais e acessos
- [ ] 2FA ligado nas contas Vercel, Supabase, GitHub, Google Cloud, Meta e Tray
- [ ] Supabase › Authentication › Providers › Email: **"Allow new users to sign up" desligado** (colaboradores entram por convite)
- [ ] Supabase › Authentication: confirmação de e-mail ligada; senha mínima ≥ 8; SMTP próprio configurado
- [ ] Sessões: em Authentication › Sessions, definir tempo máximo/inatividade (sugestão: 12 h de inatividade, 7 dias de vida)
- [ ] Rotacionar qualquer chave que já tenha sido colada em chat, e-mail ou planilha
- [ ] Revisar membros e perfis em Configurações › Usuários; remover quem saiu

## 3. Migrações
- [ ] Aplicar, em ordem, todas as migrações de `supabase/migrations/` ainda não aplicadas (a última é `20261202002500_hardening.sql`)
- [ ] Após a v0.15.0, conferir no SQL editor:
  ```sql
  select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.prokind = 'f' and has_function_privilege('anon', p.oid, 'execute');
  -- esperado: 0
  select allow_org_creation from platform_settings;  -- esperado: false
  ```
- [ ] Nunca editar uma migração já aplicada; correções sempre em migração nova

## 4. Backups e recuperação
- [ ] Plano Supabase com backup diário ativo; avaliar **PITR** (point-in-time recovery) quando o financeiro estiver em uso real
- [ ] Exportação mensal fora do Supabase (`pg_dump` ou Integrações › Google Drive) guardada por 12 meses
- [ ] Teste de restauração ao menos uma vez por semestre, num projeto separado
- [ ] Buckets de arquivos (documentos de colaboradores, biblioteca, anexos financeiros) incluídos na rotina de cópia

## 5. Segurança
- [ ] Cabeçalhos ativos (conferir com `curl -I https://SEU_DOMINIO`): `Strict-Transport-Security`, `Content-Security-Policy`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`
- [ ] Supabase › Advisors › Security sem alertas novos
- [ ] Webhooks com segredo/assinatura configurados (ERP, n8n, WhatsApp, Tray)
- [ ] Revisar a trilha de auditoria (Configurações › Auditoria) mensalmente

## 6. Monitoramento
- [ ] Vercel › Logs e alertas de erro (ou Sentry) para respostas 5xx
- [ ] Execução diária do cron visível (Vercel › Cron Jobs) e resultado em Integrações › histórico
- [ ] Custo da IA acompanhado em Inteligência › Configurações; alerta de orçamento mensal
- [ ] Supabase › Reports: uso de banco, storage e e-mails perto dos limites do plano
