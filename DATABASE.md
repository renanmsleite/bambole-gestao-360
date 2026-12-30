# DATABASE.md — Estrutura do banco

PostgreSQL (Supabase). Migrations em `supabase/migrations/`, aplicadas em ordem:

| Arquivo | Conteúdo |
|---|---|
| `…0100_core_tenancy.sql` | Empresas, unidades, perfis, vínculos, catálogo e matriz de permissões, funções de autorização, regras de governança |
| `…0200_business_core.sql` | Canais, marcas, clientes, produtos, estoque por unidade, vendas, itens, contas/categorias/lançamentos financeiros, campanhas, tarefas, metas, notificações, anexos |
| `…0300_audit_and_rls.sql` | Tabela e trigger de auditoria; RLS e políticas de todas as tabelas |
| `…0400_functions.sql` | RPCs de negócio (onboarding, venda, baixa, Central, busca, LGPD) e grants |
| `…0500_storage.sql` | Bucket privado `attachments` e políticas |
| `…0600_finance_enums.sql` | Novos status (`parcial`, `renegociado`) e grupos do DRE |
| `…0700_finance_tables.sql` | Fornecedores, centros de custo, operadoras e taxas, dívidas, renegociações, pagamentos, transferências, orçamento, extratos; RLS e auditoria |
| `…0800_finance_functions.sql` | View `v_financial_entries`, parcelamento, pagamentos, cancelamento, renegociação, dívidas, venda v2, transferências, conciliação |
| `…0900_finance_analytics.sql` | DRE, fluxo de caixa, endividamento, visão para inteligência, Central v2, busca |
| `…1000_finance_recalc_on_edit.sql` | Recalcular status ao alterar valor |
| `…1100_account_balances.sql` | Saldo por conta |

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
- **financial_groups** — grupos das contas da loja (ordem e `dre_group`). Cada linha é uma `financial_categories` com `group_id` e `position`.
- **daily_sales** — fechamento diário por unidade: maquininhas bruto e líquido, dinheiro e se a loja abriu. Base do Balanço (`get_store_balance`).
- **financial_categories** — com `dre_group` (receita, custo_mercadoria, despesa_operacional, despesa_financeira, investimento, retirada_socios, outros).
- **financial_entries** — contas a pagar/receber: `amount`, `fee_amount`, `due_date`, `competence_date`, `status`, `paid_at` (restrição: pago ⇔ `paid_at` preenchido), `sale_id`.
- **campaigns**, **tasks** (notifica o responsável por trigger), **sales_goals** (único por empresa+unidade+mês), **notifications**, **attachments**.

### Governança
- **audit_logs** — `table_name`, `record_id`, `action`, `actor_id`, `old_data`, `new_data`, `changed[]`. Inserção só por trigger; sem políticas de update/delete.

### Financeiro (v0.2.0)
- **suppliers**, **cost_centers** — fornecedores e centros de custo.
- **card_acquirers**, **card_fee_rules** — operadoras (prazos, antecipação, conta de depósito) e taxas por bandeira/parcelas.
- **financial_entries** (novos campos) — fornecedor, centro de custo, emissão, multa %/juros % ao mês, código de barras, documento, grupo de parcelas, renegociação de origem/destino, dívida, principal/juros da parcela, operadora/bandeira, `import_hash` (único).
- **financial_payments** — pagamentos integrais/parciais: abatido, juros, multa, desconto, `total_paid` gerado, divergência, conta. Triggers validam o saldo e recalculam o título.
- **account_transfers** — transferências entre contas próprias.
- **debts** — empréstimos, financiamentos, cartões, fornecedores, tributos (Price/SAC/sem juros, crítica).
- **renegotiations** — acordos (saldo original, novo total, parcelas).
- **financial_budgets** — orçamento mensal por categoria.
- **bank_statement_lines** — extratos importados (hash único, status, pagamento conciliado).
- **v_financial_entries** (view, `security_invoker`) — status de exibição, atraso, valor atualizado, data da venda, totais pagos, anexos.

