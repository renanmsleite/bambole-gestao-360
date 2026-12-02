-- =====================================================================
-- Bambolê - Gestão 360° — 0023: Inteligência Bambolê
-- =====================================================================
-- Conselho estratégico virtual: configurações e controle de custos, registro
-- de uso, conversas (privadas por pessoa), sessões do conselho, relatórios
-- executivos (diário e semanal), alertas proativos por regras sobre dados
-- reais e memória empresarial editável.
-- A IA consulta dados SEMPRE com a sessão de quem pergunta (RLS e has_perm);
-- relatórios e alertas são calculados aqui, por regras, sem IA.
-- =====================================================================

insert into public.permission_catalog (key, module, label, description, sort_order) values
  ('ia.conselho',      'ia', 'Conselho estratégico',          'Pedir análises conjuntas dos especialistas virtuais', 141),
  ('ia.relatorios',    'ia', 'Relatórios executivos',         'Ver e gerar os relatórios diário e semanal (contêm dados financeiros e comerciais)', 142),
  ('ia.memoria',       'ia', 'Memória empresarial',           'Editar a base de conhecimento e ver itens restritos', 143),
  ('ia.configuracoes', 'ia', 'Configurações e custos da IA',  'Orçamento, limites, rotinas automáticas, alertas e registro de uso', 144)
on conflict (key) do nothing;

