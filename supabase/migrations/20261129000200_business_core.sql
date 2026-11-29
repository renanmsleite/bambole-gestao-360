-- =====================================================================
-- 0002: Tabelas de negócio que alimentam a Central de Comando
-- Os módulos completos (telas) chegam nas próximas fases; as tabelas
-- já nascem aqui para que os indicadores sejam calculados de dados reais.
-- =====================================================================

create type public.payment_method as enum (
  'dinheiro', 'pix', 'cartao_debito', 'cartao_credito', 'boleto', 'transferencia', 'crediario', 'outro'
);
create type public.sale_status as enum ('concluida', 'cancelada');
create type public.entry_kind as enum ('pagar', 'receber');
create type public.entry_status as enum ('pendente', 'pago', 'cancelado');
create type public.dre_group as enum (
  'receita', 'custo_mercadoria', 'despesa_operacional', 'despesa_financeira', 'investimento', 'retirada_socios', 'outros'
);
create type public.account_type as enum ('caixa', 'banco', 'carteira_digital', 'adquirente');
create type public.campaign_status as enum ('planejada', 'ativa', 'encerrada', 'cancelada');
create type public.task_priority as enum ('baixa', 'media', 'alta', 'urgente');
create type public.task_status as enum ('a_fazer', 'em_andamento', 'concluida', 'cancelada');

-- ---------------------------------------------------------------------
-- Cadastros de referência
-- ---------------------------------------------------------------------
create table public.sales_channels (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references public.organizations(id) on delete cascade,
  name        text not null check (char_length(name) between 2 and 60),
  active      boolean not null default true,
  sort_order  integer not null default 0,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (org_id, name)
);

create table public.brands (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references public.organizations(id) on delete cascade,
  name        text not null check (char_length(name) between 1 and 80),
  active      boolean not null default true,
  notes       text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (org_id, name)
);