### Compras (v0.3.0) — migração `20261129001200_purchasing.sql`
| Tabela | Conteúdo |
|---|---|
| `suppliers` (colunas novas) | razão social, WhatsApp, site, cidade/UF, condições comerciais, `payment_days smallint[]`, pedido mínimo, exclusividade regional |
| `supplier_brands`, `supplier_reps` | vínculos N:N fornecedor ↔ marca / representante |
| `sales_reps` | representantes comerciais |
| `collections`, `collection_brand_budgets` | coleções (estação, ano, janela de compra, lançamento, fim, orçamento) e verba por marca |
| `purchase_budgets` | orçamento de compras por mês e marca (`brand_id` nulo = teto geral); único por org/mês/marca |
| `purchase_orders` | pedido (código PC-0001, status, subtotal, desconto, frete, total gerado, prazos, base do prazo `pedido`/`entrega`, aprovação, cancelamento) |
| `purchase_order_items` | itens com tamanho, cor, SKU, custo, desconto %, custo líquido e total gerados, quantidade recebida, preço de venda |
| `deliveries`, `delivery_items` | recebimentos com NF, valor da nota, valor recebido e status de conferência |
| `negotiations` | negociações (tipo, status, economia, próximo passo) |
| `financial_entries.purchase_order_id` | vínculo título ↔ pedido; índice único `(purchase_order_id, installment_number)` para títulos não cancelados |

`organizations` ganhou `otb_coverage_months` (padrão 2) e `otb_default_cmv_pct` (padrão 50). O trigger `tg_po_guard` bloqueia alteração de pedido aprovado e de seus itens fora das RPCs do sistema.

RPCs de compras: `save_purchase_order`, `submit_purchase_order`, `approve_purchase_order` (definer, exige `compras.aprovacao`), `cancel_purchase_order`, `register_delivery` (definer), `set_otb_params`, `get_supplier_metrics`, `get_open_to_buy`.

### Comercial (v0.4.0) — migração `20261130001300_commercial.sql`
| Tabela | Conteúdo |
|---|---|
| `sellers` | vendedores (podem não ser usuários), comissão % |
| `sales` (colunas novas) | `salesperson_id`, `campaign_id`, `source` (manual/importacao/api), `external_id` (único por origem), `import_batch_id`, `time_known`, `credit_used` + `credit_return_id` (vale-troca), `finance_generated`, `stock_applied`, `cancelled_at`, `cancelled_reason` |
| `sale_items` (colunas novas) | `list_price` (preço de tabela), `category`, `sku`, `color`, `returned_qty` |
| `sales_channels.kind` | loja_fisica, whatsapp, ecommerce, outro |
| `products.category` | categoria do produto |
| `sale_returns`, `sale_return_items` | devoluções/trocas: valor rateado, reembolso, vale gerado (coluna gerada), retorno ao estoque por item |
| `stock_movements` | movimentos de estoque com motivo e referência |
| `commercial_goals` | metas por período (dia/semana/mês/ano) e dimensão (geral/vendedor/canal/marca/campanha); a mensal geral é espelhada em `sales_goals` |
| `business_calendar` | exceções do calendário (fechado/aberto) por empresa ou unidade |
| `store_traffic` | atendimentos por dia, unidade e canal (base da conversão) |
| `import_batches` | lotes de importação (planilha ou API) com contagens e erros |
| `financial_entries.sale_return_id` | vínculo do reembolso com a devolução |

RPCs: `register_sale` (manual), `create_sale_core` (interna, usada também pela importação), `cancel_sale(sale, motivo, estorno)`, `register_return`, `open_store_credits`, `import_sales`, `open_days`, `sales_window`, `get_commercial_overview`, `get_commercial_intelligence`, `get_goals_progress`, `get_commercial_report`. `dre_period`, `get_dre` e `get_command_center` foram recriadas para considerar devoluções. Políticas de INSERT direto em `sales`/`sale_items` foram removidas.

