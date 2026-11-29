# DATABASE.md — Estrutura do banco

PostgreSQL (Supabase). Migrations em `supabase/migrations/`, aplicadas em ordem:

| Arquivo | Conteúdo |
|---|---|
| `…0100_core_tenancy.sql` | Empresas, unidades, perfis, vínculos, catálogo e matriz de permissões, funções de autorização, regras de governança |
| `…0200_business_core.sql` | Canais, marcas, clientes, produtos, estoque por unidade, vendas, itens, contas/categorias/lançamentos financeiros, campanhas, tarefas, metas, notificações, anexos |
| `…0300_audit_and_rls.sql` | Tabela e trigger de auditoria; RLS e políticas de todas as tabelas |
| `…0400_functions.sql` | RPCs de negócio (onboarding, venda, baixa, Central, busca, LGPD) e grants |
| `…0500_storage.sql` | Bucket privado `attachments` e políticas |

## Diagrama (simplificado)

```
organizations ─┬─< units ─────────────┐
               ├─< memberships >── auth.users ── profiles
               │      └─< member_permissions
               ├─< role_permissions >── permission_catalog
               ├─< sales_channels, brands
               ├─< customers
               ├─< products ─< stock_levels >── units
               ├─< sales ─< sale_items           (sales.unit_id → units)
               │     └─< financial_entries (recebíveis gerados)
               ├─< financial_accounts, financial_categories
               ├─< financial_entries
               ├─< campaigns, tasks, sales_goals, notifications, attachments
               └─< audit_logs
```

## Tabelas

### Núcleo
- **organizations** — empresa. Parâmetros operacionais: `timezone`, `working_weekdays` (ISO 1–7), `active_customer_days`, `card_fee_debit_pct`, `card_fee_credit_pct`, `card_debit_days`, `card_credit_days`.
- **units** — lojas da empresa (`active` para desativar sem perder histórico).
- **profiles** — espelho de `auth.users` criado por trigger (`handle_new_user`).
- **memberships** — usuário × empresa: `role` (`app_role`), `unit_id` (nulo = todas), `active`.
- **permission_catalog** — chaves de permissão por módulo e funcionalidade (ex.: `financeiro`, `central.financeiro`, `configuracoes.usuarios`).
- **role_permissions** — matriz padrão por perfil e empresa (ver/criar/editar/excluir/exportar).
- **member_permissions** — exceções individuais (null = herda do perfil).

### Negócio
- **sales_channels**, **brands** — cadastros de referência.
- **customers** — responsável adulto; `marketing_consent`/`consent_at`; `anonymized_at`.
- **products**, **stock_levels** — produto por empresa, quantidade por unidade.
- **sales** — `subtotal`, `discount`, `total` (coluna gerada), `payment_method`, `installments`, `status` (`concluida`/`cancelada`).
- **sale_items** — `brand_id`, `quantity`, `unit_price`, `unit_cost` (opcional, para CMV), `total` gerado.
- **financial_accounts** — caixas e bancos com `opening_balance`.
- **financial_categories** — com `dre_group` (receita, custo_mercadoria, despesa_operacional, despesa_financeira, investimento, retirada_socios, outros).
- **financial_entries** — contas a pagar/receber: `amount`, `fee_amount`, `due_date`, `competence_date`, `status`, `paid_at` (restrição: pago ⇔ `paid_at` preenchido), `sale_id`.
- **campaigns**, **tasks** (notifica o responsável por trigger), **sales_goals** (único por empresa+unidade+mês), **notifications**, **attachments**.

### Governança
- **audit_logs** — `table_name`, `record_id`, `action`, `actor_id`, `old_data`, `new_data`, `changed[]`. Inserção só por trigger; sem políticas de update/delete.

## Funções de autorização

| Função | Uso |
|---|---|
| `is_member(org)` | vínculo ativo |
| `has_perm(org, key, action)` | proprietário → sempre; senão exceção individual → padrão do perfil → falso |
| `can_access_unit(org, unit)` | vínculo sem unidade acessa todas |
| `shares_org_with(user)` | visibilidade de perfis da equipe |
| `my_permissions(org)` | matriz efetiva para a interface |

## RPCs

| Função | Segurança | Descrição |
|---|---|---|
| `create_organization(name, unit, address, seed_brands)` | definer | Onboarding: empresa, unidade, proprietário, permissões, canais, marcas, categorias, conta caixa |
| `add_member(org, user, role, unit, job)` | invoker | Vínculo (RLS + regras de proprietário) |
| `register_sale(jsonb)` | definer + checagem explícita | Venda + itens + recebíveis (líquidos de taxa, por parcela) |
| `cancel_sale(sale, reason)` | definer + checagem | Cancela venda e recebíveis pendentes |
| `settle_entry(entry, date, amount)` | invoker | Baixa de lançamento |
| `anonymize_customer(id)` | invoker | LGPD |
| `get_command_center(org, unit, today, from, to)` | invoker | Todos os indicadores da Central em JSON |
| `global_search(org, query, limit)` | invoker | Busca respeitando RLS |
| `mark_all_notifications_read(org)` | invoker | — |

## Políticas (resumo)

| Tabela | Ver | Criar/editar/excluir |
|---|---|---|
| organizations | membro | `configuracoes.edit` (sem insert direto) |
| units, sales_channels, brands | membro | `configuracoes.*` |
| memberships | membros da empresa | `configuracoes.usuarios.*` + regras de governança |
| customers | `crm.view` + unidade | `crm.*` |
| sales / sale_items | `comercial.view` + unidade | `comercial.*` |
| financial_* | `financeiro.view` (+ unidade) | `financeiro.*` |
| products / stock_levels | `estoque.view` | `estoque.*` |
| campaigns | `marketing.view` | `marketing.*` |
| tasks | `agenda.view` ou responsável | `agenda.*` ou responsável (editar) |
| sales_goals | `central.view` ou `configuracoes.metas.view` | `configuracoes.metas.*` |
| notifications | dono | dono |
| audit_logs | `configuracoes.auditoria.view` | ninguém |

## Testes

`npm run test:db` cria um PostgreSQL em memória, simula `auth`/`storage` do Supabase, aplica as migrations reais e verifica isolamento entre empresas, permissões por perfil, exceções individuais, governança de proprietários, geração de recebíveis, cálculos da Central, auditoria, notificações, LGPD e busca.