-- ---------------------------------------------------------------------
-- Clientes (LGPD: consentimento explícito e anonimização)
-- Cadastro do responsável adulto. Dados de crianças NÃO são coletados
-- nesta fase (LGPD art. 14 exige consentimento específico).
-- ---------------------------------------------------------------------
create table public.customers (
  id                 uuid primary key default gen_random_uuid(),
  org_id             uuid not null references public.organizations(id) on delete cascade,
  unit_id            uuid references public.units(id) on delete set null,
  name               text not null check (char_length(name) between 2 and 160),
  phone              text,
  email              text,
  instagram          text,
  city               text,
  notes              text,
  source_channel_id  uuid references public.sales_channels(id) on delete set null,
  marketing_consent  boolean not null default false,
  consent_at         timestamptz,
  anonymized_at      timestamptz,
  created_by         uuid default auth.uid() references auth.users(id) on delete set null,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
create index customers_org_idx on public.customers(org_id);
create index customers_name_idx on public.customers(org_id, lower(name));

-- ---------------------------------------------------------------------
-- Produtos e estoque por unidade
-- ---------------------------------------------------------------------
create table public.products (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references public.organizations(id) on delete cascade,
  sku         text,
  name        text not null,
  brand_id    uuid references public.brands(id) on delete set null,
  size        text,
  color       text,
  cost_price  numeric(12,2) check (cost_price is null or cost_price >= 0),
  sale_price  numeric(12,2) check (sale_price is null or sale_price >= 0),
  active      boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (org_id, sku)
);

create table public.stock_levels (
  product_id  uuid not null references public.products(id) on delete cascade,
  unit_id     uuid not null references public.units(id) on delete cascade,
  org_id      uuid not null references public.organizations(id) on delete cascade,
  quantity    integer not null default 0,
  min_qty     integer not null default 0,
  updated_at  timestamptz not null default now(),
  primary key (product_id, unit_id)
);

-- ---------------------------------------------------------------------
-- Vendas
-- ---------------------------------------------------------------------
create table public.sales (
  id              uuid primary key default gen_random_uuid(),
  org_id          uuid not null references public.organizations(id) on delete cascade,
  unit_id         uuid not null references public.units(id),
  sold_at         timestamptz not null default now(),
  channel_id      uuid references public.sales_channels(id) on delete set null,
  customer_id     uuid references public.customers(id) on delete set null,
  seller_id       uuid references auth.users(id) on delete set null,
  payment_method  public.payment_method not null,
  installments    smallint not null default 1 check (installments between 1 and 24),
  subtotal        numeric(12,2) not null check (subtotal >= 0),
  discount        numeric(12,2) not null default 0 check (discount >= 0),
  total           numeric(12,2) generated always as (subtotal - discount) stored,
  status          public.sale_status not null default 'concluida',
  notes           text,
  created_by      uuid default auth.uid() references auth.users(id) on delete set null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  check (discount <= subtotal)
);
create index sales_org_date_idx on public.sales(org_id, sold_at desc);
create index sales_customer_idx on public.sales(customer_id);

create table public.sale_items (
  id           uuid primary key default gen_random_uuid(),
  sale_id      uuid not null references public.sales(id) on delete cascade,
  org_id       uuid not null references public.organizations(id) on delete cascade,
  product_id   uuid references public.products(id) on delete set null,
  brand_id     uuid references public.brands(id) on delete set null,
  description  text not null,
  size         text,
  quantity     integer not null check (quantity > 0),
  unit_price   numeric(12,2) not null check (unit_price >= 0),
  unit_cost    numeric(12,2) check (unit_cost is null or unit_cost >= 0),
  total        numeric(12,2) generated always as (quantity * unit_price) stored
);
create index sale_items_sale_idx on public.sale_items(sale_id);

-- ---------------------------------------------------------------------
-- Financeiro
-- ---------------------------------------------------------------------
create table public.financial_accounts (
  id               uuid primary key default gen_random_uuid(),
  org_id           uuid not null references public.organizations(id) on delete cascade,
  unit_id          uuid references public.units(id) on delete set null,
  name             text not null,
  type             public.account_type not null default 'banco',
  opening_balance  numeric(14,2) not null default 0,
  active           boolean not null default true,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (org_id, name)
);

create table public.financial_categories (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references public.organizations(id) on delete cascade,
  name        text not null,
  kind        public.entry_kind not null,
  dre_group   public.dre_group not null,
  active      boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (org_id, kind, name)
);

create table public.financial_entries (
  id                 uuid primary key default gen_random_uuid(),
  org_id             uuid not null references public.organizations(id) on delete cascade,
  unit_id            uuid references public.units(id) on delete set null,
  kind               public.entry_kind not null,
  description        text not null check (char_length(description) between 2 and 200),
  counterparty       text,
  category_id        uuid references public.financial_categories(id) on delete set null,
  account_id         uuid references public.financial_accounts(id) on delete set null,
  amount             numeric(14,2) not null check (amount > 0),
  fee_amount         numeric(14,2) not null default 0 check (fee_amount >= 0),
  due_date           date not null,
  competence_date    date not null,
  status             public.entry_status not null default 'pendente',
  paid_at            date,
  paid_amount        numeric(14,2),
  payment_method     public.payment_method,
  installment_number smallint,
  installment_total  smallint,
  sale_id            uuid references public.sales(id) on delete cascade,
  notes              text,
  created_by         uuid default auth.uid() references auth.users(id) on delete set null,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  check ((status = 'pago') = (paid_at is not null))
);
create index fin_entries_org_due_idx on public.financial_entries(org_id, kind, status, due_date);
create index fin_entries_sale_idx on public.financial_entries(sale_id);

-- ---------------------------------------------------------------------
-- Marketing, agenda, metas, notificações e anexos
-- ---------------------------------------------------------------------
create table public.campaigns (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references public.organizations(id) on delete cascade,
  unit_id     uuid references public.units(id) on delete set null,
  name        text not null,
  channel_id  uuid references public.sales_channels(id) on delete set null,
  starts_on   date not null,
  ends_on     date,
  status      public.campaign_status not null default 'planejada',
  budget      numeric(12,2),
  notes       text,
  created_by  uuid default auth.uid() references auth.users(id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  check (ends_on is null or ends_on >= starts_on)
);

create table public.tasks (
  id           uuid primary key default gen_random_uuid(),
  org_id       uuid not null references public.organizations(id) on delete cascade,
  unit_id      uuid references public.units(id) on delete set null,
  title        text not null check (char_length(title) between 2 and 200),
  description  text,
  priority     public.task_priority not null default 'media',
  status       public.task_status not null default 'a_fazer',
  due_date     date,
  assigned_to  uuid references auth.users(id) on delete set null,
  module       text,
  completed_at timestamptz,
  created_by   uuid default auth.uid() references auth.users(id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index tasks_org_status_idx on public.tasks(org_id, status, priority);

create table public.sales_goals (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references public.organizations(id) on delete cascade,
  unit_id     uuid references public.units(id) on delete cascade,
  month       date not null check (extract(day from month) = 1),
  amount      numeric(14,2) not null check (amount > 0),
  notes       text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create unique index sales_goals_unique on public.sales_goals
  (org_id, coalesce(unit_id, '00000000-0000-0000-0000-000000000000'::uuid), month);

create table public.notifications (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references public.organizations(id) on delete cascade,
  user_id     uuid not null references auth.users(id) on delete cascade,
  title       text not null,
  body        text,
  link        text,
  read_at     timestamptz,
  created_at  timestamptz not null default now()
);
create index notifications_user_idx on public.notifications(user_id, read_at, created_at desc);

create table public.attachments (
  id            uuid primary key default gen_random_uuid(),
  org_id        uuid not null references public.organizations(id) on delete cascade,
  entity_type   text not null,
  entity_id     uuid not null,
  storage_path  text not null unique,
  file_name     text not null,
  mime_type     text,
  size_bytes    bigint,
  created_by    uuid default auth.uid() references auth.users(id) on delete set null,
  created_at    timestamptz not null default now()
);
create index attachments_entity_idx on public.attachments(org_id, entity_type, entity_id);

-- updated_at
do $$
declare t text;
begin
  foreach t in array array['sales_channels','brands','customers','products','sales','financial_accounts',
                           'financial_categories','financial_entries','campaigns','tasks','sales_goals']
  loop
    execute format('create trigger %I_updated_at before update on public.%I for each row execute function public.tg_set_updated_at()', t, t);
  end loop;
end $$;

-- Tarefa concluída: carimba data de conclusão
create or replace function public.tg_tasks_completion()
returns trigger language plpgsql as $$
begin
  if new.status = 'concluida' and (tg_op = 'INSERT' or old.status is distinct from 'concluida') then
    new.completed_at := now();
  elsif new.status <> 'concluida' then
    new.completed_at := null;
  end if;
  return new;
end $$;
create trigger tasks_completion before insert or update on public.tasks
  for each row execute function public.tg_tasks_completion();

-- Tarefa atribuída a outra pessoa: gera notificação real para ela
create or replace function public.tg_tasks_notify()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.assigned_to is not null
     and new.assigned_to is distinct from auth.uid()
     and (tg_op = 'INSERT' or old.assigned_to is distinct from new.assigned_to) then
    insert into public.notifications (org_id, user_id, title, body, link)
    values (new.org_id, new.assigned_to, 'Nova tarefa atribuída a você', new.title, '/agenda');
  end if;
  return new;
end $$;
create trigger tasks_notify after insert or update on public.tasks
  for each row execute function public.tg_tasks_notify();

-- Consentimento LGPD: carimba data
create or replace function public.tg_customers_consent()
returns trigger language plpgsql as $$
begin
  if new.marketing_consent and (tg_op = 'INSERT' or not old.marketing_consent) then
    new.consent_at := now();
  elsif not new.marketing_consent then
    new.consent_at := null;
  end if;
  return new;
end $$;
create trigger customers_consent before insert or update on public.customers
  for each row execute function public.tg_customers_consent();