### Marketing (v0.5.0) — migração `20261130001500_marketing.sql`
| Tabela | Conteúdo |
|---|---|
| `campaigns` (colunas novas) | `stage` (ideia → analisada, cancelada), objetivo, público, condições, desconto máximo, meta, responsáveis, plano, aprovação, análise; `status` derivado do estágio |
| `campaign_brands`, `campaign_products`, `campaign_tasks` | marcas/produtos participantes (preço promocional) e cronograma/materiais |
| `marketing_plans` | planejamento mensal/trimestral/anual com orçamento e meta |
| `creative_pieces` | copys, roteiros, storyboards (`structured`), headlines, briefings; origem IA/manual; aprovação |
| `editorial_posts` | calendário editorial com fluxo ideia → publicado |
| `influencers`, `influencer_partnerships`, `influencer_deliverables` | cadastro, parcerias (paga/permuta), entregas e resultados |
| `vip_messages`, `vip_group_snapshots` | mensagens do Grupo VIP (validade da oferta, métricas do envio) e tamanho do grupo |
| `ad_campaigns`, `ad_results` | tráfego pago e resultados por período |
| `competitors`, `competitor_observations` | concorrência e observações com validade |
| `brand_guidelines` | guia da marca (cores e fontes em JSON); arquivos em `attachments` com `entity_type = 'brand_asset'` |
| `marketing_suggestions` | sugestões semanais salvas (IA) |
| `organizations` | `store_anniversary`, `marketing_min_margin_pct`, `stale_stock_days` |

Gatilhos: `tg_campaign_stage` (aprovação obrigatória para agendar/iniciar; só aprovador aprova) e `tg_marketing_approval` (peças, posts, mensagens VIP: aprovar exige `marketing.aprovacao`; publicado/enviado só a partir de aprovado). RPCs: `get_marketing_overview`, `get_campaign_results`, `get_marketing_radar`.

### CRM (v0.6.0) — migração `20261130001600_crm.sql`
| Tabela | Conteúdo |
|---|---|
| `customers` (colunas novas) | `registered_on`, `preferred_brand_ids`, `usual_sizes`, `interest_categories`, `preferred_contact`, `phone_digits`/`email_lower` (geradas, para deduplicação), `import_batch_id` |
| `customer_consents` | consentimento/recusa por canal e finalidade, origem e prova; imutável; sincroniza `customers.marketing_consent` |
| `customer_children` | dados mínimos da criança com `guardian_consent` obrigatório e finalidade fixa |
| `customer_interactions` | histórico de atendimento (canal, tipo, resumo, resultado, vendedor, tarefa) |
| `crm_tasks` | pós-venda, fila do dia e contatos manuais; produtos sugeridos; únicos por venda+tipo e por cliente+tipo+dia na fila |
| `crm_segments` | segmentos personalizados (regras em JSON) |
| `loyalty_programs`, `loyalty_coupons`, `loyalty_ledger` | regras, cupons e extrato de pontos/cashback/usos |
| `organizations` | `crm_new_days`, `crm_vip_min_spent`, `crm_recurrent_min_orders`, `crm_auto_post_sale`, `crm_thanks_days`, `crm_satisfaction_days` |

Permissões novas: `crm.importacao`, `crm.fidelidade`. Gatilhos: `tg_sales_post_sale`, `tg_sales_cancel_tasks`, `tg_sales_loyalty` (acúmulo/estorno), `tg_loyalty_program_guard` e `tg_loyalty_coupon_guard` (ativação só por proprietário), `tg_consents_sync`. RPCs: `crm_customer_stats`, `get_crm_overview`, `get_crm_opportunities`, `generate_crm_queue`, `import_customers`, `find_customer_duplicate`, `customer_consent_status`, `loyalty_balance`, `redeem_loyalty`; `anonymize_customer` passou a apagar crianças, preferências e resumos.

