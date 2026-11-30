-- =====================================================================
-- 0013: Comercial
-- Vendedores, canais por tipo, metas por período e dimensão, calendário
-- de funcionamento, fluxo de atendimentos, devoluções/trocas/cancelamentos,
-- movimentos de estoque, importação de vendas (planilha agora, API depois)
-- e indicadores comerciais. Venda → financeiro e estoque sem duplicidade.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Permissões
-- ---------------------------------------------------------------------
insert into public.permission_catalog (key, module, label, description, sort_order) values
  ('comercial.devolucoes', 'comercial', 'Devoluções, trocas e cancelamentos', 'Registrar devoluções e trocas; cancelar vendas (edição)', 31),
  ('comercial.importacao', 'comercial', 'Importação de vendas', 'Importar vendas de planilhas do ERP', 32),
  ('comercial.metas',      'comercial', 'Metas comerciais', 'Criar e alterar metas de vendas', 33)
on conflict (key) do nothing;

create or replace function public.seed_commercial_permissions(p_org uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  insert into role_permissions (org_id, role, permission_key, can_view, can_create, can_edit, can_delete, can_export) values
    (p_org, 'administrador', 'comercial.devolucoes', true, true, true, true, true),
    (p_org, 'administrador', 'comercial.importacao', true, true, true, true, true),
    (p_org, 'administrador', 'comercial.metas',      true, true, true, true, true),
    (p_org, 'financeiro',    'comercial.devolucoes', true, false, false, false, true),
    (p_org, 'financeiro',    'comercial.metas',      true, false, false, false, true),
    (p_org, 'vendedor',      'comercial.devolucoes', true, true, false, false, false),
    (p_org, 'vendedor',      'comercial.metas',      true, false, false, false, false)
  on conflict (org_id, role, permission_key) do nothing;
end $$;

do $$ declare o uuid; begin
  for o in select id from public.organizations loop perform public.seed_commercial_permissions(o); end loop;
end $$;

create or replace function public.tg_org_commercial_seed()
returns trigger language plpgsql security definer set search_path = public as $$
begin perform seed_commercial_permissions(new.id); return new; end $$;
create trigger organizations_commercial_seed after insert on public.organizations
  for each row execute function public.tg_org_commercial_seed();

-- ---------------------------------------------------------------------
-- Canais: tipo comercial (loja física, WhatsApp, e-commerce, outros)
-- ---------------------------------------------------------------------
create or replace function public.channel_kind_from_name(p text)
returns text language sql immutable set search_path = public as $$
  select case
    when p ~* '(e-?commerce|site|online|virtual|shop)' then 'ecommerce'
    when p ~* '(whats|zap|grupo|vip)' then 'whatsapp'
    when p ~* '(loja|f[ií]sica|balc[aã]o|presencial)' then 'loja_fisica'
    else 'outro' end
$$;

alter table public.sales_channels add column kind text check (kind in ('loja_fisica','whatsapp','ecommerce','outro'));
update public.sales_channels set kind = public.channel_kind_from_name(name);

create or replace function public.tg_channel_kind()
returns trigger language plpgsql set search_path = public as $$
begin
  if new.kind is null then new.kind := channel_kind_from_name(new.name); end if;
  return new;
end $$;
create trigger sales_channels_kind before insert or update on public.sales_channels
  for each row execute function public.tg_channel_kind();
alter table public.sales_channels alter column kind set not null;

-- ---------------------------------------------------------------------
-- Vendedores (não precisam ser usuários da plataforma)
-- ---------------------------------------------------------------------
create table public.sellers (
  id              uuid primary key default gen_random_uuid(),
  org_id          uuid not null references public.organizations(id) on delete cascade,
  unit_id         uuid references public.units(id) on delete set null,
  name            text not null check (char_length(name) between 2 and 120),
  user_id         uuid references auth.users(id) on delete set null,
  commission_pct  numeric(5,2) not null default 0 check (commission_pct between 0 and 100),
  active          boolean not null default true,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (org_id, name)
);

-- Categoria de produto (moda infantil: bodies, vestidos, conjuntos...)
alter table public.products add column category text;

-- ---------------------------------------------------------------------
-- Importações (planilha agora; API no futuro usa o mesmo registro)
-- ---------------------------------------------------------------------
create table public.import_batches (
  id             uuid primary key default gen_random_uuid(),
  org_id         uuid not null references public.organizations(id) on delete cascade,
  module         text not null check (module in ('comercial','financeiro','compras')),
  source         text not null check (source in ('planilha','api')),
  provider       text,
  file_name      text,
  total_rows     integer not null default 0,
  created_count  integer not null default 0,
  skipped_count  integer not null default 0,
  error_count    integer not null default 0,
  errors         jsonb not null default '[]'::jsonb,
  options        jsonb not null default '{}'::jsonb,
  created_by     uuid default auth.uid() references auth.users(id) on delete set null,
  created_at     timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Vendas: novos campos
-- ---------------------------------------------------------------------
alter table public.sales
  add column salesperson_id    uuid references public.sellers(id) on delete set null,
  add column campaign_id       uuid references public.campaigns(id) on delete set null,
  add column source            text not null default 'manual' check (source in ('manual','importacao','api')),
  add column external_id       text,
  add column import_batch_id   uuid references public.import_batches(id) on delete set null,
  add column time_known        boolean not null default true,
  add column credit_used       numeric(12,2) not null default 0 check (credit_used >= 0),
  add column credit_return_id  uuid,
  add column finance_generated boolean not null default true,
  add column stock_applied     boolean not null default false,
  add column cancelled_at      timestamptz,
  add column cancelled_reason  text,
  add constraint sales_credit_le_total check (credit_used <= subtotal - discount);
create unique index sales_external_unique on public.sales(org_id, source, external_id) where external_id is not null;
create index sales_salesperson_idx on public.sales(salesperson_id);
create index sales_campaign_idx on public.sales(campaign_id);

alter table public.sale_items
  add column list_price    numeric(12,2) check (list_price is null or list_price >= 0),
  add column category      text,
  add column sku           text,
  add column color         text,
  add column returned_qty  integer not null default 0 check (returned_qty >= 0),
  add constraint sale_items_returned_le check (returned_qty <= quantity);

-- ---------------------------------------------------------------------
-- Devoluções e trocas
-- ---------------------------------------------------------------------
create table public.sale_returns (
  id             uuid primary key default gen_random_uuid(),
  org_id         uuid not null references public.organizations(id) on delete cascade,
  unit_id        uuid not null references public.units(id),
  sale_id        uuid not null references public.sales(id) on delete cascade,
  kind           text not null check (kind in ('devolucao','troca')),
  return_date    date not null,
  reason         text,
  value          numeric(12,2) not null check (value >= 0),
  refund_amount  numeric(12,2) not null default 0 check (refund_amount >= 0),
  refund_method  public.payment_method,
  credit_amount  numeric(12,2) generated always as (value - refund_amount) stored,
  notes          text,
  created_by     uuid default auth.uid() references auth.users(id) on delete set null,
  created_at     timestamptz not null default now(),
  check (refund_amount <= value),
  check (refund_amount = 0 or refund_method is not null)
);
create index sale_returns_sale_idx on public.sale_returns(sale_id);
create index sale_returns_org_date_idx on public.sale_returns(org_id, return_date);

create table public.sale_return_items (
  return_id     uuid not null references public.sale_returns(id) on delete cascade,
  sale_item_id  uuid not null references public.sale_items(id) on delete cascade,
  org_id        uuid not null references public.organizations(id) on delete cascade,
  quantity      integer not null check (quantity > 0),
  value         numeric(12,2) not null check (value >= 0),
  restock       boolean not null default true,
  primary key (return_id, sale_item_id)
);

alter table public.sales add constraint sales_credit_return_fk
  foreign key (credit_return_id) references public.sale_returns(id) on delete set null;
alter table public.financial_entries add column sale_return_id uuid references public.sale_returns(id) on delete set null;
create index fin_entries_return_idx on public.financial_entries(sale_return_id);

-- ---------------------------------------------------------------------
-- Movimentos de estoque (rastreabilidade; preparado para o módulo Estoque)
-- ---------------------------------------------------------------------
create table public.stock_movements (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references public.organizations(id) on delete cascade,
  unit_id     uuid not null references public.units(id) on delete cascade,
  product_id  uuid not null references public.products(id) on delete cascade,
  quantity    integer not null check (quantity <> 0),
  reason      text not null check (reason in ('venda','cancelamento_venda','devolucao','troca','recebimento_compra','ajuste','importacao')),
  ref_type    text,
  ref_id      uuid,
  created_by  uuid default auth.uid() references auth.users(id) on delete set null,
  created_at  timestamptz not null default now()
);
create index stock_movements_product_idx on public.stock_movements(product_id, created_at desc);
create index stock_movements_ref_idx on public.stock_movements(ref_type, ref_id);

-- ---------------------------------------------------------------------
-- Metas por período e dimensão
-- ---------------------------------------------------------------------
create table public.commercial_goals (
  id            uuid primary key default gen_random_uuid(),
  org_id        uuid not null references public.organizations(id) on delete cascade,
  unit_id       uuid references public.units(id) on delete cascade,
  period_type   text not null check (period_type in ('dia','semana','mes','ano')),
  period_start  date not null,
  dimension     text not null default 'geral' check (dimension in ('geral','vendedor','canal','marca','campanha')),
  seller_id     uuid references public.sellers(id) on delete cascade,
  channel_id    uuid references public.sales_channels(id) on delete cascade,
  brand_id      uuid references public.brands(id) on delete cascade,
  campaign_id   uuid references public.campaigns(id) on delete cascade,
  amount        numeric(14,2) not null check (amount > 0),
  notes         text,
  created_by    uuid default auth.uid() references auth.users(id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  check (period_type <> 'semana' or extract(isodow from period_start) = 1),
  check (period_type <> 'mes' or extract(day from period_start) = 1),
  check (period_type <> 'ano' or (extract(month from period_start) = 1 and extract(day from period_start) = 1)),
  check (
    (dimension = 'geral'    and seller_id is null and channel_id is null and brand_id is null and campaign_id is null) or
    (dimension = 'vendedor' and seller_id is not null and channel_id is null and brand_id is null and campaign_id is null) or
    (dimension = 'canal'    and channel_id is not null and seller_id is null and brand_id is null and campaign_id is null) or
    (dimension = 'marca'    and brand_id is not null and seller_id is null and channel_id is null and campaign_id is null) or
    (dimension = 'campanha' and campaign_id is not null and seller_id is null and channel_id is null and brand_id is null))
);
create unique index commercial_goals_unique on public.commercial_goals (
  org_id, coalesce(unit_id, '00000000-0000-0000-0000-000000000000'::uuid), period_type, period_start, dimension,
  coalesce(seller_id, channel_id, brand_id, campaign_id, '00000000-0000-0000-0000-000000000000'::uuid));

create or replace function public.goal_period_end(p_type text, p_start date)
returns date language sql immutable as $$
  select case p_type
    when 'dia' then p_start
    when 'semana' then p_start + 6
    when 'mes' then (p_start + interval '1 month - 1 day')::date
    else (p_start + interval '1 year - 1 day')::date end
$$;

-- Meta mensal geral continua espelhada em sales_goals (Central, Open to Buy e Planejamento a usam)
insert into public.commercial_goals (org_id, unit_id, period_type, period_start, dimension, amount, notes, created_at)
select org_id, unit_id, 'mes', month, 'geral', amount, notes, created_at from public.sales_goals
on conflict do nothing;

create or replace function public.tg_goals_mirror()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op in ('UPDATE','DELETE') and old.period_type = 'mes' and old.dimension = 'geral' then
    delete from sales_goals where org_id = old.org_id and unit_id is not distinct from old.unit_id and month = old.period_start;
  end if;
  if tg_op in ('INSERT','UPDATE') and new.period_type = 'mes' and new.dimension = 'geral' then
    insert into sales_goals (org_id, unit_id, month, amount, notes)
    values (new.org_id, new.unit_id, new.period_start, new.amount, new.notes)
    on conflict (org_id, coalesce(unit_id, '00000000-0000-0000-0000-000000000000'::uuid), month)
    do update set amount = excluded.amount, notes = excluded.notes;
  end if;
  return null;
end $$;
create trigger commercial_goals_mirror after insert or update or delete on public.commercial_goals
  for each row execute function public.tg_goals_mirror();

-- ---------------------------------------------------------------------
-- Calendário real de funcionamento e fluxo de atendimentos
-- ---------------------------------------------------------------------
create table public.business_calendar (
  id           uuid primary key default gen_random_uuid(),
  org_id       uuid not null references public.organizations(id) on delete cascade,
  unit_id      uuid references public.units(id) on delete cascade,
  day          date not null,
  is_open      boolean not null,
  description  text not null check (char_length(description) between 2 and 120),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create unique index business_calendar_unique on public.business_calendar
  (org_id, coalesce(unit_id, '00000000-0000-0000-0000-000000000000'::uuid), day);

create table public.store_traffic (
  id           uuid primary key default gen_random_uuid(),
  org_id       uuid not null references public.organizations(id) on delete cascade,
  unit_id      uuid not null references public.units(id) on delete cascade,
  channel_id   uuid references public.sales_channels(id) on delete cascade,
  day          date not null,
  visitors     integer check (visitors is null or visitors >= 0),
  attendances  integer not null check (attendances >= 0),
  notes        text,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create unique index store_traffic_unique on public.store_traffic
  (org_id, unit_id, coalesce(channel_id, '00000000-0000-0000-0000-000000000000'::uuid), day);

-- Dias de funcionamento: dia da semana configurado, menos fechamentos, mais aberturas especiais
create or replace function public.open_days(p_org uuid, p_unit uuid, p_from date, p_to date)
returns setof date language sql stable security invoker set search_path = public as $$
  select g::date from generate_series(p_from, p_to, interval '1 day') g
   where coalesce(
     (select bc.is_open from business_calendar bc
       where bc.org_id = p_org and bc.day = g::date and (bc.unit_id is null or bc.unit_id = p_unit)
       order by (bc.unit_id is null) limit 1),
     extract(isodow from g)::smallint = any(coalesce((select working_weekdays from organizations where id = p_org), '{}'::smallint[])))
   order by 1
$$;

-- ---------------------------------------------------------------------
-- updated_at, RLS e auditoria
-- ---------------------------------------------------------------------
do $$ declare t text; begin
  foreach t in array array['sellers','commercial_goals','business_calendar','store_traffic'] loop
    execute format('create trigger %I_updated_at before update on public.%I for each row execute function public.tg_set_updated_at()', t, t);
  end loop;
end $$;

do $$ declare t text; begin
  foreach t in array array['sellers','business_calendar','store_traffic'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy %I_select on public.%I for select to authenticated using (public.has_perm(org_id, ''comercial'', ''view''))', t, t);
    execute format('create policy %I_insert on public.%I for insert to authenticated with check (public.has_perm(org_id, ''comercial'', ''edit''))', t, t);
    execute format('create policy %I_update on public.%I for update to authenticated using (public.has_perm(org_id, ''comercial'', ''edit'')) with check (public.has_perm(org_id, ''comercial'', ''edit''))', t, t);
    execute format('create policy %I_delete on public.%I for delete to authenticated using (public.has_perm(org_id, ''comercial'', ''delete''))', t, t);
    execute format('create trigger %I_audit after insert or update or delete on public.%I for each row execute function public.tg_audit()', t, t);
  end loop;
end $$;
-- Vendedor registra o fluxo do dia
create policy store_traffic_insert_create on public.store_traffic for insert to authenticated
  with check (public.has_perm(org_id, 'comercial', 'create') and public.can_access_unit(org_id, unit_id));

alter table public.commercial_goals enable row level security;
create policy commercial_goals_select on public.commercial_goals for select to authenticated using (public.has_perm(org_id, 'comercial', 'view'));
create policy commercial_goals_insert on public.commercial_goals for insert to authenticated with check (public.has_perm(org_id, 'comercial.metas', 'create'));
create policy commercial_goals_update on public.commercial_goals for update to authenticated
  using (public.has_perm(org_id, 'comercial.metas', 'edit')) with check (public.has_perm(org_id, 'comercial.metas', 'edit'));
create policy commercial_goals_delete on public.commercial_goals for delete to authenticated using (public.has_perm(org_id, 'comercial.metas', 'delete'));
create trigger commercial_goals_audit after insert or update or delete on public.commercial_goals for each row execute function public.tg_audit();

-- Devoluções: leitura com comercial; escrita só pelas RPCs
alter table public.sale_returns enable row level security;
alter table public.sale_return_items enable row level security;
create policy sale_returns_select on public.sale_returns for select to authenticated using (public.has_perm(org_id, 'comercial', 'view'));
create policy sale_returns_select_fin on public.sale_returns for select to authenticated using (public.has_perm(org_id, 'financeiro', 'view'));
create policy sale_return_items_select on public.sale_return_items for select to authenticated using (public.has_perm(org_id, 'comercial', 'view'));
create trigger sale_returns_audit after insert or update or delete on public.sale_returns for each row execute function public.tg_audit();

alter table public.stock_movements enable row level security;
create policy stock_movements_select on public.stock_movements for select to authenticated
  using (public.has_perm(org_id, 'estoque', 'view') or public.has_perm(org_id, 'comercial', 'view'));

alter table public.import_batches enable row level security;
create policy import_batches_select on public.import_batches for select to authenticated
  using (public.has_perm(org_id, module || '.importacao', 'view') or public.has_perm(org_id, module, 'edit'));

-- Venda criada/alterada só pelas RPCs a partir de agora: impede inserção direta que pularia financeiro/estoque
drop policy if exists sales_insert on public.sales;
drop policy if exists sale_items_insert on public.sale_items;
drop policy if exists sale_items_update on public.sale_items;
drop policy if exists sale_items_delete on public.sale_items;

-- ---------------------------------------------------------------------
-- Categoria financeira para devoluções e estornos
-- ---------------------------------------------------------------------
insert into public.financial_categories (org_id, name, kind, dre_group)
select o.id, 'Devoluções e estornos de vendas', 'pagar', 'deducao' from public.organizations o
on conflict do nothing;

create or replace function public.returns_category(p_org uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
  select id into v from financial_categories where org_id = p_org and name = 'Devoluções e estornos de vendas' and kind = 'pagar';
  if v is null then
    insert into financial_categories (org_id, name, kind, dre_group) values (p_org, 'Devoluções e estornos de vendas', 'pagar', 'deducao')
    returning id into v;
  end if;
  return v;
end $$;

-- ---------------------------------------------------------------------
-- Estoque: movimento + saldo (interno)
-- ---------------------------------------------------------------------
create or replace function public.apply_stock(p_org uuid, p_unit uuid, p_product uuid, p_delta integer, p_reason text, p_ref_type text, p_ref_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_delta = 0 or p_product is null then return; end if;
  insert into stock_movements (org_id, unit_id, product_id, quantity, reason, ref_type, ref_id)
  values (p_org, p_unit, p_product, p_delta, p_reason, p_ref_type, p_ref_id);
  insert into stock_levels (product_id, unit_id, org_id, quantity) values (p_product, p_unit, p_org, p_delta)
  on conflict (product_id, unit_id) do update set quantity = stock_levels.quantity + excluded.quantity, updated_at = now();
end $$;

-- ---------------------------------------------------------------------
-- Criação de venda (núcleo único para registro manual, importação e API)
-- p_finance: gera recebíveis; p_stock: baixa estoque dos itens com produto.
-- ---------------------------------------------------------------------
create or replace function public.create_sale_core(p jsonb, p_finance boolean, p_stock boolean)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_org        uuid := (p ->> 'org_id')::uuid;
  v_unit       uuid := (p ->> 'unit_id')::uuid;
  v_org_row    organizations;
  v_acq        card_acquirers;
  v_acq_id     uuid := nullif(p ->> 'acquirer_id', '')::uuid;
  v_brand      text := nullif(lower(trim(p ->> 'card_brand')), '');
  v_sale       uuid;
  v_customer   uuid := nullif(p ->> 'customer_id', '')::uuid;
  v_channel    uuid := nullif(p ->> 'channel_id', '')::uuid;
  v_person     uuid := nullif(p ->> 'salesperson_id', '')::uuid;
  v_campaign   uuid := nullif(p ->> 'campaign_id', '')::uuid;
  v_credit_ret uuid := nullif(p ->> 'credit_return_id', '')::uuid;
  v_credit     numeric(12,2) := coalesce(nullif(p ->> 'credit_used', '')::numeric, 0);
  v_method     payment_method := (p ->> 'payment_method')::payment_method;
  v_inst       integer := greatest(1, least(24, coalesce((p ->> 'installments')::int, 1)));
  v_discount   numeric(12,2) := coalesce(nullif(p ->> 'discount', '')::numeric, 0);
  v_sold_at    timestamptz := coalesce((p ->> 'sold_at')::timestamptz, now());
  v_subtotal   numeric(12,2) := 0;
  v_total      numeric(12,2);
  v_fin_total  numeric(12,2);
  v_local_date date;
  v_cat        uuid;
  v_item       jsonb;
  v_prod       products;
  v_item_id    uuid;
  v_fee_pct    numeric := 0;
  v_days       integer := 0;
  v_parcel_fee numeric(14,2);
  v_gross      numeric(14,2);
  v_balance    numeric(12,2);
  n            integer;
begin
  if not exists (select 1 from units where id = v_unit and org_id = v_org and active) then
    raise exception 'Unidade inválida.' using errcode = '22023';
  end if;
  if jsonb_typeof(p -> 'items') <> 'array' or jsonb_array_length(p -> 'items') = 0 then
    raise exception 'Informe ao menos um item.' using errcode = '22023';
  end if;
  if v_method is null then raise exception 'Informe a forma de pagamento.' using errcode = '22023'; end if;
  if v_method in ('dinheiro','pix','cartao_debito','transferencia') then v_inst := 1; end if;
  if v_acq_id is not null then
    select * into v_acq from card_acquirers where id = v_acq_id and org_id = v_org;
    if not found then raise exception 'Operadora inválida.' using errcode = '22023'; end if;
  end if;
  if v_channel is not null and not exists (select 1 from sales_channels where id = v_channel and org_id = v_org) then
    raise exception 'Canal inválido.' using errcode = '22023';
  end if;
  if v_person is not null and not exists (select 1 from sellers where id = v_person and org_id = v_org) then
    raise exception 'Vendedor inválido.' using errcode = '22023';
  end if;
  if v_campaign is not null and not exists (select 1 from campaigns where id = v_campaign and org_id = v_org) then
    raise exception 'Campanha inválida.' using errcode = '22023';
  end if;

  select * into v_org_row from organizations where id = v_org;
  v_local_date := (v_sold_at at time zone v_org_row.timezone)::date;

  if v_customer is null and coalesce(trim(p ->> 'customer_name'), '') <> '' then
    if has_perm(v_org, 'crm', 'create') or coalesce((p ->> 'allow_customer_create')::boolean, false) then
      select id into v_customer from customers
       where org_id = v_org and anonymized_at is null and nullif(trim(p ->> 'customer_phone'), '') is not null
         and regexp_replace(phone, '\D', '', 'g') = regexp_replace(p ->> 'customer_phone', '\D', '', 'g') limit 1;
      if v_customer is null then
        insert into customers (org_id, unit_id, name, phone, source_channel_id)
        values (v_org, v_unit, trim(p ->> 'customer_name'), nullif(trim(p ->> 'customer_phone'), ''), v_channel)
        returning id into v_customer;
      end if;
    end if;
  elsif v_customer is not null and not exists (select 1 from customers where id = v_customer and org_id = v_org) then
    raise exception 'Cliente inválido.' using errcode = '22023';
  end if;

  for v_item in select * from jsonb_array_elements(p -> 'items') loop
    if coalesce((v_item ->> 'quantity')::int, 0) <= 0 or coalesce((v_item ->> 'unit_price')::numeric, -1) < 0 then
      raise exception 'Item com quantidade ou preço inválido.' using errcode = '22023';
    end if;
    v_subtotal := v_subtotal + (v_item ->> 'quantity')::int * (v_item ->> 'unit_price')::numeric;
  end loop;
  if v_discount < 0 or v_discount > v_subtotal then raise exception 'Desconto inválido.' using errcode = '22023'; end if;
  v_total := v_subtotal - v_discount;

  -- Crédito de troca: limitado ao saldo do vale
  if v_credit < 0 or v_credit > v_total then raise exception 'Crédito de troca inválido.' using errcode = '22023'; end if;
  if v_credit > 0 then
    if v_credit_ret is null then raise exception 'Informe a troca de origem do crédito.' using errcode = '22023'; end if;
    perform 1 from sale_returns where id = v_credit_ret and org_id = v_org for update;
    if not found then raise exception 'Troca de origem inválida.' using errcode = '22023'; end if;
    select r.credit_amount - coalesce((select sum(s.credit_used) from sales s where s.credit_return_id = r.id and s.status = 'concluida'), 0)
      into v_balance from sale_returns r where r.id = v_credit_ret;
    if v_credit > v_balance then
      raise exception 'Crédito de troca insuficiente: saldo de R$ %.', to_char(v_balance, 'FM999G999G990D00') using errcode = '22023';
    end if;
  else
    v_credit_ret := null;
  end if;

  insert into sales (org_id, unit_id, sold_at, channel_id, customer_id, seller_id, salesperson_id, campaign_id, payment_method, installments,
                     subtotal, discount, notes, acquirer_id, card_brand, source, external_id, import_batch_id, time_known,
                     credit_used, credit_return_id, finance_generated, stock_applied)
  values (v_org, v_unit, v_sold_at, v_channel, v_customer, coalesce(nullif(p ->> 'seller_id', '')::uuid, auth.uid()), v_person, v_campaign,
          v_method, v_inst, v_subtotal, v_discount, nullif(trim(p ->> 'notes'), ''),
          case when v_method in ('cartao_debito','cartao_credito') then v_acq_id end,
          case when v_method in ('cartao_debito','cartao_credito') then v_brand end,
          coalesce(nullif(p ->> 'source', ''), 'manual'), nullif(trim(p ->> 'external_id'), ''), nullif(p ->> 'import_batch_id', '')::uuid,
          coalesce((p ->> 'time_known')::boolean, true), v_credit, v_credit_ret, p_finance, false)
  returning id into v_sale;

  for v_item in select * from jsonb_array_elements(p -> 'items') loop
    v_prod := null;
    if nullif(v_item ->> 'product_id', '') is not null then
      select * into v_prod from products where id = (v_item ->> 'product_id')::uuid and org_id = v_org;
      if not found then raise exception 'Produto inválido.' using errcode = '22023'; end if;
    end if;
    insert into sale_items (sale_id, org_id, product_id, brand_id, description, size, color, sku, category, quantity, unit_price, list_price, unit_cost)
    values (v_sale, v_org, v_prod.id,
            coalesce(nullif(v_item ->> 'brand_id', '')::uuid, v_prod.brand_id),
            coalesce(nullif(trim(v_item ->> 'description'), ''), v_prod.name, 'Item'),
            coalesce(nullif(trim(v_item ->> 'size'), ''), v_prod.size),
            coalesce(nullif(trim(v_item ->> 'color'), ''), v_prod.color),
            coalesce(nullif(trim(v_item ->> 'sku'), ''), v_prod.sku),
            coalesce(nullif(trim(v_item ->> 'category'), ''), v_prod.category),
            (v_item ->> 'quantity')::int, (v_item ->> 'unit_price')::numeric,
            coalesce(nullif(v_item ->> 'list_price', '')::numeric, v_prod.sale_price),
            coalesce(nullif(v_item ->> 'unit_cost', '')::numeric, v_prod.cost_price))
    returning id into v_item_id;
    if p_stock and v_prod.id is not null then
      perform apply_stock(v_org, v_unit, v_prod.id, -(v_item ->> 'quantity')::int, 'venda', 'sale_item', v_item_id);
    end if;
  end loop;
  if p_stock and exists (select 1 from sale_items where sale_id = v_sale and product_id is not null) then
    update sales set stock_applied = true where id = v_sale;
  end if;

  v_fin_total := v_total - v_credit;
  if not p_finance or v_fin_total <= 0 then return v_sale; end if;
  select id into v_cat from financial_categories where org_id = v_org and kind = 'receber' and name = 'Vendas';

  if v_method in ('dinheiro','pix','transferencia') then
    insert into financial_entries (org_id, unit_id, kind, description, category_id, amount, due_date, competence_date,
                                   status, paid_at, payment_method, sale_id)
    values (v_org, v_unit, 'receber', 'Venda ' || left(v_sale::text, 8), v_cat, v_fin_total, v_local_date, v_local_date,
            'pago', v_local_date, v_method, v_sale);
    return v_sale;
  end if;

  if v_method = 'cartao_debito' then
    v_fee_pct := case when v_acq_id is not null then card_fee_for(v_org, v_acq_id, v_brand, 'debito', 1) else v_org_row.card_fee_debit_pct end;
    v_days := case when v_acq_id is not null then v_acq.debit_days else v_org_row.card_debit_days end;
  elsif v_method = 'cartao_credito' then
    v_fee_pct := case when v_acq_id is not null then card_fee_for(v_org, v_acq_id, v_brand, 'credito', v_inst) else v_org_row.card_fee_credit_pct end;
    v_days := case when v_acq_id is not null then v_acq.credit_days else v_org_row.card_credit_days end;
  else
    v_fee_pct := 0; v_days := 30;
  end if;

  for n in 1..v_inst loop
    v_gross := case when n < v_inst then round(v_fin_total / v_inst, 2) else v_fin_total - round(v_fin_total / v_inst, 2) * (v_inst - 1) end;
    v_parcel_fee := round(v_gross * v_fee_pct / 100, 2);
    insert into financial_entries (org_id, unit_id, kind, description, category_id, amount, fee_amount, due_date,
      competence_date, status, payment_method, installment_number, installment_total, sale_id, acquirer_id, card_brand, account_id)
    values (v_org, v_unit, 'receber',
            'Venda ' || left(v_sale::text, 8) || case when v_inst > 1 then ' (' || n || '/' || v_inst || ')' else '' end,
            v_cat, v_gross - v_parcel_fee, v_parcel_fee,
            case when v_method in ('cartao_debito','cartao_credito') then v_local_date + v_days * n else v_local_date + 30 * n end,
            v_local_date, 'pendente', v_method, n, v_inst, v_sale,
            case when v_method in ('cartao_debito','cartao_credito') then v_acq_id end,
            case when v_method in ('cartao_debito','cartao_credito') then v_brand end,
            case when v_method in ('cartao_debito','cartao_credito') then v_acq.account_id end);
  end loop;
  return v_sale;
end $$;

-- Registro manual: sempre gera financeiro e baixa estoque
create or replace function public.register_sale(p jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_org uuid := (p ->> 'org_id')::uuid; v_unit uuid := (p ->> 'unit_id')::uuid;
begin
  if not has_perm(v_org, 'comercial', 'create') or not can_access_unit(v_org, v_unit) then
    raise exception 'Sem permissão para registrar vendas nesta unidade.' using errcode = '42501';
  end if;
  return create_sale_core((p - 'source' - 'external_id' - 'import_batch_id' - 'allow_customer_create' - 'time_known')
                          || jsonb_build_object('source', 'manual'), true, true);
end $$;

-- ---------------------------------------------------------------------
-- Cancelamento: venda sai do faturamento; recebíveis pendentes cancelados;
-- valores já recebidos viram estorno (se p_refund); estoque devolvido.
-- ---------------------------------------------------------------------
drop function if exists public.cancel_sale(uuid, text);
create or replace function public.cancel_sale(p_sale uuid, p_reason text, p_refund boolean default true)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_s sales; v_tz text; v_today date; v_paid numeric(12,2); i record;
begin
  select * into v_s from sales where id = p_sale for update;
  if not found or not has_perm(v_s.org_id, 'comercial.devolucoes', 'edit') or not can_access_unit(v_s.org_id, v_s.unit_id) then
    raise exception 'Sem permissão para cancelar esta venda.' using errcode = '42501';
  end if;
  if v_s.status = 'cancelada' then raise exception 'A venda já está cancelada.' using errcode = '22023'; end if;
  if coalesce(trim(p_reason), '') = '' then raise exception 'Informe o motivo do cancelamento.' using errcode = '22023'; end if;
  if exists (select 1 from sale_returns where sale_id = p_sale) then
    raise exception 'Venda com devolução ou troca registrada não pode ser cancelada. Registre a devolução dos itens restantes.' using errcode = '22023';
  end if;
  select timezone into v_tz from organizations where id = v_s.org_id;
  v_today := (now() at time zone v_tz)::date;

  update sales set status = 'cancelada', cancelled_at = now(), cancelled_reason = trim(p_reason) where id = p_sale;

  select coalesce(sum(paid_amount), 0) into v_paid from financial_entries
   where sale_id = p_sale and kind = 'receber' and status in ('pago','parcial');
  update financial_entries set status = 'cancelado', paid_at = null
   where sale_id = p_sale and kind = 'receber' and status in ('pendente','parcial') and coalesce(paid_amount, 0) = 0;
  update financial_entries set status = 'cancelado'
   where sale_id = p_sale and kind = 'receber' and status = 'parcial';

  if p_refund and v_paid > 0 then
    insert into financial_entries (org_id, unit_id, kind, description, category_id, amount, due_date, competence_date,
                                   status, paid_at, payment_method, sale_id)
    values (v_s.org_id, v_s.unit_id, 'pagar', 'Estorno da venda ' || left(p_sale::text, 8) || ' (cancelamento)',
            returns_category(v_s.org_id), v_paid, v_today, v_today, 'pago', v_today,
            case when v_s.payment_method in ('dinheiro','pix','transferencia','cartao_debito','cartao_credito') then v_s.payment_method else 'pix' end,
            p_sale);
  end if;

  if v_s.stock_applied then
    for i in select id, product_id, quantity - returned_qty as q from sale_items where sale_id = p_sale and product_id is not null loop
      if i.q > 0 then perform apply_stock(v_s.org_id, v_s.unit_id, i.product_id, i.q, 'cancelamento_venda', 'sale_item', i.id); end if;
    end loop;
  end if;
end $$;

-- ---------------------------------------------------------------------
-- Devolução / troca de itens
-- p = {sale_id, kind, return_date, reason, refund_amount, refund_method, notes,
--      items:[{sale_item_id, quantity, restock}]}
-- Valor devolvido = preço do item × qtd, com o desconto da venda rateado.
-- ---------------------------------------------------------------------
create or replace function public.register_return(p jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_s sales; v_tz text; v_ret uuid; v_item jsonb; v_si sale_items; v_q int; v_val numeric(12,2); v_total_val numeric(12,2) := 0;
  v_refund numeric(12,2) := coalesce(nullif(p ->> 'refund_amount', '')::numeric, 0);
  v_kind text := coalesce(p ->> 'kind', 'devolucao');
  v_date date;
  v_factor numeric;
begin
  select * into v_s from sales where id = (p ->> 'sale_id')::uuid for update;
  if not found or not has_perm(v_s.org_id, 'comercial.devolucoes', 'create') or not can_access_unit(v_s.org_id, v_s.unit_id) then
    raise exception 'Sem permissão para registrar devoluções.' using errcode = '42501';
  end if;
  if v_s.status <> 'concluida' then raise exception 'Só vendas concluídas aceitam devolução.' using errcode = '22023'; end if;
  if v_kind not in ('devolucao','troca') then raise exception 'Tipo inválido.' using errcode = '22023'; end if;
  if jsonb_typeof(p -> 'items') <> 'array' or jsonb_array_length(p -> 'items') = 0 then
    raise exception 'Selecione os itens devolvidos.' using errcode = '22023';
  end if;
  select timezone into v_tz from organizations where id = v_s.org_id;
  v_date := coalesce(nullif(p ->> 'return_date', '')::date, (now() at time zone v_tz)::date);
  if v_date < (v_s.sold_at at time zone v_tz)::date then raise exception 'Data da devolução anterior à venda.' using errcode = '22023'; end if;
  v_factor := case when v_s.subtotal > 0 then (v_s.subtotal - v_s.discount) / v_s.subtotal else 0 end;

  insert into sale_returns (org_id, unit_id, sale_id, kind, return_date, reason, value, refund_amount, refund_method, notes)
  values (v_s.org_id, v_s.unit_id, v_s.id, v_kind, v_date, nullif(trim(p ->> 'reason'), ''), 0, 0, null, nullif(trim(p ->> 'notes'), ''))
  returning id into v_ret;

  for v_item in select * from jsonb_array_elements(p -> 'items') loop
    select * into v_si from sale_items where id = (v_item ->> 'sale_item_id')::uuid and sale_id = v_s.id for update;
    if not found then raise exception 'Item não pertence à venda.' using errcode = '22023'; end if;
    v_q := coalesce((v_item ->> 'quantity')::int, 0);
    if v_q <= 0 or v_q > v_si.quantity - v_si.returned_qty then
      raise exception 'Quantidade devolvida inválida para "%": máximo %.', v_si.description, v_si.quantity - v_si.returned_qty using errcode = '22023';
    end if;
    v_val := round(v_q * v_si.unit_price * v_factor, 2);
    v_total_val := v_total_val + v_val;
    insert into sale_return_items (return_id, sale_item_id, org_id, quantity, value, restock)
    values (v_ret, v_si.id, v_s.org_id, v_q, v_val, coalesce((v_item ->> 'restock')::boolean, true));
    update sale_items set returned_qty = returned_qty + v_q where id = v_si.id;
    if v_s.stock_applied and v_si.product_id is not null and coalesce((v_item ->> 'restock')::boolean, true) then
      perform apply_stock(v_s.org_id, v_s.unit_id, v_si.product_id, v_q, v_kind, 'sale_return', v_ret);
    end if;
  end loop;

  if v_refund < 0 or v_refund > v_total_val then
    raise exception 'Reembolso maior que o valor devolvido (R$ %).', to_char(v_total_val, 'FM999G999G990D00') using errcode = '22023';
  end if;
  if v_refund > 0 and nullif(p ->> 'refund_method', '') is null then
    raise exception 'Informe a forma do reembolso.' using errcode = '22023';
  end if;
  update sale_returns set value = v_total_val, refund_amount = v_refund,
         refund_method = case when v_refund > 0 then (p ->> 'refund_method')::payment_method end
   where id = v_ret;

  if v_refund > 0 then
    insert into financial_entries (org_id, unit_id, kind, description, category_id, amount, due_date, competence_date,
                                   status, paid_at, payment_method, sale_return_id)
    values (v_s.org_id, v_s.unit_id, 'pagar', 'Reembolso de ' || case when v_kind = 'troca' then 'troca' else 'devolução' end
              || ' da venda ' || left(v_s.id::text, 8), returns_category(v_s.org_id), v_refund, v_date, v_date, 'pago', v_date,
            (p ->> 'refund_method')::payment_method, v_ret);
  end if;
  return v_ret;
end $$;

-- Saldo de vales-troca em aberto
create or replace function public.open_store_credits(p_org uuid)
returns table (return_id uuid, sale_id uuid, return_date date, customer_name text, credit numeric, used numeric, balance numeric)
language sql stable security invoker set search_path = public as $$
  select r.id, r.sale_id, r.return_date, c.name, r.credit_amount,
         coalesce((select sum(s2.credit_used) from sales s2 where s2.credit_return_id = r.id and s2.status = 'concluida'), 0),
         r.credit_amount - coalesce((select sum(s2.credit_used) from sales s2 where s2.credit_return_id = r.id and s2.status = 'concluida'), 0)
    from sale_returns r join sales s on s.id = r.sale_id left join customers c on c.id = s.customer_id
   where r.org_id = p_org and r.credit_amount > 0
     and r.credit_amount > coalesce((select sum(s2.credit_used) from sales s2 where s2.credit_return_id = r.id and s2.status = 'concluida'), 0)
   order by r.return_date desc
$$;

-- ---------------------------------------------------------------------
-- Importação de vendas (planilha do ERP; mesma porta para a futura API)
-- p_sales: [{external_id, sold_at, time_known, customer_name, customer_phone, seller_name,
--            channel_name, campaign_name, payment_method, installments, discount, notes,
--            items:[{description, sku, brand_name, category, size, color, quantity, unit_price, list_price, unit_cost}]}]
-- p_options: {generate_finance, apply_stock, file_name, source, provider}
-- ---------------------------------------------------------------------
create or replace function public.import_sales(p_org uuid, p_unit uuid, p_sales jsonb, p_options jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_batch uuid; v_sale jsonb; v_item jsonb; v_items jsonb; v_created int := 0; v_skipped int := 0; v_errors jsonb := '[]'::jsonb;
  v_source text := case when p_options ->> 'source' = 'api' then 'api' else 'importacao' end;
  v_fin boolean := coalesce((p_options ->> 'generate_finance')::boolean, false);
  v_stock boolean := coalesce((p_options ->> 'apply_stock')::boolean, false);
  v_seller uuid; v_channel uuid; v_campaign uuid; v_brand uuid; v_product uuid; v_ext text; v_idx int := 0; v_warn text;
begin
  if not has_perm(p_org, 'comercial.importacao', 'create') or not can_access_unit(p_org, p_unit) then
    raise exception 'Sem permissão para importar vendas.' using errcode = '42501';
  end if;
  if jsonb_typeof(p_sales) <> 'array' then raise exception 'Formato inválido.' using errcode = '22023'; end if;
  if jsonb_array_length(p_sales) > 3000 then raise exception 'Máximo de 3.000 vendas por lote.' using errcode = '22023'; end if;

  insert into import_batches (org_id, module, source, provider, file_name, total_rows, options)
  values (p_org, 'comercial', case when v_source = 'api' then 'api' else 'planilha' end, nullif(p_options ->> 'provider', ''),
          nullif(p_options ->> 'file_name', ''), jsonb_array_length(p_sales), p_options)
  returning id into v_batch;

  for v_sale in select * from jsonb_array_elements(p_sales) loop
    v_idx := v_idx + 1;
    v_ext := nullif(trim(v_sale ->> 'external_id'), '');
    if v_ext is not null and exists (select 1 from sales where org_id = p_org and source = v_source and external_id = v_ext) then
      v_skipped := v_skipped + 1; continue;
    end if;
    begin
      v_seller := null; v_channel := null; v_campaign := null; v_warn := null;
      if nullif(trim(v_sale ->> 'seller_name'), '') is not null then
        select id into v_seller from sellers where org_id = p_org and lower(name) = lower(trim(v_sale ->> 'seller_name'));
        if v_seller is null then
          insert into sellers (org_id, unit_id, name) values (p_org, p_unit, trim(v_sale ->> 'seller_name')) returning id into v_seller;
        end if;
      end if;
      if nullif(trim(v_sale ->> 'channel_name'), '') is not null then
        select id into v_channel from sales_channels where org_id = p_org and lower(name) = lower(trim(v_sale ->> 'channel_name'));
        if v_channel is null then
          select id into v_channel from sales_channels where org_id = p_org and active
             and kind = channel_kind_from_name(v_sale ->> 'channel_name') and kind <> 'outro' order by sort_order limit 1;
        end if;
        if v_channel is null then
          insert into sales_channels (org_id, name, sort_order) values (p_org, left(trim(v_sale ->> 'channel_name'), 60), 99) returning id into v_channel;
        end if;
      end if;
      if nullif(trim(v_sale ->> 'campaign_name'), '') is not null then
        select id into v_campaign from campaigns where org_id = p_org and lower(name) = lower(trim(v_sale ->> 'campaign_name')) limit 1;
        if v_campaign is null then v_warn := 'Campanha "' || trim(v_sale ->> 'campaign_name') || '" não cadastrada: venda importada sem campanha.'; end if;
      end if;
      v_items := '[]'::jsonb;
      for v_item in select * from jsonb_array_elements(v_sale -> 'items') loop
        v_brand := null; v_product := null;
        if nullif(trim(v_item ->> 'brand_name'), '') is not null then
          select id into v_brand from brands where org_id = p_org and lower(name) = lower(trim(v_item ->> 'brand_name'));
          if v_brand is null then
            insert into brands (org_id, name) values (p_org, left(trim(v_item ->> 'brand_name'), 80)) returning id into v_brand;
          end if;
        end if;
        if nullif(trim(v_item ->> 'sku'), '') is not null then
          select id into v_product from products where org_id = p_org and sku = trim(v_item ->> 'sku');
        end if;
        v_items := v_items || jsonb_build_array(v_item || jsonb_build_object('brand_id', v_brand, 'product_id', v_product));
      end loop;
      perform create_sale_core(
        (v_sale - 'seller_name' - 'channel_name' - 'campaign_name' - 'items' - 'customer_id' - 'salesperson_id' - 'credit_used' - 'credit_return_id')
        || jsonb_build_object('org_id', p_org, 'unit_id', p_unit, 'salesperson_id', v_seller, 'channel_id', v_channel,
                              'campaign_id', v_campaign, 'items', v_items, 'source', v_source, 'import_batch_id', v_batch,
                              'allow_customer_create', true),
        v_fin, v_stock);
      v_created := v_created + 1;
      if v_warn is not null then
        v_errors := v_errors || jsonb_build_array(jsonb_build_object('index', v_idx, 'external_id', v_ext, 'level', 'aviso', 'message', v_warn));
      end if;
    exception when others then
      v_errors := v_errors || jsonb_build_array(jsonb_build_object('index', v_idx, 'external_id', v_ext, 'level', 'erro', 'message', sqlerrm));
    end;
  end loop;

  update import_batches set created_count = v_created, skipped_count = v_skipped,
         error_count = (select count(*) from jsonb_array_elements(v_errors) e where e ->> 'level' = 'erro'), errors = v_errors
   where id = v_batch;
  return jsonb_build_object('batch_id', v_batch, 'created', v_created, 'skipped', v_skipped, 'errors', v_errors);
end $$;

-- ---------------------------------------------------------------------
-- Indicadores comerciais de uma janela
-- ---------------------------------------------------------------------
create or replace function public.sales_window(p_org uuid, p_unit uuid, p_from date, p_to date)
returns jsonb language plpgsql stable security invoker set search_path = public as $$
declare
  v_tz text; r record; v_ret numeric; v_ret_n int; v_fees numeric; v_tax numeric; v_traffic record; v_rev_all numeric;
  can_fin boolean := has_perm(p_org, 'financeiro', 'view'); v_mc numeric; v_reason text;
begin
  select timezone into v_tz from organizations where id = p_org;
  with s as (
    select sa.* from sales sa where sa.org_id = p_org and sa.status = 'concluida' and (p_unit is null or sa.unit_id = p_unit)
       and (sa.sold_at at time zone v_tz)::date between p_from and p_to
  ), it as (select si.* from sale_items si join s on s.id = si.sale_id)
  select (select coalesce(sum(total), 0) from s) as gross,
         (select coalesce(sum(subtotal), 0) from s) as subtotal,
         (select coalesce(sum(discount), 0) from s) as sale_discount,
         (select count(*) from s) as cnt,
         (select coalesce(sum(quantity), 0) from it) as pieces,
         (select coalesce(sum(greatest(list_price - unit_price, 0) * quantity) filter (where list_price is not null), 0) from it) as item_discount,
         (select coalesce(sum(quantity * unit_cost) filter (where unit_cost is not null), 0) from it) as cmv,
         (select round(100.0 * coalesce(sum(total) filter (where unit_cost is not null), 0) / nullif(sum(total), 0), 1) from it) as cost_cov,
         (select count(distinct customer_id) from s) as customers
    into r;
  select coalesce(sum(value), 0), count(*) into v_ret, v_ret_n from sale_returns sr
   where sr.org_id = p_org and (p_unit is null or sr.unit_id = p_unit) and sr.return_date between p_from and p_to;

  if can_fin then
    select coalesce(sum(e.fee_amount), 0) into v_fees from financial_entries e join sales sa on sa.id = e.sale_id
     where e.org_id = p_org and e.kind = 'receber' and e.status <> 'cancelado' and sa.status = 'concluida'
       and (p_unit is null or sa.unit_id = p_unit) and (sa.sold_at at time zone v_tz)::date between p_from and p_to;
    select coalesce(sum(e.amount), 0) into v_tax from financial_entries e join financial_categories c on c.id = e.category_id
     where e.org_id = p_org and e.status <> 'cancelado' and c.dre_group = 'deducao' and e.sale_id is null and e.sale_return_id is null
       and e.competence_date between p_from and p_to;
  end if;

  if r.gross > 0 and coalesce(r.cost_cov, 0) >= 80 and can_fin then
    v_mc := r.gross - v_ret - r.cmv - v_fees - coalesce(v_tax, 0);
  elsif r.gross > 0 and coalesce(r.cost_cov, 0) < 80 then
    v_reason := 'Custo informado em só ' || coalesce(r.cost_cov, 0) || '% das vendas (mínimo 80%)';
  elsif r.gross > 0 then
    v_reason := 'Sem permissão no Financeiro para taxas e impostos';
  end if;

  select coalesce(sum(t.attendances), 0) as att, count(distinct t.day) as days,
         (select count(*) from sales sa where sa.org_id = p_org and sa.status = 'concluida' and (p_unit is null or sa.unit_id = p_unit)
             and (sa.sold_at at time zone v_tz)::date in (select t2.day from store_traffic t2 where t2.org_id = p_org
                   and (p_unit is null or t2.unit_id = p_unit) and t2.day between p_from and p_to)) as sales_on_days
    into v_traffic
    from store_traffic t where t.org_id = p_org and (p_unit is null or t.unit_id = p_unit) and t.day between p_from and p_to;

  return jsonb_build_object(
    'from', p_from, 'to', p_to,
    'faturamento', round(r.gross - v_ret, 2), 'bruto', round(r.gross, 2), 'devolucoes', round(v_ret, 2), 'devolucoes_qtd', v_ret_n,
    'vendas', r.cnt, 'pecas', r.pieces, 'clientes', r.customers,
    'ticket_medio', case when r.cnt > 0 then round(r.gross / r.cnt, 2) end,
    'pecas_por_atendimento', case when r.cnt > 0 then round(r.pieces::numeric / r.cnt, 2) end,
    'desconto_total', round(r.sale_discount + r.item_discount, 2),
    'desconto_medio_pct', case when r.subtotal + r.item_discount > 0 then round(100 * (r.sale_discount + r.item_discount) / (r.subtotal + r.item_discount), 1) end,
    'cmv', case when coalesce(r.cost_cov, 0) >= 80 then round(r.cmv, 2) end, 'cobertura_custo', r.cost_cov,
    'taxas_cartao', case when can_fin then round(v_fees, 2) end,
    'margem_contribuicao', round(v_mc, 2),
    'margem_contribuicao_pct', case when v_mc is not null and r.gross - v_ret > 0 then round(100 * v_mc / (r.gross - v_ret), 1) end,
    'atendimentos', case when v_traffic.days > 0 then v_traffic.att end,
    'taxa_conversao', case when v_traffic.days > 0 and v_traffic.att > 0 then round(100.0 * v_traffic.sales_on_days / v_traffic.att, 1) end,
    'dias_com_fluxo', v_traffic.days,
    'indisponivel', jsonb_strip_nulls(jsonb_build_object(
      'margem', case when v_mc is null then coalesce(v_reason, 'Sem vendas no período') end,
      'conversao', case when v_traffic.days = 0 then 'Registre o número de atendimentos em Comercial › Cadastros › Fluxo de clientes' end,
      'desconto_item', case when r.pieces > 0 and r.item_discount = 0 then 'Preço de tabela não informado nos itens: só o desconto da venda é considerado' end))
  );
end $$;

-- ---------------------------------------------------------------------
-- Dashboard comercial
-- ---------------------------------------------------------------------
create or replace function public.get_commercial_overview(p_org uuid, p_unit uuid default null, p_from date default null, p_to date default null)
returns jsonb language plpgsql stable security invoker set search_path = public as $$
declare
  v_tz text; t date; w date; m date; y date; v_from date; v_to date; v_len int; pm_end date; v_goal numeric;
  v_channels jsonb; v_prev_from date; v_prev_to date;
begin
  if not has_perm(p_org, 'comercial', 'view') then raise exception 'Sem permissão.' using errcode = '42501'; end if;
  select timezone into v_tz from organizations where id = p_org;
  t := (now() at time zone v_tz)::date;
  w := date_trunc('week', t)::date; m := date_trunc('month', t)::date; y := date_trunc('year', t)::date;
  v_from := coalesce(p_from, m); v_to := coalesce(p_to, t);
  v_len := v_to - v_from;
  v_prev_to := v_from - 1; v_prev_from := v_prev_to - v_len;
  pm_end := least((m - interval '1 month')::date + (t - m), (m - 1));

  select amount into v_goal from commercial_goals
   where org_id = p_org and period_type = 'mes' and period_start = m and dimension = 'geral' and unit_id is not distinct from p_unit;

  with s as (
    select sa.*, coalesce(c.kind, 'outro') as ck from sales sa left join sales_channels c on c.id = sa.channel_id
     where sa.org_id = p_org and sa.status = 'concluida' and (p_unit is null or sa.unit_id = p_unit)
       and (sa.sold_at at time zone v_tz)::date between least(v_from, v_prev_from) and v_to
  ), cur as (select * from s where (sold_at at time zone v_tz)::date between v_from and v_to),
     prev as (select * from s where (sold_at at time zone v_tz)::date between v_prev_from and v_prev_to),
     rets as (select sr.value, coalesce(c.kind, 'outro') as ck, sr.return_date from sale_returns sr join sales sa on sa.id = sr.sale_id
               left join sales_channels c on c.id = sa.channel_id
              where sr.org_id = p_org and (p_unit is null or sr.unit_id = p_unit) and sr.return_date between least(v_from, v_prev_from) and v_to),
     kinds as (select unnest(array['loja_fisica','whatsapp','ecommerce','outro']) as k)
  select jsonb_agg(jsonb_build_object(
      'kind', k.k,
      'faturamento', coalesce((select sum(total) from cur where ck = k.k), 0) - coalesce((select sum(value) from rets where ck = k.k and return_date between v_from and v_to), 0),
      'vendas', (select count(*) from cur where ck = k.k),
      'ticket_medio', (select round(sum(total) / nullif(count(*), 0), 2) from cur where ck = k.k),
      'pecas', coalesce((select sum(si.quantity) from sale_items si join cur on cur.id = si.sale_id where cur.ck = k.k), 0),
      'faturamento_anterior', coalesce((select sum(total) from prev where ck = k.k), 0) - coalesce((select sum(value) from rets where ck = k.k and return_date between v_prev_from and v_prev_to), 0),
      'canais', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name,
                  'faturamento', coalesce((select sum(total) from cur where channel_id = c.id), 0),
                  'vendas', (select count(*) from cur where channel_id = c.id)) order by c.sort_order)
                from sales_channels c where c.org_id = p_org and c.kind = k.k), '[]'::jsonb)
    ) order by array_position(array['loja_fisica','whatsapp','ecommerce','outro'], k.k))
    into v_channels from kinds k;

  return jsonb_build_object(
    'reference', jsonb_build_object('today', t, 'week_start', w, 'month_start', m, 'year_start', y, 'from', v_from, 'to', v_to,
                                    'prev_from', v_prev_from, 'prev_to', v_prev_to),
    'hoje', sales_window(p_org, p_unit, t, t),
    'hoje_anterior', sales_window(p_org, p_unit, t - 7, t - 7),
    'semana', sales_window(p_org, p_unit, w, t),
    'semana_anterior', sales_window(p_org, p_unit, w - 7, t - 7),
    'mes', sales_window(p_org, p_unit, m, t),
    'mes_anterior', sales_window(p_org, p_unit, (m - interval '1 month')::date, pm_end),
    'ano', sales_window(p_org, p_unit, y, t),
    'ano_anterior', sales_window(p_org, p_unit, (y - interval '1 year')::date, (t - interval '1 year')::date),
    'periodo', sales_window(p_org, p_unit, v_from, v_to),
    'periodo_anterior', sales_window(p_org, p_unit, v_prev_from, v_prev_to),
    'periodo_ano_anterior', sales_window(p_org, p_unit, (v_from - interval '1 year')::date, (v_to - interval '1 year')::date),
    'meta_mes', v_goal,
    'dias_abertos_mes', coalesce((select jsonb_agg(d) from open_days(p_org, p_unit, m, (m + interval '1 month - 1 day')::date) d), '[]'::jsonb),
    'canais', v_channels,
    'diario_mes', coalesce((select jsonb_agg(jsonb_build_object('date', g::date,
          'faturamento', coalesce((select sum(sa.total) from sales sa where sa.org_id = p_org and sa.status = 'concluida' and (p_unit is null or sa.unit_id = p_unit)
                                    and (sa.sold_at at time zone v_tz)::date = g::date), 0)
                       - coalesce((select sum(sr.value) from sale_returns sr where sr.org_id = p_org and (p_unit is null or sr.unit_id = p_unit) and sr.return_date = g::date), 0),
          'anterior', coalesce((select sum(sa.total) from sales sa where sa.org_id = p_org and sa.status = 'concluida' and (p_unit is null or sa.unit_id = p_unit)
                                    and (sa.sold_at at time zone v_tz)::date = (g - interval '1 month')::date), 0)) order by g)
        from generate_series(m, (m + interval '1 month - 1 day')::date, interval '1 day') g), '[]'::jsonb),
    'mensal_12', coalesce((select jsonb_agg(jsonb_build_object('month', g::date,
          'faturamento', coalesce((select sum(sa.total) from sales sa where sa.org_id = p_org and sa.status = 'concluida' and (p_unit is null or sa.unit_id = p_unit)
                                    and date_trunc('month', sa.sold_at at time zone v_tz) = g), 0)
                       - coalesce((select sum(sr.value) from sale_returns sr where sr.org_id = p_org and (p_unit is null or sr.unit_id = p_unit) and date_trunc('month', sr.return_date)::date = g::date), 0),
          'ano_anterior', coalesce((select sum(sa.total) from sales sa where sa.org_id = p_org and sa.status = 'concluida' and (p_unit is null or sa.unit_id = p_unit)
                                    and date_trunc('month', sa.sold_at at time zone v_tz) = g - interval '1 year'), 0)) order by g)
        from generate_series((m - interval '11 months'), m, interval '1 month') g), '[]'::jsonb),
    'base_90d', sales_window(p_org, p_unit, t - 90, t - 1),
    'despesas_fixas_media', case when has_perm(p_org, 'financeiro.dre', 'view') then
        round(((dre_period(p_org, p_unit, (m - interval '3 months')::date, m - 1, 'competencia')) ->> 'despesas_fixas')::numeric / 3, 2) end,
    'despesas_variaveis_pct', case when has_perm(p_org, 'financeiro.dre', 'view') then (
        select case when (d ->> 'receita_liquida')::numeric > 0
                    then round(100 * ((d ->> 'despesas_variaveis')::numeric) / (d ->> 'receita_liquida')::numeric, 1) end
          from (select dre_period(p_org, p_unit, (m - interval '3 months')::date, m - 1, 'competencia') d) x) end,
    'has_any', exists (select 1 from sales where org_id = p_org)
  );
end $$;

-- ---------------------------------------------------------------------
-- Inteligência comercial
-- ---------------------------------------------------------------------
create or replace function public.get_commercial_intelligence(p_org uuid, p_unit uuid default null, p_from date default null, p_to date default null)
returns jsonb language plpgsql stable security invoker set search_path = public as $$
declare v_tz text; v_from date; v_to date; v_t date;
begin
  if not has_perm(p_org, 'comercial', 'view') then raise exception 'Sem permissão.' using errcode = '42501'; end if;
  select timezone into v_tz from organizations where id = p_org;
  v_t := (now() at time zone v_tz)::date;
  v_from := coalesce(p_from, v_t - 89); v_to := coalesce(p_to, v_t);
  return (
  with s as (
    select sa.*, (sa.sold_at at time zone v_tz) as lt, (sa.sold_at at time zone v_tz)::date as d
      from sales sa where sa.org_id = p_org and sa.status = 'concluida' and (p_unit is null or sa.unit_id = p_unit)
       and (sa.sold_at at time zone v_tz)::date between v_from and v_to
  ), it as (
    select si.*, s.d, s.campaign_id, s.salesperson_id,
           case when s.subtotal > 0 then si.total * s.total / s.subtotal else 0 end as net,
           coalesce(nullif(trim(si.category), ''), p.category) as cat
      from sale_items si join s on s.id = si.sale_id left join products p on p.id = si.product_id
  ), days as (select d from open_days(p_org, p_unit, v_from, v_to) d)
  select jsonb_build_object(
    'from', v_from, 'to', v_to,
    'total', (select coalesce(sum(total), 0) from s), 'vendas', (select count(*) from s),
    'ticket_medio', (select round(sum(total) / nullif(count(*), 0), 2) from s),
    'pa', (select round((select sum(quantity) from it)::numeric / nullif(count(*), 0), 2) from s),
    'marcas', coalesce((select jsonb_agg(x order by x.faturamento desc) from (
        select coalesce(b.name, 'Sem marca') as nome, b.id as brand_id, round(sum(it.net), 2) as faturamento, sum(it.quantity) as pecas,
               round(sum(it.quantity * it.unit_cost) filter (where it.unit_cost is not null), 2) as cmv,
               round(100.0 * coalesce(sum(it.total) filter (where it.unit_cost is not null), 0) / nullif(sum(it.total), 0), 1) as cobertura_custo,
               case when coalesce(100.0 * sum(it.total) filter (where it.unit_cost is not null) / nullif(sum(it.total), 0), 0) >= 80
                    then round(sum(it.net) - sum(it.quantity * it.unit_cost) filter (where it.unit_cost is not null), 2) end as margem_bruta,
               case when coalesce(100.0 * sum(it.total) filter (where it.unit_cost is not null) / nullif(sum(it.total), 0), 0) >= 80 and sum(it.net) > 0
                    then round(100 * (sum(it.net) - sum(it.quantity * it.unit_cost) filter (where it.unit_cost is not null)) / sum(it.net), 1) end as margem_bruta_pct
          from it left join brands b on b.id = it.brand_id group by b.id, b.name) x), '[]'::jsonb),
    'horarios', coalesce((select jsonb_agg(jsonb_build_object('dow', dow, 'hora', h, 'vendas', n, 'faturamento', f)) from (
        select extract(isodow from lt)::int dow, extract(hour from lt)::int h, count(*) n, round(sum(total), 2) f
          from s where time_known group by 1, 2) x), '[]'::jsonb),
    'horarios_cobertura', (select round(100.0 * count(*) filter (where time_known) / nullif(count(*), 0), 1) from s),
    'dias_semana', coalesce((select jsonb_agg(jsonb_build_object('dow', k, 'dias_abertos', od, 'faturamento', f, 'vendas', n,
                                    'media_dia', case when od > 0 then round(f / od, 2) end) order by k) from (
        select k, (select count(*) from days where extract(isodow from d) = k) od,
               coalesce((select sum(total) from s where extract(isodow from d) = k), 0) f,
               (select count(*) from s where extract(isodow from d) = k) n
          from generate_series(1, 7) k) x), '[]'::jsonb),
    'melhores_dias', coalesce((select jsonb_agg(x order by x.faturamento desc) from (
        select d as data, round(sum(total), 2) faturamento, count(*) vendas from s group by d order by sum(total) desc limit 10) x), '[]'::jsonb),
    'vendedores', coalesce((select jsonb_agg(x order by x.faturamento desc) from (
        select coalesce(sl.name, pr.full_name, pr.email, 'Sem vendedor') as nome, s.salesperson_id as seller_id,
               round(sum(s.total), 2) faturamento, count(*) vendas, round(sum(s.total) / count(*), 2) ticket,
               coalesce(sum((select sum(quantity) from sale_items where sale_id = s.id)), 0) pecas,
               round(coalesce(sum((select sum(quantity) from sale_items where sale_id = s.id)), 0)::numeric / count(*), 2) pa,
               round(100 * sum(s.discount) / nullif(sum(s.subtotal), 0), 1) desconto_pct,
               coalesce((select sum(sr.value) from sale_returns sr join sales s2 on s2.id = sr.sale_id
                          where s2.org_id = p_org and s2.salesperson_id is not distinct from s.salesperson_id
                            and sr.return_date between v_from and v_to), 0) devolucoes
          from s left join sellers sl on sl.id = s.salesperson_id left join profiles pr on pr.id = s.seller_id
         group by s.salesperson_id, sl.name, case when s.salesperson_id is null then s.seller_id end, pr.full_name, pr.email) x), '[]'::jsonb),
    'categorias', coalesce((select jsonb_agg(x order by x.pecas desc) from (
        select coalesce(cat, 'Sem categoria') as nome, sum(quantity) pecas, round(sum(net), 2) faturamento,
               round(sum(net) / nullif(sum(quantity), 0), 2) preco_medio
          from it group by coalesce(cat, 'Sem categoria')) x), '[]'::jsonb),
    'categorias_cobertura', (select round(100.0 * sum(quantity) filter (where cat is not null) / nullif(sum(quantity), 0), 1) from it),
    'campanhas', coalesce((select jsonb_agg(x order by x.faturamento desc) from (
        select c.id, c.name as nome, c.starts_on, c.ends_on, c.budget,
               coalesce((select round(sum(total), 2) from s where campaign_id = c.id), 0) faturamento,
               (select count(*) from s where campaign_id = c.id) vendas,
               (select round(sum(total) / nullif(count(*), 0), 2) from s where campaign_id = c.id) ticket,
               case when c.budget > 0 then round(coalesce((select sum(total) from s where campaign_id = c.id), 0) / c.budget, 2) end retorno_sobre_verba,
               (select round(sum(net), 2) from it where campaign_id = c.id) liquido_itens,
               greatest(1, least(coalesce(c.ends_on, v_to), v_to) - greatest(c.starts_on, v_from) + 1) as dias
          from campaigns c
         where c.org_id = p_org and (exists (select 1 from s where campaign_id = c.id)
                                     or (c.starts_on <= v_to and coalesce(c.ends_on, v_to) >= v_from and c.status in ('ativa','encerrada')))) x), '[]'::jsonb),
    'sem_campanha', (select coalesce(sum(total), 0) from s where campaign_id is null),
    'distribuicao_pecas', coalesce((select jsonb_agg(jsonb_build_object('pecas', b, 'vendas', n, 'faturamento', f) order by b) from (
        select least(q, 5) b, count(*) n, round(sum(total), 2) f
          from (select s.id, s.total, (select sum(quantity) from sale_items where sale_id = s.id) q from s) z group by 1) x), '[]'::jsonb),
    'faixas_ticket', coalesce((select jsonb_agg(jsonb_build_object('faixa', fx, 'vendas', n, 'faturamento', f) order by o) from (
        select case when total < 100 then 'Até R$ 99' when total < 200 then 'R$ 100 a 199' when total < 300 then 'R$ 200 a 299'
                    when total < 500 then 'R$ 300 a 499' else 'R$ 500 ou mais' end fx,
               case when total < 100 then 1 when total < 200 then 2 when total < 300 then 3 when total < 500 then 4 else 5 end o,
               count(*) n, round(sum(total), 2) f from s group by 1, 2) x), '[]'::jsonb),
    'cobertura', jsonb_build_object(
        'marca', (select round(100.0 * sum(quantity) filter (where brand_id is not null) / nullif(sum(quantity), 0), 1) from it),
        'custo', (select round(100.0 * sum(total) filter (where unit_cost is not null) / nullif(sum(total), 0), 1) from it),
        'vendedor', (select round(100.0 * count(*) filter (where salesperson_id is not null) / nullif(count(*), 0), 1) from s),
        'campanha', (select round(100.0 * count(*) filter (where campaign_id is not null) / nullif(count(*), 0), 1) from s))
  ));
end $$;

-- ---------------------------------------------------------------------
-- Progresso das metas
-- ---------------------------------------------------------------------
create or replace function public.get_goals_progress(p_org uuid, p_from date, p_to date)
returns jsonb language plpgsql stable security invoker set search_path = public as $$
declare v_tz text; v_t date;
begin
  if not has_perm(p_org, 'comercial', 'view') then raise exception 'Sem permissão.' using errcode = '42501'; end if;
  select timezone into v_tz from organizations where id = p_org;
  v_t := (now() at time zone v_tz)::date;
  return coalesce((select jsonb_agg(row_to_json(x)::jsonb order by x.period_start desc, x.dimension) from (
    select g.id, g.unit_id, g.period_type, g.period_start, goal_period_end(g.period_type, g.period_start) as period_end,
           g.dimension, g.seller_id, g.channel_id, g.brand_id, g.campaign_id, g.amount, g.notes,
           coalesce(sl.name, ch.name, b.name, cp.name) as alvo,
           case g.dimension
             when 'marca' then coalesce((
               select round(sum(case when sa.subtotal > 0 then si.total * sa.total / sa.subtotal else 0 end), 2)
                 from sale_items si join sales sa on sa.id = si.sale_id
                where sa.org_id = p_org and sa.status = 'concluida' and si.brand_id = g.brand_id
                  and (g.unit_id is null or sa.unit_id = g.unit_id)
                  and (sa.sold_at at time zone v_tz)::date between g.period_start and goal_period_end(g.period_type, g.period_start)), 0)
             else coalesce((
               select sum(sa.total) from sales sa
                where sa.org_id = p_org and sa.status = 'concluida' and (g.unit_id is null or sa.unit_id = g.unit_id)
                  and (sa.sold_at at time zone v_tz)::date between g.period_start and goal_period_end(g.period_type, g.period_start)
                  and (g.dimension <> 'vendedor' or sa.salesperson_id = g.seller_id)
                  and (g.dimension <> 'canal' or sa.channel_id = g.channel_id)
                  and (g.dimension <> 'campanha' or sa.campaign_id = g.campaign_id)), 0)
               - case when g.dimension = 'geral' then coalesce((select sum(sr.value) from sale_returns sr
                   where sr.org_id = p_org and (g.unit_id is null or sr.unit_id = g.unit_id)
                     and sr.return_date between g.period_start and goal_period_end(g.period_type, g.period_start)), 0) else 0 end
           end as realizado,
           (select count(*) from open_days(p_org, g.unit_id, g.period_start, goal_period_end(g.period_type, g.period_start))) as dias_abertos,
           (select count(*) from open_days(p_org, g.unit_id, g.period_start, least(v_t - 1, goal_period_end(g.period_type, g.period_start)))
             where g.period_start <= v_t - 1) as dias_decorridos,
           (select count(*) from open_days(p_org, g.unit_id, greatest(v_t, g.period_start), goal_period_end(g.period_type, g.period_start))
             where goal_period_end(g.period_type, g.period_start) >= v_t) as dias_restantes
      from commercial_goals g
      left join sellers sl on sl.id = g.seller_id left join sales_channels ch on ch.id = g.channel_id
      left join brands b on b.id = g.brand_id left join campaigns cp on cp.id = g.campaign_id
     where g.org_id = p_org and g.period_start <= p_to and goal_period_end(g.period_type, g.period_start) >= p_from) x), '[]'::jsonb);
end $$;

-- ---------------------------------------------------------------------
-- Relatório comercial por dia, semana ou mês
-- ---------------------------------------------------------------------
create or replace function public.get_commercial_report(p_org uuid, p_unit uuid, p_from date, p_to date, p_grain text)
returns jsonb language plpgsql stable security invoker set search_path = public as $$
declare v_tz text; v_g text := case when p_grain in ('dia','semana','mes') then p_grain else 'dia' end;
begin
  if not has_perm(p_org, 'comercial', 'view') then raise exception 'Sem permissão.' using errcode = '42501'; end if;
  select timezone into v_tz from organizations where id = p_org;
  return coalesce((select jsonb_agg(sales_window(p_org, p_unit, b, least(e, p_to)) || jsonb_build_object('inicio', b) order by b) from (
    select g::date b,
           case v_g when 'dia' then g::date when 'semana' then (g + interval '6 days')::date else (g + interval '1 month - 1 day')::date end e
      from generate_series(
        case v_g when 'dia' then p_from when 'semana' then date_trunc('week', p_from)::date else date_trunc('month', p_from)::date end,
        p_to, case v_g when 'dia' then interval '1 day' when 'semana' then interval '1 week' else interval '1 month' end) g) x), '[]'::jsonb);
end $$;

-- ---------------------------------------------------------------------
-- DRE: devoluções como dedução; estornos não contam duas vezes;
-- CMV desconta peças devolvidas. Central: faturamento líquido de devoluções.
-- (cópias das versões da 0009 com os ajustes acima)
-- ---------------------------------------------------------------------
create or replace function public.dre_period(p_org uuid, p_unit uuid, p_start date, p_end date, p_regime text default 'competencia')
returns jsonb language plpgsql stable security invoker set search_path = public as $$
declare
  v_tz text;
  rb numeric := 0; devol numeric := 0; outras numeric := 0; descontos numeric := 0; impostos numeric := 0;
  cmv numeric := 0; cov numeric; fees numeric := 0; var numeric := 0; fixas numeric := 0; sem_cat numeric := 0;
  rf numeric := 0; df numeric := 0; inv numeric := 0; ret numeric := 0; compras numeric := 0; amort numeric := 0; capt numeric := 0;
  r record;
begin
  if not has_perm(p_org, 'financeiro.dre', 'view') then
    raise exception 'Sem permissão para ver o DRE.' using errcode = '42501';
  end if;
  select timezone into v_tz from organizations where id = p_org;

  if p_regime = 'competencia' then
    -- Vendas pela data da venda
    select coalesce(sum(subtotal), 0), coalesce(sum(discount), 0) into rb, descontos
      from sales s where s.org_id = p_org and s.status = 'concluida' and (p_unit is null or s.unit_id = p_unit)
       and (s.sold_at at time zone v_tz)::date between p_start and p_end;

    -- CMV = custo das mercadorias efetivamente vendidas (NÃO as compras do período)
    select coalesce(sum((si.quantity - si.returned_qty) * si.unit_cost) filter (where si.unit_cost is not null), 0),
           round(100.0 * coalesce(sum(si.total) filter (where si.unit_cost is not null), 0) / nullif(sum(si.total), 0), 1)
      into cmv, cov
      from sale_items si join sales s on s.id = si.sale_id
     where s.org_id = p_org and s.status = 'concluida' and (p_unit is null or s.unit_id = p_unit)
       and (s.sold_at at time zone v_tz)::date between p_start and p_end;

    -- Devoluções pela data da devolução (valor da mercadoria devolvida)
    select coalesce(sum(value), 0) into devol from sale_returns sr
     where sr.org_id = p_org and (p_unit is null or sr.unit_id = p_unit) and sr.return_date between p_start and p_end;

    -- Títulos por competência (renegociações e dívidas entram só pelos juros)
    for r in
      select e.kind, e.amount, e.fee_amount, e.sale_id, e.sale_return_id, e.debt_id, e.renegotiation_id, e.interest_portion, e.principal_portion, c.dre_group
        from financial_entries e left join financial_categories c on c.id = e.category_id
       where e.org_id = p_org and e.status <> 'cancelado' and (p_unit is null or e.unit_id = p_unit or e.unit_id is null)
         and e.competence_date between p_start and p_end
    loop
      if r.kind = 'receber' then
        if r.sale_id is not null then
          fees := fees + r.fee_amount;
        elsif r.dre_group = 'receita_financeira' then rf := rf + r.amount;
        elsif r.dre_group = 'captacao' then capt := capt + r.amount;
        else outras := outras + r.amount;
        end if;
      elsif r.sale_id is not null or r.sale_return_id is not null then
        null; -- estornos e reembolsos: já refletidos no cancelamento (venda fora) e nas devoluções
      elsif r.debt_id is not null or r.renegotiation_id is not null then
        df := df + r.interest_portion;
        if r.debt_id is not null then amort := amort + coalesce(r.principal_portion, 0); end if;
      else
        case coalesce(r.dre_group::text, 'sem')
          when 'deducao' then impostos := impostos + r.amount;
          when 'custo_mercadoria' then compras := compras + r.amount;
          when 'despesa_variavel' then var := var + r.amount;
          when 'despesa_fixa' then fixas := fixas + r.amount;
          when 'despesa_operacional' then fixas := fixas + r.amount;
          when 'despesa_financeira' then df := df + r.amount;
          when 'investimento' then inv := inv + r.amount;
          when 'retirada_socios' then ret := ret + r.amount;
          when 'amortizacao' then amort := amort + r.amount;
          when 'captacao' then capt := capt + r.amount;
          else fixas := fixas + r.amount; sem_cat := sem_cat + r.amount;
        end case;
      end if;
    end loop;

    -- Encargos e descontos efetivos dos pagamentos (pela data do pagamento)
    select rf + coalesce(sum(case when e.kind = 'pagar' then p.discount else p.interest + p.fine end), 0),
           df + coalesce(sum(case when e.kind = 'pagar' then p.interest + p.fine else p.discount end), 0)
      into rf, df
      from financial_payments p join financial_entries e on e.id = p.entry_id
     where p.org_id = p_org and (p_unit is null or p.unit_id = p_unit or p.unit_id is null)
       and p.paid_at between p_start and p_end;
    var := var + fees;

  else -- regime de caixa: tudo pela data do pagamento efetivo
    for r in
      select e.kind, e.amount, e.fee_amount, e.sale_id, e.sale_return_id, e.debt_id, e.renegotiation_id, e.interest_portion, c.dre_group,
             p.amount as pamt, p.interest, p.fine, p.discount
        from financial_payments p
        join financial_entries e on e.id = p.entry_id
        left join financial_categories c on c.id = e.category_id
       where p.org_id = p_org and (p_unit is null or p.unit_id = p_unit or p.unit_id is null)
         and p.paid_at between p_start and p_end
    loop
      if r.kind = 'receber' then
        if r.sale_id is not null then
          rb := rb + r.pamt * (r.amount + r.fee_amount) / r.amount;     -- bruto recebido
          fees := fees + r.pamt * r.fee_amount / r.amount;             -- taxa proporcional
        elsif r.dre_group = 'receita_financeira' then rf := rf + r.pamt;
        elsif r.dre_group = 'captacao' then capt := capt + r.pamt;
        else outras := outras + r.pamt;
        end if;
        rf := rf + r.interest + r.fine;
        df := df + r.discount;
      else
        declare
          v_int numeric := case when r.amount > 0 then r.pamt * coalesce(r.interest_portion, 0) / r.amount else 0 end;
          v_prin numeric := r.pamt - case when r.amount > 0 then r.pamt * coalesce(r.interest_portion, 0) / r.amount else 0 end;
        begin
          df := df + v_int + r.interest + r.fine;
          rf := rf + r.discount;
          if r.sale_id is not null or r.sale_return_id is not null then
            devol := devol + v_prin;
          else
          case coalesce(r.dre_group::text, 'sem')
            when 'deducao' then impostos := impostos + v_prin;
            when 'custo_mercadoria' then compras := compras + v_prin;
            when 'despesa_variavel' then var := var + v_prin;
            when 'despesa_fixa' then fixas := fixas + v_prin;
            when 'despesa_operacional' then fixas := fixas + v_prin;
            when 'despesa_financeira' then df := df + v_prin;
            when 'investimento' then inv := inv + v_prin;
            when 'retirada_socios' then ret := ret + v_prin;
            when 'amortizacao' then amort := amort + v_prin;
            when 'captacao' then capt := capt + v_prin;
            else fixas := fixas + v_prin; sem_cat := sem_cat + v_prin;
          end case;
          end if;
        end;
      end if;
    end loop;
    cmv := compras;   -- no caixa, a linha de custo mostra as compras de mercadoria PAGAS
    var := var + fees;
  end if;

  rb := rb + outras;
  return jsonb_build_object(
    'regime', p_regime, 'start', p_start, 'end', p_end,
    'receita_bruta', round(rb, 2), 'outras_receitas', round(outras, 2),
    'descontos', round(descontos, 2), 'impostos', round(impostos, 2), 'devolucoes', round(devol, 2),
    'deducoes', round(descontos + impostos + devol, 2),
    'receita_liquida', round(rb - descontos - impostos - devol, 2),
    'cmv', round(cmv, 2), 'cmv_cobertura', cov,
    'lucro_bruto', round(rb - descontos - impostos - devol - cmv, 2),
    'taxas_cartao', round(fees, 2),
    'despesas_variaveis', round(var, 2),
    'margem_contribuicao', round(rb - descontos - impostos - devol - cmv - var, 2),
    'despesas_fixas', round(fixas, 2), 'sem_categoria', round(sem_cat, 2),
    'resultado_operacional', round(rb - descontos - impostos - devol - cmv - var - fixas, 2),
    'receitas_financeiras', round(rf, 2), 'despesas_financeiras', round(df, 2),
    'resultado_liquido', round(rb - descontos - impostos - devol - cmv - var - fixas + rf - df, 2),
    'fora_do_resultado', jsonb_build_object(
      'compras_mercadoria', round(case when p_regime = 'competencia' then compras else 0 end, 2),
      'amortizacao_principal', round(amort, 2), 'investimentos', round(inv, 2),
      'retiradas_socios', round(ret, 2), 'captacoes', round(capt, 2))
  );
end $$;

create or replace function public.get_dre(p_org uuid, p_unit uuid, p_from_month date, p_to_month date, p_regime text default 'competencia')
returns jsonb language plpgsql stable security invoker set search_path = public as $$
declare
  m date; v_months jsonb := '[]'::jsonb; v_total jsonb; k text;
  v_keys text[] := array['receita_bruta','outras_receitas','descontos','impostos','devolucoes','deducoes','receita_liquida','cmv','lucro_bruto',
                         'taxas_cartao','despesas_variaveis','margem_contribuicao','despesas_fixas','sem_categoria',
                         'resultado_operacional','receitas_financeiras','despesas_financeiras','resultado_liquido'];
begin
  if not has_perm(p_org, 'financeiro.dre', 'view') then
    raise exception 'Sem permissão para ver o DRE.' using errcode = '42501';
  end if;
  if p_regime not in ('competencia','caixa') then raise exception 'Regime inválido.' using errcode = '22023'; end if;
  m := date_trunc('month', p_from_month)::date;
  while m <= p_to_month loop
    v_months := v_months || jsonb_build_array(
      dre_period(p_org, p_unit, m, (m + interval '1 month - 1 day')::date, p_regime) || jsonb_build_object('month', m));
    m := (m + interval '1 month')::date;
  end loop;
  -- Total do período: recalculado no intervalo inteiro (cobertura de custo correta)
  v_total := dre_period(p_org, p_unit, date_trunc('month', p_from_month)::date,
                        (date_trunc('month', p_to_month) + interval '1 month - 1 day')::date, p_regime);
  return jsonb_build_object('months', v_months, 'total', v_total);
end $$;

create or replace function public.get_command_center(
  p_org uuid, p_unit uuid default null, p_today date default null, p_from date default null, p_to date default null
)
returns jsonb language plpgsql stable security invoker set search_path = public as $$
declare
  v_tz text; v_today date; v_from date; v_to date; v_week date; v_month date; v_year date; v_active_days integer;
  can_sales boolean := has_perm(p_org, 'comercial', 'view');
  can_fin boolean := has_perm(p_org, 'central.financeiro', 'view') and has_perm(p_org, 'financeiro', 'view');
  can_crm boolean := has_perm(p_org, 'crm', 'view');
  can_mkt boolean := has_perm(p_org, 'marketing', 'view');
  can_stock boolean := has_perm(p_org, 'estoque', 'view');
  can_goal boolean := has_perm(p_org, 'central', 'view');
  v_sales jsonb; v_fin jsonb; v_cf jsonb; v_dre jsonb;
begin
  if not is_member(p_org) then raise exception 'Acesso negado.' using errcode = '42501'; end if;
  select timezone, active_customer_days into v_tz, v_active_days from organizations where id = p_org;
  v_today := coalesce(p_today, (now() at time zone v_tz)::date);
  v_week := date_trunc('week', v_today)::date; v_month := date_trunc('month', v_today)::date; v_year := date_trunc('year', v_today)::date;
  v_from := coalesce(p_from, v_month); v_to := coalesce(p_to, v_today);

  if can_sales then
    with s as (
      select sa.*, (sa.sold_at at time zone v_tz)::date as d from sales sa
       where sa.org_id = p_org and sa.status = 'concluida' and (p_unit is null or sa.unit_id = p_unit)
         and (sa.sold_at at time zone v_tz)::date between least(v_year, v_from, v_today - 400) and greatest(v_today, v_to)
    ), items as (
      select si.*, s.d, s.total as sale_total, s.subtotal as sale_subtotal from sale_items si join s on s.id = si.sale_id
    ), rt as (
      select sr.return_date as d, sr.value from sale_returns sr
       where sr.org_id = p_org and (p_unit is null or sr.unit_id = p_unit)
         and sr.return_date between least(v_year, v_from, v_today - 400) and greatest(v_today, v_to)
    )
    select jsonb_build_object(
      'today', coalesce((select sum(total) from s where d = v_today), 0) - coalesce((select sum(value) from rt where d = v_today), 0),
      'week', coalesce((select sum(total) from s where d between v_week and v_today), 0) - coalesce((select sum(value) from rt where d between v_week and v_today), 0),
      'month', coalesce((select sum(total) from s where d between v_month and v_today), 0) - coalesce((select sum(value) from rt where d between v_month and v_today), 0),
      'year', coalesce((select sum(total) from s where d between v_year and v_today), 0) - coalesce((select sum(value) from rt where d between v_year and v_today), 0),
      'period', coalesce((select sum(total) from s where d between v_from and v_to), 0) - coalesce((select sum(value) from rt where d between v_from and v_to), 0),
      'month_count', (select count(*) from s where d between v_month and v_today),
      'period_count', (select count(*) from s where d between v_from and v_to),
      'daily_month', coalesce((select jsonb_agg(jsonb_build_object('date', g::date, 'total', coalesce(x.t, 0)) order by g)
            from generate_series(v_month, (v_month + interval '1 month - 1 day')::date, interval '1 day') g
            left join (select d, sum(total) t from s group by d) x on x.d = g::date), '[]'::jsonb),
      'monthly_12', coalesce((select jsonb_agg(jsonb_build_object('month', g::date, 'total', coalesce(x.t, 0)) order by g)
            from generate_series((v_month - interval '11 months')::date, v_month, interval '1 month') g
            left join (select date_trunc('month', d)::date m, sum(total) t from s group by 1) x on x.m = g::date), '[]'::jsonb),
      'by_channel', coalesce((select jsonb_agg(jsonb_build_object('name', coalesce(c.name, 'Sem canal'), 'total', t, 'count', n) order by t desc)
            from (select channel_id, sum(total) t, count(*) n from s where d between v_from and v_to group by channel_id) x
            left join sales_channels c on c.id = x.channel_id), '[]'::jsonb),
      'by_brand', coalesce((select jsonb_agg(jsonb_build_object('name', coalesce(b.name, 'Sem marca'), 'total', t, 'qty', q) order by t desc)
            from (select brand_id, round(sum(case when sale_subtotal > 0 then total * sale_total / sale_subtotal else 0 end), 2) t, sum(quantity) q
                    from items where d between v_from and v_to group by brand_id) x left join brands b on b.id = x.brand_id), '[]'::jsonb),
      'by_seller', coalesce((select jsonb_agg(jsonb_build_object('user_id', seller_id, 'name', coalesce(pr.full_name, pr.email, 'Sem vendedor'),
                                              'total', t, 'count', n, 'ticket', round(t / nullif(n, 0), 2)) order by t desc)
            from (select seller_id, sum(total) t, count(*) n from s where d between v_from and v_to group by seller_id) x
            left join profiles pr on pr.id = x.seller_id), '[]'::jsonb),
      'cogs_month', coalesce((select sum(quantity * unit_cost) from items where d between v_month and v_today and unit_cost is not null), 0),
      'cogs_coverage', (select round(100.0 * coalesce(sum(total) filter (where unit_cost is not null), 0) / nullif(sum(total), 0), 1)
                          from items where d between v_month and v_today),
      'has_any', exists (select 1 from sales where org_id = p_org)
    ) into v_sales;
  end if;

  if can_fin then
    v_cf := get_cash_flow(p_org, p_unit, (v_month - interval '5 months')::date, v_today, v_today);
    v_dre := case when has_perm(p_org, 'financeiro.dre', 'view') then dre_period(p_org, p_unit, v_month, v_today, 'competencia') end;
    with e as (
      select fe.*, fe.amount - coalesce(fe.paid_amount, 0) as open_amt from financial_entries fe
       where fe.org_id = p_org and fe.status in ('pendente','parcial') and (p_unit is null or fe.unit_id = p_unit or fe.unit_id is null)
    )
    select jsonb_build_object(
      'balance', v_cf -> 'saldo_disponivel',
      'payable_pending', coalesce((select sum(open_amt) from e where kind = 'pagar'), 0),
      'payable_count', (select count(*) from e where kind = 'pagar'),
      'payable_next7', coalesce((select sum(open_amt) from e where kind = 'pagar' and due_date between v_today and v_today + 7), 0),
      'receivable_pending', coalesce((select sum(open_amt) from e where kind = 'receber' and coalesce(payment_method::text, '') not in ('cartao_debito','cartao_credito')), 0),
      'card_receivables', coalesce((select sum(open_amt) from e where kind = 'receber' and payment_method in ('cartao_debito','cartao_credito')), 0),
      'card_overdue_count', (select count(*) from e where kind = 'receber' and payment_method in ('cartao_debito','cartao_credito') and due_date < v_today),
      'overdue_total', coalesce((select sum(open_amt) from e where kind = 'pagar' and due_date < v_today), 0),
      'overdue_count', (select count(*) from e where kind = 'pagar' and due_date < v_today),
      'expenses_month', coalesce((v_dre ->> 'despesas_fixas')::numeric, 0) + coalesce((v_dre ->> 'despesas_variaveis')::numeric, 0) - coalesce((v_dre ->> 'taxas_cartao')::numeric, 0),
      'card_fees_month', coalesce((v_dre ->> 'taxas_cartao')::numeric, 0),
      'operating_result_month', v_dre -> 'resultado_operacional',
      'cash_flow_6m', coalesce((select jsonb_agg(jsonb_build_object('month', g::date,
            'in', coalesce((select sum(p.total_paid) from financial_payments p join financial_entries x on x.id = p.entry_id
                            where p.org_id = p_org and x.kind = 'receber' and date_trunc('month', p.paid_at) = g
                              and (p_unit is null or p.unit_id = p_unit or p.unit_id is null)), 0),
            'out', coalesce((select sum(p.total_paid) from financial_payments p join financial_entries x on x.id = p.entry_id
                            where p.org_id = p_org and x.kind = 'pagar' and date_trunc('month', p.paid_at) = g
                              and (p_unit is null or p.unit_id = p_unit or p.unit_id is null)), 0)) order by g)
          from generate_series((v_month - interval '5 months')::date, v_month, interval '1 month') g), '[]'::jsonb),
      'upcoming', coalesce((select jsonb_agg(row_to_json(u)::jsonb order by u.due_date)
          from (select id, kind, description, counterparty, open_amt as amount, due_date from e
                 where due_date <= v_today + 7 order by due_date limit 8) u), '[]'::jsonb),
      'has_any', exists (select 1 from financial_entries where org_id = p_org)
    ) into v_fin;
  end if;

  return jsonb_build_object(
    'reference', jsonb_build_object('today', v_today, 'week_start', v_week, 'month_start', v_month, 'year_start', v_year,
                                    'from', v_from, 'to', v_to, 'timezone', v_tz),
    'access', jsonb_build_object('sales', can_sales, 'finance', can_fin, 'crm', can_crm, 'marketing', can_mkt, 'stock', can_stock),
    'sales', v_sales, 'finance', v_fin,
    'goal', case when can_goal then (select jsonb_build_object('amount', amount, 'scope', case when unit_id is null then 'empresa' else 'unidade' end)
          from sales_goals where org_id = p_org and month = v_month and (unit_id is not distinct from p_unit) limit 1) end,
    'working_weekdays', (select to_jsonb(working_weekdays) from organizations where id = p_org),
    'open_days_month', coalesce((select jsonb_agg(d) from open_days(p_org, p_unit, v_month, (v_month + interval '1 month - 1 day')::date) d), '[]'::jsonb),
    'stock', case when can_stock then (select jsonb_build_object(
          'cost', coalesce(sum(sl.quantity * p.cost_price), 0), 'sale', coalesce(sum(sl.quantity * p.sale_price), 0),
          'units', coalesce(sum(sl.quantity), 0), 'skus', count(distinct p.id),
          'missing_cost', count(*) filter (where p.cost_price is null and sl.quantity > 0),
          'low', count(*) filter (where sl.quantity <= sl.min_qty and sl.min_qty > 0))
        from stock_levels sl join products p on p.id = sl.product_id
       where sl.org_id = p_org and sl.quantity > 0 and (p_unit is null or sl.unit_id = p_unit)) end,
    'customers', case when can_crm then jsonb_build_object(
        'active', (select count(distinct s.customer_id) from sales s where s.org_id = p_org and s.status = 'concluida' and s.customer_id is not null
                     and (s.sold_at at time zone v_tz)::date > v_today - v_active_days and (p_unit is null or s.unit_id = p_unit)),
        'total', (select count(*) from customers where org_id = p_org and anonymized_at is null), 'active_days', v_active_days) end,
    'campaigns', case when can_mkt then coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'starts_on', starts_on, 'ends_on', ends_on) order by starts_on)
          from campaigns where org_id = p_org and status = 'ativa' and starts_on <= v_today and (ends_on is null or ends_on >= v_today)
           and (p_unit is null or unit_id = p_unit or unit_id is null)), '[]'::jsonb) end,
    'tasks', coalesce((select jsonb_agg(row_to_json(t)::jsonb) from (select id, title, priority, status, due_date, assigned_to from tasks
          where org_id = p_org and status in ('a_fazer','em_andamento') and (p_unit is null or unit_id = p_unit or unit_id is null)
          order by case priority when 'urgente' then 0 when 'alta' then 1 when 'media' then 2 else 3 end, due_date nulls last limit 8) t), '[]'::jsonb)
  );
end $$;

-- ---------------------------------------------------------------------
-- View de títulos: inclui a devolução de origem
-- ---------------------------------------------------------------------
drop view if exists public.v_financial_entries;
create view public.v_financial_entries with (security_invoker = true) as
with base as (
  select fe.*, (now() at time zone o.timezone)::date as today, fe.amount - coalesce(fe.paid_amount, 0) as open_amount
    from financial_entries fe join organizations o on o.id = fe.org_id
)
select b.id, b.org_id, b.unit_id, b.kind, b.description, b.counterparty, b.supplier_id, s.name as supplier_name,
       b.category_id, c.name as category_name, c.dre_group, b.cost_center_id, cc.name as cost_center_name,
       b.account_id, a.name as account_name, b.amount, b.fee_amount, b.amount + b.fee_amount as gross_amount,
       coalesce(b.paid_amount, 0) as paid_amount, b.open_amount,
       b.issue_date, b.due_date, b.competence_date, b.paid_at, b.status, b.payment_method,
       b.installment_number, b.installment_total, b.installment_group, b.barcode, b.document_number, b.notes,
       b.sale_id, (sa.sold_at at time zone 'America/Sao_Paulo')::date as sale_date,
       b.debt_id, b.renegotiation_id, b.renegotiated_into, b.principal_portion, b.interest_portion,
       b.acquirer_id, ca.name as acquirer_name, b.card_brand, b.fine_pct, b.interest_month_pct, b.created_at,
       case when b.status = 'cancelado' then 'cancelada' when b.status = 'renegociado' then 'renegociada'
            when b.status = 'pago' then 'paga' when b.status = 'parcial' then 'parcialmente_paga'
            when b.due_date < b.today then 'vencida' when b.due_date = b.today then 'vence_hoje' else 'a_vencer' end as display_status,
       (b.status in ('pendente','parcial') and b.due_date < b.today) as is_overdue,
       greatest(b.today - b.due_date, 0) as days_late,
       case when b.status in ('pendente','parcial') and b.due_date < b.today then round(b.open_amount * b.fine_pct / 100, 2) else 0 end as est_fine,
       case when b.status in ('pendente','parcial') and b.due_date < b.today
            then round(b.open_amount * b.interest_month_pct / 100 * (b.today - b.due_date) / 30.0, 2) else 0 end as est_interest,
       b.open_amount + case when b.status in ('pendente','parcial') and b.due_date < b.today
            then round(b.open_amount * b.fine_pct / 100, 2) + round(b.open_amount * b.interest_month_pct / 100 * (b.today - b.due_date) / 30.0, 2) else 0 end as updated_amount,
       (select coalesce(sum(p.total_paid), 0) from financial_payments p where p.entry_id = b.id) as total_paid,
       (select count(*) from attachments at where at.entity_type = 'financial_entry' and at.entity_id = b.id) as attachments_count,
       b.purchase_order_id, po.code as purchase_order_code, b.sale_return_id
  from base b
  left join suppliers s on s.id = b.supplier_id
  left join financial_categories c on c.id = b.category_id
  left join cost_centers cc on cc.id = b.cost_center_id
  left join financial_accounts a on a.id = b.account_id
  left join sales sa on sa.id = b.sale_id
  left join card_acquirers ca on ca.id = b.acquirer_id
  left join purchase_orders po on po.id = b.purchase_order_id;
grant select on public.v_financial_entries to authenticated;

-- ---------------------------------------------------------------------
-- Grants: funções internas só por dentro das RPCs
-- ---------------------------------------------------------------------
revoke execute on function public.create_sale_core(jsonb, boolean, boolean), public.apply_stock(uuid, uuid, uuid, integer, text, text, uuid),
  public.returns_category(uuid), public.seed_commercial_permissions(uuid) from public;
do $$ begin if exists (select 1 from pg_roles where rolname = 'anon') then
  execute 'revoke execute on function public.create_sale_core(jsonb, boolean, boolean), public.apply_stock(uuid, uuid, uuid, integer, text, text, uuid), public.returns_category(uuid), public.seed_commercial_permissions(uuid) from anon, authenticated';
  execute 'revoke execute on function public.register_sale(jsonb), public.cancel_sale(uuid, text, boolean), public.register_return(jsonb), public.import_sales(uuid, uuid, jsonb, jsonb), public.get_commercial_overview(uuid, uuid, date, date), public.get_commercial_intelligence(uuid, uuid, date, date), public.get_goals_progress(uuid, date, date), public.get_commercial_report(uuid, uuid, date, date, text), public.sales_window(uuid, uuid, date, date), public.open_store_credits(uuid) from anon';
end if; end $$;
