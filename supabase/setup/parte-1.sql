-- Bambolê - Gestão 360° · PARTE 1 de 2 (migrations 0001 a 0006). Cole no SQL Editor do Supabase e clique em Run.

-- ===== 20261129000100_core_tenancy.sql =====
-- =====================================================================
-- Bambolê - Gestão 360° — 0001: Núcleo multiempresa, usuários e permissões
-- =====================================================================
-- Modelo: organization (empresa) -> units (unidades/lojas) -> dados.
-- Todo dado de negócio carrega org_id (e unit_id quando faz sentido),
-- o que prepara a plataforma para múltiplas unidades da Bambolê.
-- =====================================================================

-- gen_random_uuid() é nativo no PostgreSQL 13+ (sem extensão).

-- ---------------------------------------------------------------------
-- Tipos
-- ---------------------------------------------------------------------
create type public.app_role as enum (
  'proprietario', 'administrador', 'financeiro', 'marketing', 'vendedor', 'colaborador'
);

create type public.perm_action as enum ('view', 'create', 'edit', 'delete', 'export');

-- ---------------------------------------------------------------------
-- Utilitário: updated_at
-- ---------------------------------------------------------------------
create or replace function public.tg_set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- ---------------------------------------------------------------------
-- Empresas
-- ---------------------------------------------------------------------
create table public.organizations (
  id                    uuid primary key default gen_random_uuid(),
  name                  text not null check (char_length(name) between 2 and 120),
  legal_name            text,
  cnpj                  text check (cnpj is null or cnpj ~ '^[0-9]{14}$'),
  phone                 text,
  email                 text,
  address               text,
  instagram             text,
  website               text,
  slogan                text default 'Toda a Bambolê. Em um só lugar.',
  timezone              text not null default 'America/Sao_Paulo',
  currency              text not null default 'BRL',
  -- Dias de funcionamento (ISO: 1=segunda ... 7=domingo). Usado na meta diária.
  working_weekdays      smallint[] not null default '{1,2,3,4,5,6}',
  -- Cliente ativo = comprou nos últimos N dias.
  active_customer_days  integer not null default 180 check (active_customer_days between 7 and 730),
  -- Cartões: taxas (%) e prazo de recebimento (dias) para gerar recebíveis automáticos.
  card_fee_debit_pct    numeric(5,2) not null default 0 check (card_fee_debit_pct between 0 and 20),
  card_fee_credit_pct   numeric(5,2) not null default 0 check (card_fee_credit_pct between 0 and 20),
  card_debit_days       integer not null default 1 check (card_debit_days between 0 and 60),
  card_credit_days      integer not null default 30 check (card_credit_days between 0 and 120),
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now()
);
create trigger organizations_updated_at before update on public.organizations
  for each row execute function public.tg_set_updated_at();

-- ---------------------------------------------------------------------
-- Unidades (lojas)
-- ---------------------------------------------------------------------
create table public.units (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references public.organizations(id) on delete cascade,
  name        text not null check (char_length(name) between 2 and 120),
  code        text,
  address     text,
  phone       text,
  active      boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (org_id, name)
);
create index units_org_idx on public.units(org_id);
create trigger units_updated_at before update on public.units
  for each row execute function public.tg_set_updated_at();

-- ---------------------------------------------------------------------
-- Perfis (espelho de auth.users)
-- ---------------------------------------------------------------------
create table public.profiles (
  id          uuid primary key references auth.users(id) on delete cascade,
  full_name   text,
  email       text,
  avatar_url  text,
  phone       text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create trigger profiles_updated_at before update on public.profiles
  for each row execute function public.tg_set_updated_at();

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, full_name)
  values (new.id, new.email, coalesce(new.raw_user_meta_data ->> 'full_name', split_part(new.email, '@', 1)))
  on conflict (id) do nothing;
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------
-- Vínculos usuário x empresa
-- unit_id nulo = acesso a todas as unidades.
-- ---------------------------------------------------------------------
create table public.memberships (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references public.organizations(id) on delete cascade,
  user_id     uuid not null references auth.users(id) on delete cascade,
  role        public.app_role not null default 'colaborador',
  unit_id     uuid references public.units(id) on delete set null,
  job_title   text,
  active      boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (org_id, user_id)
);
create index memberships_user_idx on public.memberships(user_id);
create trigger memberships_updated_at before update on public.memberships
  for each row execute function public.tg_set_updated_at();

-- ---------------------------------------------------------------------
-- Catálogo de permissões (módulos e funcionalidades)
-- ---------------------------------------------------------------------
create table public.permission_catalog (
  key          text primary key,
  module       text not null,
  label        text not null,
  description  text,
  sort_order   integer not null default 0
);

insert into public.permission_catalog (key, module, label, description, sort_order) values
  ('central',                 'central',       'Central de Comando',        'Acesso à página inicial', 10),
  ('central.financeiro',      'central',       'Indicadores financeiros na Central', 'Saldo, contas, dívidas e resultado na Central', 11),
  ('financeiro',              'financeiro',    'Financeiro',                null, 20),
  ('comercial',               'comercial',     'Comercial',                 'Vendas e desempenho comercial', 30),
  ('marketing',               'marketing',     'Marketing Studio',          null, 40),
  ('crm',                     'crm',           'Clientes e CRM',            'Dados pessoais de clientes (LGPD)', 50),
  ('whatsapp',                'whatsapp',      'WhatsApp',                  null, 60),
  ('estoque',                 'estoque',       'Estoque',                   null, 70),
  ('compras',                 'compras',       'Compras e Fornecedores',    null, 80),
  ('ecommerce',               'ecommerce',     'E-commerce',                null, 90),
  ('equipe',                  'equipe',        'Equipe',                    null, 100),
  ('agenda',                  'agenda',        'Agenda e Tarefas',          null, 110),
  ('biblioteca',              'biblioteca',    'Biblioteca',                null, 120),
  ('socios',                  'socios',        'Espaço dos Sócios',         'Área confidencial dos sócios', 130),
  ('ia',                      'ia',            'Inteligência Bambolê',      'Consultor com IA', 140),
  ('relatorios',              'relatorios',    'Relatórios',                null, 150),
  ('configuracoes',           'configuracoes', 'Configurações gerais',      'Empresa, unidades, canais e marcas', 160),
  ('configuracoes.metas',     'configuracoes', 'Metas',                     'Cadastro de metas de faturamento', 161),
  ('configuracoes.usuarios',  'configuracoes', 'Usuários e permissões',     null, 162),
  ('configuracoes.auditoria', 'configuracoes', 'Auditoria',                 'Registros de alterações', 163);

-- Permissões padrão por perfil, por empresa (editáveis).
create table public.role_permissions (
  org_id          uuid not null references public.organizations(id) on delete cascade,
  role            public.app_role not null,
  permission_key  text not null references public.permission_catalog(key) on delete cascade,
  can_view        boolean not null default false,
  can_create      boolean not null default false,
  can_edit        boolean not null default false,
  can_delete      boolean not null default false,
  can_export      boolean not null default false,
  primary key (org_id, role, permission_key)
);