### Estoque (v0.7.0) — migração `20261130001700_stock.sql`
| Tabela | Conteúdo |
|---|---|
| `products` (colunas novas) | `barcode` (único), `supplier_id`, `collection_id`, `subcategory`, `model_code` (grade), `promo_price`, `promo_until`, `description`, `first_entry_on`, `import_batch_id`; `cost_price` passa a ser custo médio |
| `product_external_refs` | código do produto em cada sistema (ERP, e-commerce, Tray), único por origem |
| `stock_levels` | + `location` |
| `stock_movements` | novos motivos (entrada, saída, transferência, devolução ao fornecedor, inventário) e colunas `unit_cost`, `balance_after`, `notes` |
| `stock_operations` | cabeçalho das operações manuais (tipo, unidades, motivo, documento, fornecedor, cliente, responsável) |
| `stock_reservations` | reservas com validade e status |
| `stock_counts`, `stock_count_items` | inventários e contagens |
| `v_stock_availability` | saldo, reservado, disponível, mínimo e local por produto e unidade (security invoker) |
| `organizations` | `stock_target_coverage_days`, `stock_lead_time_days`, `stock_variable_cost_pct` |

Permissões novas: `estoque.ajuste`, `estoque.importacao`, `estoque.custos`. Funções: `apply_stock` (nova assinatura com custo e nota; a antiga delega), `register_stock_operation`, `open_stock_count`, `count_stock_item`, `close_stock_count`, `stock_product_metrics`, `get_stock_overview`, `get_stock_brands`, `get_stock_intelligence`, `stock_variable_cost_pct`, `import_products`; `register_delivery` recriada para entrar pelo núcleo. Gatilhos: `tg_stock_levels_trace` (alteração direta vira ajuste), `tg_reservation_guard`, `tg_products_delete_guard`.

### WhatsApp (v0.8.0) — migração `20261130001800_whatsapp.sql`
| Tabela | Conteúdo |
|---|---|
| `wa_settings` | dados não secretos da conta (nome, número exibido, Phone Number ID, WABA ID) e datas de verificação e último evento do webhook |
| `wa_conversations` | atendimento/oportunidade: cliente, telefone, origem (manual/api), etapa do funil, responsável, interesse, produtos, valor, retomada, motivo de perda, venda vinculada, marcos de tempo (janela, 1ª resposta), não lidas |
| `wa_stage_history` | mudanças de etapa |
| `wa_messages` | mensagens recebidas e enviadas (origem manual ou API, `wamid` único, status de entrega) |
| `wa_notes` | notas internas |
| `wa_labels`, `wa_conversation_labels` | etiquetas |
| `wa_quick_replies` | respostas rápidas com atalho |
| `wa_templates` | templates com categoria, variáveis e exemplos, status e ID na Meta |
| `wa_campaigns`, `wa_campaign_recipients` | campanhas com público filtrado por consentimento e situação de envio por cliente |
| `organizations` | `wa_assignment_mode`, `wa_recovery_days`, `wa_response_target_min` |
| `sellers` | + `wa_available` |

Permissões novas: `whatsapp.todos`, `whatsapp.campanhas`, `whatsapp.config`. Funções: `wa_visible`, `wa_can_send`, `wa_record_outbound`, `wa_ingest_webhook` (somente service role), `wa_set_recipients`, `wa_mark_recipient`, `get_wa_dashboard`, `get_wa_recovery`, `wa_template_vars`, `wa_anonymize_customer`; `anonymize_customer` recriada. Gatilhos: `tg_wa_conversation` (cliente, distribuição, histórico), `tg_wa_message` (janela, 1ª resposta, descadastro), `tg_wa_template_guard`, `tg_wa_campaign_guard`.

