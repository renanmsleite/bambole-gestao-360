-- =====================================================================
-- Bambolê - Gestão 360° — 0022: Espaço dos Sócios
-- =====================================================================
-- Acesso EXCLUSIVO de proprietários autorizados: ser proprietário não basta,
-- é preciso estar na lista de sócios autorizados; a matriz de permissões
-- (has_perm) não libera este módulo. Painel consolidado, movimentações dos
-- sócios separadas das despesas operacionais, patrimônio, planejamento
-- estratégico, jornada de crescimento, diário de decisões e simulações.
-- Auditoria própria (partner_audit), legível só pelos sócios.
-- =====================================================================

update public.permission_catalog set description = 'Sem efeito: o Espaço dos Sócios só abre para proprietários autorizados dentro do próprio módulo.'
 where key = 'socios';

-- ---------------------------------------------------------------------
-- Autorização
-- ---------------------------------------------------------------------
create table public.partner_access (
  org_id         uuid not null references public.organizations(id) on delete cascade,
  user_id        uuid not null references auth.users(id) on delete cascade,
  authorized_by  uuid references auth.users(id) on delete set null,
  authorized_at  timestamptz not null default now(),
  revoked_at     timestamptz,
  revoked_by     uuid references auth.users(id) on delete set null,
  primary key (org_id, user_id)
);