-- Exceções por usuário (null = herda do perfil).
create table public.member_permissions (
  membership_id   uuid not null references public.memberships(id) on delete cascade,
  permission_key  text not null references public.permission_catalog(key) on delete cascade,
  can_view        boolean,
  can_create      boolean,
  can_edit        boolean,
  can_delete      boolean,
  can_export      boolean,
  primary key (membership_id, permission_key)
);

-- ---------------------------------------------------------------------
-- Funções de autorização (SECURITY DEFINER para evitar recursão de RLS)
-- ---------------------------------------------------------------------
create or replace function public.is_member(p_org uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.memberships m
    where m.org_id = p_org and m.user_id = auth.uid() and m.active
  );
$$;

create or replace function public.current_role_in(p_org uuid)
returns public.app_role language sql stable security definer set search_path = public as $$
  select m.role from public.memberships m
  where m.org_id = p_org and m.user_id = auth.uid() and m.active;
$$;

create or replace function public.has_perm(p_org uuid, p_key text, p_action public.perm_action default 'view')
returns boolean language plpgsql stable security definer set search_path = public as $$
declare
  v_m        public.memberships;
  v_override boolean;
  v_default  boolean;
begin
  select * into v_m from public.memberships
   where org_id = p_org and user_id = auth.uid() and active;
  if not found then
    return false;
  end if;
  if v_m.role = 'proprietario' then
    return true;
  end if;

  select case p_action
           when 'view' then mp.can_view when 'create' then mp.can_create
           when 'edit' then mp.can_edit when 'delete' then mp.can_delete
           when 'export' then mp.can_export end
    into v_override
    from public.member_permissions mp
   where mp.membership_id = v_m.id and mp.permission_key = p_key;
  if v_override is not null then
    return v_override;
  end if;

  select case p_action
           when 'view' then rp.can_view when 'create' then rp.can_create
           when 'edit' then rp.can_edit when 'delete' then rp.can_delete
           when 'export' then rp.can_export end
    into v_default
    from public.role_permissions rp
   where rp.org_id = p_org and rp.role = v_m.role and rp.permission_key = p_key;

  return coalesce(v_default, false);
end $$;

-- Acesso à unidade: vínculo sem unidade = todas; linha sem unidade = da empresa toda.
create or replace function public.can_access_unit(p_org uuid, p_unit uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.memberships m
    where m.org_id = p_org and m.user_id = auth.uid() and m.active
      and (m.unit_id is null or p_unit is null or m.unit_id = p_unit)
  );
$$;

create or replace function public.shares_org_with(p_user uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.memberships a
    join public.memberships b on b.org_id = a.org_id and b.active
    where a.user_id = auth.uid() and a.active and b.user_id = p_user
  );
$$;

-- Matriz efetiva do usuário logado (usada pela interface para esconder menus).
create or replace function public.my_permissions(p_org uuid)
returns table (permission_key text, can_view boolean, can_create boolean, can_edit boolean, can_delete boolean, can_export boolean)
language sql stable security definer set search_path = public as $$
  select c.key,
         public.has_perm(p_org, c.key, 'view'),
         public.has_perm(p_org, c.key, 'create'),
         public.has_perm(p_org, c.key, 'edit'),
         public.has_perm(p_org, c.key, 'delete'),
         public.has_perm(p_org, c.key, 'export')
    from public.permission_catalog c
   where public.is_member(p_org)
   order by c.sort_order;
$$;

