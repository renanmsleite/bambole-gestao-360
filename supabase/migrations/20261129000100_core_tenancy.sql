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