### Produtividade (v0.9.0) — migração `20261130001900_productivity.sql`
| Tabela | Conteúdo |
|---|---|
| `tasks` | `status` agora é texto com 7 valores; + departamento, projeto, `parent_id` (subtarefa), hora do prazo, `recurrence` (jsonb), `series_id`, origem, etiquetas, posição |
| `projects` | nome, descrição, departamento, dono, status, datas, cor, modelo, campanha vinculada |
| `task_checklist_items`, `task_comments`, `task_dependencies` | checklist, comentários e dependências (sem ciclos) |
| `calendar_events` | tipo, início/fim, dia inteiro, participantes, visibilidade, recorrência, antecedência do lembrete, projeto, fornecedor, `google_event_id` (futuro) |
| `notes` | anotações privadas ou compartilhadas, fixadas, por projeto |
| `reminders` | lembretes pessoais (tarefa ou evento opcional) |
| `inbox_items` | capturas rápidas, sugestão da IA e o que virou |
| `calendar_feed_tokens` | hash do token do feed ICS |

Funções: `next_occurrence`, `task_visible`, `is_member_of`, `process_due_reminders`, `daily_task_digest` (somente service role), `get_agenda`, `agenda_feed` (somente service role). Gatilhos: `tg_tasks_guard` (dependências, subtarefas), `tg_tasks_after_update` (recorrência, revisão, liberação), `tg_tasks_notify`, guarda de dependências, aviso de comentário, `tg_event_reminders`.

### Gestão de Pessoas (v0.10.0) — migração `20261130002000_people.sql`
| Tabela | Conteúdo |
|---|---|
| `job_roles` | cargos, departamento, responsabilidades, perfil de acesso sugerido |
| `employees` | ficha profissional; vínculo com `auth.users` e `sellers`, gestor, vínculo empregatício, situação, carga semanal |
| `employee_private` | dados pessoais (LGPD), 1:1 com a ficha; auditoria sem valores |
| `employee_compensation` | histórico salarial; auditoria sem valores |
| `shifts` | escala (trabalho, folga, treinamento), com guarda de sobreposição |
| `time_entries` | jornada administrativa; sem exclusão; ajustes e anulações com motivo |
| `time_off_requests` | folgas, férias, compensações e afastamentos; `days` calculado |
| `employee_goals` | metas individuais |
| `seller_attendances` | atendimentos por vendedor por dia (base da conversão) |
| `commission_closings` | fechamento mensal congelado + conta a pagar opcional; `sellers.commission_bonus_pct` adicionada |
| `training_tracks`, `training_lessons`, `training_progress` | Universidade (trilhas, aulas, progresso) |
| `training_assessments`, `training_attempts`, `training_assignments` | provas (gabarito restrito a editores), tentativas e atribuições |
| `performance_reviews` | avaliações, com média calculada |
| `employee_documents` | metadados de documentos; arquivos no bucket privado `hr-documents` |
| `announcements`, `announcement_reads` | comunicados e leituras/ciência |
| `checklist_templates`, `checklist_template_items`, `checklist_runs`, `checklist_run_items` | checklists: modelos, execuções do dia e itens |

Funções: `perm_of` e `notify_perm` (internas), `tg_audit_private`, `employee_is_me`, `my_employee`, `get_timesheet`, `compute_commissions`, `close_commission`, `reopen_commission`, `get_team_performance`, `track_visible`, `get_assessment`, `submit_assessment`, `hr_doc_visible` (também usada na política do bucket), `announcement_for`, `can_run_checklist`, `start_checklist`, `generate_checklist_runs` (cron).