-- ---------------------------------------------------------------------
-- Matriz padrão de permissões por perfil
-- Formato da string de ações: v=ver c=criar e=editar d=excluir x=exportar
-- ---------------------------------------------------------------------
create or replace function public.seed_default_permissions(p_org uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  r record;
begin
  for r in
    select * from (values
      -- administrador: tudo, exceto Espaço dos Sócios
      ('administrador','central','v'), ('administrador','central.financeiro','v'),
      ('administrador','financeiro','vcedx'), ('administrador','comercial','vcedx'),
      ('administrador','marketing','vcedx'), ('administrador','crm','vcedx'),
      ('administrador','whatsapp','vcedx'), ('administrador','estoque','vcedx'),
      ('administrador','compras','vcedx'), ('administrador','ecommerce','vcedx'),
      ('administrador','equipe','vcedx'), ('administrador','agenda','vcedx'),
      ('administrador','biblioteca','vcedx'), ('administrador','ia','v'),
      ('administrador','relatorios','vx'), ('administrador','configuracoes','vce'),
      ('administrador','configuracoes.metas','vced'), ('administrador','configuracoes.usuarios','vce'),
      ('administrador','configuracoes.auditoria','vx'),
      -- financeiro
      ('financeiro','central','v'), ('financeiro','central.financeiro','v'),
      ('financeiro','financeiro','vcedx'), ('financeiro','comercial','vx'),
      ('financeiro','compras','vce'), ('financeiro','estoque','v'),
      ('financeiro','agenda','vce'), ('financeiro','biblioteca','v'),
      ('financeiro','ia','v'), ('financeiro','relatorios','vx'),
      ('financeiro','configuracoes.metas','v'),
      -- marketing
      ('marketing','central','v'), ('marketing','comercial','v'),
      ('marketing','marketing','vcedx'), ('marketing','crm','vce'),
      ('marketing','whatsapp','vce'), ('marketing','ecommerce','ve'),
      ('marketing','agenda','vce'), ('marketing','biblioteca','vc'),
      ('marketing','ia','v'), ('marketing','configuracoes.metas','v'),
      -- vendedor
      ('vendedor','central','v'), ('vendedor','comercial','vc'),
      ('vendedor','crm','vce'), ('vendedor','whatsapp','vc'),
      ('vendedor','estoque','v'), ('vendedor','agenda','vce'),
      ('vendedor','biblioteca','v'), ('vendedor','ia','v'),
      ('vendedor','configuracoes.metas','v'),
      -- colaborador
      ('colaborador','central','v'), ('colaborador','agenda','vce'),
      ('colaborador','biblioteca','v')
    ) as t(role, key, acts)
  loop
    insert into public.role_permissions (org_id, role, permission_key, can_view, can_create, can_edit, can_delete, can_export)
    values (p_org, r.role::public.app_role, r.key,
            position('v' in r.acts) > 0, position('c' in r.acts) > 0, position('e' in r.acts) > 0,
            position('d' in r.acts) > 0, position('x' in r.acts) > 0)
    on conflict (org_id, role, permission_key) do nothing;
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- Regras de integridade dos vínculos
--  * só proprietário concede/remove o perfil proprietário
--  * a empresa nunca fica sem proprietário ativo
--  * ninguém altera o próprio perfil
-- ---------------------------------------------------------------------
create or replace function public.tg_memberships_guard()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_actor_role public.app_role;
  v_owners     integer;
begin
  -- Operações do sistema (service role / migrations) não têm auth.uid()
  if auth.uid() is null or current_setting('app.bootstrap', true) = 'on' then
    return coalesce(new, old);
  end if;
  -- Exclusão em cascata da própria empresa
  if tg_op = 'DELETE' and not exists (select 1 from public.organizations where id = old.org_id) then
    return old;
  end if;

  v_actor_role := public.current_role_in(coalesce(new.org_id, old.org_id));

  if tg_op = 'UPDATE' and new.user_id = auth.uid()
     and (new.role is distinct from old.role or new.active is distinct from old.active) then
    raise exception 'Você não pode alterar o seu próprio perfil de acesso.' using errcode = '42501';
  end if;

  if (tg_op in ('INSERT','UPDATE') and new.role = 'proprietario'
        and (tg_op = 'INSERT' or old.role is distinct from 'proprietario'))
     or (tg_op in ('UPDATE','DELETE') and old.role = 'proprietario') then
    if v_actor_role is distinct from 'proprietario' then
      raise exception 'Apenas proprietários podem conceder ou alterar o perfil Proprietário.' using errcode = '42501';
    end if;
  end if;

  if tg_op in ('UPDATE','DELETE') and old.role = 'proprietario' and old.active then
    select count(*) into v_owners from public.memberships
     where org_id = old.org_id and role = 'proprietario' and active and id <> old.id;
    if v_owners = 0 and (tg_op = 'DELETE' or new.role <> 'proprietario' or not new.active) then
      raise exception 'A empresa precisa de pelo menos um proprietário ativo.' using errcode = '23514';
    end if;
  end if;

  return coalesce(new, old);
end $$;

create trigger memberships_guard before insert or update or delete on public.memberships
  for each row execute function public.tg_memberships_guard();

-- O perfil proprietário sempre tem acesso total; sua matriz não é editável.
create or replace function public.tg_role_permissions_guard()
returns trigger language plpgsql as $$
begin
  if coalesce(new.role, old.role) = 'proprietario' then
    raise exception 'O perfil Proprietário possui acesso total e não pode ser editado.' using errcode = '42501';
  end if;
  return coalesce(new, old);
end $$;

create trigger role_permissions_guard before insert or update or delete on public.role_permissions
  for each row execute function public.tg_role_permissions_guard();

-- ===== 20261129000200_business_core.sql =====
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

-- ===== 20261129000300_audit_and_rls.sql =====
-- =====================================================================
-- 0003: Auditoria e Row Level Security
-- =====================================================================

-- ---------------------------------------------------------------------
-- Auditoria: toda inserção/alteração/exclusão nas tabelas sensíveis
-- ---------------------------------------------------------------------
create table public.audit_logs (
  id          bigint generated always as identity primary key,
  org_id      uuid,
  table_name  text not null,
  record_id   text,
  action      text not null check (action in ('INSERT','UPDATE','DELETE')),
  actor_id    uuid,
  old_data    jsonb,
  new_data    jsonb,
  changed     text[],
  created_at  timestamptz not null default now()
);
create index audit_logs_org_idx on public.audit_logs(org_id, created_at desc);
create index audit_logs_record_idx on public.audit_logs(table_name, record_id);

create or replace function public.tg_audit()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_old jsonb := case when tg_op in ('UPDATE','DELETE') then to_jsonb(old) end;
  v_new jsonb := case when tg_op in ('INSERT','UPDATE') then to_jsonb(new) end;
  v_row jsonb := coalesce(v_new, v_old);
  v_org uuid;
  v_changed text[];
begin
  v_org := coalesce((v_row ->> 'org_id')::uuid,
                    case when tg_table_name = 'organizations' then (v_row ->> 'id')::uuid end);
  if tg_op = 'UPDATE' then
    select array_agg(k) into v_changed
      from jsonb_object_keys(v_new) k
     where k not in ('updated_at') and (v_new -> k) is distinct from (v_old -> k);
    if v_changed is null then
      return new; -- nada mudou de fato
    end if;
  end if;

  insert into public.audit_logs (org_id, table_name, record_id, action, actor_id, old_data, new_data, changed)
  values (v_org, tg_table_name,
          coalesce(v_row ->> 'id', v_row ->> 'membership_id', v_row ->> 'product_id'),
          tg_op, auth.uid(), v_old, v_new, v_changed);
  return coalesce(new, old);
end $$;

do $$
declare t text;
begin
  foreach t in array array[
    'organizations','units','memberships','role_permissions','member_permissions',
    'sales_channels','brands','customers','products','stock_levels','sales','sale_items',
    'financial_accounts','financial_categories','financial_entries','campaigns','tasks','sales_goals','attachments'
  ] loop
    execute format('create trigger %I_audit after insert or update or delete on public.%I for each row execute function public.tg_audit()', t, t);
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- RLS: habilitar em TODAS as tabelas públicas
-- ---------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array[
    'organizations','units','profiles','memberships','permission_catalog','role_permissions','member_permissions',
    'sales_channels','brands','customers','products','stock_levels','sales','sale_items',
    'financial_accounts','financial_categories','financial_entries','campaigns','tasks','sales_goals',
    'notifications','attachments','audit_logs'
  ] loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

-- Catálogo de permissões: leitura para autenticados
create policy catalog_read on public.permission_catalog for select to authenticated using (true);

-- Empresas
create policy org_select on public.organizations for select to authenticated
  using (public.is_member(id));
create policy org_update on public.organizations for update to authenticated
  using (public.has_perm(id, 'configuracoes', 'edit'))
  with check (public.has_perm(id, 'configuracoes', 'edit'));
-- INSERT apenas via função create_organization (security definer). DELETE: não exposto.

-- Unidades
create policy units_select on public.units for select to authenticated
  using (public.is_member(org_id));
create policy units_insert on public.units for insert to authenticated
  with check (public.has_perm(org_id, 'configuracoes', 'create'));
create policy units_update on public.units for update to authenticated
  using (public.has_perm(org_id, 'configuracoes', 'edit'))
  with check (public.has_perm(org_id, 'configuracoes', 'edit'));

-- Perfis
create policy profiles_select on public.profiles for select to authenticated
  using (id = auth.uid() or public.shares_org_with(id));
create policy profiles_update on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

-- Vínculos: membros enxergam a equipe; gestão exige permissão de usuários
create policy memberships_select on public.memberships for select to authenticated
  using (user_id = auth.uid() or public.is_member(org_id));
create policy memberships_insert on public.memberships for insert to authenticated
  with check (public.has_perm(org_id, 'configuracoes.usuarios', 'create'));
create policy memberships_update on public.memberships for update to authenticated
  using (public.has_perm(org_id, 'configuracoes.usuarios', 'edit'))
  with check (public.has_perm(org_id, 'configuracoes.usuarios', 'edit'));
create policy memberships_delete on public.memberships for delete to authenticated
  using (public.has_perm(org_id, 'configuracoes.usuarios', 'delete'));

-- Matriz de permissões
create policy role_perms_select on public.role_permissions for select to authenticated
  using (public.is_member(org_id));
create policy role_perms_write on public.role_permissions for all to authenticated
  using (public.has_perm(org_id, 'configuracoes.usuarios', 'edit'))
  with check (public.has_perm(org_id, 'configuracoes.usuarios', 'edit'));

create policy member_perms_select on public.member_permissions for select to authenticated
  using (exists (select 1 from public.memberships m where m.id = membership_id
                 and (m.user_id = auth.uid() or public.has_perm(m.org_id, 'configuracoes.usuarios', 'view'))));
create policy member_perms_write on public.member_permissions for all to authenticated
  using (exists (select 1 from public.memberships m where m.id = membership_id
                 and public.has_perm(m.org_id, 'configuracoes.usuarios', 'edit') and m.user_id <> auth.uid()))
  with check (exists (select 1 from public.memberships m where m.id = membership_id
                 and public.has_perm(m.org_id, 'configuracoes.usuarios', 'edit') and m.user_id <> auth.uid()));

-- Cadastros de referência: todos os membros leem; configurações edita
do $$
declare t text;
begin
  foreach t in array array['sales_channels','brands'] loop
    execute format('create policy %I_select on public.%I for select to authenticated using (public.is_member(org_id))', t, t);
    execute format('create policy %I_insert on public.%I for insert to authenticated with check (public.has_perm(org_id, ''configuracoes'', ''create''))', t, t);
    execute format('create policy %I_update on public.%I for update to authenticated using (public.has_perm(org_id, ''configuracoes'', ''edit'')) with check (public.has_perm(org_id, ''configuracoes'', ''edit''))', t, t);
    execute format('create policy %I_delete on public.%I for delete to authenticated using (public.has_perm(org_id, ''configuracoes'', ''delete''))', t, t);
  end loop;
end $$;

-- Tabelas de módulo com unidade: permissão do módulo + acesso à unidade
do $$
declare
  r record;
begin
  for r in select * from (values
      ('customers',          'crm'),
      ('sales',              'comercial'),
      ('financial_accounts', 'financeiro'),
      ('financial_entries',  'financeiro'),
      ('campaigns',          'marketing'),
      ('stock_levels',       'estoque')
    ) as t(tbl, perm)
  loop
    execute format('create policy %I_select on public.%I for select to authenticated using (public.has_perm(org_id, %L, ''view'') and public.can_access_unit(org_id, unit_id))', r.tbl, r.tbl, r.perm);
    execute format('create policy %I_insert on public.%I for insert to authenticated with check (public.has_perm(org_id, %L, ''create'') and public.can_access_unit(org_id, unit_id))', r.tbl, r.tbl, r.perm);
    execute format('create policy %I_update on public.%I for update to authenticated using (public.has_perm(org_id, %L, ''edit'') and public.can_access_unit(org_id, unit_id)) with check (public.has_perm(org_id, %L, ''edit'') and public.can_access_unit(org_id, unit_id))', r.tbl, r.tbl, r.perm, r.perm);
    execute format('create policy %I_delete on public.%I for delete to authenticated using (public.has_perm(org_id, %L, ''delete'') and public.can_access_unit(org_id, unit_id))', r.tbl, r.tbl, r.perm);
  end loop;
end $$;

-- Tabelas de módulo sem unidade
do $$
declare
  r record;
begin
  for r in select * from (values
      ('products',             'estoque'),
      ('financial_categories', 'financeiro')
    ) as t(tbl, perm)
  loop
    execute format('create policy %I_select on public.%I for select to authenticated using (public.has_perm(org_id, %L, ''view''))', r.tbl, r.tbl, r.perm);
    execute format('create policy %I_insert on public.%I for insert to authenticated with check (public.has_perm(org_id, %L, ''create''))', r.tbl, r.tbl, r.perm);
    execute format('create policy %I_update on public.%I for update to authenticated using (public.has_perm(org_id, %L, ''edit'')) with check (public.has_perm(org_id, %L, ''edit''))', r.tbl, r.tbl, r.perm, r.perm);
    execute format('create policy %I_delete on public.%I for delete to authenticated using (public.has_perm(org_id, %L, ''delete''))', r.tbl, r.tbl, r.perm);
  end loop;
end $$;

-- Itens de venda seguem a venda
create policy sale_items_select on public.sale_items for select to authenticated
  using (exists (select 1 from public.sales s where s.id = sale_id));
create policy sale_items_insert on public.sale_items for insert to authenticated
  with check (public.has_perm(org_id, 'comercial', 'create')
              and exists (select 1 from public.sales s where s.id = sale_id and s.org_id = sale_items.org_id));
create policy sale_items_update on public.sale_items for update to authenticated
  using (public.has_perm(org_id, 'comercial', 'edit')) with check (public.has_perm(org_id, 'comercial', 'edit'));
create policy sale_items_delete on public.sale_items for delete to authenticated
  using (public.has_perm(org_id, 'comercial', 'delete'));

-- Tarefas: quem tem Agenda vê todas; quem recebeu a tarefa sempre a vê
create policy tasks_select on public.tasks for select to authenticated
  using ((public.has_perm(org_id, 'agenda', 'view') and public.can_access_unit(org_id, unit_id))
         or (assigned_to = auth.uid() and public.is_member(org_id)));
create policy tasks_insert on public.tasks for insert to authenticated
  with check (public.has_perm(org_id, 'agenda', 'create') and public.can_access_unit(org_id, unit_id));
create policy tasks_update on public.tasks for update to authenticated
  using ((public.has_perm(org_id, 'agenda', 'edit') and public.can_access_unit(org_id, unit_id))
         or (assigned_to = auth.uid() and public.is_member(org_id)))
  with check (public.is_member(org_id));
create policy tasks_delete on public.tasks for delete to authenticated
  using (public.has_perm(org_id, 'agenda', 'delete'));

-- Metas: quem vê a Central vê a meta; edição exige permissão de metas
create policy goals_select on public.sales_goals for select to authenticated
  using (public.has_perm(org_id, 'central', 'view') or public.has_perm(org_id, 'configuracoes.metas', 'view'));
create policy goals_insert on public.sales_goals for insert to authenticated
  with check (public.has_perm(org_id, 'configuracoes.metas', 'create'));
create policy goals_update on public.sales_goals for update to authenticated
  using (public.has_perm(org_id, 'configuracoes.metas', 'edit'))
  with check (public.has_perm(org_id, 'configuracoes.metas', 'edit'));
create policy goals_delete on public.sales_goals for delete to authenticated
  using (public.has_perm(org_id, 'configuracoes.metas', 'delete'));

-- Notificações: cada um só vê e marca as suas
create policy notifications_select on public.notifications for select to authenticated
  using (user_id = auth.uid());
create policy notifications_update on public.notifications for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy notifications_delete on public.notifications for delete to authenticated
  using (user_id = auth.uid());

-- Anexos: membro da empresa; exclusão pelo autor ou administração
create policy attachments_select on public.attachments for select to authenticated
  using (public.is_member(org_id));
create policy attachments_insert on public.attachments for insert to authenticated
  with check (public.is_member(org_id) and created_by = auth.uid());
create policy attachments_delete on public.attachments for delete to authenticated
  using (created_by = auth.uid() or public.has_perm(org_id, 'configuracoes', 'delete'));

-- Auditoria: somente leitura e somente com permissão
create policy audit_select on public.audit_logs for select to authenticated
  using (public.has_perm(org_id, 'configuracoes.auditoria', 'view'));

-- ===== 20261129000400_functions.sql =====
-- =====================================================================
-- 0004: Funções de negócio (RPC)
-- =====================================================================

-- ---------------------------------------------------------------------
-- Onboarding: cria a empresa, a primeira unidade e torna o usuário proprietário.
-- Também cria a configuração inicial (canais, marcas, categorias, conta caixa).
-- Isso é configuração, não dado demonstrativo: nenhuma venda/conta é criada.
-- ---------------------------------------------------------------------
create or replace function public.create_organization(
  p_name text,
  p_unit_name text default 'Loja principal',
  p_unit_address text default null,
  p_seed_brands boolean default true
)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_uid  uuid := auth.uid();
  v_org  uuid;
  v_unit uuid;
  v_name text;
  i      integer := 0;
begin
  if v_uid is null then
    raise exception 'Usuário não autenticado.' using errcode = '42501';
  end if;
  if coalesce(trim(p_name), '') = '' then
    raise exception 'Informe o nome da empresa.' using errcode = '22023';
  end if;

  perform set_config('app.bootstrap', 'on', true);

  insert into organizations (name) values (trim(p_name)) returning id into v_org;
  insert into units (org_id, name, address) values (v_org, coalesce(nullif(trim(p_unit_name), ''), 'Loja principal'), p_unit_address)
    returning id into v_unit;
  insert into memberships (org_id, user_id, role, job_title) values (v_org, v_uid, 'proprietario', 'Proprietário(a)');

  perform seed_default_permissions(v_org);

  foreach v_name in array array['Loja física','WhatsApp','Grupo VIP','Instagram','E-commerce'] loop
    i := i + 1;
    insert into sales_channels (org_id, name, sort_order) values (v_org, v_name, i);
  end loop;

  if p_seed_brands then
    foreach v_name in array array['Mini&Co','Milon','Pulla Bulla','Kyly','Ogochi','Gabriela Aquarela','Mania Jeans',
                                  'PinkX','Puket','Lupo','Fofinho','Rovitex','Chick Baby','Lecimar'] loop
      insert into brands (org_id, name) values (v_org, v_name);
    end loop;
  end if;

  insert into financial_categories (org_id, name, kind, dre_group) values
    (v_org, 'Vendas',                       'receber', 'receita'),
    (v_org, 'Outras receitas',              'receber', 'receita'),
    (v_org, 'Compra de mercadorias',        'pagar',   'custo_mercadoria'),
    (v_org, 'Aluguel e condomínio',         'pagar',   'despesa_operacional'),
    (v_org, 'Folha e encargos',             'pagar',   'despesa_operacional'),
    (v_org, 'Pró-labore',                   'pagar',   'despesa_operacional'),
    (v_org, 'Energia, água e internet',     'pagar',   'despesa_operacional'),
    (v_org, 'Marketing e tráfego pago',     'pagar',   'despesa_operacional'),
    (v_org, 'Influenciadoras e produção',   'pagar',   'despesa_operacional'),
    (v_org, 'Sistemas e assinaturas',       'pagar',   'despesa_operacional'),
    (v_org, 'Impostos sobre vendas',        'pagar',   'despesa_operacional'),
    (v_org, 'Contabilidade',                'pagar',   'despesa_operacional'),
    (v_org, 'Embalagens e materiais',       'pagar',   'despesa_operacional'),
    (v_org, 'Taxas bancárias e de cartão',  'pagar',   'despesa_financeira'),
    (v_org, 'Juros e multas',               'pagar',   'despesa_financeira'),
    (v_org, 'Empréstimos (amortização)',    'pagar',   'outros'),
    (v_org, 'Investimentos e reformas',     'pagar',   'investimento'),
    (v_org, 'Retirada de sócios',           'pagar',   'retirada_socios');

  insert into financial_accounts (org_id, unit_id, name, type) values (v_org, v_unit, 'Caixa da loja', 'caixa');

  perform set_config('app.bootstrap', 'off', true);
  return v_org;
end $$;

-- ---------------------------------------------------------------------
-- Vincula um usuário existente à empresa (usado após o convite por e-mail)
-- ---------------------------------------------------------------------
create or replace function public.add_member(
  p_org uuid, p_user uuid, p_role public.app_role, p_unit uuid default null, p_job_title text default null
)
returns uuid language plpgsql security invoker set search_path = public as $$
declare v_id uuid;
begin
  insert into memberships (org_id, user_id, role, unit_id, job_title)
  values (p_org, p_user, p_role, p_unit, p_job_title)
  on conflict (org_id, user_id) do update
    set role = excluded.role, unit_id = excluded.unit_id, job_title = excluded.job_title, active = true
  returning id into v_id;
  return v_id;
end $$;

-- ---------------------------------------------------------------------
-- Registro de venda (atômico): venda + itens + recebíveis no financeiro
-- ---------------------------------------------------------------------
create or replace function public.register_sale(p jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_org        uuid := (p ->> 'org_id')::uuid;
  v_unit       uuid := (p ->> 'unit_id')::uuid;
  v_org_row    organizations;
  v_sale       uuid;
  v_customer   uuid := nullif(p ->> 'customer_id', '')::uuid;
  v_method     payment_method := (p ->> 'payment_method')::payment_method;
  v_inst       integer := greatest(1, least(24, coalesce((p ->> 'installments')::int, 1)));
  v_discount   numeric(12,2) := coalesce((p ->> 'discount')::numeric, 0);
  v_sold_at    timestamptz := coalesce((p ->> 'sold_at')::timestamptz, now());
  v_subtotal   numeric(12,2) := 0;
  v_total      numeric(12,2);
  v_local_date date;
  v_cat        uuid;
  v_item       jsonb;
  v_fee_pct    numeric := 0;
  v_days       integer := 0;
  v_parcel     numeric(14,2);
  v_parcel_fee numeric(14,2);
  v_acc_amt    numeric(14,2) := 0;
  v_acc_fee    numeric(14,2) := 0;
  v_gross      numeric(14,2);
  n            integer;
begin
  if not has_perm(v_org, 'comercial', 'create') or not can_access_unit(v_org, v_unit) then
    raise exception 'Sem permissão para registrar vendas nesta unidade.' using errcode = '42501';
  end if;
  if not exists (select 1 from units where id = v_unit and org_id = v_org and active) then
    raise exception 'Unidade inválida.' using errcode = '22023';
  end if;
  if jsonb_typeof(p -> 'items') <> 'array' or jsonb_array_length(p -> 'items') = 0 then
    raise exception 'Informe ao menos um item.' using errcode = '22023';
  end if;
  if v_method in ('dinheiro','pix','cartao_debito','transferencia') then
    v_inst := 1;
  end if;

  select * into v_org_row from organizations where id = v_org;
  v_local_date := (v_sold_at at time zone v_org_row.timezone)::date;

  -- Cliente novo informado só pelo nome (requer permissão de CRM)
  if v_customer is null and coalesce(trim(p ->> 'customer_name'), '') <> '' then
    if has_perm(v_org, 'crm', 'create') then
      insert into customers (org_id, unit_id, name, phone, source_channel_id)
      values (v_org, v_unit, trim(p ->> 'customer_name'), nullif(trim(p ->> 'customer_phone'), ''),
              nullif(p ->> 'channel_id', '')::uuid)
      returning id into v_customer;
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

  if v_discount < 0 or v_discount > v_subtotal then
    raise exception 'Desconto inválido.' using errcode = '22023';
  end if;
  v_total := v_subtotal - v_discount;

  insert into sales (org_id, unit_id, sold_at, channel_id, customer_id, seller_id, payment_method, installments,
                     subtotal, discount, notes)
  values (v_org, v_unit, v_sold_at, nullif(p ->> 'channel_id', '')::uuid, v_customer,
          coalesce(nullif(p ->> 'seller_id', '')::uuid, auth.uid()), v_method, v_inst,
          v_subtotal, v_discount, nullif(trim(p ->> 'notes'), ''))
  returning id into v_sale;

  for v_item in select * from jsonb_array_elements(p -> 'items') loop
    insert into sale_items (sale_id, org_id, product_id, brand_id, description, size, quantity, unit_price, unit_cost)
    values (v_sale, v_org, nullif(v_item ->> 'product_id', '')::uuid, nullif(v_item ->> 'brand_id', '')::uuid,
            coalesce(nullif(trim(v_item ->> 'description'), ''), 'Item'), nullif(trim(v_item ->> 'size'), ''),
            (v_item ->> 'quantity')::int, (v_item ->> 'unit_price')::numeric,
            nullif(v_item ->> 'unit_cost', '')::numeric);
  end loop;

  if v_total = 0 then
    return v_sale;
  end if;

  -- Recebíveis gerados automaticamente
  select id into v_cat from financial_categories where org_id = v_org and kind = 'receber' and name = 'Vendas';

  if v_method in ('dinheiro','pix','transferencia') then
    insert into financial_entries (org_id, unit_id, kind, description, category_id, amount, due_date, competence_date,
                                   status, paid_at, paid_amount, payment_method, sale_id)
    values (v_org, v_unit, 'receber', 'Venda ' || left(v_sale::text, 8), v_cat, v_total, v_local_date, v_local_date,
            'pago', v_local_date, v_total, v_method, v_sale);
    return v_sale;
  end if;

  if v_method = 'cartao_debito' then
    v_fee_pct := v_org_row.card_fee_debit_pct; v_days := v_org_row.card_debit_days;
  elsif v_method = 'cartao_credito' then
    v_fee_pct := v_org_row.card_fee_credit_pct; v_days := v_org_row.card_credit_days;
  else
    v_fee_pct := 0; v_days := 30;
  end if;

  for n in 1..v_inst loop
    if n < v_inst then
      v_gross := round(v_total / v_inst, 2);
    else
      v_gross := v_total - round(v_total / v_inst, 2) * (v_inst - 1);
    end if;
    v_parcel_fee := round(v_gross * v_fee_pct / 100, 2);
    v_parcel := v_gross - v_parcel_fee;
    insert into financial_entries (org_id, unit_id, kind, description, category_id, amount, fee_amount, due_date,
                                   competence_date, status, payment_method, installment_number, installment_total, sale_id)
    values (v_org, v_unit, 'receber',
            'Venda ' || left(v_sale::text, 8) || case when v_inst > 1 then ' (' || n || '/' || v_inst || ')' else '' end,
            v_cat, v_parcel, v_parcel_fee,
            case when v_method in ('cartao_debito','cartao_credito') then v_local_date + v_days * n
                 else v_local_date + 30 * n end,
            v_local_date, 'pendente', v_method, n, v_inst, v_sale);
  end loop;

  return v_sale;
end $$;

-- Cancelamento de venda: mantém histórico, cancela recebíveis pendentes
create or replace function public.cancel_sale(p_sale uuid, p_reason text default null)
returns void language plpgsql security definer set search_path = public as $$
declare v_s sales;
begin
  select * into v_s from sales where id = p_sale;
  if not found or not has_perm(v_s.org_id, 'comercial', 'edit') or not can_access_unit(v_s.org_id, v_s.unit_id) then
    raise exception 'Sem permissão para cancelar esta venda.' using errcode = '42501';
  end if;
  update sales set status = 'cancelada',
         notes = concat_ws(E'\n', notes, 'Cancelada: ' || coalesce(p_reason, 'sem motivo informado'))
   where id = p_sale;
  update financial_entries set status = 'cancelado', paid_at = null
   where sale_id = p_sale and status = 'pendente';
end $$;

-- Baixa de lançamento financeiro
create or replace function public.settle_entry(p_entry uuid, p_paid_at date default null, p_amount numeric default null)
returns void language plpgsql security invoker set search_path = public as $$
begin
  update financial_entries
     set status = 'pago',
         paid_at = coalesce(p_paid_at, (now() at time zone (select o.timezone from organizations o where o.id = financial_entries.org_id))::date),
         paid_amount = coalesce(p_amount, amount)
   where id = p_entry and status = 'pendente';
  if not found then
    raise exception 'Lançamento não encontrado, já baixado ou sem permissão.' using errcode = 'P0002';
  end if;
end $$;

-- LGPD: anonimização de cliente (preserva histórico de vendas sem dados pessoais)
create or replace function public.anonymize_customer(p_customer uuid)
returns void language plpgsql security invoker set search_path = public as $$
begin
  update customers
     set name = 'Cliente anonimizado', phone = null, email = null, instagram = null, city = null,
         notes = null, marketing_consent = false, anonymized_at = now()
   where id = p_customer;
  if not found then
    raise exception 'Cliente não encontrado ou sem permissão.' using errcode = 'P0002';
  end if;
end $$;

-- ---------------------------------------------------------------------
-- Central de Comando: todos os indicadores em uma chamada.
-- SECURITY INVOKER: o RLS de cada tabela se aplica; blocos sem permissão
-- retornam null (a interface mostra "sem acesso", nunca zero falso).
-- ---------------------------------------------------------------------
create or replace function public.get_command_center(
  p_org uuid, p_unit uuid default null, p_today date default null, p_from date default null, p_to date default null
)
returns jsonb language plpgsql stable security invoker set search_path = public as $$
declare
  v_tz        text;
  v_today     date;
  v_from      date;
  v_to        date;
  v_week      date;
  v_month     date;
  v_year      date;
  v_active_days integer;
  can_sales   boolean := has_perm(p_org, 'comercial', 'view');
  can_fin     boolean := has_perm(p_org, 'central.financeiro', 'view') and has_perm(p_org, 'financeiro', 'view');
  can_crm     boolean := has_perm(p_org, 'crm', 'view');
  can_mkt     boolean := has_perm(p_org, 'marketing', 'view');
  can_stock   boolean := has_perm(p_org, 'estoque', 'view');
  can_goal    boolean := has_perm(p_org, 'central', 'view');
  v_sales     jsonb;
  v_fin       jsonb;
  v_result    jsonb;
begin
  if not is_member(p_org) then
    raise exception 'Acesso negado.' using errcode = '42501';
  end if;

  select timezone, active_customer_days into v_tz, v_active_days from organizations where id = p_org;
  v_today := coalesce(p_today, (now() at time zone v_tz)::date);
  v_week  := date_trunc('week', v_today)::date;    -- semana começa na segunda-feira
  v_month := date_trunc('month', v_today)::date;
  v_year  := date_trunc('year', v_today)::date;
  v_from  := coalesce(p_from, v_month);
  v_to    := coalesce(p_to, v_today);

  -- -------------------------------------------------------------- vendas
  if can_sales then
    with s as (
      select sa.*, (sa.sold_at at time zone v_tz)::date as d
        from sales sa
       where sa.org_id = p_org and sa.status = 'concluida'
         and (p_unit is null or sa.unit_id = p_unit)
         and (sa.sold_at at time zone v_tz)::date between least(v_year, v_from, v_today - 400) and greatest(v_today, v_to)
    ),
    items as (
      select si.*, s.d, s.total as sale_total, s.subtotal as sale_subtotal
        from sale_items si join s on s.id = si.sale_id
    )
    select jsonb_build_object(
      'today',        coalesce((select sum(total) from s where d = v_today), 0),
      'week',         coalesce((select sum(total) from s where d between v_week and v_today), 0),
      'month',        coalesce((select sum(total) from s where d between v_month and v_today), 0),
      'year',         coalesce((select sum(total) from s where d between v_year and v_today), 0),
      'period',       coalesce((select sum(total) from s where d between v_from and v_to), 0),
      'month_count',  (select count(*) from s where d between v_month and v_today),
      'period_count', (select count(*) from s where d between v_from and v_to),
      'daily_month',  coalesce((
          select jsonb_agg(jsonb_build_object('date', g::date, 'total', coalesce(x.t, 0)) order by g)
            from generate_series(v_month, (v_month + interval '1 month - 1 day')::date, interval '1 day') g
            left join (select d, sum(total) t from s group by d) x on x.d = g::date
          ), '[]'::jsonb),
      'monthly_12',   coalesce((
          select jsonb_agg(jsonb_build_object('month', g::date, 'total', coalesce(x.t, 0)) order by g)
            from generate_series((v_month - interval '11 months')::date, v_month, interval '1 month') g
            left join (select date_trunc('month', d)::date m, sum(total) t from s group by 1) x on x.m = g::date
          ), '[]'::jsonb),
      'by_channel',   coalesce((
          select jsonb_agg(jsonb_build_object('name', coalesce(c.name, 'Sem canal'), 'total', t, 'count', n) order by t desc)
            from (select channel_id, sum(total) t, count(*) n from s where d between v_from and v_to group by channel_id) x
            left join sales_channels c on c.id = x.channel_id
          ), '[]'::jsonb),
      'by_brand',     coalesce((
          select jsonb_agg(jsonb_build_object('name', coalesce(b.name, 'Sem marca'), 'total', t, 'qty', q) order by t desc)
            from (
              select brand_id,
                     -- desconto da venda rateado proporcionalmente entre os itens
                     round(sum(case when sale_subtotal > 0 then total * sale_total / sale_subtotal else 0 end), 2) t,
                     sum(quantity) q
                from items where d between v_from and v_to group by brand_id
            ) x left join brands b on b.id = x.brand_id
          ), '[]'::jsonb),
      'by_seller',    coalesce((
          select jsonb_agg(jsonb_build_object('user_id', seller_id, 'name', coalesce(pr.full_name, pr.email, 'Sem vendedor'),
                                              'total', t, 'count', n, 'ticket', round(t / nullif(n, 0), 2)) order by t desc)
            from (select seller_id, sum(total) t, count(*) n from s where d between v_from and v_to group by seller_id) x
            left join profiles pr on pr.id = x.seller_id
          ), '[]'::jsonb),
      'cogs_month',   coalesce((select sum(quantity * unit_cost) from items where d between v_month and v_today and unit_cost is not null), 0),
      'cogs_coverage', (select round(100.0 * coalesce(sum(total) filter (where unit_cost is not null), 0) / nullif(sum(total), 0), 1)
                          from items where d between v_month and v_today),
      'has_any',      exists (select 1 from sales where org_id = p_org)
    ) into v_sales;
  end if;

  -- ----------------------------------------------------------- financeiro
  if can_fin then
    with e as (
      select fe.*, fc.dre_group
        from financial_entries fe
        left join financial_categories fc on fc.id = fe.category_id
       where fe.org_id = p_org and fe.status <> 'cancelado'
         and (p_unit is null or fe.unit_id = p_unit or fe.unit_id is null)
    )
    select jsonb_build_object(
      'balance',
         coalesce((select sum(opening_balance) from financial_accounts
                    where org_id = p_org and active and (p_unit is null or unit_id = p_unit or unit_id is null)), 0)
       + coalesce((select sum(coalesce(paid_amount, amount)) from e where kind = 'receber' and status = 'pago'), 0)
       - coalesce((select sum(coalesce(paid_amount, amount)) from e where kind = 'pagar' and status = 'pago'), 0),
      'payable_pending',    coalesce((select sum(amount) from e where kind = 'pagar' and status = 'pendente'), 0),
      'payable_count',      (select count(*) from e where kind = 'pagar' and status = 'pendente'),
      'payable_next7',      coalesce((select sum(amount) from e where kind = 'pagar' and status = 'pendente'
                                         and due_date between v_today and v_today + 7), 0),
      'receivable_pending', coalesce((select sum(amount) from e where kind = 'receber' and status = 'pendente'
                                         and coalesce(payment_method::text, '') not in ('cartao_debito','cartao_credito')), 0),
      'card_receivables',   coalesce((select sum(amount) from e where kind = 'receber' and status = 'pendente'
                                         and payment_method in ('cartao_debito','cartao_credito')), 0),
      'card_overdue_count', (select count(*) from e where kind = 'receber' and status = 'pendente'
                                         and payment_method in ('cartao_debito','cartao_credito') and due_date < v_today),
      'overdue_total',      coalesce((select sum(amount) from e where kind = 'pagar' and status = 'pendente' and due_date < v_today), 0),
      'overdue_count',      (select count(*) from e where kind = 'pagar' and status = 'pendente' and due_date < v_today),
      'expenses_month',     coalesce((select sum(amount) from e where kind = 'pagar'
                                         and competence_date between v_month and (v_month + interval '1 month - 1 day')::date
                                         and dre_group in ('despesa_operacional','despesa_financeira')), 0),
      'card_fees_month',    coalesce((select sum(fee_amount) from e where kind = 'receber'
                                         and competence_date between v_month and v_today), 0),
      'cash_flow_6m',       coalesce((
          select jsonb_agg(jsonb_build_object('month', g::date, 'in', coalesce(x.i, 0), 'out', coalesce(x.o, 0)) order by g)
            from generate_series((v_month - interval '5 months')::date, v_month, interval '1 month') g
            left join (
              select date_trunc('month', paid_at)::date m,
                     sum(coalesce(paid_amount, amount)) filter (where kind = 'receber') i,
                     sum(coalesce(paid_amount, amount)) filter (where kind = 'pagar') o
                from e where status = 'pago' group by 1
            ) x on x.m = g::date
          ), '[]'::jsonb),
      'upcoming',           coalesce((
          select jsonb_agg(row_to_json(u)::jsonb order by u.due_date)
            from (select id, kind, description, counterparty, amount, due_date
                    from e where status = 'pendente' and due_date <= v_today + 7
                   order by due_date limit 8) u
          ), '[]'::jsonb),
      'has_any',            exists (select 1 from financial_entries where org_id = p_org)
    ) into v_fin;
  end if;

  v_result := jsonb_build_object(
    'reference', jsonb_build_object('today', v_today, 'week_start', v_week, 'month_start', v_month,
                                    'year_start', v_year, 'from', v_from, 'to', v_to, 'timezone', v_tz),
    'access', jsonb_build_object('sales', can_sales, 'finance', can_fin, 'crm', can_crm,
                                 'marketing', can_mkt, 'stock', can_stock),
    'sales', v_sales,
    'finance', v_fin,
    'goal', case when can_goal then (
        select jsonb_build_object('amount', amount, 'scope', case when unit_id is null then 'empresa' else 'unidade' end)
          from sales_goals
         where org_id = p_org and month = v_month and (unit_id is not distinct from p_unit)
         limit 1) end,
    'working_weekdays', (select to_jsonb(working_weekdays) from organizations where id = p_org),
    'stock', case when can_stock then (
        select jsonb_build_object(
          'cost',  coalesce(sum(sl.quantity * p.cost_price), 0),
          'sale',  coalesce(sum(sl.quantity * p.sale_price), 0),
          'units', coalesce(sum(sl.quantity), 0),
          'skus',  count(distinct p.id),
          'missing_cost', count(*) filter (where p.cost_price is null and sl.quantity > 0),
          'low',   count(*) filter (where sl.quantity <= sl.min_qty and sl.min_qty > 0))
          from stock_levels sl join products p on p.id = sl.product_id
         where sl.org_id = p_org and sl.quantity > 0 and (p_unit is null or sl.unit_id = p_unit)) end,
    'customers', case when can_crm then jsonb_build_object(
        'active', (select count(distinct s.customer_id) from sales s
                    where s.org_id = p_org and s.status = 'concluida' and s.customer_id is not null
                      and (s.sold_at at time zone v_tz)::date > v_today - v_active_days
                      and (p_unit is null or s.unit_id = p_unit)),
        'total',  (select count(*) from customers where org_id = p_org and anonymized_at is null),
        'active_days', v_active_days) end,
    'campaigns', case when can_mkt then coalesce((
        select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'starts_on', starts_on, 'ends_on', ends_on) order by starts_on)
          from campaigns
         where org_id = p_org and status = 'ativa' and starts_on <= v_today and (ends_on is null or ends_on >= v_today)
           and (p_unit is null or unit_id = p_unit or unit_id is null)), '[]'::jsonb) end,
    'tasks', coalesce((
        select jsonb_agg(row_to_json(t)::jsonb)
          from (select id, title, priority, status, due_date, assigned_to
                  from tasks
                 where org_id = p_org and status in ('a_fazer','em_andamento')
                   and (p_unit is null or unit_id = p_unit or unit_id is null)
                 order by case priority when 'urgente' then 0 when 'alta' then 1 when 'media' then 2 else 3 end,
                          due_date nulls last
                 limit 8) t), '[]'::jsonb)
  );
  return v_result;
