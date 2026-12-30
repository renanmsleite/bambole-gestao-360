# Bambolê - Gestão 360°

> Toda a Bambolê. Em um só lugar.

Plataforma de gestão da Bambolê, loja de moda infantil.
📍 Complexo Terraço – Av. Clotilde Verri, 423, Nova Jaboticabal - Piso Térreo

**Stack:** Next.js 16 (App Router) · TypeScript · Tailwind CSS 4 · componentes no padrão shadcn/ui (Radix) · Lucide · Recharts · Supabase (PostgreSQL, Auth, Storage, RLS) · Claude API · Vercel.

---

## 1. Pré-requisitos

- Node.js 20 ou superior
- Uma conta no [Supabase](https://supabase.com) (plano gratuito serve para começar)
- Uma conta na [Vercel](https://vercel.com) para publicar (opcional no início)
- Uma chave da [Claude API](https://console.anthropic.com) para a Inteligência Bambolê (opcional)

## 2. Criar o banco no Supabase

1. Crie um projeto em supabase.com. **Região: South America (São Paulo).** Guarde a senha do banco.
2. Aplique as migrations, **na ordem**, por um destes caminhos:
   - **Supabase CLI (recomendado):**
     ```bash
     npx supabase login
     npx supabase link --project-ref SEU_PROJECT_REF
     npx supabase db push
     ```
   - **Painel:** abra *SQL Editor* e execute, um por vez e em ordem, os arquivos de `supabase/migrations/`.
3. Em *Authentication › URL Configuration*:
   - **Site URL:** a URL da aplicação (ex.: `https://gestao.voudebambole.com.br` ou `http://localhost:3000`)
   - **Redirect URLs:** adicione `SUA_URL/auth/callback`
4. Em *Authentication › Emails*, configure um SMTP próprio (Resend, Brevo, SES…). O SMTP padrão do Supabase tem limite baixo de envios e a recuperação de senha depende dele. Criar login em Configurações › Usuários não usa e-mail.

> **Atualização v0.25.0:** rode `20261230003300_store_erp.sql` e `20261230003400_bill_alerts.sql` e configure `CRON_SECRET` na Vercel (avisos de boletos) antes de publicar.

> **Atualização v0.24.0:** rode `supabase/migrations/20261230003200_store_finance.sql` (só acrescenta) antes de publicar. O menu virou o gestor financeiro da loja; as telas do cockpit estão em Configurações › Arquivo.

> **Atualização v0.23.0:** rode `supabase/migrations/20261220003100_cockpit_kommo.sql` (só acrescenta tabelas e uma coluna). O menu virou o cockpit diário (Hoje, WhatsApp/Kommo, Conteúdo, Tráfego, Estoque crítico); os demais módulos estão em Configurações › Arquivo. Para o WhatsApp/Kommo, conecte o Kommo em Configurações › Integrações (guia em `docs/INTEGRACOES.md`).
>
> **Atualização v0.22.0:** rode `supabase/migrations/20261219003000_api_keys.sql`. Nova aba Configurações › IAs e API para conectar Claude, ChatGPT, Muse e n8n por API. Exige `SUPABASE_SERVICE_ROLE_KEY` e `INTEGRATIONS_ENCRYPTION_KEY` (já usadas pelas integrações) e o login por e-mail e senha ativo no Supabase. Guia: `docs/API_IA.md`.
>
> **Atualização v0.20.0:** rode `supabase/migrations/20261205002900_influencer_barter_import.sql`.
>
> **Atualização v0.19.0:** rode `supabase/migrations/20261205002800_influencer_barter.sql`. Nova aba Marketing › Permutas das influencers.
>
> **Atualização v0.18.0:** rode `supabase/migrations/20261204002700_finance_history_import.sql`. Nova tela Financeiro › Importar histórico.
>
> **Atualização v0.17.0:** app instalável (PWA). Sem migração. Para instalar: no celular, abra o sistema e use "Instalar app" no menu do perfil (no iPhone, pelo Safari: Compartilhar › Adicionar à Tela de Início).
>
> **Atualização v0.16.0:** rode `supabase/migrations/20261203002600_cashback.sql` (cashback no caixa, passivo e saldo por lotes). As regras ficam em Clientes › Fidelidade e só valem depois que um proprietário ativa.
>
> **Atualização v0.15.0:** rode `supabase/migrations/20261202002500_hardening.sql` (endurecimento pós-auditoria) e siga `docs/CHECKLIST_PRODUCAO.md`. O cadastro público fica fechado: para o primeiro acesso de uma instalação nova, defina `ALLOW_PUBLIC_SIGNUP=true`, crie a conta e remova a variável; no Supabase, desligue "Allow new users to sign up".
>
> **Atualização v0.14.0:** rode também `supabase/migrations/20261202002400_integrations.sql` (Central de integrações) e cadastre `INTEGRATIONS_ENCRYPTION_KEY` (`openssl rand -base64 32`). Google, Canva e demais conexões: veja `docs/INTEGRACOES.md`.
>
> **Atualização v0.13.0:** rode também `supabase/migrations/20261202002300_intelligence.sql` (Inteligência Bambolê). Para as respostas da IA, cadastre `ANTHROPIC_API_KEY`; para alertas e relatórios automáticos, `CRON_SECRET`. Orçamento e limites ficam em Inteligência › Configurações.
>
> **Atualização v0.12.0:** rode também `supabase/migrations/20261201002200_partners.sql` (Espaço dos Sócios). Os proprietários atuais já entram como sócios autorizados; outros proprietários são autorizados em Espaço dos Sócios › Acesso e auditoria.
>
> **Atualização v0.11.0:** rode também `supabase/migrations/20261201002100_ecommerce_library.sql` (cria os buckets privados `library` e `ecommerce-photos`). Para conectar a Tray, cadastre `TRAY_CONSUMER_KEY`, `TRAY_CONSUMER_SECRET` e `TRAY_WEBHOOK_TOKEN` (veja E-commerce › Integrações).
>
> **Atualização v0.10.0:** rode também `supabase/migrations/20261130002000_people.sql` (cria o bucket privado `hr-documents` e as permissões da Equipe). O cron diário passa a gerar os checklists do dia.
>
> **Atualização v0.9.0:** rode também `supabase/migrations/20261130001900_productivity.sql` e cadastre `CRON_SECRET` na Vercel (o cron diário está em `vercel.json`).
>
> **Atualização v0.8.0:** rode também `supabase/migrations/20261130001800_whatsapp.sql`. Para ativar a API oficial do WhatsApp, siga `docs/WHATSAPP_ATIVACAO.md`.
>
> **Atualização v0.7.0:** rode também `supabase/migrations/20261130001700_stock.sql`.
>
> **Atualização v0.6.0:** rode também `supabase/migrations/20261130001600_crm.sql`.
>
> **Atualização v0.5.0:** rode também `supabase/migrations/20261130001500_marketing.sql`.
>
> **Atualização v0.4.0:** rode também `supabase/migrations/20261130001300_commercial.sql` e `20261130001400_memberships_profiles_fk.sql`.
>
> **Atualização v0.3.0:** em bancos já criados, rode também `supabase/migrations/20261129001200_purchasing.sql` no SQL Editor.

## 3. Variáveis de ambiente

Copie `.env.example` para `.env.local` e preencha (em *Project Settings › API*):

| Variável | Onde fica | Observação |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | navegador + servidor | URL do projeto |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | navegador + servidor | Pública por design; a proteção é o RLS |
| `SUPABASE_SERVICE_ROLE_KEY` | **somente servidor** | Convites, rotinas agendadas e integrações (cofre de credenciais, webhooks). Nunca expor. |
| `NEXT_PUBLIC_SITE_URL` | servidor | Base dos links de e-mail |
| `ANTHROPIC_API_KEY` | **somente servidor** | Inteligência Bambolê |
| `ANTHROPIC_MODEL` | servidor | Padrão `claude-sonnet-5-5` |
| `TRAY_CONSUMER_KEY` / `TRAY_CONSUMER_SECRET` | **somente servidor** | Chaves do aplicativo Tray (enviadas pela Tray ao parceiro). |
| `TRAY_WEBHOOK_TOKEN` | **somente servidor** | Token da URL de notificações `/api/ecommerce/tray/webhook?token=…`. |
| `CRON_SECRET` | **somente servidor** | Protege `/api/cron/daily` e `/api/integracoes/tick`. Gere com `openssl rand -hex 32`. |
| `INTEGRATIONS_ENCRYPTION_KEY` | **somente servidor** | Cifra as credenciais das integrações (32 bytes, `openssl rand -base64 32`). Não troque depois de salvar credenciais. |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | **somente servidor** | OAuth do Google (Drive e Calendar). |
| `CANVA_CLIENT_ID` / `CANVA_CLIENT_SECRET` | **somente servidor** | Integração Canva Connect. |
| `META_GRAPH_VERSION` | servidor | Versão da Graph API (padrão v25.0). |

## 4. Rodar localmente

```bash
npm install
npm run dev        # http://localhost:3000
```

Primeiro acesso:
1. Acesse `/cadastro`, crie a conta do proprietário e confirme o e-mail.
2. Na tela de configuração inicial, crie a empresa e a primeira unidade.
3. **Depois disso, desative o cadastro aberto** em *Authentication › Providers › Email › Allow new users to sign up*. Os demais usuários entram por convite (Configurações › Usuários).
4. Em Configurações: informe saldos iniciais das contas, taxas de cartão, dias de funcionamento e a meta do mês.
5. No Financeiro: cadastre operadoras de cartão e taxas (Recebíveis de cartão), fornecedores (Despesas), dívidas existentes (Endividamento) e importe as contas a pagar em aberto (planilha modelo disponível na tela de importação).

## 5. Publicar na Vercel

1. Suba o repositório para o GitHub (privado).
2. Na Vercel: *Add New › Project*, importe o repositório.
3. Cadastre as variáveis de ambiente da seção 3 (Production e Preview).
4. Deploy. Atualize *Site URL* e *Redirect URLs* no Supabase com o domínio final.

## 6. Scripts

| Comando | O que faz |
|---|---|
| `npm run dev` | Desenvolvimento |
| `npm run build` | Build de produção |
| `npm run typecheck` | Checagem de tipos |
| `npm run lint` | ESLint |
| `npm test` | Todos os testes |
| `npm run test:db` | Testes de banco: aplica as migrations reais num PostgreSQL em memória (PGlite) e valida RLS, permissões, auditoria e cálculos |
| `npm run test:unit` | Regras de negócio (metas, períodos, alertas, simuladores, inteligência financeira, importação CSV/XLSX) |

## 7. Estrutura

```
supabase/migrations/   Banco: tabelas, RLS, auditoria e funções (fonte da verdade)
src/app/               Rotas (App Router)
  (auth)/              Login, cadastro, recuperação de senha
  (app)/               Área autenticada: Central, módulos, configurações
  api/ai/              Proxy seguro para a Claude API
src/components/        UI (design system), layout, formulários, IA
src/modules/           Lógica por departamento (server actions + componentes)
src/lib/               Regras de negócio puras, formatação, sessão, Supabase
tests/                 db/ (PGlite) e unit/
docs/DESIGN_SYSTEM.md  Tokens, paleta e regras visuais
```

Documentação: [PROJECT.md](PROJECT.md) · [DATABASE.md](DATABASE.md) · [BUSINESS_RULES.md](BUSINESS_RULES.md) · [ROADMAP.md](ROADMAP.md) · [CHANGELOG.md](CHANGELOG.md)