### E-commerce e Biblioteca (v0.11.0) — migração `20261201002100_ecommerce_library.sql`
| Tabela | Conteúdo |
|---|---|
| `ecommerce_settings` | loja, unidade de estoque, reserva, status pagos/enviados/cancelados, taxas por forma de pagamento, horas para abandono, envio automático |
| `ecommerce_connections` | estado da conexão com a Tray (sem tokens) |
| `ecommerce_credentials`, `ecommerce_oauth_states` | tokens e estados OAuth; RLS sem políticas (só o service role) |
| `ecommerce_categories` | categorias com SEO e código na Tray |
| `ecommerce_products`, `ecommerce_product_variants` | anúncios (conteúdo, SEO, características, relacionados) e vínculo com os produtos do estoque e as variações da Tray |
| `ecommerce_photos` | fotos (dimensões; `standard_ok` calculado para 1000×1000), capa e ordem; bucket privado `ecommerce-photos` |
| `ecommerce_ai_suggestions` | sugestões com os fatos usados e os avisos da checagem |
| `ecommerce_orders`, `ecommerce_order_items` | pedidos normalizados (grupo de status, taxa estimada, custo real do frete, rastreio, baixa de estoque) e itens vinculados |
| `ecommerce_carts`, `ecommerce_coupons`, `ecommerce_traffic` | carrinhos, cupons, sessões por dia |
| `ecommerce_sync_runs`, `ecommerce_webhook_events` | histórico de sincronizações e notificações |
| `library_folders` | árvore de pastas; restrição por perfil ou pessoa; vínculo futuro com o Drive |
| `library_files` | metadados (categoria, departamento, marca, campanha, data, etiquetas, responsável, privacidade, versão atual, `search_norm`) |
| `library_file_versions` | versões numeradas; bucket privado `library` (`org/arquivo/…`) |
| `library_activity` | histórico de alterações, acessos e permissões |

Funções: `ecommerce_status_group`, `ecommerce_reconcile_order_stock`, `ecommerce_upsert_order` e `ecommerce_stock_to_push` (somente service role), `ecommerce_cart_status`, `get_ecommerce_dashboard`, `library_folder_access` (restrição herdada), `library_file_readable`, `library_file_editable`, `library_path_readable` (política do bucket), `library_norm`, `library_restore_version`, `library_log`.

### Espaço dos Sócios (v0.12.0) — migração `20261201002200_partners.sql`
- `partner_access` (sócios autorizados; escrita só por `partner_authorize`/`partner_revoke` e pelo gatilho de criação da empresa), `partner_audit` (auditoria do módulo com valores, legível só pelos sócios).
- `partners` (participação, soma ≤ 100% por gatilho), `partner_movements` (aporte, retirada, pró-labore, distribuição, empréstimo e devolução; vínculo opcional com `financial_entries`).
- `business_assets` (bens cadastrados).
- `strategic_objectives`, `strategic_goals` (anual/trimestral/mensal, check do início do período), `kpis`, `kpi_values`, `action_plans` (5W2H), `swot_items`, `growth_projects`.
- `growth_stages` (semeada com 6 etapas em cada empresa, também nas novas), `decision_log` (gatilho de `reviewed_at`), `expansion_simulations` (`inputs` com as chaves pessimista/base/otimista).
- `financial_categories` ganhou `partner_kind` (categoria de movimentação de sócio; "Pró-labore" e "Retirada de sócios" marcadas) e `is_marketing`.
- Funções: `is_partner(org)` (security definer: proprietário ativo + acesso não revogado), `partner_authorize`, `partner_revoke`, `partner_register_movement`, `partner_period_metrics`, `partner_balance_position`, `partner_owner_flows`, `get_partner_panel`, `get_growth_status`. Todas recusam quem não é sócio.
- RLS: todas as tabelas do módulo com política única por `is_partner(org_id)`; `partner_movements` não permite excluir movimentação vinculada a título.