end $$;

-- ---------------------------------------------------------------------
-- Busca global (respeita RLS: cada um só encontra o que pode ver)
-- ---------------------------------------------------------------------
create or replace function public.global_search(p_org uuid, p_query text, p_limit integer default 6)
returns table (kind text, id uuid, title text, subtitle text, href text)
language sql stable security invoker set search_path = public as $$
  with q as (select '%' || replace(replace(trim(p_query), '%', ''), '_', '') || '%' as pat)
  (select 'cliente', c.id, c.name, coalesce(c.phone, c.email, ''), '/clientes?id=' || c.id
     from customers c, q where c.org_id = p_org and c.anonymized_at is null
      and (c.name ilike q.pat or c.phone ilike q.pat or c.email ilike q.pat) limit p_limit)
  union all
  (select 'tarefa', t.id, t.title, t.status::text, '/agenda?id=' || t.id
     from tasks t, q where t.org_id = p_org and t.title ilike q.pat limit p_limit)
  union all
  (select 'financeiro', f.id, f.description, f.kind::text || ' · ' || to_char(f.due_date, 'DD/MM/YYYY'), '/financeiro?id=' || f.id
     from financial_entries f, q where f.org_id = p_org and (f.description ilike q.pat or f.counterparty ilike q.pat) limit p_limit)
  union all
  (select 'campanha', m.id, m.name, m.status::text, '/marketing?id=' || m.id
     from campaigns m, q where m.org_id = p_org and m.name ilike q.pat limit p_limit)
  union all
  (select 'marca', b.id, b.name, 'Marca', '/configuracoes/canais-e-marcas'
     from brands b, q where b.org_id = p_org and b.name ilike q.pat limit p_limit);