create or replace function public.seed_ai_permissions(p_org uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  insert into role_permissions (org_id, role, permission_key, can_view, can_create, can_edit, can_delete, can_export) values
    (p_org, 'administrador', 'ia.conselho',      true, true, true, true, true),
    (p_org, 'administrador', 'ia.relatorios',    true, true, true, true, true),
    (p_org, 'administrador', 'ia.memoria',       true, true, true, true, true),
    (p_org, 'administrador', 'ia.configuracoes', true, true, true, true, true),
    (p_org, 'financeiro',    'ia.relatorios',    true, false, false, false, true)
  on conflict (org_id, role, permission_key) do nothing;
  insert into ai_settings (org_id) values (p_org) on conflict do nothing;
end $$;

-- Tarefas criadas a partir de recomendações da IA
alter table public.tasks drop constraint if exists tasks_source_check;
alter table public.tasks add constraint tasks_source_check check (source in ('manual','caixa_entrada','recorrente','modelo','modulo','ia'));

-- ---------------------------------------------------------------------
-- Configurações e controle de custos
-- ---------------------------------------------------------------------
create table public.ai_settings (
  org_id               uuid primary key references public.organizations(id) on delete cascade,
  enabled              boolean not null default true,
  model                text check (model is null or model ~ '^[a-z0-9.\-]{3,60}$'),
  monthly_budget_usd   numeric(10,2) not null default 25 check (monthly_budget_usd between 0 and 10000),
  user_daily_limit     integer not null default 40 check (user_daily_limit between 0 and 1000),
  price_input_mtok     numeric(8,3) not null default 3 check (price_input_mtok >= 0),
  price_output_mtok    numeric(8,3) not null default 15 check (price_output_mtok >= 0),
  daily_report         boolean not null default false,
  weekly_report        boolean not null default false,
  weekly_weekday       smallint not null default 1 check (weekly_weekday between 0 and 6),
  report_ai_analysis   boolean not null default true,
  report_recipients    uuid[] not null default '{}',
  alerts_enabled       boolean not null default true,
  min_cash             numeric(14,2) not null default 0,
  revenue_drop_pct     numeric(5,2) not null default 20 check (revenue_drop_pct between 1 and 90),
  min_margin_pct       numeric(5,2) not null default 45 check (min_margin_pct between 0 and 95),
  inactive_days        integer not null default 120 check (inactive_days between 30 and 720),
  campaign_days        integer not null default 14 check (campaign_days between 1 and 90),
  updated_at           timestamptz not null default now()
);

do $$ declare o uuid; begin for o in select id from public.organizations loop perform public.seed_ai_permissions(o); end loop; end $$;
create or replace function public.tg_org_ai_seed() returns trigger language plpgsql security definer set search_path = public as $$
begin perform seed_ai_permissions(new.id); return new; end $$;
create trigger organizations_ai_seed after insert on public.organizations for each row execute function public.tg_org_ai_seed();

create table public.ai_usage (
  id             bigint generated always as identity primary key,
  org_id         uuid not null references public.organizations(id) on delete cascade,
  user_id        uuid references auth.users(id) on delete set null,
  feature        text not null check (feature in ('assistente','especialista','conselho','relatorio_diario','relatorio_semanal','modulo')),
  specialist     text,
  model          text,
  input_tokens   integer not null default 0,
  output_tokens  integer not null default 0,
  cost_usd       numeric(12,6) not null default 0,
  status         text not null check (status in ('ok','erro','bloqueado','sem_chave')),
  error          text check (error is null or char_length(error) <= 300),
  scopes         text[] not null default '{}',
  question       text check (question is null or char_length(question) <= 300),
  duration_ms    integer,
  created_at     timestamptz not null default now()
);
create index ai_usage_org on public.ai_usage(org_id, created_at desc);
create index ai_usage_user on public.ai_usage(org_id, user_id, created_at desc);

-- Situação do orçamento para a pessoa que chama (ou da empresa, para a rotina automática)
create or replace function public.ai_budget(p_org uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare s ai_settings; v_tz text; v_month numeric; v_today int := 0; v_start timestamptz; v_day timestamptz;
begin
  if auth.uid() is not null and not is_member(p_org) then raise exception 'Sem acesso.' using errcode = '42501'; end if;
  select * into s from ai_settings where org_id = p_org;
  if not found then insert into ai_settings (org_id) values (p_org) returning * into s; end if;
  select timezone into v_tz from organizations where id = p_org;
  v_start := date_trunc('month', now() at time zone v_tz) at time zone v_tz;
  v_day := date_trunc('day', now() at time zone v_tz) at time zone v_tz;
  select coalesce(sum(cost_usd), 0) into v_month from ai_usage where org_id = p_org and created_at >= v_start;
  if auth.uid() is not null then
    select count(*) into v_today from ai_usage where org_id = p_org and user_id = auth.uid() and created_at >= v_day and status in ('ok','erro');
  end if;
  return jsonb_build_object('enabled', s.enabled, 'model', s.model, 'budget', s.monthly_budget_usd, 'month_cost', round(v_month, 4),
    'user_today', v_today, 'user_limit', s.user_daily_limit, 'price_in', s.price_input_mtok, 'price_out', s.price_output_mtok,
    'allowed', s.enabled and v_month < s.monthly_budget_usd and (auth.uid() is null or v_today < s.user_daily_limit),
    'reason', case when not s.enabled then 'A Inteligência Bambolê está desativada nas configurações.'
                   when v_month >= s.monthly_budget_usd then 'O orçamento mensal da IA foi atingido. Ajuste em Inteligência › Configurações.'
                   when auth.uid() is not null and v_today >= s.user_daily_limit then 'Você atingiu o limite diário de consultas à IA.' end);
end $$;

-- ---------------------------------------------------------------------
-- Conversas (privadas de cada pessoa)
-- ---------------------------------------------------------------------
create table public.ai_conversations (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references public.organizations(id) on delete cascade,
  user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  specialist  text not null,
  title       text not null check (char_length(title) between 1 and 160),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index ai_conversations_user on public.ai_conversations(org_id, user_id, updated_at desc);
create table public.ai_messages (
  id               bigint generated always as identity primary key,
  conversation_id  uuid not null references public.ai_conversations(id) on delete cascade,
  org_id           uuid not null references public.organizations(id) on delete cascade,
  role             text not null check (role in ('user','assistant')),
  content          text not null check (char_length(content) between 1 and 30000),
  meta             jsonb not null default '{}',
  created_at       timestamptz not null default now()
);
create index ai_messages_conv on public.ai_messages(conversation_id, id);

-- ---------------------------------------------------------------------
-- Conselho estratégico
-- ---------------------------------------------------------------------
create table public.ai_council_sessions (
  id             uuid primary key default gen_random_uuid(),
  org_id         uuid not null references public.organizations(id) on delete cascade,
  user_id        uuid not null default auth.uid() references auth.users(id) on delete cascade,
  problem_key    text not null,
  problem        text not null check (char_length(problem) between 3 and 300),
  details        text check (details is null or char_length(details) <= 3000),
  specialists    text[] not null,
  scopes         text[] not null default '{}',
  result         jsonb,
  raw_text       text,
  status         text not null default 'ok' check (status in ('ok','erro')),
  tasks_created  integer not null default 0,
  created_at     timestamptz not null default now()
);
create index ai_council_user on public.ai_council_sessions(org_id, user_id, created_at desc);

-- ---------------------------------------------------------------------
-- Relatórios executivos
-- ---------------------------------------------------------------------
create table public.ai_reports (
  id               uuid primary key default gen_random_uuid(),
  org_id           uuid not null references public.organizations(id) on delete cascade,
  kind             text not null check (kind in ('diario','semanal')),
  period_start     date not null,
  period_end       date not null,
  facts            jsonb not null,
  analysis         text,
  analysis_status  text not null default 'sem_ia' check (analysis_status in ('ok','sem_ia','erro','desativada','orcamento')),
  generated_by     uuid references auth.users(id) on delete set null,
  created_at       timestamptz not null default now(),
  unique (org_id, kind, period_start)
);

-- ---------------------------------------------------------------------
-- Alertas proativos
-- ---------------------------------------------------------------------
create table public.ai_alerts (
  id             uuid primary key default gen_random_uuid(),
  org_id         uuid not null references public.organizations(id) on delete cascade,
  rule           text not null,
  module         text not null,
  severity       text not null check (severity in ('critico','atencao','info')),
  title          text not null,
  detail         text,
  data           jsonb not null default '{}',
  fingerprint    text not null,
  status         text not null default 'aberto' check (status in ('aberto','resolvido','ignorado')),
  first_seen_at  timestamptz not null default now(),
  last_seen_at   timestamptz not null default now(),
  resolved_at    timestamptz,
  resolved_by    uuid references auth.users(id) on delete set null,
  task_id        uuid references public.tasks(id) on delete set null,
  unique (org_id, fingerprint)
);
create index ai_alerts_open on public.ai_alerts(org_id, status, severity);

-- Pessoas só mudam o estado (resolver/ignorar/reabrir) e o vínculo com tarefa
create or replace function public.tg_ai_alert_guard() returns trigger language plpgsql as $$
begin
  if coalesce(current_setting('app.ai_refresh', true), '0') = '1' then return new; end if;
  if auth.uid() is not null and (new.rule, new.module, new.severity, new.title, new.detail, new.data, new.fingerprint, new.org_id)
       is distinct from (old.rule, old.module, old.severity, old.title, old.detail, old.data, old.fingerprint, old.org_id) then
    raise exception 'Somente o estado do alerta pode ser alterado.';
  end if;
  if new.status <> old.status then
    new.resolved_at := case when new.status = 'aberto' then null else now() end;
    new.resolved_by := case when new.status = 'aberto' then null else auth.uid() end;
  end if;
  return new;
end $$;
create trigger ai_alerts_guard before update on public.ai_alerts for each row execute function public.tg_ai_alert_guard();

-- ---------------------------------------------------------------------
-- Memória empresarial
-- ---------------------------------------------------------------------
create table public.knowledge_entries (
  id           uuid primary key default gen_random_uuid(),
  org_id       uuid not null references public.organizations(id) on delete cascade,
  category     text not null check (category in ('historia','identidade_visual','posicionamento','marcas','procedimentos','preferencias_comerciais',
                                                  'estrategias','campanhas_aprovadas','decisoes','metas','regras_negocio')),
  title        text not null check (char_length(title) between 2 and 160),
  content      text not null check (char_length(content) between 2 and 6000),
  tags         text[] not null default '{}',
  source       text check (source is null or char_length(source) <= 200),
  valid_until  date,
  status       text not null default 'ativo' check (status in ('ativo','desatualizado')),
  restricted   boolean not null default false,
  updated_by   uuid default auth.uid() references auth.users(id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index knowledge_org on public.knowledge_entries(org_id, category, status);
create or replace function public.tg_knowledge_touch() returns trigger language plpgsql as $$
begin new.updated_by := coalesce(auth.uid(), new.updated_by); new.updated_at := now(); return new; end $$;
create trigger knowledge_touch before update on public.knowledge_entries for each row execute function public.tg_knowledge_touch();
create trigger knowledge_entries_audit after insert or update or delete on public.knowledge_entries for each row execute function public.tg_audit();
create trigger ai_settings_audit after insert or update or delete on public.ai_settings for each row execute function public.tg_audit();

-- Fatos já conhecidos do cadastro inicial (revisar e completar): empresas atuais e novas
create or replace function public.seed_ai_knowledge(p_org uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from knowledge_entries where org_id = p_org) then return; end if;
  insert into knowledge_entries (org_id, category, title, content, source, updated_by) values
    (p_org, 'posicionamento', 'Público e mix', 'Loja de moda infantil, do prematuro ao 18/20.', 'Especificação inicial da plataforma — revisar', null),
    (p_org, 'historia', 'Endereço e canais', '📍 Complexo Terraço – Av. Clotilde Verri, 423, Nova Jaboticabal - Piso Térreo. Canais: loja física, WhatsApp, Grupo VIP, Instagram @voudebambole e e-commerce voudebambole.com.br.', 'Especificação inicial da plataforma — revisar', null),
    (p_org, 'metas', 'Jornada de faturamento', 'Chegar a R$ 100 mil/mês de faturamento, depois R$ 200 mil e R$ 300 mil, sempre com rentabilidade.', 'Especificação inicial da plataforma — revisar', null);
end $$;
do $$ declare o uuid; begin for o in select id from public.organizations loop perform public.seed_ai_knowledge(o); end loop; end $$;
create or replace function public.tg_org_ai_knowledge_seed() returns trigger language plpgsql security definer set search_path = public as $$
begin perform seed_ai_knowledge(new.id); return new; end $$;
create trigger organizations_ai_knowledge_seed after insert on public.organizations for each row execute function public.tg_org_ai_knowledge_seed();
revoke execute on function public.seed_ai_knowledge(uuid) from public;

-- ---------------------------------------------------------------------
-- Auxiliares de cálculo (internos: sem verificação de permissão; não expostos)
-- ---------------------------------------------------------------------
create or replace function public.ai_cash_balance(p_org uuid, p_until date)
returns numeric language sql stable security definer set search_path = public as $$
  select coalesce(sum(a.opening_balance
    + coalesce((select sum(case when e.kind = 'receber' then fp.total_paid else -fp.total_paid end) from financial_payments fp join financial_entries e on e.id = fp.entry_id
                 where fp.account_id = a.id and fp.paid_at <= p_until), 0)
    + coalesce((select sum(amount) from account_transfers t where t.to_account_id = a.id and t.transfer_date <= p_until), 0)
    - coalesce((select sum(amount) from account_transfers t where t.from_account_id = a.id and t.transfer_date <= p_until), 0)), 0)
  from financial_accounts a where a.org_id = p_org and a.active;
$$;

create or replace function public.ai_revenue(p_org uuid, p_from date, p_to date)
returns numeric language sql stable security definer set search_path = public as $$
  select coalesce((select sum(total) from sales s where s.org_id = p_org and s.status = 'concluida'
                     and (s.sold_at at time zone (select timezone from organizations where id = p_org))::date between p_from and p_to), 0)
       - coalesce((select sum(value) from sale_returns r where r.org_id = p_org and r.return_date between p_from and p_to), 0)
       + coalesce((select sum(total) from ecommerce_orders o where o.org_id = p_org and o.status_group in ('pago','enviado')
                     and (o.ordered_at at time zone (select timezone from organizations where id = p_org))::date between p_from and p_to), 0);
$$;

-- Dias de funcionamento entre duas datas (dias da semana da empresa, menos fechamentos do calendário)
create or replace function public.ai_workdays(p_org uuid, p_from date, p_to date)
returns integer language sql stable security definer set search_path = public as $$
  select count(*)::int from generate_series(p_from, p_to, interval '1 day') d
   where extract(dow from d)::smallint = any((select working_weekdays from organizations where id = p_org)::smallint[])
     and not exists (select 1 from business_calendar b where b.org_id = p_org and b.unit_id is null and b.day = d::date and not b.is_open);
$$;

revoke execute on function public.ai_cash_balance(uuid, date) from public, anon, authenticated;
revoke execute on function public.ai_revenue(uuid, date, date) from public, anon, authenticated;
revoke execute on function public.ai_workdays(uuid, date, date) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- Alertas proativos: regras sobre dados reais
-- ---------------------------------------------------------------------
create or replace function public.ai_refresh_alerts(p_org uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  s ai_settings; o organizations; t date; a jsonb := '[]'::jsonb; x record; v numeric; v2 numeric; n int; n2 int; d date; j jsonb;
  v_new int := 0; v_resolved int := 0; v_open int := 0;
begin
  if auth.uid() is not null and not has_perm(p_org, 'ia', 'view') then raise exception 'Sem permissão.' using errcode = '42501'; end if;
  select * into s from ai_settings where org_id = p_org;
  if not found then insert into ai_settings (org_id) values (p_org) returning * into s; end if;
  select * into o from organizations where id = p_org;
  if not s.alerts_enabled then return jsonb_build_object('desativado', true); end if;
  t := (now() at time zone o.timezone)::date;
  perform set_config('app.ai_refresh', '1', true);

  -- 1. Insuficiência de caixa (próximos 30 dias, títulos em aberto por vencimento; vencidos contam hoje)
  if exists (select 1 from financial_accounts where org_id = p_org and active) then
    v := ai_cash_balance(p_org, t);
    select min(bal), (array_agg(dia order by bal, dia))[1] into v2, d from (
      select g.dia, v + sum(coalesce(f.val, 0)) over (order by g.dia) bal
        from (select generate_series(t, t + 30, interval '1 day')::date as dia) g
        left join (select greatest(due_date, t) as dia, sum(case when kind = 'receber' then amount - coalesce(paid_amount, 0) else -(amount - coalesce(paid_amount, 0)) end) val
                     from financial_entries where org_id = p_org and status in ('pendente','parcial') and due_date <= t + 30 group by 1) f on f.dia = g.dia) z;
    if v2 < s.min_cash then
      a := a || jsonb_build_object('rule', 'caixa_insuficiente', 'module', 'financeiro', 'severity', case when v2 < 0 then 'critico' else 'atencao' end,
        'title', 'Caixa projetado abaixo do mínimo em ' || to_char(d, 'DD/MM'),
        'detail', format('Saldo hoje R$ %s; menor saldo projetado R$ %s em %s (mínimo definido R$ %s). Considera os títulos em aberto; recebimentos vencidos entram como se chegassem hoje.',
                         to_char(v, 'FM999G999G990D00'), to_char(v2, 'FM999G999G990D00'), to_char(d, 'DD/MM/YYYY'), to_char(s.min_cash, 'FM999G999G990D00')),
        'data', jsonb_build_object('saldo_hoje', round(v, 2), 'saldo_minimo', round(v2, 2), 'data_minimo', d));
    end if;
  end if;

  -- 2. Fornecedores vencidos
  select count(*), coalesce(sum(e.amount - coalesce(e.paid_amount, 0)), 0), min(e.due_date),
         coalesce(jsonb_agg(jsonb_build_object('fornecedor', coalesce(sp.name, e.counterparty, e.description), 'vencimento', e.due_date, 'valor', e.amount - coalesce(e.paid_amount, 0))
                  order by e.amount - coalesce(e.paid_amount, 0) desc) filter (where e.id is not null), '[]')
    into n, v, d, j
    from financial_entries e left join suppliers sp on sp.id = e.supplier_id
   where e.org_id = p_org and e.kind = 'pagar' and e.status in ('pendente','parcial') and e.due_date < t and (e.supplier_id is not null or e.purchase_order_id is not null);
  if n > 0 then
    a := a || jsonb_build_object('rule', 'fornecedores_vencidos', 'module', 'financeiro', 'severity', case when t - d > 7 then 'critico' else 'atencao' end,
      'title', format('%s conta(s) de fornecedor vencida(s)', n),
      'detail', format('Total em atraso R$ %s; o mais antigo venceu em %s.', to_char(v, 'FM999G999G990D00'), to_char(d, 'DD/MM/YYYY')),
      'data', jsonb_build_object('quantidade', n, 'valor', round(v, 2), 'itens', (select jsonb_agg(e) from (select * from jsonb_array_elements(j) limit 5) q(e))));
  end if;

  -- 3. Compras acima do orçamento (mês corrente)
  select case when bool_or(brand_id is null) then sum(amount) filter (where brand_id is null) else sum(amount) end into v
    from purchase_budgets where org_id = p_org and month = date_trunc('month', t)::date;
  if coalesce(v, 0) > 0 then
    select coalesce(sum(total), 0) into v2 from purchase_orders
     where org_id = p_org and status not in ('rascunho','cancelado') and date_trunc('month', order_date) = date_trunc('month', t);
    if v2 > v then
      a := a || jsonb_build_object('rule', 'compras_acima_orcamento', 'module', 'compras', 'severity', case when v2 > v * 1.1 then 'critico' else 'atencao' end,
        'title', 'Compras do mês acima do orçamento',
        'detail', format('Pedidos do mês R$ %s contra orçamento de R$ %s (%s%%).', to_char(v2, 'FM999G999G990D00'), to_char(v, 'FM999G999G990D00'), round(100 * v2 / v)),
        'data', jsonb_build_object('comprometido', round(v2, 2), 'orcamento', round(v, 2)));
    end if;
  end if;

  -- 4. Queda de faturamento (últimos 7 dias contra a média das 4 semanas anteriores) e meta em risco
  v := ai_revenue(p_org, t - 7, t - 1);
  v2 := ai_revenue(p_org, t - 35, t - 8) / 4;
  if v2 > 0 and v < v2 * (1 - s.revenue_drop_pct / 100) then
    a := a || jsonb_build_object('rule', 'queda_faturamento', 'module', 'comercial', 'severity', case when v < v2 * 0.6 then 'critico' else 'atencao' end,
      'title', format('Faturamento dos últimos 7 dias %s%% abaixo da média', round(100 * (1 - v / v2))),
      'detail', format('Últimos 7 dias R$ %s; média semanal das 4 semanas anteriores R$ %s (loja − devoluções + online).', to_char(v, 'FM999G999G990D00'), to_char(v2, 'FM999G999G990D00')),
      'data', jsonb_build_object('ultimos_7', round(v, 2), 'media_semanal', round(v2, 2)));
  end if;
  select sum(amount) into v from sales_goals where org_id = p_org and unit_id is null and month = date_trunc('month', t)::date;
  if coalesce(v, 0) > 0 and extract(day from t) >= 8 then
    v2 := ai_revenue(p_org, date_trunc('month', t)::date, t - 1);
    n := ai_workdays(p_org, date_trunc('month', t)::date, t - 1);
    if n > 0 then
      j := jsonb_build_object('projecao', round(v2 / n * ai_workdays(p_org, date_trunc('month', t)::date, (date_trunc('month', t) + interval '1 month - 1 day')::date), 2), 'meta', v, 'realizado', round(v2, 2));
      if (j ->> 'projecao')::numeric < v * 0.9 then
        a := a || jsonb_build_object('rule', 'meta_em_risco', 'module', 'comercial', 'severity', case when (j ->> 'projecao')::numeric < v * 0.75 then 'critico' else 'atencao' end,
          'title', 'Meta do mês em risco',
          'detail', format('No ritmo atual o mês fecha em R$ %s, contra meta de R$ %s (realizado até ontem R$ %s).',
                           to_char((j ->> 'projecao')::numeric, 'FM999G999G990D00'), to_char(v, 'FM999G999G990D00'), to_char(v2, 'FM999G999G990D00')),
          'data', j);
      end if;
    end if;
  end if;

  -- 5. Margem reduzida (margem bruta dos últimos 30 dias, itens com custo registrado)
  select coalesce(sum(i.total), 0), coalesce(sum(i.unit_cost * i.quantity), 0)
    into v, v2
    from sale_items i join sales sa on sa.id = i.sale_id
   where i.org_id = p_org and sa.status = 'concluida' and sa.sold_at >= (t - 30)::timestamp at time zone o.timezone and i.unit_cost is not null;
  if v > 0 and 100 * (1 - v2 / v) < s.min_margin_pct then
    a := a || jsonb_build_object('rule', 'margem_reduzida', 'module', 'comercial', 'severity', case when 100 * (1 - v2 / v) < s.min_margin_pct - 10 then 'critico' else 'atencao' end,
      'title', format('Margem bruta de %s%% nos últimos 30 dias', round(100 * (1 - v2 / v), 1)),
      'detail', format('Abaixo do mínimo definido (%s%%). Considera só itens vendidos com custo registrado (R$ %s em vendas). Descontos, liquidações ou custo de reposição maior são as causas comuns.',
                       s.min_margin_pct, to_char(v, 'FM999G999G990D00')),
      'data', jsonb_build_object('margem_pct', round(100 * (1 - v2 / v), 1), 'vendas_com_custo', round(v, 2), 'minimo', s.min_margin_pct));
  end if;

  -- 6. Estoque parado
  with st as (select p.id, p.name, p.cost_price, p.created_at, sum(sl.quantity) q from products p join stock_levels sl on sl.product_id = p.id
               where p.org_id = p_org and p.active group by p.id having sum(sl.quantity) > 0),
       ls as (select i.product_id, max(sa.sold_at) last from sale_items i join sales sa on sa.id = i.sale_id where i.org_id = p_org and sa.status = 'concluida' group by 1)
  select count(*), coalesce(sum(st.q), 0), coalesce(sum(st.q * coalesce(st.cost_price, 0)), 0),
         coalesce(jsonb_agg(jsonb_build_object('produto', st.name, 'pecas', st.q, 'ultima_venda', (ls.last at time zone o.timezone)::date) order by st.q * coalesce(st.cost_price, 0) desc), '[]')
    into n, v, v2, j
    from st left join ls on ls.product_id = st.id
   where coalesce(ls.last, st.created_at) < (t - o.stale_stock_days)::timestamp at time zone o.timezone;
  if n > 0 then
    a := a || jsonb_build_object('rule', 'estoque_parado', 'module', 'estoque', 'severity', 'atencao',
      'title', format('%s produto(s) sem venda há mais de %s dias', n, o.stale_stock_days),
      'detail', format('%s peças paradas, R$ %s a custo. Avalie kit, vitrine, campanha ou liquidação com desconto que preserve a margem mínima.', v, to_char(v2, 'FM999G999G990D00')),
      'data', jsonb_build_object('produtos', n, 'pecas', v, 'capital_custo', round(v2, 2), 'itens', (select jsonb_agg(e) from (select * from jsonb_array_elements(j) limit 8) q(e))));
  end if;

  -- 7. Estoque insuficiente (vendeu nos últimos 30 dias e está zerado ou abaixo do mínimo)
  with sold as (select i.product_id, sum(i.quantity) q from sale_items i join sales sa on sa.id = i.sale_id
                 where i.org_id = p_org and sa.status = 'concluida' and sa.sold_at >= (t - 30)::timestamp at time zone o.timezone and i.product_id is not null group by 1 having sum(i.quantity) >= 2),
       lv as (select product_id, sum(quantity) q, sum(min_qty) mn from stock_levels where org_id = p_org group by 1)
  select count(*), coalesce(jsonb_agg(jsonb_build_object('produto', p.name, 'vendidas_30d', so.q, 'saldo', coalesce(lv.q, 0)) order by so.q desc), '[]') into n, j
    from sold so join products p on p.id = so.product_id and p.active left join lv on lv.product_id = so.product_id
   where coalesce(lv.q, 0) <= 0 or (coalesce(lv.mn, 0) > 0 and lv.q <= lv.mn);
  if n > 0 then
    a := a || jsonb_build_object('rule', 'estoque_insuficiente', 'module', 'estoque', 'severity', case when n >= 10 then 'critico' else 'atencao' end,
      'title', format('%s produto(s) com giro e estoque zerado ou abaixo do mínimo', n),
      'detail', 'Produtos que venderam 2 ou mais peças nos últimos 30 dias. Verifique reposição e pedidos em aberto em Estoque › Reposição.',
      'data', jsonb_build_object('produtos', n, 'itens', (select jsonb_agg(e) from (select * from jsonb_array_elements(j) limit 10) q(e))));
  end if;

  -- 8. Clientes inativos (última compra entre N e 540 dias)
  with lc as (select sa.customer_id, max(sa.sold_at) last, sum(sa.total) spent from sales sa where sa.org_id = p_org and sa.status = 'concluida' and sa.customer_id is not null group by 1)
  select count(*), count(*) filter (where c.marketing_consent) into n, n2
    from lc join customers c on c.id = lc.customer_id and c.anonymized_at is null
   where lc.last < (t - s.inactive_days)::timestamp at time zone o.timezone and lc.last >= (t - 540)::timestamp at time zone o.timezone;
  if n > 0 then
    a := a || jsonb_build_object('rule', 'clientes_inativos', 'module', 'crm', 'severity', 'info',
      'title', format('%s cliente(s) sem comprar há mais de %s dias', n, s.inactive_days),
      'detail', format('%s com consentimento para contato. A fila de reativação está em Clientes › Oportunidades.', n2),
      'data', jsonb_build_object('clientes', n, 'com_consentimento', n2));
  end if;

  -- 9. Campanhas próximas
  select count(*), count(*) filter (where c.stage in ('ideia','planejamento') and c.starts_on <= t + 7),
         coalesce(jsonb_agg(jsonb_build_object('campanha', c.name, 'inicio', c.starts_on, 'etapa', c.stage) order by c.starts_on), '[]')
    into n, n2, j
    from campaigns c where c.org_id = p_org and c.starts_on between t and t + s.campaign_days and c.stage not in ('finalizada','analisada','cancelada');
  if n > 0 then
    a := a || jsonb_build_object('rule', 'campanhas_proximas', 'module', 'marketing', 'severity', case when n2 > 0 then 'atencao' else 'info' end,
      'title', format('%s campanha(s) começam nos próximos %s dias', n, s.campaign_days),
      'detail', case when n2 > 0 then format('%s ainda em ideia ou planejamento e começa(m) em até 7 dias.', n2) else 'Confira peças, estoque e equipe para cada uma.' end,
      'data', jsonb_build_object('campanhas', j));
  end if;

  -- 10. Tarefas atrasadas
  select count(*), coalesce(jsonb_agg(jsonb_build_object('tarefa', tk.title, 'responsavel', coalesce(pr.full_name, 'sem responsável'), 'prazo', tk.due_date) order by tk.due_date), '[]') into n, j
    from tasks tk left join profiles pr on pr.id = tk.assigned_to
   where tk.org_id = p_org and tk.status not in ('concluida','cancelada') and tk.due_date < t;
  if n > 0 then
    a := a || jsonb_build_object('rule', 'tarefas_atrasadas', 'module', 'agenda', 'severity', case when n > 10 then 'critico' else 'atencao' end,
      'title', format('%s tarefa(s) atrasada(s)', n), 'detail', 'Reveja prazos, redistribua ou cancele o que perdeu sentido.',
      'data', jsonb_build_object('quantidade', n, 'itens', (select jsonb_agg(e) from (select * from jsonb_array_elements(j) limit 10) q(e))));
  end if;

  -- 11. Recebimentos divergentes (baixas a menor nos últimos 30 dias + cartões vencidos sem baixa)
  select count(*), coalesce(sum(fp.discount), 0) into n, v
    from financial_payments fp join financial_entries e on e.id = fp.entry_id
   where fp.org_id = p_org and e.kind = 'receber' and fp.is_divergence and fp.paid_at >= t - 30;
  select count(*), coalesce(sum(amount - coalesce(paid_amount, 0)), 0) into n2, v2
    from financial_entries where org_id = p_org and kind = 'receber' and status in ('pendente','parcial')
     and payment_method in ('cartao_credito','cartao_debito','pix') and due_date < t - 2;
  if n > 0 or n2 > 0 then
    a := a || jsonb_build_object('rule', 'recebimentos_divergentes', 'module', 'financeiro', 'severity', case when v + v2 > 500 then 'critico' else 'atencao' end,
      'title', 'Recebimentos divergentes ou não conciliados',
      'detail', format('%s baixa(s) a menor nos últimos 30 dias (diferença R$ %s) e %s recebível(is) de cartão/Pix vencido(s) há mais de 2 dias sem baixa (R$ %s).',
                       n, to_char(v, 'FM999G999G990D00'), n2, to_char(v2, 'FM999G999G990D00')),
      'data', jsonb_build_object('divergencias', n, 'diferenca', round(v, 2), 'pendentes', n2, 'valor_pendente', round(v2, 2)));
  end if;

  -- Aplica: abre/atualiza o que existe, resolve o que deixou de existir
  for x in select * from jsonb_to_recordset(a) as r(rule text, module text, severity text, title text, detail text, data jsonb) loop
    insert into ai_alerts (org_id, rule, module, severity, title, detail, data, fingerprint)
    values (p_org, x.rule, x.module, x.severity, x.title, x.detail, coalesce(x.data, '{}'), x.rule)
    on conflict (org_id, fingerprint) do update set severity = excluded.severity, title = excluded.title, detail = excluded.detail, data = excluded.data,
      last_seen_at = now(), module = excluded.module,
      status = case when ai_alerts.status = 'resolvido' then 'aberto' else ai_alerts.status end,
      first_seen_at = case when ai_alerts.status = 'resolvido' then now() else ai_alerts.first_seen_at end,
      resolved_at = case when ai_alerts.status = 'resolvido' then null else ai_alerts.resolved_at end,
      resolved_by = case when ai_alerts.status = 'resolvido' then null else ai_alerts.resolved_by end;
  end loop;
  with r as (update ai_alerts set status = 'resolvido', resolved_at = now(), resolved_by = null
              where org_id = p_org and status <> 'resolvido' and not (rule = any(select r2 ->> 'rule' from jsonb_array_elements(a) r2)) returning 1)
  select count(*) into v_resolved from r;
  select count(*) into v_open from ai_alerts where org_id = p_org and status = 'aberto';
  perform set_config('app.ai_refresh', '0', true);
  return jsonb_build_object('regras_disparadas', jsonb_array_length(a), 'abertos', v_open, 'resolvidos', v_resolved, 'hoje', t);
end $$;
revoke execute on function public.ai_refresh_alerts(uuid) from public, anon;
grant execute on function public.ai_refresh_alerts(uuid) to authenticated;

-- ---------------------------------------------------------------------
-- Fatos dos relatórios executivos (por regras; a IA só comenta)
-- ---------------------------------------------------------------------
create or replace function public.ai_report_facts(p_org uuid, p_kind text, p_ref date default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  o organizations; t date; v_from date; v_to date; v_pf date; v_pt date; v_goal numeric; v_mtd numeric; v_left int; r jsonb; v_cash numeric;
begin
  if auth.uid() is not null and not has_perm(p_org, 'ia.relatorios', 'view') then raise exception 'Sem permissão.' using errcode = '42501'; end if;
  if p_kind not in ('diario','semanal') then raise exception 'Tipo inválido.'; end if;
  select * into o from organizations where id = p_org;
  t := coalesce(p_ref, (now() at time zone o.timezone)::date);
  perform ai_refresh_alerts(p_org);
  v_cash := ai_cash_balance(p_org, t);

  if p_kind = 'diario' then
    select sum(amount) into v_goal from sales_goals where org_id = p_org and unit_id is null and month = date_trunc('month', t)::date;
    v_mtd := ai_revenue(p_org, date_trunc('month', t)::date, t - 1);
    v_left := ai_workdays(p_org, t, (date_trunc('month', t) + interval '1 month - 1 day')::date);
    r := jsonb_build_object(
      'tipo', 'diario', 'data', t, 'gerado_em', now(),
      'financeiro', jsonb_build_object(
        'saldo_contas', round(v_cash, 2),
        'vencidos', (select jsonb_build_object('pagar', coalesce(sum(amount - coalesce(paid_amount, 0)) filter (where kind = 'pagar'), 0), 'receber', coalesce(sum(amount - coalesce(paid_amount, 0)) filter (where kind = 'receber'), 0),
                       'qtd_pagar', count(*) filter (where kind = 'pagar'), 'qtd_receber', count(*) filter (where kind = 'receber'))
                     from financial_entries where org_id = p_org and status in ('pendente','parcial') and due_date < t),
        'a_vencer_7d', coalesce((select jsonb_agg(x) from (select e.description descricao, coalesce(sp.name, e.counterparty) contraparte, e.due_date vencimento, e.amount - coalesce(e.paid_amount, 0) valor
                     from financial_entries e left join suppliers sp on sp.id = e.supplier_id where e.org_id = p_org and e.kind = 'pagar' and e.status in ('pendente','parcial') and e.due_date between t and t + 7
                     order by e.due_date, e.amount desc limit 15) x), '[]'),
        'total_a_vencer_7d', (select coalesce(sum(amount - coalesce(paid_amount, 0)), 0) from financial_entries where org_id = p_org and kind = 'pagar' and status in ('pendente','parcial') and due_date between t and t + 7),
        'recebimentos_7d', (select jsonb_build_object('total', coalesce(sum(amount - coalesce(paid_amount, 0)), 0), 'quantidade', count(*),
                              'por_forma', coalesce((select jsonb_object_agg(coalesce(pm::text, 'outro'), v) from (select payment_method pm, sum(amount - coalesce(paid_amount, 0)) v from financial_entries
                                 where org_id = p_org and kind = 'receber' and status in ('pendente','parcial') and due_date between t and t + 7 group by 1) q), '{}'))
                            from financial_entries where org_id = p_org and kind = 'receber' and status in ('pendente','parcial') and due_date between t and t + 7)),
      'comercial', jsonb_build_object(
        'ontem', jsonb_build_object('faturamento', round(ai_revenue(p_org, t - 1, t - 1), 2),
                   'vendas_loja', (select count(*) from sales where org_id = p_org and status = 'concluida' and (sold_at at time zone o.timezone)::date = t - 1),
                   'pedidos_online', (select count(*) from ecommerce_orders where org_id = p_org and status_group in ('pago','enviado') and (ordered_at at time zone o.timezone)::date = t - 1)),
        'mesmo_dia_semana_passada', round(ai_revenue(p_org, t - 8, t - 8), 2),
        'mes_ate_ontem', round(v_mtd, 2),
        'mes_anterior_mesmo_periodo', round(ai_revenue(p_org, (date_trunc('month', t) - interval '1 month')::date, (t - interval '1 month')::date - 1), 2),
        'meta_mes', v_goal,
        'falta_meta', case when v_goal is not null then greatest(round(v_goal - v_mtd, 2), 0) end,
        'dias_restantes', v_left,
        'meta_do_dia', case when v_goal is not null and v_left > 0 then greatest(round((v_goal - v_mtd) / v_left, 2), 0) end),
      'oportunidades', jsonb_build_object(
        'carrinhos_abandonados_7d', (select jsonb_build_object('quantidade', count(*), 'valor', coalesce(sum(value), 0)) from ecommerce_carts
                                       where org_id = p_org and converted_order_id is null and contacted_at is null and last_seen_at >= now() - interval '7 days' and last_seen_at < now() - interval '1 day'),
        'clientes_para_reativar', (select count(*) from (select sa.customer_id from sales sa join customers c on c.id = sa.customer_id and c.anonymized_at is null and c.marketing_consent
                                     where sa.org_id = p_org and sa.status = 'concluida' group by 1 having max(sa.sold_at) between now() - interval '150 days' and now() - interval '60 days') q),
        'conversas_whatsapp_abertas', (select count(*) from wa_conversations where org_id = p_org and status = 'aberto')),
      'campanhas', coalesce((select jsonb_agg(x) from (select name campanha, stage etapa, starts_on inicio, ends_on fim from campaigns where org_id = p_org and stage not in ('finalizada','analisada','cancelada')
                     and (starts_on <= t + 14) and (ends_on is null or ends_on >= t) order by starts_on limit 10) x), '[]'),
      'equipe', jsonb_build_object(
        'tarefas_atrasadas', (select count(*) from tasks where org_id = p_org and status not in ('concluida','cancelada') and due_date < t),
        'tarefas_hoje', (select count(*) from tasks where org_id = p_org and status not in ('concluida','cancelada') and due_date = t),
        'checklists_hoje_pendentes', (select count(*) from checklist_runs where org_id = p_org and day = t and status in ('pendente','em_andamento')),
        'folgas_para_decidir', (select count(*) from time_off_requests where org_id = p_org and status = 'solicitado')));
  else
    -- Semana anterior completa (segunda a domingo) em relação à data de referência
    v_to := t - extract(isodow from t)::int;
    v_from := v_to - 6; v_pt := v_from - 1; v_pf := v_pt - 6;
    r := jsonb_build_object(
      'tipo', 'semanal', 'inicio', v_from, 'fim', v_to, 'gerado_em', now(),
      'vendas', jsonb_build_object(
        'faturamento', round(ai_revenue(p_org, v_from, v_to), 2), 'semana_anterior', round(ai_revenue(p_org, v_pf, v_pt), 2),
        'vendas_loja', (select count(*) from sales where org_id = p_org and status = 'concluida' and (sold_at at time zone o.timezone)::date between v_from and v_to),
        'pedidos_online', (select count(*) from ecommerce_orders where org_id = p_org and status_group in ('pago','enviado') and (ordered_at at time zone o.timezone)::date between v_from and v_to),
        'faturamento_online', (select coalesce(sum(total), 0) from ecommerce_orders where org_id = p_org and status_group in ('pago','enviado') and (ordered_at at time zone o.timezone)::date between v_from and v_to),
        'devolucoes', (select coalesce(sum(value), 0) from sale_returns where org_id = p_org and return_date between v_from and v_to),
        'por_dia', (select jsonb_agg(jsonb_build_object('dia', d::date, 'faturamento', round(ai_revenue(p_org, d::date, d::date), 2)) order by d) from generate_series(v_from, v_to, interval '1 day') d),
        'por_marca', coalesce((select jsonb_agg(x) from (select coalesce(b.name, 'Sem marca') marca, round(sum(i.total), 2) faturamento,
                       case when sum(i.total) filter (where i.unit_cost is not null) > 0 then round(100 * (1 - sum(i.unit_cost * i.quantity) filter (where i.unit_cost is not null) / sum(i.total) filter (where i.unit_cost is not null)), 1) end margem_pct
                     from sale_items i join sales sa on sa.id = i.sale_id left join brands b on b.id = i.brand_id
                    where i.org_id = p_org and sa.status = 'concluida' and (sa.sold_at at time zone o.timezone)::date between v_from and v_to group by 1 order by 2 desc limit 8) x), '[]')),
      'financeiro', jsonb_build_object(
        'recebido', (select coalesce(sum(fp.total_paid), 0) from financial_payments fp join financial_entries e on e.id = fp.entry_id where fp.org_id = p_org and e.kind = 'receber' and fp.paid_at between v_from and v_to),
        'pago', (select coalesce(sum(fp.total_paid), 0) from financial_payments fp join financial_entries e on e.id = fp.entry_id where fp.org_id = p_org and e.kind = 'pagar' and fp.paid_at between v_from and v_to),
        'saldo_inicio', round(ai_cash_balance(p_org, v_from - 1), 2), 'saldo_fim', round(ai_cash_balance(p_org, v_to), 2),
        'vencido_pagar', (select coalesce(sum(amount - coalesce(paid_amount, 0)), 0) from financial_entries where org_id = p_org and kind = 'pagar' and status in ('pendente','parcial') and due_date <= v_to),
        'a_pagar_proxima_semana', (select coalesce(sum(amount - coalesce(paid_amount, 0)), 0) from financial_entries where org_id = p_org and kind = 'pagar' and status in ('pendente','parcial') and due_date between v_to + 1 and v_to + 7),
        'a_receber_proxima_semana', (select coalesce(sum(amount - coalesce(paid_amount, 0)), 0) from financial_entries where org_id = p_org and kind = 'receber' and status in ('pendente','parcial') and due_date between v_to + 1 and v_to + 7)),
      'marketing', jsonb_build_object(
        'campanhas_ativas', coalesce((select jsonb_agg(x) from (select name campanha, stage etapa, starts_on inicio, ends_on fim from campaigns where org_id = p_org and starts_on <= v_to and (ends_on is null or ends_on >= v_from) and stage <> 'cancelada' order by starts_on limit 10) x), '[]'),
        'anuncios', (select jsonb_build_object('investimento', coalesce(sum(spend), 0), 'receita_atribuida', coalesce(sum(revenue), 0), 'alcance', coalesce(sum(reach), 0))
                       from ad_results where org_id = p_org and period_start <= v_to and period_end >= v_from),
        'proximas', coalesce((select jsonb_agg(x) from (select name campanha, stage etapa, starts_on inicio from campaigns where org_id = p_org and starts_on between v_to + 1 and v_to + 14 and stage not in ('finalizada','analisada','cancelada') order by starts_on) x), '[]')),
      'estoque', (select jsonb_build_object('pecas', coalesce(sum(greatest(sl.quantity, 0)), 0), 'valor_custo', round(coalesce(sum(greatest(sl.quantity, 0) * coalesce(p.cost_price, 0)), 0), 2),
                    'skus_com_saldo', count(distinct p.id) filter (where sl.quantity > 0), 'sem_custo', count(distinct p.id) filter (where sl.quantity > 0 and p.cost_price is null))
                  from stock_levels sl join products p on p.id = sl.product_id where sl.org_id = p_org),
      'clientes', jsonb_build_object(
        'novos', (select count(*) from customers where org_id = p_org and (created_at at time zone o.timezone)::date between v_from and v_to),
        'compraram', (select count(distinct customer_id) from sales where org_id = p_org and status = 'concluida' and customer_id is not null and (sold_at at time zone o.timezone)::date between v_from and v_to),
        'vendas_sem_cliente', (select count(*) from sales where org_id = p_org and status = 'concluida' and customer_id is null and (sold_at at time zone o.timezone)::date between v_from and v_to),
        'recorrentes', (select count(distinct s1.customer_id) from sales s1 where s1.org_id = p_org and s1.status = 'concluida' and (s1.sold_at at time zone o.timezone)::date between v_from and v_to
                          and exists (select 1 from sales s2 where s2.customer_id = s1.customer_id and s2.status = 'concluida' and (s2.sold_at at time zone o.timezone)::date < v_from))),
      'equipe', jsonb_build_object(
        'tarefas_concluidas', (select count(*) from tasks where org_id = p_org and status = 'concluida' and (completed_at at time zone o.timezone)::date between v_from and v_to),
        'tarefas_atrasadas', (select count(*) from tasks where org_id = p_org and status not in ('concluida','cancelada') and due_date <= v_to),
        'checklists', (select jsonb_build_object('concluidos', count(*) filter (where status = 'concluido'), 'nao_realizados', count(*) filter (where status in ('nao_realizado','pendente'))) from checklist_runs where org_id = p_org and day between v_from and v_to),
        'atendimentos', (select coalesce(sum(attendances), 0) from seller_attendances where org_id = p_org and day between v_from and v_to)));
  end if;
  return r || jsonb_build_object('alertas', coalesce((select jsonb_agg(jsonb_build_object('regra', rule, 'gravidade', severity, 'titulo', title, 'detalhe', detail) order by case severity when 'critico' then 1 when 'atencao' then 2 else 3 end)
                                                       from ai_alerts where org_id = p_org and status = 'aberto'), '[]'));
end $$;
revoke execute on function public.ai_report_facts(uuid, text, date) from public, anon;
grant execute on function public.ai_report_facts(uuid, text, date) to authenticated;

-- ---------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------
alter table public.ai_settings enable row level security;
create policy ai_settings_select on public.ai_settings for select to authenticated using (has_perm(org_id, 'ia', 'view'));
create policy ai_settings_update on public.ai_settings for update to authenticated using (has_perm(org_id, 'ia.configuracoes', 'edit')) with check (has_perm(org_id, 'ia.configuracoes', 'edit'));

alter table public.ai_usage enable row level security;
create policy ai_usage_select on public.ai_usage for select to authenticated using (is_member(org_id) and (user_id = auth.uid() or has_perm(org_id, 'ia.configuracoes', 'view')));
create policy ai_usage_insert on public.ai_usage for insert to authenticated with check (user_id = auth.uid() and is_member(org_id));

alter table public.ai_conversations enable row level security;
create policy ai_conversations_own on public.ai_conversations for all to authenticated
  using (user_id = auth.uid() and is_member(org_id)) with check (user_id = auth.uid() and has_perm(org_id, 'ia', 'view'));
alter table public.ai_messages enable row level security;
create policy ai_messages_own on public.ai_messages for all to authenticated
  using (exists (select 1 from ai_conversations c where c.id = conversation_id and c.user_id = auth.uid() and c.org_id = ai_messages.org_id))
  with check (exists (select 1 from ai_conversations c where c.id = conversation_id and c.user_id = auth.uid() and c.org_id = ai_messages.org_id));

-- Sessões do conselho usam as permissões de quem pediu: só a própria pessoa as vê
alter table public.ai_council_sessions enable row level security;
create policy ai_council_select on public.ai_council_sessions for select to authenticated using (user_id = auth.uid() and is_member(org_id));
create policy ai_council_insert on public.ai_council_sessions for insert to authenticated with check (user_id = auth.uid() and has_perm(org_id, 'ia.conselho', 'create'));
create policy ai_council_update on public.ai_council_sessions for update to authenticated using (user_id = auth.uid() and is_member(org_id)) with check (user_id = auth.uid());
create policy ai_council_delete on public.ai_council_sessions for delete to authenticated using (user_id = auth.uid());

alter table public.ai_reports enable row level security;
create policy ai_reports_select on public.ai_reports for select to authenticated using (has_perm(org_id, 'ia.relatorios', 'view'));
create policy ai_reports_insert on public.ai_reports for insert to authenticated with check (has_perm(org_id, 'ia.relatorios', 'create'));
create policy ai_reports_update on public.ai_reports for update to authenticated using (has_perm(org_id, 'ia.relatorios', 'create')) with check (has_perm(org_id, 'ia.relatorios', 'create'));
create policy ai_reports_delete on public.ai_reports for delete to authenticated using (has_perm(org_id, 'ia.relatorios', 'delete'));

alter table public.ai_alerts enable row level security;
create policy ai_alerts_select on public.ai_alerts for select to authenticated using (has_perm(org_id, 'ia', 'view') and has_perm(org_id, module, 'view'));
create policy ai_alerts_update on public.ai_alerts for update to authenticated
  using (has_perm(org_id, 'ia', 'view') and has_perm(org_id, module, 'view')) with check (has_perm(org_id, 'ia', 'view') and has_perm(org_id, module, 'view'));

alter table public.knowledge_entries enable row level security;
create policy knowledge_select on public.knowledge_entries for select to authenticated
  using (has_perm(org_id, 'ia', 'view') and (not restricted or has_perm(org_id, 'ia.memoria', 'view')));
create policy knowledge_insert on public.knowledge_entries for insert to authenticated with check (has_perm(org_id, 'ia.memoria', 'create'));
create policy knowledge_update on public.knowledge_entries for update to authenticated using (has_perm(org_id, 'ia.memoria', 'edit')) with check (has_perm(org_id, 'ia.memoria', 'edit'));
create policy knowledge_delete on public.knowledge_entries for delete to authenticated using (has_perm(org_id, 'ia.memoria', 'delete'));

create trigger ai_conversations_updated_at before update on public.ai_conversations for each row execute function public.tg_set_updated_at();
create trigger ai_settings_updated_at before update on public.ai_settings for each row execute function public.tg_set_updated_at();
revoke execute on function public.seed_ai_permissions(uuid) from public;

-- A rotina automática (service role) calcula alertas e relatórios e confere permissões dos destinatários
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    execute 'grant execute on function public.ai_refresh_alerts(uuid), public.ai_report_facts(uuid, text, date), public.ai_budget(uuid), public.perm_of(uuid, uuid, text, public.perm_action) to service_role';
  end if;
end $$;