### Inteligência Bambolê (v0.13.0) — migração `20261202002300_intelligence.sql`
- Permissões `ia.conselho`, `ia.relatorios`, `ia.memoria`, `ia.configuracoes`. `tasks.source` aceita `ia`.
- `ai_settings` (por empresa: ativação, modelo, orçamento, limite diário, preços, rotinas, limiares dos alertas), `ai_usage` (registro de chamadas; cada pessoa vê o seu, a gestão vê todos).
- `ai_conversations`, `ai_messages` (privadas), `ai_council_sessions` (privadas de quem pediu), `ai_reports` (único por tipo e período), `ai_alerts` (um por regra; pessoas só mudam estado e tarefa vinculada), `knowledge_entries` (memória com auditoria).
- Funções: `ai_budget(org)`, `ai_refresh_alerts(org)` (12 regras), `ai_report_facts(org, kind, ref)`; auxiliares internas sem acesso direto: `ai_cash_balance`, `ai_revenue`, `ai_workdays`.
- RLS: alertas visíveis com `ia` e a permissão do módulo do alerta; relatórios com `ia.relatorios`; memória com `ia` (restritos com `ia.memoria`).

### Central de integrações (v0.14.0) — migração `20261202002400_integrations.sql`
- Permissão `integracoes`. `integration_connections` (estado por empresa e integração; gatilho impede que usuários marquem "conectada" ou alterem cursores e carimbos), `integration_secrets` (cifrado, sem políticas), `integration_runs` (histórico), `integration_events` (caixa de entrada de webhooks, única por empresa, origem e chave de idempotência), `integration_record_map` (vínculo externo ↔ interno, hash de conteúdo), `integration_import_mappings` (mapeamentos de colunas).
- `card_settlements` (liquidações de operadoras, única por empresa, operadora e chave) e `card_settlements_match(org)` (conciliação).
- `instagram_media`, `instagram_account_daily`, `canva_designs`; `ad_campaigns.external_id` (índice único por plataforma); índice único de `calendar_events.google_event_id`.
- `integration_ingest(org, provider, type, data)`: só service role; executa eventos assinados com as permissões de quem autorizou.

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
| `create_financial_entries(jsonb)` | invoker | Títulos com parcelamento e importação (hash) |
| `register_payment(...)` | invoker | Pagamento integral/parcial, encargos, divergência |
| `cancel_entry(id, motivo)` | invoker | Só sem pagamentos |
| `renegotiate_entries(jsonb)` | invoker + checagem | Títulos → acordo com juros rateados |
| `create_debt(jsonb)` | invoker | Dívida + cronograma + captação opcional |
| `transfer_between_accounts(...)` | invoker | — |
| `card_fee_for(...)` | definer | Taxa aplicável |
| `reconciliation_suggestions(org, conta)` / `reconcile_line(...)` | invoker | Conciliação |
| `dre_period(...)` / `get_dre(...)` | invoker + `financeiro.dre` | DRE competência/caixa |
| `get_cash_flow(...)` | invoker + `financeiro` | Realizado, projeções, diário |
| `get_debt_overview(org, hoje)` | invoker | Saldo devedor, evolução, cronograma, obrigações |
| `get_finance_overview(org, unidade, hoje)` | invoker | Dados para os alertas |
| `account_balances(org)` | invoker | Saldo por conta |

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
| tabelas do Espaço dos Sócios | `is_partner(org)` | `is_partner(org)` (ignora `has_perm`) |
| ai_alerts | `ia.view` + permissão do módulo do alerta | só estado (mesma regra) |
| ai_reports | `ia.relatorios.view` | `ia.relatorios.*` |
| ai_conversations / ai_messages / ai_council_sessions | dono | dono |
| knowledge_entries | `ia.view` (restritos: `ia.memoria.view`) | `ia.memoria.*` |
| integration_connections / runs / events / record_map | `integracoes.view` | só configurações (`integracoes.edit`); estado pelo servidor |
| integration_secrets | ninguém | ninguém (service role) |
| card_settlements | `financeiro.view` | `financeiro.*` |
| instagram_media / canva_designs | `marketing.view` | servidor |

## Testes