$$;

-- Notificações: marcar todas como lidas
create or replace function public.mark_all_notifications_read(p_org uuid)
returns void language sql security invoker set search_path = public as $$
  update notifications set read_at = now() where org_id = p_org and user_id = auth.uid() and read_at is null;
$$;

-- Permissões de execução: só usuários autenticados
revoke execute on all functions in schema public from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke execute on all functions in schema public from anon';
  end if;
end $$;
grant execute on function
  public.create_organization(text, text, text, boolean),
  public.add_member(uuid, uuid, public.app_role, uuid, text),
  public.register_sale(jsonb),
  public.cancel_sale(uuid, text),
  public.settle_entry(uuid, date, numeric),
  public.anonymize_customer(uuid),
  public.get_command_center(uuid, uuid, date, date, date),
  public.global_search(uuid, text, integer),
  public.mark_all_notifications_read(uuid),
  public.my_permissions(uuid),
  public.has_perm(uuid, text, public.perm_action),
  public.is_member(uuid),
  public.can_access_unit(uuid, uuid),
  public.shares_org_with(uuid),
  public.current_role_in(uuid)
to authenticated;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    execute 'grant execute on all functions in schema public to service_role';
  end if;
end $$;

-- ===== 20261129000500_storage.sql =====
-- =====================================================================
-- 0005: Supabase Storage — bucket privado de anexos
-- Caminho obrigatório: {org_id}/{entidade}/{arquivo}
-- =====================================================================
insert into storage.buckets (id, name, public, file_size_limit)
values ('attachments', 'attachments', false, 20971520)
on conflict (id) do nothing;

create policy "attachments_read_org" on storage.objects for select to authenticated
  using (bucket_id = 'attachments' and public.is_member(((storage.foldername(name))[1])::uuid));

create policy "attachments_insert_org" on storage.objects for insert to authenticated
  with check (bucket_id = 'attachments' and public.is_member(((storage.foldername(name))[1])::uuid));

create policy "attachments_delete_owner" on storage.objects for delete to authenticated
  using (bucket_id = 'attachments' and owner = auth.uid());

-- ===== 20261129000600_finance_enums.sql =====
-- =====================================================================
-- 0006: Novos valores de enum do Financeiro
-- (arquivo separado: valores novos de enum só podem ser usados após commit)
-- =====================================================================
alter type public.entry_status add value if not exists 'parcial';
alter type public.entry_status add value if not exists 'renegociado';

alter type public.dre_group add value if not exists 'deducao';
alter type public.dre_group add value if not exists 'despesa_variavel';
alter type public.dre_group add value if not exists 'despesa_fixa';
alter type public.dre_group add value if not exists 'receita_financeira';
alter type public.dre_group add value if not exists 'amortizacao';
alter type public.dre_group add value if not exists 'captacao';