create or replace function public.is_partner(p_org uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select auth.uid() is not null
     and exists (select 1 from memberships m where m.org_id = p_org and m.user_id = auth.uid() and m.active and m.role = 'proprietario')
     and exists (select 1 from partner_access a where a.org_id = p_org and a.user_id = auth.uid() and a.revoked_at is null);
$$;

-- Proprietários atuais entram como sócios autorizados; o primeiro proprietário de empresas novas também.
insert into public.partner_access (org_id, user_id)
select org_id, user_id from public.memberships where role = 'proprietario' and active on conflict do nothing;

create or replace function public.tg_membership_partner_bootstrap() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.role = 'proprietario' and new.active and not exists (select 1 from partner_access where org_id = new.org_id) then
    insert into partner_access (org_id, user_id) values (new.org_id, new.user_id) on conflict do nothing;
  end if;
  return new;
end $$;
create trigger memberships_partner_bootstrap after insert on public.memberships for each row execute function public.tg_membership_partner_bootstrap();

create or replace function public.partner_authorize(p_org uuid, p_user uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not is_partner(p_org) then raise exception 'Acesso restrito aos sócios autorizados.' using errcode = '42501'; end if;
  if not exists (select 1 from memberships where org_id = p_org and user_id = p_user and active and role = 'proprietario') then
    raise exception 'Só proprietários podem ser autorizados no Espaço dos Sócios.';
  end if;
  insert into partner_access (org_id, user_id, authorized_by) values (p_org, p_user, auth.uid())
  on conflict (org_id, user_id) do update set revoked_at = null, revoked_by = null, authorized_by = auth.uid(), authorized_at = now();
  insert into partner_audit (org_id, table_name, record_id, action, actor_id, new_data) values (p_org, 'partner_access', p_user::text, 'AUTORIZAR', auth.uid(), jsonb_build_object('user_id', p_user));
end $$;

create or replace function public.partner_revoke(p_org uuid, p_user uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not is_partner(p_org) then raise exception 'Acesso restrito aos sócios autorizados.' using errcode = '42501'; end if;
  if (select count(*) from partner_access a join memberships m on m.org_id = a.org_id and m.user_id = a.user_id and m.active and m.role = 'proprietario'
       where a.org_id = p_org and a.revoked_at is null and a.user_id <> p_user) = 0 then
    raise exception 'Não é possível remover o último sócio autorizado.';
  end if;
  update partner_access set revoked_at = now(), revoked_by = auth.uid() where org_id = p_org and user_id = p_user and revoked_at is null;
  insert into partner_audit (org_id, table_name, record_id, action, actor_id, new_data) values (p_org, 'partner_access', p_user::text, 'REVOGAR', auth.uid(), jsonb_build_object('user_id', p_user));
end $$;

-- Auditoria própria (os logs gerais são lidos por administradores; estes, só pelos sócios)
create table public.partner_audit (
  id          bigint generated always as identity primary key,
  org_id      uuid not null references public.organizations(id) on delete cascade,
  table_name  text not null,
  record_id   text,
  action      text not null,
  actor_id    uuid references auth.users(id) on delete set null,
  changed     text[],
  old_data    jsonb,
  new_data    jsonb,
  at          timestamptz not null default now()
);
create index partner_audit_org on public.partner_audit(org_id, at desc);

create or replace function public.tg_partner_audit() returns trigger language plpgsql security definer set search_path = public as $$
declare v_old jsonb := case when tg_op in ('UPDATE','DELETE') then to_jsonb(old) end; v_new jsonb := case when tg_op in ('INSERT','UPDATE') then to_jsonb(new) end; v_changed text[];
begin
  if tg_op = 'UPDATE' then
    select array_agg(k) into v_changed from jsonb_object_keys(v_new) k where k <> 'updated_at' and (v_new -> k) is distinct from (v_old -> k);
    if v_changed is null then return new; end if;
  end if;
  insert into partner_audit (org_id, table_name, record_id, action, actor_id, changed, old_data, new_data)
  values ((coalesce(v_new, v_old) ->> 'org_id')::uuid, tg_table_name, coalesce(v_new, v_old) ->> 'id', tg_op, auth.uid(), v_changed, v_old, v_new);
  return coalesce(new, old);
end $$;

-- ---------------------------------------------------------------------
-- Sócios e movimentações (separadas das despesas operacionais)
-- ---------------------------------------------------------------------
alter table public.financial_categories
  add column partner_kind text check (partner_kind is null or partner_kind in ('aporte','retirada','pro_labore','distribuicao','emprestimo_socio','devolucao_emprestimo')),
  add column is_marketing boolean not null default false;
update public.financial_categories set partner_kind = 'pro_labore' where name = 'Pró-labore';
update public.financial_categories set partner_kind = 'retirada' where dre_group = 'retirada_socios' and partner_kind is null;
update public.financial_categories set is_marketing = true where name in ('Marketing e tráfego pago', 'Influenciadoras e produção');

create table public.partners (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null references public.organizations(id) on delete cascade,
  name       text not null check (char_length(name) between 2 and 120),
  user_id    uuid references auth.users(id) on delete set null,
  share_pct  numeric(5,2) not null default 0 check (share_pct between 0 and 100),
  joined_on  date,
  active     boolean not null default true,
  notes      text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create or replace function public.tg_partners_guard() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.user_id is not null and not exists (select 1 from memberships where org_id = new.org_id and user_id = new.user_id) then raise exception 'Usuário vinculado não pertence à empresa.'; end if;
  if (select coalesce(sum(share_pct), 0) from partners where org_id = new.org_id and active and id <> new.id) + (case when new.active then new.share_pct else 0 end) > 100 then
    raise exception 'A soma das participações dos sócios ativos passa de 100%%.';
  end if;
  return new;
end $$;
create trigger partners_guard before insert or update on public.partners for each row execute function public.tg_partners_guard();

create table public.partner_movements (
  id                  uuid primary key default gen_random_uuid(),
  org_id              uuid not null references public.organizations(id) on delete cascade,
  partner_id          uuid not null references public.partners(id) on delete restrict,
  kind                text not null check (kind in ('aporte','retirada','pro_labore','distribuicao','emprestimo_socio','devolucao_emprestimo')),
  amount              numeric(14,2) not null check (amount > 0),
  movement_date       date not null,
  description         text check (description is null or char_length(description) <= 500),
  financial_entry_id  uuid references public.financial_entries(id) on delete set null,
  created_by          uuid default auth.uid() references auth.users(id) on delete set null,
  created_at          timestamptz not null default now()
);
create index partner_movements_org on public.partner_movements(org_id, movement_date);
create or replace function public.tg_partner_movement_guard() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if (select org_id from partners where id = new.partner_id) is distinct from new.org_id then raise exception 'Sócio inválido.'; end if;
  return new;
end $$;
create trigger partner_movements_guard before insert or update on public.partner_movements for each row execute function public.tg_partner_movement_guard();

-- Registra a movimentação e, se pedido, o título correspondente no Financeiro (categoria própria, fora das despesas operacionais,
-- exceto o pró-labore, que contabilmente é despesa e fica identificado para ser separado no painel).
create or replace function public.partner_register_movement(p_org uuid, p_partner uuid, p_kind text, p_amount numeric, p_date date, p_description text,
                                                            p_create_entry boolean default false, p_paid boolean default false, p_account uuid default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_entry uuid; v_cat uuid; v_kind entry_kind; v_name text; v_group dre_group; v_pname text;
begin
  if not is_partner(p_org) then raise exception 'Acesso restrito aos sócios autorizados.' using errcode = '42501'; end if;
  select name into v_pname from partners where id = p_partner and org_id = p_org;
  if v_pname is null then raise exception 'Sócio inválido.'; end if;
  if p_create_entry then
    select k, n, g into v_kind, v_name, v_group from (values
      ('aporte','receber'::entry_kind,'Aporte de sócios','captacao'::dre_group), ('emprestimo_socio','receber','Empréstimo de sócios','captacao'),
      ('devolucao_emprestimo','pagar','Devolução de empréstimo a sócios','amortizacao'), ('retirada','pagar','Retirada de sócios','retirada_socios'),
      ('distribuicao','pagar','Distribuição de lucros','retirada_socios'), ('pro_labore','pagar','Pró-labore','despesa_fixa')) t(t, k, n, g) where t = p_kind;
    select id into v_cat from financial_categories where org_id = p_org and name = v_name and kind = v_kind limit 1;
    if v_cat is null then
      insert into financial_categories (org_id, name, kind, dre_group, partner_kind) values (p_org, v_name, v_kind, v_group, p_kind) returning id into v_cat;
    else
      update financial_categories set partner_kind = coalesce(partner_kind, p_kind) where id = v_cat;
    end if;
    insert into financial_entries (org_id, kind, description, counterparty, category_id, amount, due_date, competence_date, notes)
    values (p_org, v_kind, v_name || ' — ' || v_pname, v_pname, v_cat, p_amount, p_date, p_date, coalesce(p_description, 'Lançado pelo Espaço dos Sócios'))
    returning id into v_entry;
    if p_paid then perform register_payment(v_entry, p_date, p_amount, 0, 0, 0, p_account); end if;
  end if;
  insert into partner_movements (org_id, partner_id, kind, amount, movement_date, description, financial_entry_id)
  values (p_org, p_partner, p_kind, p_amount, p_date, p_description, v_entry) returning id into v_id;
  return v_id;
end $$;

-- ---------------------------------------------------------------------
-- Patrimônio cadastrado
-- ---------------------------------------------------------------------
create table public.business_assets (
  id                 uuid primary key default gen_random_uuid(),
  org_id             uuid not null references public.organizations(id) on delete cascade,
  name               text not null check (char_length(name) between 2 and 120),
  category           text not null check (category in ('imovel','veiculo','equipamento','mobiliario','benfeitoria','tecnologia','marca','aplicacao','outro')),
  acquired_on        date,
  acquisition_value  numeric(14,2) check (acquisition_value is null or acquisition_value >= 0),
  current_value      numeric(14,2) not null check (current_value >= 0),
  valued_on          date,
  active             boolean not null default true,
  notes              text,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Planejamento estratégico
-- ---------------------------------------------------------------------
create table public.strategic_objectives (
  id           uuid primary key default gen_random_uuid(),
  org_id       uuid not null references public.organizations(id) on delete cascade,
  title        text not null check (char_length(title) between 3 and 160),
  perspective  text not null default 'financeira' check (perspective in ('financeira','clientes','processos','pessoas')),
  description  text,
  year         integer not null check (year between 2020 and 2100),
  status       text not null default 'ativo' check (status in ('ativo','concluido','cancelado')),
  position     integer not null default 0,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create table public.strategic_goals (
  id            uuid primary key default gen_random_uuid(),
  org_id        uuid not null references public.organizations(id) on delete cascade,
  objective_id  uuid references public.strategic_objectives(id) on delete set null,
  period_type   text not null check (period_type in ('anual','trimestral','mensal')),
  period_start  date not null,
  title         text not null check (char_length(title) between 3 and 160),
  metric        text not null default 'faturamento' check (metric in ('faturamento','resultado_operacional','margem_operacional','ticket_medio','pedidos_online','manual')),
  unit          text not null default 'moeda' check (unit in ('moeda','percentual','numero')),
  target_value  numeric(16,2) not null,
  manual_value  numeric(16,2),
  status        text not null default 'ativa' check (status in ('ativa','atingida','nao_atingida','cancelada')),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  check ((period_type = 'anual' and extract(doy from period_start) = 1)
      or (period_type = 'trimestral' and extract(day from period_start) = 1 and extract(month from period_start) in (1,4,7,10))
      or (period_type = 'mensal' and extract(day from period_start) = 1))
);
create table public.kpis (
  id            uuid primary key default gen_random_uuid(),
  org_id        uuid not null references public.organizations(id) on delete cascade,
  objective_id  uuid references public.strategic_objectives(id) on delete set null,
  name          text not null check (char_length(name) between 2 and 120),
  description   text,
  source        text not null default 'manual' check (source in ('faturamento','resultado_operacional','margem_operacional','ticket_medio','pedidos_online','capital_de_giro','endividamento','manual')),
  unit          text not null default 'numero' check (unit in ('moeda','percentual','numero')),
  target        numeric(16,2),
  direction     text not null default 'maior' check (direction in ('maior','menor')),
  active        boolean not null default true,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create table public.kpi_values (
  kpi_id  uuid not null references public.kpis(id) on delete cascade,
  org_id  uuid not null references public.organizations(id) on delete cascade,
  month   date not null check (extract(day from month) = 1),
  value   numeric(16,2) not null,
  note    text,
  primary key (kpi_id, month)
);
create table public.action_plans (
  id            uuid primary key default gen_random_uuid(),
  org_id        uuid not null references public.organizations(id) on delete cascade,
  objective_id  uuid references public.strategic_objectives(id) on delete set null,
  title         text not null check (char_length(title) between 3 and 200),
  why           text,
  where_txt     text,
  due_on        date,
  who           text,
  how           text,
  how_much      numeric(14,2) check (how_much is null or how_much >= 0),
  status        text not null default 'planejado' check (status in ('planejado','em_andamento','concluido','cancelado')),
  progress      integer not null default 0 check (progress between 0 and 100),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create table public.swot_items (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references public.organizations(id) on delete cascade,
  quadrant    text not null check (quadrant in ('forca','fraqueza','oportunidade','ameaca')),
  text        text not null check (char_length(text) between 2 and 500),
  impact      smallint not null default 3 check (impact between 1 and 5),
  analysis    text not null default 'Atual' check (char_length(analysis) between 1 and 60),
  created_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Jornada de crescimento (etapas configuráveis)
-- ---------------------------------------------------------------------
create table public.growth_stages (
  id                     uuid primary key default gen_random_uuid(),
  org_id                 uuid not null references public.organizations(id) on delete cascade,
  position               integer not null,
  name                   text not null check (char_length(name) between 2 and 80),
  revenue_target         numeric(14,2) not null check (revenue_target > 0),
  margin_target_pct      numeric(5,2),
  stock_target           numeric(14,2),
  working_capital_target numeric(14,2),
  capacity_target        integer,
  team_target            integer,
  marketing_target       numeric(14,2),
  notes                  text,
  reached_on             date,
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now(),
  unique (org_id, position)
);
create or replace function public.seed_growth_stages(p_org uuid) returns void language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from growth_stages where org_id = p_org) then return; end if;
  insert into growth_stages (org_id, position, name, revenue_target) values
    (p_org, 1, 'Etapa 1', 50000), (p_org, 2, 'Etapa 2', 75000), (p_org, 3, 'Etapa 3', 100000),
    (p_org, 4, 'Etapa 4', 150000), (p_org, 5, 'Etapa 5', 200000), (p_org, 6, 'Etapa 6', 300000);
end $$;
do $$ declare o uuid; begin for o in select id from public.organizations loop perform public.seed_growth_stages(o); end loop; end $$;
create or replace function public.tg_org_growth_seed() returns trigger language plpgsql security definer set search_path = public as $$
begin perform seed_growth_stages(new.id); return new; end $$;
create trigger organizations_growth_seed after insert on public.organizations for each row execute function public.tg_org_growth_seed();

create table public.growth_projects (
  id                        uuid primary key default gen_random_uuid(),
  org_id                    uuid not null references public.organizations(id) on delete cascade,
  title                     text not null check (char_length(title) between 3 and 160),
  kind                      text not null default 'crescimento' check (kind in ('crescimento','expansao')),
  description               text,
  stage_id                  uuid references public.growth_stages(id) on delete set null,
  investment_estimate       numeric(14,2),
  expected_monthly_revenue  numeric(14,2),
  expected_margin_pct       numeric(5,2),
  start_on                  date,
  due_on                    date,
  status                    text not null default 'ideia' check (status in ('ideia','planejado','em_andamento','concluido','cancelado')),
  simulation_id             uuid,
  created_at                timestamptz not null default now(),
  updated_at                timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Diário de decisões
-- ---------------------------------------------------------------------
create table public.decision_log (
  id               uuid primary key default gen_random_uuid(),
  org_id           uuid not null references public.organizations(id) on delete cascade,
  title            text not null check (char_length(title) between 3 and 200),
  decided_on       date not null,
  context          text,
  justification    text,
  data_used        text,
  investment       numeric(14,2) check (investment is null or investment >= 0),
  risks            text,
  expected_result  text,
  review_on        date,
  actual_result    text,
  outcome          text not null default 'pendente' check (outcome in ('pendente','acertou','parcial','errou')),
  reviewed_at      timestamptz,
  tags             text[] not null default '{}',
  created_by       uuid default auth.uid() references auth.users(id) on delete set null,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  check (review_on is null or review_on >= decided_on),
  check (outcome = 'pendente' or char_length(coalesce(actual_result, '')) >= 3)
);
create or replace function public.tg_decision_review() returns trigger language plpgsql as $$
begin
  if new.outcome <> 'pendente' and (tg_op = 'INSERT' or old.outcome = 'pendente') then new.reviewed_at := now(); end if;
  if new.outcome = 'pendente' then new.reviewed_at := null; end if;
  return new;
end $$;
create trigger decision_log_review before insert or update on public.decision_log for each row execute function public.tg_decision_review();

-- ---------------------------------------------------------------------
-- Simulações de expansão (premissas por cenário)
-- ---------------------------------------------------------------------
create table public.expansion_simulations (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references public.organizations(id) on delete cascade,
  kind        text not null check (kind in ('ampliacao_loja','contratacao','nova_unidade','estoque','marketing','ecommerce','financiamento')),
  title       text not null check (char_length(title) between 3 and 160),
  inputs      jsonb not null,
  notes       text,
  created_by  uuid default auth.uid() references auth.users(id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  check (jsonb_typeof(inputs) = 'object' and inputs ?& array['pessimista','base','otimista'])
);
alter table public.growth_projects add constraint growth_projects_simulation_fk foreign key (simulation_id) references public.expansion_simulations(id) on delete set null;

-- ---------------------------------------------------------------------
-- Métricas consolidadas
-- ---------------------------------------------------------------------
create or replace function public.partner_period_metrics(p_org uuid, p_from date, p_to date)
returns jsonb language plpgsql stable security invoker set search_path = public as $$
declare v_tz text; v_dre jsonb; v_loja numeric; v_loja_n int; v_dev numeric; v_on numeric; v_on_n int; v_on_cost numeric; v_pl numeric; v_rop numeric; v_rliq numeric; v_rec numeric;
begin
  if not is_partner(p_org) then raise exception 'Acesso restrito aos sócios autorizados.' using errcode = '42501'; end if;
  select timezone into v_tz from organizations where id = p_org;
  select coalesce(sum(total), 0), count(*) into v_loja, v_loja_n from sales where org_id = p_org and status = 'concluida' and (sold_at at time zone v_tz)::date between p_from and p_to;
  select coalesce(sum(value), 0) into v_dev from sale_returns where org_id = p_org and return_date between p_from and p_to;
  select coalesce(sum(o.total), 0), count(*), coalesce(sum((select sum(i.quantity * coalesce(i.cost_price, 0)) from ecommerce_order_items i where i.order_id = o.id)), 0)
         + coalesce(sum(o.shipping_cost), 0) + coalesce(sum(o.payment_fee), 0)
    into v_on, v_on_n, v_on_cost
    from ecommerce_orders o where o.org_id = p_org and o.status_group in ('pago','enviado') and (o.ordered_at at time zone v_tz)::date between p_from and p_to;
  v_dre := dre_period(p_org, null, p_from, p_to, 'competencia');
  select coalesce(sum(e.amount), 0) into v_pl from financial_entries e join financial_categories c on c.id = e.category_id
   where e.org_id = p_org and e.status not in ('cancelado','renegociado') and c.partner_kind = 'pro_labore' and e.competence_date between p_from and p_to;
  v_rop := coalesce((v_dre ->> 'resultado_operacional')::numeric, 0);
  v_rliq := coalesce((v_dre ->> 'resultado_liquido')::numeric, 0);
  v_rec := v_loja - v_dev + v_on;
  return jsonb_build_object(
    'faturamento_loja', round(v_loja - v_dev, 2), 'faturamento_online', round(v_on, 2), 'faturamento', round(v_rec, 2),
    'pedidos_loja', v_loja_n, 'pedidos_online', v_on_n, 'ticket_medio', case when v_loja_n + v_on_n > 0 then round(v_rec / (v_loja_n + v_on_n), 2) end,
    'online_resultado', round(v_on - v_on_cost, 2),
    'pro_labore_dre', round(v_pl, 2),
    -- Resultado operacional da empresa SEM remuneração dos sócios (pró-labore devolvido) + contribuição dos pedidos online
    'resultado_operacional', round(v_rop + v_pl + (v_on - v_on_cost), 2),
    'resultado_operacional_pos_prolabore', round(v_rop + (v_on - v_on_cost), 2),
    'resultado_liquido', round(v_rliq + (v_on - v_on_cost), 2),
    'margem_operacional', case when v_rec > 0 then round(100 * (v_rop + v_pl + (v_on - v_on_cost)) / v_rec, 1) end,
    'dre', v_dre);
end $$;

-- Posição patrimonial na data (caixa, recebíveis, estoque, bens cadastrados, obrigações)
create or replace function public.partner_balance_position(p_org uuid, p_date date default null)
returns jsonb language plpgsql stable security invoker set search_path = public as $$
declare v_d date; v_cash numeric; v_recv numeric; v_recv12 numeric; v_stock numeric; v_assets numeric; v_pay numeric; v_pay12 numeric; v_debt numeric;
begin
  if not is_partner(p_org) then raise exception 'Acesso restrito aos sócios autorizados.' using errcode = '42501'; end if;
  v_d := coalesce(p_date, (now() at time zone (select timezone from organizations where id = p_org))::date);
  select coalesce(sum(saldo), 0) into v_cash from account_balances(p_org, v_d) where active;
  select coalesce(sum(amount - coalesce(paid_amount, 0)), 0), coalesce(sum(amount - coalesce(paid_amount, 0)) filter (where due_date <= v_d + 365), 0) into v_recv, v_recv12
    from financial_entries where org_id = p_org and kind = 'receber' and status in ('pendente','parcial');
  select coalesce(sum(greatest(sl.quantity, 0) * coalesce(p.cost_price, 0)), 0) into v_stock from stock_levels sl join products p on p.id = sl.product_id where sl.org_id = p_org;
  select coalesce(sum(current_value), 0) into v_assets from business_assets where org_id = p_org and active;
  select coalesce(sum(amount - coalesce(paid_amount, 0)), 0), coalesce(sum(amount - coalesce(paid_amount, 0)) filter (where due_date <= v_d + 365), 0),
         coalesce(sum(amount - coalesce(paid_amount, 0)) filter (where debt_id is not null or renegotiation_id is not null), 0)
    into v_pay, v_pay12, v_debt
    from financial_entries where org_id = p_org and kind = 'pagar' and status in ('pendente','parcial');
  return jsonb_build_object('data', v_d, 'caixa', round(v_cash, 2), 'a_receber', round(v_recv, 2), 'estoque_custo', round(v_stock, 2), 'bens_cadastrados', round(v_assets, 2),
    'ativos', round(v_cash + v_recv + v_stock + v_assets, 2), 'a_pagar', round(v_pay, 2), 'dividas', round(v_debt, 2), 'fornecedores_outros', round(v_pay - v_debt, 2),
    'patrimonio_liquido', round(v_cash + v_recv + v_stock + v_assets - v_pay, 2),
    'capital_de_giro', round(v_cash + v_recv12 + v_stock - v_pay12, 2),
    'endividamento_pct', case when v_cash + v_recv + v_stock + v_assets > 0 then round(100 * v_pay / (v_cash + v_recv + v_stock + v_assets), 1) end);
end $$;

-- Movimentações dos sócios no período: registradas aqui + títulos do Financeiro em categorias de sócios ainda não vinculados
create or replace function public.partner_owner_flows(p_org uuid, p_from date, p_to date)
returns jsonb language plpgsql stable security invoker set search_path = public as $$
begin
  if not is_partner(p_org) then raise exception 'Acesso restrito aos sócios autorizados.' using errcode = '42501'; end if;
  return (with f as (
      select kind, amount, partner_id from partner_movements where org_id = p_org and movement_date between p_from and p_to
      union all
      select c.partner_kind, e.amount, null from financial_entries e join financial_categories c on c.id = e.category_id
       where e.org_id = p_org and e.status not in ('cancelado','renegociado') and c.partner_kind is not null and e.competence_date between p_from and p_to
         and not exists (select 1 from partner_movements m where m.financial_entry_id = e.id))
    select jsonb_build_object(
      'aportes', coalesce(sum(amount) filter (where kind = 'aporte'), 0), 'emprestimos_socios', coalesce(sum(amount) filter (where kind = 'emprestimo_socio'), 0),
      'devolucoes_emprestimo', coalesce(sum(amount) filter (where kind = 'devolucao_emprestimo'), 0), 'retiradas', coalesce(sum(amount) filter (where kind = 'retirada'), 0),
      'pro_labore', coalesce(sum(amount) filter (where kind = 'pro_labore'), 0), 'distribuicoes', coalesce(sum(amount) filter (where kind = 'distribuicao'), 0),
      'saldo_socios', coalesce(sum(case when kind in ('aporte','emprestimo_socio') then amount else -amount end), 0),
      'por_socio', coalesce((select jsonb_agg(jsonb_build_object('partner_id', p.id, 'nome', p.name, 'participacao', p.share_pct,
          'aportes', coalesce((select sum(amount) from f where f.partner_id = p.id and kind in ('aporte','emprestimo_socio')), 0),
          'saidas', coalesce((select sum(amount) from f where f.partner_id = p.id and kind in ('retirada','pro_labore','distribuicao','devolucao_emprestimo')), 0)) order by p.name)
        from partners p where p.org_id = p_org and p.active), '[]'::jsonb),
      'sem_socio', coalesce(sum(amount) filter (where partner_id is null), 0)) from f);
end $$;

create or replace function public.get_partner_panel(p_org uuid, p_from date, p_to date)
returns jsonb language plpgsql stable security invoker set search_path = public as $$
declare v_m date; v_series jsonb := '[]'::jsonb; v_end date; v_x jsonb;
begin
  if not is_partner(p_org) then raise exception 'Acesso restrito aos sócios autorizados.' using errcode = '42501'; end if;
  v_m := (date_trunc('month', p_to) - interval '11 months')::date;
  while v_m <= p_to loop
    v_end := least((v_m + interval '1 month - 1 day')::date, p_to);
    v_x := partner_period_metrics(p_org, v_m, v_end);
    v_series := v_series || jsonb_build_object('mes', to_char(v_m, 'YYYY-MM'), 'faturamento', v_x -> 'faturamento', 'resultado_operacional', v_x -> 'resultado_operacional',
      'saidas_socios', (partner_owner_flows(p_org, v_m, v_end) ->> 'retiradas')::numeric + (partner_owner_flows(p_org, v_m, v_end) ->> 'distribuicoes')::numeric + (partner_owner_flows(p_org, v_m, v_end) ->> 'pro_labore')::numeric);
    v_m := (v_m + interval '1 month')::date;
  end loop;
  return jsonb_build_object(
    'metricas', partner_period_metrics(p_org, p_from, p_to),
    'posicao', partner_balance_position(p_org, null),
    'socios', partner_owner_flows(p_org, p_from, p_to),
    'investimentos', (select jsonb_build_object('total', coalesce(sum(e.amount), 0), 'itens', coalesce(jsonb_agg(jsonb_build_object('descricao', e.description, 'valor', e.amount, 'data', e.competence_date) order by e.amount desc) filter (where e.id is not null), '[]'::jsonb))
        from financial_entries e join financial_categories c on c.id = e.category_id
       where e.org_id = p_org and e.status not in ('cancelado','renegociado') and c.dre_group = 'investimento' and e.competence_date between p_from and p_to),
    'dividas_ativas', (select count(*) from debts where org_id = p_org and status = 'ativa'),
    'serie', v_series,
    'decisoes_para_avaliar', (select count(*) from decision_log where org_id = p_org and outcome = 'pendente' and review_on <= p_to));
end $$;

-- Acompanhamento da jornada: médias dos últimos meses fechados e retrato atual
create or replace function public.get_growth_status(p_org uuid)
returns jsonb language plpgsql stable security invoker set search_path = public as $$
declare v_tz text; v_today date; v_m date; v_months jsonb := '[]'::jsonb; v_x jsonb; v_avg numeric := 0; v_n int := 0; v_last date; v_pos jsonb; v_cap int; v_mkt numeric; v_team int;
begin
  if not is_partner(p_org) then raise exception 'Acesso restrito aos sócios autorizados.' using errcode = '42501'; end if;
  select timezone into v_tz from organizations where id = p_org;
  v_today := (now() at time zone v_tz)::date;
  for i in reverse 6..1 loop
    v_m := (date_trunc('month', v_today) - make_interval(months => i))::date;
    v_x := partner_period_metrics(p_org, v_m, (v_m + interval '1 month - 1 day')::date);
    v_months := v_months || jsonb_build_object('mes', to_char(v_m, 'YYYY-MM'), 'faturamento', v_x -> 'faturamento', 'margem_operacional', v_x -> 'margem_operacional',
      'resultado_operacional', v_x -> 'resultado_operacional');
    if i <= 3 then v_avg := v_avg + (v_x ->> 'faturamento')::numeric; v_n := v_n + 1; end if;
  end loop;
  v_last := (date_trunc('month', v_today) - interval '1 month')::date;
  v_pos := partner_balance_position(p_org, null);
  select (select count(*) from sales where org_id = p_org and status = 'concluida' and date_trunc('month', sold_at at time zone v_tz) = v_last)
       + (select count(*) from ecommerce_orders where org_id = p_org and status_group in ('pago','enviado') and date_trunc('month', ordered_at at time zone v_tz) = v_last)
       + (select count(*) from wa_conversations where org_id = p_org and date_trunc('month', created_at at time zone v_tz) = v_last) into v_cap;
  select coalesce(sum(e.amount), 0) into v_mkt from financial_entries e join financial_categories c on c.id = e.category_id
   where e.org_id = p_org and e.status not in ('cancelado','renegociado') and c.is_marketing and date_trunc('month', e.competence_date) = v_last;
  select count(*) into v_team from employees where org_id = p_org and status = 'ativo';
  return jsonb_build_object('meses', v_months, 'media_3m', round(v_avg / greatest(v_n, 1), 2),
    'atual', jsonb_build_object('margem_operacional', v_months -> 5 -> 'margem_operacional', 'estoque_custo', v_pos -> 'estoque_custo', 'capital_de_giro', v_pos -> 'capital_de_giro',
      'atendimentos_mes', v_cap, 'equipe', v_team, 'marketing_mes', round(v_mkt, 2), 'mes_referencia', to_char(v_last, 'YYYY-MM')),
    'etapa_atual', (select jsonb_build_object('id', id, 'position', position, 'name', name, 'revenue_target', revenue_target) from growth_stages
                     where org_id = p_org and revenue_target <= v_avg / greatest(v_n, 1) order by revenue_target desc limit 1),
    'proxima_etapa', (select jsonb_build_object('id', id, 'position', position, 'name', name, 'revenue_target', revenue_target) from growth_stages
                     where org_id = p_org and revenue_target > v_avg / greatest(v_n, 1) order by revenue_target limit 1));
end $$;

-- ---------------------------------------------------------------------
-- RLS: tudo só para sócios autorizados
-- ---------------------------------------------------------------------
alter table public.partner_access enable row level security;
create policy partner_access_select on public.partner_access for select to authenticated using (is_partner(org_id));
-- escrita só por partner_authorize / partner_revoke / gatilho
alter table public.partner_audit enable row level security;
create policy partner_audit_select on public.partner_audit for select to authenticated using (is_partner(org_id));

do $$ declare t text; begin
  foreach t in array array['partners','partner_movements','business_assets','strategic_objectives','strategic_goals','kpis','kpi_values','action_plans','swot_items',
                           'growth_stages','growth_projects','decision_log','expansion_simulations'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy %I_partners on public.%I for all to authenticated using (public.is_partner(org_id)) with check (public.is_partner(org_id))', t, t);
    execute format('create trigger %I_partner_audit after insert or update or delete on public.%I for each row execute function public.tg_partner_audit()', t, t);
  end loop;
  foreach t in array array['partners','business_assets','strategic_objectives','strategic_goals','kpis','action_plans','growth_stages','growth_projects','decision_log','expansion_simulations'] loop
    execute format('create trigger %I_updated_at before update on public.%I for each row execute function public.tg_set_updated_at()', t, t);
  end loop;
end $$;
-- Movimentação com título no Financeiro não é apagada aqui (o título continua lá): só sem vínculo.
drop policy partner_movements_partners on public.partner_movements;
create policy partner_movements_select on public.partner_movements for select to authenticated using (is_partner(org_id));
create policy partner_movements_insert on public.partner_movements for insert to authenticated with check (is_partner(org_id));
create policy partner_movements_update on public.partner_movements for update to authenticated using (is_partner(org_id)) with check (is_partner(org_id));
create policy partner_movements_delete on public.partner_movements for delete to authenticated using (is_partner(org_id) and financial_entry_id is null);

revoke execute on function public.seed_growth_stages(uuid) from public;