`npm run test:db` cria um PostgreSQL em memória, simula `auth`/`storage` do Supabase, aplica as migrations reais e verifica isolamento entre empresas, permissões por perfil, exceções individuais, governança de proprietários, geração de recebíveis, cálculos da Central, auditoria, notificações, LGPD e busca.

### Endurecimento (v0.15.0) — migração `20261202002500_hardening.sql`
| Objeto | Descrição |
|---|---|
| Privilégios | `EXECUTE` revogado de `PUBLIC`/`anon` em todas as funções de `public`; `seed_*` revogadas de `authenticated`; privilégios padrão sem `PUBLIC`/`anon` |
| `performance_reviews_update` | WITH CHECK igual ao USING; avaliador precisa ser membro; gatilho `tg_review_immutable` (colaborador imutável) |
| `ai_usage` | sem política de INSERT (registro só pelo service role) |
| `card_settlements` | gatilho de auditoria `tg_audit` |
| `default_account_for(org, unit, método)` | conta padrão por forma de pagamento |
| `tg_entries_sale_account` | antes do insert em `financial_entries`: conta das vendas à vista, estornos e reembolsos |
| `platform_settings` | linha única; `allow_org_creation` (padrão `false`); RLS sem políticas |
| `tg_org_creation_gate` | bloqueia nova empresa depois da primeira quando `allow_org_creation = false` |

### Cashback (v0.16.0) — migração `20261203002600_cashback.sql`
| Objeto | Descrição |
|---|---|
| `sales.cashback_used` | parte do `discount` paga com cashback (`cashback_used <= discount`) |
| `loyalty_ledger.kind` | novo tipo `cashback_restituido` (cashback devolvido em cancelamento/devolução) |
| `cashback_position(cliente, data)` | saldo por lotes (FIFO por vencimento): disponível, vence em 7 dias, próximo vencimento, débito |
| `loyalty_balance` | cashback passa a vir de `cashback_position` |
| `cashback_for_sale(cliente)` | saldo e limite para a tela do caixa (`comercial.create`) |
| `register_sale` | aceita `cashback_used`: valida programa ativo, cliente, saldo e limite; soma ao desconto; grava `cashback_uso` ligado à venda |
| `tg_loyalty_no_loose_cashback` | bloqueia `cashback_uso` sem venda |
| `tg_sales_loyalty` | cancelamento estorna o ganho líquido e restitui o usado |
| `tg_returns_loyalty` | devolução: estorno e restituição proporcionais |
| `cashback_liability(org)` | passivo de cashback por cliente (`crm.fidelidade` ou `financeiro` view) |

### Histórico financeiro (v0.18.0) — migração `20261204002700_finance_history_import.sql`
| Objeto | Descrição |
|---|---|
| `import_financial_titles(org, linhas)` | grava o lote de títulos (até 2.000) numa chamada, via `create_financial_entries`; linhas com `paid`/`paid_at`/`account_id` entram liquidadas; `import_hash` repetido é ignorado. Exige `financeiro.importacao` (create) |

### Permutas das influencers (v0.19.0) — migração `20261205002800_influencer_barter.sql`
| Objeto | Descrição |
|---|---|
| `influencer_barter_moves` | retiradas de produtos e créditos extras por influencer (data, tipo, valor > 0, descrição, pacote opcional); RLS do Marketing; auditoria |
| `tg_barter_move_consistency` | influencer e pacote precisam ser da mesma empresa e o pacote, da mesma influencer |

### Importação das permutas (v0.20.0) — migração `20261205002900_influencer_barter_import.sql`
| Objeto | Descrição |
|---|---|
| `import_hash` em `influencer_partnerships`, `influencer_deliverables`, `influencer_barter_moves` | chave única por empresa para não duplicar importações |
| `import_influencer_barter(org, linhas)` | grava o lote (até 3.000): cria influencers novas, pacotes, divulgações e movimentos ligados ao pacote da data; devolve contagens e erros por linha. Exige `marketing` (create) |
