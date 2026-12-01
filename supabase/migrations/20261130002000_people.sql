-- =====================================================================
-- Bambolê - Gestão 360° — 0020: Gestão de Pessoas e Produtividade da Equipe
-- =====================================================================
-- Colaboradores e cargos, dados pessoais e remuneração separados e
-- restritos, escalas, controle administrativo de jornada (NÃO é registro
-- oficial de ponto), folgas e férias, metas individuais, comissões com
-- fechamento mensal, desempenho comercial por vendedor, Universidade
-- Bambolê, avaliações, documentos confidenciais (bucket próprio),
-- comunicados internos e checklists operacionais.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Permissões
-- ---------------------------------------------------------------------
insert into public.permission_catalog (key, module, label, description, sort_order) values
  ('equipe.gestao',          'equipe', 'Gestão da equipe',            'Cargos, escalas, ajustes de jornada, aprovação de folgas e férias, metas individuais, comunicados e checklists', 101),
  ('equipe.dados_pessoais',  'equipe', 'Dados pessoais e documentos', 'CPF, contato pessoal, endereço, contato de emergência e documentos confidenciais (LGPD)', 102),
  ('equipe.remuneracao',     'equipe', 'Remuneração e comissões',     'Salários e comissões de todos; editar fecha comissões', 103),
  ('equipe.avaliacoes',      'equipe', 'Avaliações de desempenho',    'Ver e registrar avaliações de qualquer colaborador', 104),
  ('equipe.universidade',    'equipe', 'Conteúdo da Universidade',    'Criar e editar trilhas, aulas e avaliações de treinamento', 105)
on conflict (key) do nothing;

create or replace function public.seed_people_permissions(p_org uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  insert into role_permissions (org_id, role, permission_key, can_view, can_create, can_edit, can_delete, can_export) values
    (p_org, 'administrador', 'equipe.gestao',         true, true, true, true, true),
    (p_org, 'administrador', 'equipe.dados_pessoais', true, true, true, true, true),
    (p_org, 'administrador', 'equipe.remuneracao',    true, true, true, true, true),
    (p_org, 'administrador', 'equipe.avaliacoes',     true, true, true, true, true),
    (p_org, 'administrador', 'equipe.universidade',   true, true, true, true, true),
    (p_org, 'financeiro',    'equipe.remuneracao',    true, true, true, false, true),
    (p_org, 'marketing',     'equipe.universidade',   true, true, true, false, false),
    (p_org, 'financeiro',    'equipe', true, false, false, false, false),
    (p_org, 'marketing',     'equipe', true, false, false, false, false),
    (p_org, 'vendedor',      'equipe', true, false, false, false, false),
    (p_org, 'colaborador',   'equipe', true, false, false, false, false)
  on conflict (org_id, role, permission_key) do nothing;
end $$;
do $$ declare o uuid; begin for o in select id from public.organizations loop perform public.seed_people_permissions(o); end loop; end $$;
create or replace function public.tg_org_people_seed() returns trigger language plpgsql security definer set search_path = public as $$
begin perform seed_people_permissions(new.id); return new; end $$;
create trigger organizations_people_seed after insert on public.organizations for each row execute function public.tg_org_people_seed();

-- Permissão de outra pessoa (para escolher quem notificar). Mesma regra de has_perm.
create or replace function public.perm_of(p_org uuid, p_user uuid, p_key text, p_action public.perm_action default 'view')
returns boolean language plpgsql stable security definer set search_path = public as $$
declare v_m memberships; v_o boolean; v_d boolean;
begin
  select * into v_m from memberships where org_id = p_org and user_id = p_user and active;
  if not found then return false; end if;
  if v_m.role = 'proprietario' then return true; end if;
  select case p_action when 'view' then can_view when 'create' then can_create when 'edit' then can_edit when 'delete' then can_delete else can_export end
    into v_o from member_permissions where membership_id = v_m.id and permission_key = p_key;
  if v_o is not null then return v_o; end if;
  select case p_action when 'view' then can_view when 'create' then can_create when 'edit' then can_edit when 'delete' then can_delete else can_export end
    into v_d from role_permissions where org_id = p_org and role = v_m.role and permission_key = p_key;
  return coalesce(v_d, false);
end $$;

create or replace function public.notify_perm(p_org uuid, p_key text, p_action public.perm_action, p_title text, p_body text, p_link text, p_except uuid default null)
returns void language sql security definer set search_path = public as $$
  insert into notifications (org_id, user_id, title, body, link)
  select p_org, m.user_id, p_title, p_body, p_link from memberships m
   where m.org_id = p_org and m.active and m.user_id is distinct from p_except and perm_of(p_org, m.user_id, p_key, p_action);
$$;

-- Auditoria sem valores: para tabelas com dados pessoais ou salários,
-- registra quem mudou o quê (nomes dos campos), nunca o conteúdo.
create or replace function public.tg_audit_private()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_old jsonb := case when tg_op in ('UPDATE','DELETE') then to_jsonb(old) end;
  v_new jsonb := case when tg_op in ('INSERT','UPDATE') then to_jsonb(new) end;
  v_row jsonb := coalesce(v_new, v_old);
  v_changed text[];
begin
  if tg_op = 'UPDATE' then
    select array_agg(k) into v_changed from jsonb_object_keys(v_new) k
     where k not in ('updated_at') and (v_new -> k) is distinct from (v_old -> k);
    if v_changed is null then return new; end if;
  end if;
  insert into audit_logs (org_id, table_name, record_id, action, actor_id, old_data, new_data, changed)
  values ((v_row ->> 'org_id')::uuid, tg_table_name, coalesce(v_row ->> 'id', v_row ->> 'employee_id'), tg_op, auth.uid(),
          case when v_old is not null then jsonb_build_object('employee_id', v_old -> 'employee_id', 'redigido', true) end,
          case when v_new is not null then jsonb_build_object('employee_id', v_new -> 'employee_id', 'redigido', true) end,
          v_changed);
  return coalesce(new, old);
end $$;

-- ---------------------------------------------------------------------
-- Cargos e colaboradores
-- ---------------------------------------------------------------------
create table public.job_roles (
  id                uuid primary key default gen_random_uuid(),
  org_id            uuid not null references public.organizations(id) on delete cascade,
  name              text not null check (char_length(name) between 2 and 80),
  department        text check (department is null or department in ('diretoria','financeiro','comercial','compras','estoque','marketing','crm','ecommerce','equipe','administrativo','geral')),
  description       text,
  responsibilities  text[] not null default '{}',
  suggested_role    public.app_role,
  active            boolean not null default true,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  unique (org_id, name)
);

create table public.employees (
  id             uuid primary key default gen_random_uuid(),
  org_id         uuid not null references public.organizations(id) on delete cascade,
  unit_id        uuid references public.units(id) on delete set null,
  user_id        uuid references auth.users(id) on delete set null,
  seller_id      uuid references public.sellers(id) on delete set null,
  full_name      text not null check (char_length(full_name) between 2 and 120),
  display_name   text,
  job_role_id    uuid references public.job_roles(id) on delete set null,
  manager_id     uuid references public.employees(id) on delete set null,
  contract_type  text not null default 'clt' check (contract_type in ('clt','pj','estagio','temporario','autonomo','socio','outro')),
  status         text not null default 'ativo' check (status in ('ativo','afastado','desligado')),
  hire_date      date,
  end_date       date,
  work_email     text check (work_email is null or work_email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  work_phone     text,
  responsibilities text,
  weekly_hours   numeric(4,1) check (weekly_hours is null or weekly_hours between 1 and 60),
  created_by     uuid default auth.uid() references auth.users(id) on delete set null,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  check (end_date is null or hire_date is null or end_date >= hire_date),
  check (status <> 'desligado' or end_date is not null),
  check (manager_id is null or manager_id <> id)
);
create unique index employees_user_unique on public.employees(org_id, user_id) where user_id is not null;
create unique index employees_seller_unique on public.employees(org_id, seller_id) where seller_id is not null;
create index employees_org_idx on public.employees(org_id, status);

-- Dados pessoais (LGPD): só a própria pessoa e quem tem equipe.dados_pessoais
create table public.employee_private (
  employee_id        uuid primary key references public.employees(id) on delete cascade,
  org_id             uuid not null references public.organizations(id) on delete cascade,
  cpf                text check (cpf is null or cpf ~ '^[0-9]{11}$'),
  birth_date         date,
  personal_phone     text,
  personal_email     text,
  address            text,
  emergency_name     text,
  emergency_phone    text,
  notes              text,
  updated_at         timestamptz not null default now()
);

-- Remuneração: histórico; só a própria pessoa e quem tem equipe.remuneracao
create table public.employee_compensation (
  id           uuid primary key default gen_random_uuid(),
  org_id       uuid not null references public.organizations(id) on delete cascade,
  employee_id  uuid not null references public.employees(id) on delete cascade,
  valid_from   date not null,
  base_salary  numeric(12,2) not null check (base_salary >= 0),
  notes        text,
  created_by   uuid default auth.uid() references auth.users(id) on delete set null,
  created_at   timestamptz not null default now(),
  unique (employee_id, valid_from)
);

create or replace function public.employee_is_me(p_employee uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from employees where id = p_employee and user_id = auth.uid());
$$;
create or replace function public.employee_org(p_employee uuid)
returns uuid language sql stable security definer set search_path = public as $$
  select org_id from employees where id = p_employee;
$$;
create or replace function public.my_employee(p_org uuid)
returns uuid language sql stable security definer set search_path = public as $$
  select id from employees where org_id = p_org and user_id = auth.uid();
$$;

create or replace function public.tg_employee_guard() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.user_id is not null and not exists (select 1 from memberships where org_id = new.org_id and user_id = new.user_id) then
    raise exception 'O usuário vinculado não faz parte da empresa.';
  end if;
  if new.seller_id is not null and not exists (select 1 from sellers where id = new.seller_id and org_id = new.org_id) then
    raise exception 'Vendedor inválido.';
  end if;
  if new.job_role_id is not null and not exists (select 1 from job_roles where id = new.job_role_id and org_id = new.org_id) then
    raise exception 'Cargo inválido.';
  end if;
  if new.manager_id is not null and not exists (select 1 from employees where id = new.manager_id and org_id = new.org_id) then
    raise exception 'Gestor inválido.';
  end if;
  return new;
end $$;
create trigger employees_guard before insert or update on public.employees for each row execute function public.tg_employee_guard();

create or replace function public.tg_employee_child_org() returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.org_id := (select org_id from employees where id = new.employee_id);
  if new.org_id is null then raise exception 'Colaborador inválido.'; end if;
  return new;
end $$;

-- ---------------------------------------------------------------------
-- Escalas
-- ---------------------------------------------------------------------
create table public.shifts (
  id             uuid primary key default gen_random_uuid(),
  org_id         uuid not null references public.organizations(id) on delete cascade,
  unit_id        uuid references public.units(id) on delete set null,
  employee_id    uuid not null references public.employees(id) on delete cascade,
  day            date not null,
  kind           text not null default 'trabalho' check (kind in ('trabalho','folga','treinamento')),
  starts_at      time,
  ends_at        time,
  break_minutes  integer not null default 0 check (break_minutes between 0 and 240),
  notes          text,
  created_by     uuid default auth.uid() references auth.users(id) on delete set null,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  check ((kind = 'folga' and starts_at is null and ends_at is null) or (kind <> 'folga' and starts_at is not null and ends_at is not null and ends_at > starts_at)),
  check (kind = 'folga' or break_minutes < extract(epoch from (ends_at - starts_at)) / 60)
);
create index shifts_day_idx on public.shifts(org_id, day);
create index shifts_employee_idx on public.shifts(employee_id, day);

create or replace function public.tg_shift_guard() returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.org_id := (select org_id from employees where id = new.employee_id);
  if exists (select 1 from shifts s where s.employee_id = new.employee_id and s.day = new.day and s.id <> new.id
               and (s.kind = 'folga' or new.kind = 'folga' or (s.starts_at < new.ends_at and new.starts_at < s.ends_at))) then
    raise exception 'Este colaborador já tem um turno ou folga que conflita neste dia.';
  end if;
  return new;
end $$;
create trigger shifts_guard before insert or update on public.shifts for each row execute function public.tg_shift_guard();

-- ---------------------------------------------------------------------
-- Controle administrativo de jornada
-- AVISO: organização interna. Não substitui sistema de registro de ponto
-- (REP/REP-P, Portaria MTP 671/2021) sem validação jurídica e técnica.
-- Registros não são apagados nem editados; ajustes do gestor são novos
-- registros com motivo, e anulações guardam o motivo.
-- ---------------------------------------------------------------------
create table public.time_entries (
  id           uuid primary key default gen_random_uuid(),
  org_id       uuid not null references public.organizations(id) on delete cascade,
  employee_id  uuid not null references public.employees(id) on delete cascade,
  kind         text not null check (kind in ('entrada','inicio_intervalo','fim_intervalo','saida')),
  at           timestamptz not null default now(),
  day          date not null,
  source       text not null default 'proprio' check (source in ('proprio','ajuste')),
  reason       text,
  voided_at    timestamptz,
  voided_by    uuid references auth.users(id) on delete set null,
  void_reason  text,
  created_by   uuid default auth.uid() references auth.users(id) on delete set null,
  created_at   timestamptz not null default now(),
  check (source = 'proprio' or char_length(coalesce(reason, '')) >= 5),
  check (voided_at is null or char_length(coalesce(void_reason, '')) >= 5)
);
create index time_entries_emp_idx on public.time_entries(employee_id, day);

create or replace function public.tg_time_entry_insert() returns trigger language plpgsql security definer set search_path = public as $$
declare v_tz text; v_last text; v_mgr boolean;
begin
  new.org_id := (select org_id from employees where id = new.employee_id);
  select timezone into v_tz from organizations where id = new.org_id;
  v_mgr := has_perm(new.org_id, 'equipe.gestao', 'edit');
  new.created_by := auth.uid();
  new.voided_at := null; new.voided_by := null; new.void_reason := null;
  if new.source = 'proprio' then
    if not employee_is_me(new.employee_id) then raise exception 'Cada pessoa registra só a própria jornada. Ajustes são feitos pelo gestor, com motivo.'; end if;
    new.at := now();
  elsif not v_mgr then
    raise exception 'Somente a gestão registra ajustes de jornada.';
  elsif new.at > now() + interval '1 minute' then
    raise exception 'Não é possível registrar horário futuro.';
  end if;
  new.day := (new.at at time zone v_tz)::date;
  if new.source = 'proprio' then
    select kind into v_last from time_entries
     where employee_id = new.employee_id and day = new.day and voided_at is null order by at desc limit 1;
    if (v_last is null and new.kind <> 'entrada')
       or (v_last = 'entrada' and new.kind not in ('inicio_intervalo','saida'))
       or (v_last = 'inicio_intervalo' and new.kind <> 'fim_intervalo')
       or (v_last = 'fim_intervalo' and new.kind not in ('inicio_intervalo','saida'))
       or (v_last = 'saida' and new.kind <> 'entrada') then
      raise exception 'Sequência inválida: depois de "%" não cabe "%".', coalesce(v_last, 'nenhum registro'), new.kind;
    end if;
  end if;
  return new;
end $$;
create trigger time_entries_insert before insert on public.time_entries for each row execute function public.tg_time_entry_insert();

create or replace function public.tg_time_entry_update() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if (to_jsonb(new) - 'voided_at' - 'voided_by' - 'void_reason') is distinct from (to_jsonb(old) - 'voided_at' - 'voided_by' - 'void_reason') then
    raise exception 'Registros de jornada não são editados. Anule com motivo e lance um ajuste.';
  end if;
  if old.voided_at is not null then raise exception 'Registro já anulado.'; end if;
  new.voided_at := now(); new.voided_by := auth.uid();
  return new;
end $$;
create trigger time_entries_update before update on public.time_entries for each row execute function public.tg_time_entry_update();

-- ---------------------------------------------------------------------
-- Folgas, férias e ausências
-- ---------------------------------------------------------------------
create table public.time_off_requests (
  id             uuid primary key default gen_random_uuid(),
  org_id         uuid not null references public.organizations(id) on delete cascade,
  employee_id    uuid not null references public.employees(id) on delete cascade,
  kind           text not null check (kind in ('folga','ferias','compensacao','afastamento','outro')),
  starts_on      date not null,
  ends_on        date not null,
  days           integer generated always as (ends_on - starts_on + 1) stored,
  status         text not null default 'solicitado' check (status in ('solicitado','aprovado','recusado','cancelado')),
  notes          text check (notes is null or char_length(notes) <= 500),
  decision_note  text,
  requested_by   uuid default auth.uid() references auth.users(id) on delete set null,
  decided_by     uuid references auth.users(id) on delete set null,
  decided_at     timestamptz,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  check (ends_on >= starts_on),
  check (ends_on - starts_on <= 90)
);
create index time_off_emp_idx on public.time_off_requests(employee_id, starts_on);

create or replace function public.tg_time_off() returns trigger language plpgsql security definer set search_path = public as $$
declare v_mgr boolean; v_user uuid; v_name text;
begin
  new.org_id := (select org_id from employees where id = new.employee_id);
  v_mgr := has_perm(new.org_id, 'equipe.gestao', 'edit');
  select user_id, coalesce(display_name, full_name) into v_user, v_name from employees where id = new.employee_id;
  if tg_op = 'INSERT' then
    if not v_mgr and not employee_is_me(new.employee_id) then raise exception 'Você só pode solicitar ausências para você.'; end if;
    if not v_mgr then new.status := 'solicitado'; end if;
  else
    if not v_mgr then
      if not employee_is_me(new.employee_id) or old.status <> 'solicitado' or new.status not in ('solicitado','cancelado')
         or (to_jsonb(new) - 'status' - 'updated_at' - 'days') is distinct from (to_jsonb(old) - 'status' - 'updated_at' - 'days') then
        raise exception 'Somente a gestão aprova ou altera solicitações. Você pode cancelar enquanto estiver pendente.';
      end if;
    end if;
  end if;
  if new.status in ('aprovado','recusado') and (tg_op = 'INSERT' or old.status is distinct from new.status) then
    new.decided_by := auth.uid(); new.decided_at := now();
  end if;
  if new.status = 'aprovado' and exists (select 1 from time_off_requests t where t.employee_id = new.employee_id and t.id <> new.id
       and t.status = 'aprovado' and t.starts_on <= new.ends_on and new.starts_on <= t.ends_on) then
    raise exception 'Já existe ausência aprovada nesse período.';
  end if;
  return new;
end $$;
create trigger time_off_guard before insert or update on public.time_off_requests for each row execute function public.tg_time_off();

create or replace function public.tg_time_off_notify() returns trigger language plpgsql security definer set search_path = public as $$
declare v_user uuid; v_name text; v_label text;
begin
  select user_id, coalesce(display_name, full_name) into v_user, v_name from employees where id = new.employee_id;
  v_label := case new.kind when 'ferias' then 'Férias' when 'folga' then 'Folga' when 'compensacao' then 'Compensação' when 'afastamento' then 'Afastamento' else 'Ausência' end;
  if tg_op = 'INSERT' and new.status = 'solicitado' then
    perform notify_perm(new.org_id, 'equipe.gestao', 'edit', v_label || ' solicitada: ' || v_name,
      to_char(new.starts_on, 'DD/MM/YYYY') || ' a ' || to_char(new.ends_on, 'DD/MM/YYYY'), '/equipe/ausencias', auth.uid());
  elsif tg_op = 'UPDATE' and new.status is distinct from old.status and new.status in ('aprovado','recusado') and v_user is not null and v_user <> auth.uid() then
    insert into notifications (org_id, user_id, title, body, link)
    values (new.org_id, v_user, v_label || case when new.status = 'aprovado' then ' aprovada' else ' recusada' end,
            to_char(new.starts_on, 'DD/MM/YYYY') || ' a ' || to_char(new.ends_on, 'DD/MM/YYYY') || coalesce(' — ' || new.decision_note, ''), '/equipe/ausencias');
  end if;
  return new;
end $$;
create trigger time_off_notify after insert or update on public.time_off_requests for each row execute function public.tg_time_off_notify();

-- ---------------------------------------------------------------------
-- Jornada consolidada (administrativa): previsto pela escala x registrado
-- ---------------------------------------------------------------------
create or replace function public.get_timesheet(p_employee uuid, p_from date, p_to date)
returns table (day date, scheduled_min integer, worked_min integer, entries jsonb, incomplete boolean, absence text, adjusted boolean)
language plpgsql stable security invoker set search_path = public as $$
begin
  if not (employee_is_me(p_employee) or has_perm(employee_org(p_employee), 'equipe.gestao', 'view')) then
    raise exception 'Sem permissão para ver esta jornada.';
  end if;
  return query
  with days as (select g::date d from generate_series(p_from, p_to, interval '1 day') g),
  e as (select te.day, te.kind, te.at, te.source, row_number() over (partition by te.day order by te.at) rn
          from time_entries te where te.employee_id = p_employee and te.day between p_from and p_to and te.voided_at is null),
  pairs as (select a.day, extract(epoch from (b.at - a.at)) / 60 m
              from e a join e b on b.day = a.day and b.rn = a.rn + 1
             where a.kind in ('entrada','fim_intervalo') and b.kind in ('inicio_intervalo','saida'))
  select d.d,
         coalesce((select sum(extract(epoch from (s.ends_at - s.starts_at)) / 60 - s.break_minutes)::int from shifts s
                    where s.employee_id = p_employee and s.day = d.d and s.kind <> 'folga'), 0),
         coalesce((select round(sum(m))::int from pairs where pairs.day = d.d), 0),
         coalesce((select jsonb_agg(jsonb_build_object('tipo', e.kind, 'hora', to_char(e.at at time zone o.timezone, 'HH24:MI'), 'ajuste', e.source = 'ajuste') order by e.at) from e where e.day = d.d), '[]'::jsonb),
         coalesce((select count(*) % 2 = 1 from e where e.day = d.d), false),
         (select t.kind from time_off_requests t where t.employee_id = p_employee and t.status = 'aprovado' and d.d between t.starts_on and t.ends_on limit 1),
         exists (select 1 from e where e.day = d.d and e.source = 'ajuste')
    from days d, organizations o
   where o.id = employee_org(p_employee)
   order by d.d;
end $$;

-- ---------------------------------------------------------------------
-- Metas individuais (além das metas de venda do Comercial)
-- ---------------------------------------------------------------------
create table public.employee_goals (
  id             uuid primary key default gen_random_uuid(),
  org_id         uuid not null references public.organizations(id) on delete cascade,
  employee_id    uuid not null references public.employees(id) on delete cascade,
  title          text not null check (char_length(title) between 3 and 160),
  description    text,
  metric         text not null default 'numero' check (metric in ('numero','percentual','moeda','sim_nao')),
  target_value   numeric(14,2) not null default 1 check (target_value > 0),
  current_value  numeric(14,2) not null default 0,
  starts_on      date,
  due_on         date,
  status         text not null default 'em_andamento' check (status in ('em_andamento','atingida','nao_atingida','cancelada')),
  progress_note  text,
  created_by     uuid default auth.uid() references auth.users(id) on delete set null,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create or replace function public.tg_employee_goal() returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.org_id := (select org_id from employees where id = new.employee_id);
  if tg_op = 'UPDATE' and not has_perm(new.org_id, 'equipe.gestao', 'edit') then
    if not employee_is_me(new.employee_id) or (to_jsonb(new) - 'current_value' - 'progress_note' - 'updated_at') is distinct from (to_jsonb(old) - 'current_value' - 'progress_note' - 'updated_at') then
      raise exception 'Você pode atualizar só o progresso e a observação da sua meta.';
    end if;
  end if;
  return new;
end $$;
create trigger employee_goals_guard before insert or update on public.employee_goals for each row execute function public.tg_employee_goal();

-- ---------------------------------------------------------------------
-- Desempenho comercial e comissões
-- ---------------------------------------------------------------------
alter table public.sellers add column commission_bonus_pct numeric(5,2) not null default 0 check (commission_bonus_pct between 0 and 100);

-- Atendimentos por vendedor por dia (para conversão individual)
create table public.seller_attendances (
  id           uuid primary key default gen_random_uuid(),
  org_id       uuid not null references public.organizations(id) on delete cascade,
  seller_id    uuid not null references public.sellers(id) on delete cascade,
  day          date not null,
  attendances  integer not null check (attendances between 0 and 500),
  created_by   uuid default auth.uid() references auth.users(id) on delete set null,
  created_at   timestamptz not null default now(),
  unique (seller_id, day)
);
create or replace function public.tg_seller_child_org() returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.org_id := (select org_id from sellers where id = new.seller_id);
  if new.org_id is null then raise exception 'Vendedor inválido.'; end if;
  return new;
end $$;
create trigger seller_attendances_org before insert or update on public.seller_attendances for each row execute function public.tg_seller_child_org();

create table public.commission_closings (
  id                  uuid primary key default gen_random_uuid(),
  org_id              uuid not null references public.organizations(id) on delete cascade,
  seller_id           uuid not null references public.sellers(id) on delete restrict,
  month               date not null check (extract(day from month) = 1),
  gross_sales         numeric(14,2) not null,
  returns_value       numeric(14,2) not null,
  base_value          numeric(14,2) not null,
  commission_pct      numeric(5,2) not null,
  commission_value    numeric(14,2) not null,
  goal_amount         numeric(14,2),
  goal_met            boolean not null default false,
  bonus_pct           numeric(5,2) not null default 0,
  bonus_value         numeric(14,2) not null default 0,
  total_value         numeric(14,2) not null,
  financial_entry_id  uuid references public.financial_entries(id) on delete set null,
  closed_by           uuid default auth.uid() references auth.users(id) on delete set null,
  closed_at           timestamptz not null default now(),
  unique (seller_id, month)
);

-- Uma linha por vendedor ativo (ou com venda) no mês. Base = vendas concluídas
-- do mês menos devoluções registradas no mês sobre vendas do vendedor.
create or replace function public.compute_commissions(p_org uuid, p_month date)
returns table (seller_id uuid, seller_name text, user_id uuid, gross_sales numeric, returns_value numeric, base_value numeric,
               commission_pct numeric, commission_value numeric, goal_amount numeric, goal_met boolean, bonus_pct numeric,
               bonus_value numeric, total_value numeric, closing_id uuid, financial_entry_id uuid, paid boolean)
language plpgsql stable security definer set search_path = public as $$
declare v_tz text; v_start date := date_trunc('month', p_month)::date; v_end date; v_all boolean;
begin
  if not is_member(p_org) then raise exception 'Sem acesso.'; end if;
  v_end := (v_start + interval '1 month - 1 day')::date;
  v_all := has_perm(p_org, 'equipe.remuneracao', 'view');
  select timezone into v_tz from organizations where id = p_org;
  return query
  with base as (
    select sl.id, sl.name, sl.user_id, sl.commission_pct pct, sl.commission_bonus_pct bpct,
           coalesce((select sum(s.total) from sales s where s.org_id = p_org and s.salesperson_id = sl.id and s.status = 'concluida'
                      and (s.sold_at at time zone v_tz)::date between v_start and v_end), 0) gross,
           coalesce((select sum(r.value) from sale_returns r join sales s on s.id = r.sale_id
                      where r.org_id = p_org and s.salesperson_id = sl.id and r.kind = 'devolucao' and r.return_date between v_start and v_end), 0) ret,
           (select sum(g.amount) from commercial_goals g where g.org_id = p_org and g.dimension = 'vendedor' and g.seller_id = sl.id
                     and g.period_type = 'mes' and g.period_start = v_start) goal
      from sellers sl where sl.org_id = p_org and (v_all or sl.user_id = auth.uid())
  ), calc as (
    select b.*, greatest(b.gross - b.ret, 0) bv, (b.goal is not null and b.gross - b.ret >= b.goal) met from base b
  )
  select c.id, c.name, c.user_id,
         coalesce(cc.gross_sales, c.gross), coalesce(cc.returns_value, c.ret), coalesce(cc.base_value, c.bv),
         coalesce(cc.commission_pct, c.pct), coalesce(cc.commission_value, round(c.bv * c.pct / 100, 2)),
         coalesce(cc.goal_amount, c.goal), coalesce(cc.goal_met, c.met), coalesce(cc.bonus_pct, case when c.met then c.bpct else 0 end),
         coalesce(cc.bonus_value, case when c.met then round(c.bv * c.bpct / 100, 2) else 0 end),
         coalesce(cc.total_value, round(c.bv * c.pct / 100, 2) + case when c.met then round(c.bv * c.bpct / 100, 2) else 0 end),
         cc.id, cc.financial_entry_id, coalesce(fe.status = 'pago', false)
    from calc c
    left join commission_closings cc on cc.seller_id = c.id and cc.month = v_start
    left join financial_entries fe on fe.id = cc.financial_entry_id
   where c.gross > 0 or c.ret > 0 or cc.id is not null or exists (select 1 from sellers x where x.id = c.id and x.active)
   order by 13 desc, 2;
end $$;

-- Fecha a comissão do mês (snapshot imutável). Opcionalmente cria a conta a pagar.
create or replace function public.close_commission(p_org uuid, p_seller uuid, p_month date, p_due date default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_start date := date_trunc('month', p_month)::date; r record; v_id uuid; v_entry uuid; v_cat uuid; v_tz text;
begin
  if not has_perm(p_org, 'equipe.remuneracao', 'edit') then raise exception 'Sem permissão para fechar comissões.'; end if;
  select timezone into v_tz from organizations where id = p_org;
  if v_start >= date_trunc('month', (now() at time zone v_tz))::date then raise exception 'Só é possível fechar meses encerrados.'; end if;
  select * into r from compute_commissions(p_org, v_start) c where c.seller_id = p_seller;
  if not found then raise exception 'Vendedor não encontrado.'; end if;
  if r.closing_id is not null then raise exception 'Comissão deste mês já foi fechada.'; end if;
  if p_due is not null and r.total_value > 0 then
    if not has_perm(p_org, 'financeiro', 'create') then raise exception 'Gerar a conta a pagar exige permissão no Financeiro.'; end if;
    select id into v_cat from financial_categories where org_id = p_org and kind = 'pagar' and name = 'Comissões de vendas';
    insert into financial_entries (org_id, kind, description, counterparty, category_id, amount, due_date, competence_date, notes)
    values (p_org, 'pagar', 'Comissão ' || r.seller_name || ' — ' || to_char(v_start, 'MM/YYYY'), r.seller_name, v_cat, r.total_value, p_due,
            (v_start + interval '1 month - 1 day')::date, 'Gerado pelo fechamento de comissões (Equipe)')
    returning id into v_entry;
  end if;
  insert into commission_closings (org_id, seller_id, month, gross_sales, returns_value, base_value, commission_pct, commission_value,
                                   goal_amount, goal_met, bonus_pct, bonus_value, total_value, financial_entry_id)
  values (p_org, p_seller, v_start, r.gross_sales, r.returns_value, r.base_value, r.commission_pct, r.commission_value,
          r.goal_amount, r.goal_met, r.bonus_pct, r.bonus_value, r.total_value, v_entry)
  returning id into v_id;
  if r.user_id is not null then
    insert into notifications (org_id, user_id, title, body, link)
    values (p_org, r.user_id, 'Comissão de ' || to_char(v_start, 'MM/YYYY') || ' fechada',
            'Total: R$ ' || to_char(r.total_value, 'FM999G999G990D00'), '/equipe/comissoes?mes=' || to_char(v_start, 'YYYY-MM'));
  end if;
  return v_id;
end $$;

create or replace function public.reopen_commission(p_closing uuid)
returns void language plpgsql security definer set search_path = public as $$
declare c commission_closings;
begin
  select * into c from commission_closings where id = p_closing;
  if not found or not has_perm(c.org_id, 'equipe.remuneracao', 'edit') then raise exception 'Sem permissão.'; end if;
  if c.financial_entry_id is not null then
    if exists (select 1 from financial_entries where id = c.financial_entry_id and status = 'pago') then
      raise exception 'A comissão já foi paga no Financeiro; não pode ser reaberta.';
    end if;
    delete from financial_entries where id = c.financial_entry_id;
  end if;
  delete from commission_closings where id = p_closing;
end $$;

-- Desempenho por vendedor no período. Quem tem Comercial vê todos; os demais, só o próprio.
-- Comissão só aparece para quem tem equipe.remuneracao ou para o próprio vendedor.
create or replace function public.get_team_performance(p_org uuid, p_from date, p_to date)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_tz text; v_all boolean; v_pay boolean; v_out jsonb;
begin
  if not is_member(p_org) then raise exception 'Sem acesso.'; end if;
  v_all := has_perm(p_org, 'comercial', 'view');
  v_pay := has_perm(p_org, 'equipe.remuneracao', 'view');
  select timezone into v_tz from organizations where id = p_org;
  with sl as (select * from sellers where org_id = p_org and (v_all or user_id = auth.uid())),
  s as (select sa.id, sa.salesperson_id, sa.total, (sa.sold_at at time zone v_tz)::date d,
               (select coalesce(sum(quantity), 0) from sale_items where sale_id = sa.id) pcs
          from sales sa where sa.org_id = p_org and sa.status = 'concluida' and sa.salesperson_id in (select id from sl)
           and (sa.sold_at at time zone v_tz)::date between p_from and p_to),
  per as (
    select sl.id, sl.name, sl.user_id, sl.active, sl.commission_pct, sl.commission_bonus_pct,
           coalesce(sum(s.total), 0) fat, count(s.id) n, coalesce(sum(s.pcs), 0) pcs,
           (select sum(a.attendances) from seller_attendances a where a.seller_id = sl.id and a.day between p_from and p_to) att,
           (select count(*) from s s2 where s2.salesperson_id = sl.id and s2.d in (select a.day from seller_attendances a where a.seller_id = sl.id and a.day between p_from and p_to)) n_att_days,
           (select count(*) from wa_conversations w where w.org_id = p_org and w.assigned_user_id = sl.user_id and sl.user_id is not null
               and (w.created_at at time zone v_tz)::date between p_from and p_to) wa_n,
           (select count(*) from wa_conversations w where w.org_id = p_org and w.assigned_user_id = sl.user_id and sl.user_id is not null
               and w.stage in ('venda_concluida','pos_venda') and (w.created_at at time zone v_tz)::date between p_from and p_to) wa_won,
           (select sum(g.amount) from commercial_goals g where g.org_id = p_org and g.dimension = 'vendedor' and g.seller_id = sl.id
               and g.period_type = 'mes' and g.period_start between date_trunc('month', p_from)::date and p_to) meta,
           (select count(*) from commercial_goals g where g.org_id = p_org and g.dimension = 'vendedor' and g.seller_id = sl.id
               and g.period_type = 'mes' and g.period_start between date_trunc('month', p_from)::date and p_to) metas_n,
           (select count(*) from commercial_goals g where g.org_id = p_org and g.dimension = 'vendedor' and g.seller_id = sl.id
               and g.period_type = 'mes' and g.period_start between date_trunc('month', p_from)::date and p_to
               and (select coalesce(sum(x.total), 0) from sales x where x.org_id = p_org and x.salesperson_id = sl.id and x.status = 'concluida'
                      and (x.sold_at at time zone v_tz)::date between g.period_start and (g.period_start + interval '1 month - 1 day')::date) >= g.amount) metas_ok
      from sl left join s on s.salesperson_id = sl.id
     group by sl.id, sl.name, sl.user_id, sl.active, sl.commission_pct, sl.commission_bonus_pct
  )
  select jsonb_build_object(
    'pode_ver_todos', v_all,
    'vendedores', coalesce((select jsonb_agg(jsonb_build_object(
        'seller_id', p.id, 'nome', p.name, 'user_id', p.user_id, 'ativo', p.active,
        'faturamento', round(p.fat, 2), 'vendas', p.n, 'ticket_medio', case when p.n > 0 then round(p.fat / p.n, 2) end,
        'pecas', p.pcs, 'pecas_por_atendimento', case when p.n > 0 then round(p.pcs::numeric / p.n, 2) end,
        'atendimentos', p.att, 'conversao', case when p.att > 0 then round(100.0 * p.n_att_days / p.att, 1) end,
        'wa_atendimentos', p.wa_n, 'wa_conversao', case when p.wa_n > 0 then round(100.0 * p.wa_won / p.wa_n, 1) end,
        'meta', p.meta, 'atingimento', case when p.meta > 0 then round(100 * p.fat / p.meta, 1) end,
        'metas_mensais', p.metas_n, 'metas_atingidas', p.metas_ok,
        'comissao_estimada', case when v_pay or p.user_id = auth.uid() then round(p.fat * p.commission_pct / 100, 2) end,
        'comissao_pct', case when v_pay or p.user_id = auth.uid() then p.commission_pct end
      ) order by p.fat desc) from per p where p.fat > 0 or p.active), '[]'::jsonb),
    'evolucao', coalesce((select jsonb_agg(jsonb_build_object('mes', to_char(m.m, 'YYYY-MM'), 'seller_id', sl.id, 'nome', sl.name,
         'faturamento', coalesce((select round(sum(x.total), 2) from sales x where x.org_id = p_org and x.salesperson_id = sl.id and x.status = 'concluida'
                                   and date_trunc('month', x.sold_at at time zone v_tz) = m.m), 0),
         'vendas', (select count(*) from sales x where x.org_id = p_org and x.salesperson_id = sl.id and x.status = 'concluida'
                                   and date_trunc('month', x.sold_at at time zone v_tz) = m.m)) order by m.m, sl.name)
       from generate_series(date_trunc('month', p_to::timestamp) - interval '11 months', date_trunc('month', p_to::timestamp), interval '1 month') m(m), sl
       where sl.active or exists (select 1 from sales x where x.salesperson_id = sl.id)), '[]'::jsonb),
    'conversao_aviso', case when not exists (select 1 from seller_attendances a join sl on sl.id = a.seller_id where a.day between p_from and p_to)
                            then 'Registre os atendimentos de cada vendedor para calcular a conversão na loja.' end
  ) into v_out;
  return v_out;
end $$;

-- ---------------------------------------------------------------------
-- Universidade Bambolê
-- ---------------------------------------------------------------------
create table public.training_tracks (
  id                 uuid primary key default gen_random_uuid(),
  org_id             uuid not null references public.organizations(id) on delete cascade,
  category           text not null check (category in ('historia','cultura','posicionamento','atendimento','vendas','marcas','produtos','organizacao_loja','whatsapp','pos_venda','procedimentos','outro')),
  title              text not null check (char_length(title) between 3 and 120),
  description        text,
  position           integer not null default 0,
  published          boolean not null default false,
  required_role_ids  uuid[] not null default '{}',
  created_by         uuid default auth.uid() references auth.users(id) on delete set null,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
create table public.training_lessons (
  id            uuid primary key default gen_random_uuid(),
  org_id        uuid not null references public.organizations(id) on delete cascade,
  track_id      uuid not null references public.training_tracks(id) on delete cascade,
  kind          text not null default 'texto' check (kind in ('texto','video','documento','aula')),
  title         text not null check (char_length(title) between 2 and 160),
  body          text,
  video_url     text check (video_url is null or video_url ~ '^https://'),
  scheduled_at  timestamptz,
  location      text,
  duration_min  integer check (duration_min is null or duration_min between 1 and 600),
  position      integer not null default 0,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create table public.training_progress (
  lesson_id     uuid not null references public.training_lessons(id) on delete cascade,
  user_id       uuid not null references auth.users(id) on delete cascade,
  org_id        uuid not null references public.organizations(id) on delete cascade,
  completed_at  timestamptz not null default now(),
  primary key (lesson_id, user_id)
);
-- As respostas corretas ficam aqui e só editores leem a tabela.
-- Quem faz a prova recebe as questões sem gabarito por get_assessment.
create table public.training_assessments (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references public.organizations(id) on delete cascade,
  track_id    uuid not null unique references public.training_tracks(id) on delete cascade,
  title       text not null default 'Avaliação',
  pass_pct    integer not null default 70 check (pass_pct between 1 and 100),
  questions   jsonb not null default '[]'::jsonb,
  updated_at  timestamptz not null default now(),
  check (jsonb_typeof(questions) = 'array')
);
create table public.training_attempts (
  id             uuid primary key default gen_random_uuid(),
  org_id         uuid not null references public.organizations(id) on delete cascade,
  assessment_id  uuid not null references public.training_assessments(id) on delete cascade,
  user_id        uuid not null default auth.uid() references auth.users(id) on delete cascade,
  answers        jsonb not null,
  score_pct      integer not null,
  passed         boolean not null,
  created_at     timestamptz not null default now()
);
create table public.training_assignments (
  id           uuid primary key default gen_random_uuid(),
  org_id       uuid not null references public.organizations(id) on delete cascade,
  track_id     uuid not null references public.training_tracks(id) on delete cascade,
  user_id      uuid not null references auth.users(id) on delete cascade,
  due_on       date,
  assigned_by  uuid default auth.uid() references auth.users(id) on delete set null,
  created_at   timestamptz not null default now(),
  unique (track_id, user_id)
);

create or replace function public.track_visible(p_track uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from training_tracks t where t.id = p_track and is_member(t.org_id)
                   and (t.published or has_perm(t.org_id, 'equipe.universidade', 'edit')));
$$;

create or replace function public.tg_training_child_org() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_table_name = 'training_progress' then
    new.org_id := (select t.org_id from training_lessons l join training_tracks t on t.id = l.track_id where l.id = new.lesson_id);
  elsif tg_table_name = 'training_attempts' then
    new.org_id := (select org_id from training_assessments where id = new.assessment_id);
  else
    new.org_id := (select org_id from training_tracks where id = new.track_id);
  end if;
  if new.org_id is null then raise exception 'Referência inválida.'; end if;
  return new;
end $$;
create trigger training_lessons_org before insert or update on public.training_lessons for each row execute function public.tg_training_child_org();
create trigger training_progress_org before insert on public.training_progress for each row execute function public.tg_training_child_org();
create trigger training_assessments_org before insert or update on public.training_assessments for each row execute function public.tg_training_child_org();
create trigger training_assignments_org before insert on public.training_assignments for each row execute function public.tg_training_child_org();

create or replace function public.tg_assessment_shape() returns trigger language plpgsql as $$
declare q jsonb;
begin
  for q in select * from jsonb_array_elements(new.questions) loop
    if jsonb_typeof(q -> 'options') <> 'array' or jsonb_array_length(q -> 'options') < 2 or char_length(coalesce(q ->> 'q', '')) < 3
       or (q ->> 'correct') is null or (q ->> 'correct')::int < 0 or (q ->> 'correct')::int >= jsonb_array_length(q -> 'options') then
      raise exception 'Cada questão precisa de enunciado, pelo menos 2 alternativas e a alternativa correta.';
    end if;
  end loop;
  return new;
end $$;
create trigger training_assessments_shape before insert or update on public.training_assessments for each row execute function public.tg_assessment_shape();

create or replace function public.get_assessment(p_track uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare a training_assessments;
begin
  if not track_visible(p_track) then raise exception 'Trilha indisponível.'; end if;
  select * into a from training_assessments where track_id = p_track;
  if not found or jsonb_array_length(a.questions) = 0 then return null; end if;
  return jsonb_build_object('id', a.id, 'title', a.title, 'pass_pct', a.pass_pct,
    'questions', (select jsonb_agg(jsonb_build_object('q', q -> 'q', 'options', q -> 'options') order by n) from jsonb_array_elements(a.questions) with ordinality x(q, n)));
end $$;

create or replace function public.submit_assessment(p_assessment uuid, p_answers int[])
returns jsonb language plpgsql security definer set search_path = public as $$
declare a training_assessments; v_total int; v_ok int := 0; v_wrong int[] := '{}'; v_pct int; i int;
begin
  select * into a from training_assessments where id = p_assessment;
  if not found or not track_visible(a.track_id) then raise exception 'Avaliação indisponível.'; end if;
  v_total := jsonb_array_length(a.questions);
  if v_total = 0 then raise exception 'Avaliação sem questões.'; end if;
  if coalesce(array_length(p_answers, 1), 0) <> v_total then raise exception 'Responda todas as questões.'; end if;
  for i in 1..v_total loop
    if p_answers[i] = (a.questions -> (i - 1) ->> 'correct')::int then v_ok := v_ok + 1; else v_wrong := v_wrong || i; end if;
  end loop;
  v_pct := round(100.0 * v_ok / v_total);
  insert into training_attempts (org_id, assessment_id, user_id, answers, score_pct, passed)
  values (a.org_id, a.id, auth.uid(), to_jsonb(p_answers), v_pct, v_pct >= a.pass_pct);
  return jsonb_build_object('score_pct', v_pct, 'passed', v_pct >= a.pass_pct, 'acertos', v_ok, 'total', v_total, 'erradas', to_jsonb(v_wrong));
end $$;

create or replace function public.tg_training_assignment_notify() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.user_id <> coalesce(auth.uid(), '00000000-0000-0000-0000-000000000000'::uuid) then
    insert into notifications (org_id, user_id, title, body, link)
    select new.org_id, new.user_id, 'Novo treinamento: ' || t.title, case when new.due_on is not null then 'Concluir até ' || to_char(new.due_on, 'DD/MM/YYYY') end,
           '/equipe/universidade/' || t.id from training_tracks t where t.id = new.track_id;
  end if;
  return new;
end $$;
create trigger training_assignments_notify after insert on public.training_assignments for each row execute function public.tg_training_assignment_notify();

-- ---------------------------------------------------------------------
-- Avaliações de desempenho
-- ---------------------------------------------------------------------
create table public.performance_reviews (
  id                uuid primary key default gen_random_uuid(),
  org_id            uuid not null references public.organizations(id) on delete cascade,
  employee_id       uuid not null references public.employees(id) on delete cascade,
  reviewer_id       uuid default auth.uid() references auth.users(id) on delete set null,
  period_label      text not null check (char_length(period_label) between 2 and 60),
  review_date       date not null default current_date,
  scores            jsonb not null default '{}'::jsonb,
  overall           numeric(3,2),
  strengths         text,
  improvements      text,
  action_plan       text,
  status            text not null default 'rascunho' check (status in ('rascunho','compartilhada')),
  shared_at         timestamptz,
  employee_ack_at   timestamptz,
  employee_comment  text,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
create or replace function public.tg_review() returns trigger language plpgsql security definer set search_path = public as $$
declare v_user uuid; k text;
begin
  new.org_id := (select org_id from employees where id = new.employee_id);
  for k in select jsonb_object_keys(new.scores) loop
    if jsonb_typeof(new.scores -> k) <> 'number' or (new.scores ->> k)::numeric not between 1 and 5 then raise exception 'Notas vão de 1 a 5.'; end if;
  end loop;
  new.overall := (select round(avg(value::numeric), 2) from jsonb_each_text(new.scores));
  if tg_op = 'UPDATE' and not has_perm(new.org_id, 'equipe.avaliacoes', 'edit') and new.reviewer_id is distinct from auth.uid() then
    if not employee_is_me(new.employee_id) or old.status <> 'compartilhada'
       or (to_jsonb(new) - 'employee_ack_at' - 'employee_comment' - 'updated_at' - 'overall') is distinct from (to_jsonb(old) - 'employee_ack_at' - 'employee_comment' - 'updated_at' - 'overall') then
      raise exception 'Você pode apenas registrar ciência e comentário na sua avaliação.';
    end if;
  end if;
  if new.status = 'compartilhada' and (tg_op = 'INSERT' or old.status = 'rascunho') then
    new.shared_at := now();
    select user_id into v_user from employees where id = new.employee_id;
    if v_user is not null and v_user <> auth.uid() then
      insert into notifications (org_id, user_id, title, body, link)
      values (new.org_id, v_user, 'Sua avaliação foi compartilhada', new.period_label, '/equipe/avaliacoes');
    end if;
  end if;
  return new;
end $$;
create trigger performance_reviews_guard before insert or update on public.performance_reviews for each row execute function public.tg_review();

-- ---------------------------------------------------------------------
-- Documentos dos colaboradores (bucket próprio e privado)
-- ---------------------------------------------------------------------
create table public.employee_documents (
  id                   uuid primary key default gen_random_uuid(),
  org_id               uuid not null references public.organizations(id) on delete cascade,
  employee_id          uuid not null references public.employees(id) on delete cascade,
  category             text not null check (category in ('contrato','admissao','identificacao','certificado','politica','ferias','atestado','advertencia','desligamento','outro')),
  title                text not null check (char_length(title) between 2 and 160),
  storage_path         text not null unique,
  file_name            text not null,
  mime_type            text,
  size_bytes           integer,
  confidential         boolean not null default true,
  visible_to_employee  boolean not null default true,
  expires_on           date,
  uploaded_by          uuid default auth.uid() references auth.users(id) on delete set null,
  created_at           timestamptz not null default now()
);
create or replace function public.tg_employee_document() returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.org_id := (select org_id from employees where id = new.employee_id);
  if new.storage_path not like new.org_id || '/' || new.employee_id || '/%' then raise exception 'Caminho de arquivo inválido.'; end if;
  -- Atestados e advertências são sempre confidenciais.
  if new.category in ('atestado','advertencia','identificacao','desligamento') then new.confidential := true; end if;
  return new;
end $$;
create trigger employee_documents_guard before insert or update on public.employee_documents for each row execute function public.tg_employee_document();

create or replace function public.hr_doc_visible(p_path text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from employee_documents d where d.storage_path = p_path and (
    has_perm(d.org_id, 'equipe.dados_pessoais', 'view')
    or (not d.confidential and has_perm(d.org_id, 'equipe.gestao', 'view'))
    or (d.visible_to_employee and employee_is_me(d.employee_id))));
$$;

insert into storage.buckets (id, name, public, file_size_limit)
values ('hr-documents', 'hr-documents', false, 15728640) on conflict (id) do nothing;
create policy "hr_documents_read" on storage.objects for select to authenticated
  using (bucket_id = 'hr-documents' and public.hr_doc_visible(name));
create policy "hr_documents_insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'hr-documents' and (public.has_perm(((storage.foldername(name))[1])::uuid, 'equipe.dados_pessoais', 'create')
                                              or public.has_perm(((storage.foldername(name))[1])::uuid, 'equipe.gestao', 'create')));
create policy "hr_documents_delete" on storage.objects for delete to authenticated
  using (bucket_id = 'hr-documents' and public.has_perm(((storage.foldername(name))[1])::uuid, 'equipe.dados_pessoais', 'delete'));

-- ---------------------------------------------------------------------
-- Comunicados internos
-- ---------------------------------------------------------------------
create table public.announcements (
  id             uuid primary key default gen_random_uuid(),
  org_id         uuid not null references public.organizations(id) on delete cascade,
  title          text not null check (char_length(title) between 3 and 160),
  body           text not null check (char_length(body) between 1 and 10000),
  audience       text not null default 'todos' check (audience in ('todos','cargos','unidade')),
  role_ids       uuid[] not null default '{}',
  unit_id        uuid references public.units(id) on delete set null,
  pinned         boolean not null default false,
  requires_ack   boolean not null default false,
  published_at   timestamptz,
  expires_on     date,
  created_by     uuid default auth.uid() references auth.users(id) on delete set null,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  check (audience <> 'cargos' or cardinality(role_ids) > 0),
  check (audience <> 'unidade' or unit_id is not null)
);
create table public.announcement_reads (
  announcement_id  uuid not null references public.announcements(id) on delete cascade,
  user_id          uuid not null default auth.uid() references auth.users(id) on delete cascade,
  org_id           uuid not null references public.organizations(id) on delete cascade,
  read_at          timestamptz not null default now(),
  acknowledged_at  timestamptz,
  primary key (announcement_id, user_id)
);

create or replace function public.announcement_for(p_ann uuid, p_user uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from announcements a where a.id = p_ann and is_member_of(a.org_id, p_user) and (
    a.audience = 'todos'
    or (a.audience = 'cargos' and exists (select 1 from employees e where e.org_id = a.org_id and e.user_id = p_user and e.job_role_id = any(a.role_ids)))
    or (a.audience = 'unidade' and (exists (select 1 from employees e where e.org_id = a.org_id and e.user_id = p_user and e.unit_id = a.unit_id)
                                     or exists (select 1 from memberships m where m.org_id = a.org_id and m.user_id = p_user and m.unit_id = a.unit_id)))));
$$;

create or replace function public.tg_announcement_publish() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.published_at is not null and (tg_op = 'INSERT' or old.published_at is null) then
    insert into notifications (org_id, user_id, title, body, link)
    select new.org_id, m.user_id, 'Comunicado: ' || new.title, case when new.requires_ack then 'Leitura obrigatória' end, '/equipe/comunicados'
      from memberships m where m.org_id = new.org_id and m.active and m.user_id <> coalesce(auth.uid(), '00000000-0000-0000-0000-000000000000'::uuid)
       and announcement_for(new.id, m.user_id);
  end if;
  return new;
end $$;
create trigger announcements_publish after insert or update on public.announcements for each row execute function public.tg_announcement_publish();

create or replace function public.tg_announcement_read_org() returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.org_id := (select org_id from announcements where id = new.announcement_id);
  if new.org_id is null or not announcement_for(new.announcement_id, new.user_id) then raise exception 'Comunicado indisponível.'; end if;
  return new;
end $$;
create trigger announcement_reads_org before insert or update on public.announcement_reads for each row execute function public.tg_announcement_read_org();

-- ---------------------------------------------------------------------
-- Checklists operacionais
-- ---------------------------------------------------------------------
create table public.checklist_templates (
  id                uuid primary key default gen_random_uuid(),
  org_id            uuid not null references public.organizations(id) on delete cascade,
  unit_id           uuid references public.units(id) on delete set null,
  name              text not null check (char_length(name) between 3 and 120),
  category          text not null check (category in ('abertura','fechamento','araras','limpeza','reposicao','caixa','recebimento','digital','outro')),
  description       text,
  schedule          text not null default 'agendado' check (schedule in ('agendado','sob_demanda')),
  weekdays          smallint[] not null default '{1,2,3,4,5,6}',
  due_time          time,
  assignee_user_id  uuid references auth.users(id) on delete set null,
  active            boolean not null default true,
  created_by        uuid default auth.uid() references auth.users(id) on delete set null,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  check (weekdays <@ '{1,2,3,4,5,6,7}'::smallint[])
);
create table public.checklist_template_items (
  id           uuid primary key default gen_random_uuid(),
  org_id       uuid not null references public.organizations(id) on delete cascade,
  template_id  uuid not null references public.checklist_templates(id) on delete cascade,
  text         text not null check (char_length(text) between 2 and 300),
  required     boolean not null default true,
  position     integer not null default 0
);
create table public.checklist_runs (
  id            uuid primary key default gen_random_uuid(),
  org_id        uuid not null references public.organizations(id) on delete cascade,
  template_id   uuid references public.checklist_templates(id) on delete set null,
  unit_id       uuid references public.units(id) on delete set null,
  name          text not null,
  category      text not null,
  day           date not null,
  due_time      time,
  scheduled     boolean not null default false,
  assigned_to   uuid references auth.users(id) on delete set null,
  status        text not null default 'pendente' check (status in ('pendente','em_andamento','concluido','nao_realizado')),
  started_at    timestamptz,
  completed_at  timestamptz,
  completed_by  uuid references auth.users(id) on delete set null,
  notes         text,
  created_by    uuid default auth.uid() references auth.users(id) on delete set null,
  created_at    timestamptz not null default now()
);
create unique index checklist_runs_scheduled_unique on public.checklist_runs(template_id, day) where scheduled;
create index checklist_runs_day_idx on public.checklist_runs(org_id, day);
create table public.checklist_run_items (
  id        uuid primary key default gen_random_uuid(),
  org_id    uuid not null references public.organizations(id) on delete cascade,
  run_id    uuid not null references public.checklist_runs(id) on delete cascade,
  text      text not null,
  required  boolean not null default true,
  position  integer not null default 0,
  done      boolean not null default false,
  done_by   uuid references auth.users(id) on delete set null,
  done_at   timestamptz,
  note      text
);

create or replace function public.tg_checklist_child_org() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_table_name = 'checklist_template_items' then new.org_id := (select org_id from checklist_templates where id = new.template_id);
  else new.org_id := (select org_id from checklist_runs where id = new.run_id); end if;
  if new.org_id is null then raise exception 'Referência inválida.'; end if;
  return new;
end $$;
create trigger checklist_template_items_org before insert or update on public.checklist_template_items for each row execute function public.tg_checklist_child_org();
create trigger checklist_run_items_org before insert or update on public.checklist_run_items for each row execute function public.tg_checklist_child_org();

-- Executar: o responsável ou a gestão. Marcar item vira "em andamento";
-- concluir exige os itens obrigatórios.
create or replace function public.can_run_checklist(p_run uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from checklist_runs r where r.id = p_run and is_member(r.org_id)
                   and (r.assigned_to is null or r.assigned_to = auth.uid() or has_perm(r.org_id, 'equipe.gestao', 'edit')));
$$;

create or replace function public.tg_checklist_item() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if (to_jsonb(new) - 'done' - 'done_by' - 'done_at' - 'note') is distinct from (to_jsonb(old) - 'done' - 'done_by' - 'done_at' - 'note') then
    raise exception 'Os itens da execução seguem o modelo; edite o modelo.';
  end if;
  if exists (select 1 from checklist_runs where id = new.run_id and status in ('concluido','nao_realizado')) then
    raise exception 'Checklist encerrado.';
  end if;
  if new.done and not old.done then new.done_by := auth.uid(); new.done_at := now();
  elsif not new.done then new.done_by := null; new.done_at := null; end if;
  update checklist_runs set status = 'em_andamento', started_at = coalesce(started_at, now()) where id = new.run_id and status = 'pendente';
  return new;
end $$;
create trigger checklist_run_items_guard before update on public.checklist_run_items for each row execute function public.tg_checklist_item();

create or replace function public.tg_checklist_run() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' then
    if old.status in ('concluido','nao_realizado') and new.status <> old.status and not has_perm(new.org_id, 'equipe.gestao', 'edit') then
      raise exception 'Somente a gestão reabre um checklist encerrado.';
    end if;
    if new.status = 'concluido' and old.status <> 'concluido' then
      if exists (select 1 from checklist_run_items where run_id = new.id and required and not done) then
        raise exception 'Marque todos os itens obrigatórios antes de concluir.';
      end if;
      new.completed_at := now(); new.completed_by := auth.uid();
    elsif new.status = 'nao_realizado' and old.status <> 'nao_realizado' and char_length(coalesce(new.notes, '')) < 5 then
      raise exception 'Informe o motivo de não ter realizado o checklist.';
    elsif new.status in ('pendente','em_andamento') then
      new.completed_at := null; new.completed_by := null;
    end if;
    if new.assigned_to is distinct from old.assigned_to and new.assigned_to is not null and new.assigned_to <> auth.uid() then
      insert into notifications (org_id, user_id, title, body, link)
      values (new.org_id, new.assigned_to, 'Checklist para você: ' || new.name, to_char(new.day, 'DD/MM/YYYY') || coalesce(' até ' || to_char(new.due_time, 'HH24:MI'), ''), '/equipe/checklists/' || new.id);
    end if;
  end if;
  return new;
end $$;
create trigger checklist_runs_guard before update on public.checklist_runs for each row execute function public.tg_checklist_run();

create or replace function public.start_checklist(p_template uuid, p_day date default null, p_assignee uuid default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare t checklist_templates; v_id uuid; v_tz text; v_day date; v_sched boolean;
begin
  select * into t from checklist_templates where id = p_template and active;
  if not found or (auth.uid() is not null and not is_member(t.org_id)) then raise exception 'Modelo indisponível.'; end if;
  select timezone into v_tz from organizations where id = t.org_id;
  v_day := coalesce(p_day, (now() at time zone v_tz)::date);
  v_sched := p_day is not null and t.schedule = 'agendado';
  if p_assignee is not null and not is_member_of(t.org_id, p_assignee) then raise exception 'Responsável inválido.'; end if;
  insert into checklist_runs (org_id, template_id, unit_id, name, category, day, due_time, scheduled, assigned_to)
  values (t.org_id, t.id, t.unit_id, t.name, t.category, v_day, t.due_time, v_sched, coalesce(p_assignee, t.assignee_user_id))
  on conflict (template_id, day) where scheduled do nothing
  returning id into v_id;
  if v_id is null then
    select id into v_id from checklist_runs where template_id = t.id and day = v_day and scheduled;
    return v_id;
  end if;
  insert into checklist_run_items (org_id, run_id, text, required, position)
  select t.org_id, v_id, i.text, i.required, i.position from checklist_template_items i where i.template_id = t.id order by i.position;
  if coalesce(p_assignee, t.assignee_user_id) is not null and coalesce(p_assignee, t.assignee_user_id) <> coalesce(auth.uid(), '00000000-0000-0000-0000-000000000000'::uuid) and not v_sched then
    insert into notifications (org_id, user_id, title, body, link)
    values (t.org_id, coalesce(p_assignee, t.assignee_user_id), 'Checklist para você: ' || t.name, to_char(v_day, 'DD/MM/YYYY'), '/equipe/checklists/' || v_id);
  end if;
  return v_id;
end $$;

-- Gera as execuções agendadas do dia (idempotente). Sem usuário (cron), gera para todas as empresas.
create or replace function public.generate_checklist_runs(p_org uuid default null, p_day date default null)
returns integer language plpgsql security definer set search_path = public as $$
declare t record; n int := 0; v_day date;
begin
  if auth.uid() is not null and (p_org is null or not is_member(p_org)) then raise exception 'Sem acesso.'; end if;
  for t in select ct.id, ct.org_id, ct.weekdays, o.timezone from checklist_templates ct join organizations o on o.id = ct.org_id
            where ct.active and ct.schedule = 'agendado' and (p_org is null or ct.org_id = p_org) loop
    v_day := coalesce(p_day, (now() at time zone t.timezone)::date);
    if extract(isodow from v_day)::smallint = any(t.weekdays)
       and not exists (select 1 from checklist_runs where template_id = t.id and day = v_day and scheduled) then
      perform start_checklist(t.id, v_day, null);
      n := n + 1;
    end if;
  end loop;
  return n;
end $$;

-- ---------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------
alter table public.job_roles enable row level security;
create policy job_roles_select on public.job_roles for select to authenticated using (is_member(org_id));
create policy job_roles_insert on public.job_roles for insert to authenticated with check (has_perm(org_id, 'equipe.gestao', 'create'));
create policy job_roles_update on public.job_roles for update to authenticated using (has_perm(org_id, 'equipe.gestao', 'edit')) with check (has_perm(org_id, 'equipe.gestao', 'edit'));
create policy job_roles_delete on public.job_roles for delete to authenticated using (has_perm(org_id, 'equipe.gestao', 'delete'));

-- Diretório profissional: toda a equipe vê nome, cargo, unidade e contato de trabalho.
alter table public.employees enable row level security;
create policy employees_select on public.employees for select to authenticated using (is_member(org_id));
create policy employees_insert on public.employees for insert to authenticated with check (has_perm(org_id, 'equipe', 'create'));
create policy employees_update on public.employees for update to authenticated using (has_perm(org_id, 'equipe', 'edit')) with check (has_perm(org_id, 'equipe', 'edit'));
create policy employees_delete on public.employees for delete to authenticated using (has_perm(org_id, 'equipe', 'delete'));

alter table public.employee_private enable row level security;
create policy employee_private_select on public.employee_private for select to authenticated
  using (has_perm(org_id, 'equipe.dados_pessoais', 'view') or employee_is_me(employee_id));
create policy employee_private_insert on public.employee_private for insert to authenticated
  with check (has_perm(employee_org(employee_id), 'equipe.dados_pessoais', 'edit') or employee_is_me(employee_id));
create policy employee_private_update on public.employee_private for update to authenticated
  using (has_perm(org_id, 'equipe.dados_pessoais', 'edit') or employee_is_me(employee_id))
  with check (has_perm(org_id, 'equipe.dados_pessoais', 'edit') or employee_is_me(employee_id));
create policy employee_private_delete on public.employee_private for delete to authenticated using (has_perm(org_id, 'equipe.dados_pessoais', 'delete'));
create trigger employee_private_org before insert or update on public.employee_private for each row execute function public.tg_employee_child_org();

alter table public.employee_compensation enable row level security;
create policy employee_compensation_select on public.employee_compensation for select to authenticated
  using (has_perm(org_id, 'equipe.remuneracao', 'view') or employee_is_me(employee_id));
create policy employee_compensation_insert on public.employee_compensation for insert to authenticated with check (has_perm(employee_org(employee_id), 'equipe.remuneracao', 'edit'));
create policy employee_compensation_update on public.employee_compensation for update to authenticated using (has_perm(org_id, 'equipe.remuneracao', 'edit')) with check (has_perm(org_id, 'equipe.remuneracao', 'edit'));
create policy employee_compensation_delete on public.employee_compensation for delete to authenticated using (has_perm(org_id, 'equipe.remuneracao', 'delete'));
create trigger employee_compensation_org before insert or update on public.employee_compensation for each row execute function public.tg_employee_child_org();

alter table public.shifts enable row level security;
create policy shifts_select on public.shifts for select to authenticated using (is_member(org_id));
create policy shifts_insert on public.shifts for insert to authenticated with check (has_perm(employee_org(employee_id), 'equipe.gestao', 'create'));
create policy shifts_update on public.shifts for update to authenticated using (has_perm(org_id, 'equipe.gestao', 'edit')) with check (has_perm(org_id, 'equipe.gestao', 'edit'));
create policy shifts_delete on public.shifts for delete to authenticated using (has_perm(org_id, 'equipe.gestao', 'delete'));

alter table public.time_entries enable row level security;
create policy time_entries_select on public.time_entries for select to authenticated
  using (employee_is_me(employee_id) or has_perm(org_id, 'equipe.gestao', 'view'));
create policy time_entries_insert on public.time_entries for insert to authenticated
  with check (employee_is_me(employee_id) or has_perm(employee_org(employee_id), 'equipe.gestao', 'edit'));
create policy time_entries_update on public.time_entries for update to authenticated
  using (has_perm(org_id, 'equipe.gestao', 'edit')) with check (has_perm(org_id, 'equipe.gestao', 'edit'));
-- sem política de exclusão: registros de jornada não são apagados

alter table public.time_off_requests enable row level security;
create policy time_off_select on public.time_off_requests for select to authenticated
  using (employee_is_me(employee_id) or has_perm(org_id, 'equipe.gestao', 'view'));
create policy time_off_insert on public.time_off_requests for insert to authenticated
  with check (employee_is_me(employee_id) or has_perm(employee_org(employee_id), 'equipe.gestao', 'create'));
create policy time_off_update on public.time_off_requests for update to authenticated
  using (employee_is_me(employee_id) or has_perm(org_id, 'equipe.gestao', 'edit'))
  with check (employee_is_me(employee_id) or has_perm(org_id, 'equipe.gestao', 'edit'));

alter table public.employee_goals enable row level security;
create policy employee_goals_select on public.employee_goals for select to authenticated
  using (employee_is_me(employee_id) or has_perm(org_id, 'equipe.gestao', 'view'));
create policy employee_goals_insert on public.employee_goals for insert to authenticated with check (has_perm(employee_org(employee_id), 'equipe.gestao', 'create'));
create policy employee_goals_update on public.employee_goals for update to authenticated
  using (employee_is_me(employee_id) or has_perm(org_id, 'equipe.gestao', 'edit'))
  with check (employee_is_me(employee_id) or has_perm(org_id, 'equipe.gestao', 'edit'));
create policy employee_goals_delete on public.employee_goals for delete to authenticated using (has_perm(org_id, 'equipe.gestao', 'delete'));

alter table public.seller_attendances enable row level security;
create policy seller_attendances_select on public.seller_attendances for select to authenticated
  using (has_perm(org_id, 'comercial', 'view') or exists (select 1 from sellers s where s.id = seller_id and s.user_id = auth.uid()));
create policy seller_attendances_write on public.seller_attendances for all to authenticated
  using (has_perm(org_id, 'comercial', 'create') or exists (select 1 from sellers s where s.id = seller_id and s.user_id = auth.uid()))
  with check (is_member((select org_id from sellers where id = seller_id)) and (has_perm((select org_id from sellers where id = seller_id), 'comercial', 'create')
              or exists (select 1 from sellers s where s.id = seller_id and s.user_id = auth.uid())));

alter table public.commission_closings enable row level security;
create policy commission_closings_select on public.commission_closings for select to authenticated
  using (has_perm(org_id, 'equipe.remuneracao', 'view') or exists (select 1 from sellers s where s.id = seller_id and s.user_id = auth.uid()));
-- escrita só por close_commission / reopen_commission

alter table public.training_tracks enable row level security;
create policy training_tracks_select on public.training_tracks for select to authenticated using (is_member(org_id) and (published or has_perm(org_id, 'equipe.universidade', 'edit')));
create policy training_tracks_insert on public.training_tracks for insert to authenticated with check (has_perm(org_id, 'equipe.universidade', 'create'));
create policy training_tracks_update on public.training_tracks for update to authenticated using (has_perm(org_id, 'equipe.universidade', 'edit')) with check (has_perm(org_id, 'equipe.universidade', 'edit'));
create policy training_tracks_delete on public.training_tracks for delete to authenticated using (has_perm(org_id, 'equipe.universidade', 'delete'));

alter table public.training_lessons enable row level security;
create policy training_lessons_select on public.training_lessons for select to authenticated using (track_visible(track_id));
create policy training_lessons_write on public.training_lessons for all to authenticated
  using (has_perm(org_id, 'equipe.universidade', 'edit'))
  with check (has_perm((select org_id from training_tracks where id = track_id), 'equipe.universidade', 'edit'));

alter table public.training_assessments enable row level security;
create policy training_assessments_editors on public.training_assessments for all to authenticated
  using (has_perm(org_id, 'equipe.universidade', 'edit'))
  with check (has_perm((select org_id from training_tracks where id = track_id), 'equipe.universidade', 'edit'));

alter table public.training_progress enable row level security;
create policy training_progress_select on public.training_progress for select to authenticated
  using (user_id = auth.uid() or has_perm(org_id, 'equipe.gestao', 'view') or has_perm(org_id, 'equipe.universidade', 'view'));
create policy training_progress_insert on public.training_progress for insert to authenticated
  with check (user_id = auth.uid() and track_visible((select track_id from training_lessons where id = lesson_id)));
create policy training_progress_delete on public.training_progress for delete to authenticated using (user_id = auth.uid());

alter table public.training_attempts enable row level security;
create policy training_attempts_select on public.training_attempts for select to authenticated
  using (user_id = auth.uid() or has_perm(org_id, 'equipe.gestao', 'view') or has_perm(org_id, 'equipe.universidade', 'view'));
-- inserção só por submit_assessment

alter table public.training_assignments enable row level security;
create policy training_assignments_select on public.training_assignments for select to authenticated
  using (user_id = auth.uid() or has_perm(org_id, 'equipe.gestao', 'view') or has_perm(org_id, 'equipe.universidade', 'view'));
create policy training_assignments_insert on public.training_assignments for insert to authenticated
  with check (has_perm((select org_id from training_tracks where id = track_id), 'equipe.gestao', 'create')
              or has_perm((select org_id from training_tracks where id = track_id), 'equipe.universidade', 'create'));
create policy training_assignments_delete on public.training_assignments for delete to authenticated
  using (has_perm(org_id, 'equipe.gestao', 'delete') or has_perm(org_id, 'equipe.universidade', 'delete'));

alter table public.performance_reviews enable row level security;
create policy performance_reviews_select on public.performance_reviews for select to authenticated
  using (has_perm(org_id, 'equipe.avaliacoes', 'view') or reviewer_id = auth.uid() or (status = 'compartilhada' and employee_is_me(employee_id)));
create policy performance_reviews_insert on public.performance_reviews for insert to authenticated
  with check (has_perm(employee_org(employee_id), 'equipe.avaliacoes', 'create') and not employee_is_me(employee_id));
create policy performance_reviews_update on public.performance_reviews for update to authenticated
  using (has_perm(org_id, 'equipe.avaliacoes', 'edit') or reviewer_id = auth.uid() or (status = 'compartilhada' and employee_is_me(employee_id)))
  with check (true);
create policy performance_reviews_delete on public.performance_reviews for delete to authenticated
  using (has_perm(org_id, 'equipe.avaliacoes', 'delete') or (reviewer_id = auth.uid() and status = 'rascunho'));

alter table public.employee_documents enable row level security;
create policy employee_documents_select on public.employee_documents for select to authenticated
  using (has_perm(org_id, 'equipe.dados_pessoais', 'view') or (not confidential and has_perm(org_id, 'equipe.gestao', 'view')) or (visible_to_employee and employee_is_me(employee_id)));
create policy employee_documents_insert on public.employee_documents for insert to authenticated
  with check (has_perm(employee_org(employee_id), 'equipe.dados_pessoais', 'create')
              or (not confidential and category not in ('atestado','advertencia','identificacao','desligamento') and has_perm(employee_org(employee_id), 'equipe.gestao', 'create')));
create policy employee_documents_update on public.employee_documents for update to authenticated
  using (has_perm(org_id, 'equipe.dados_pessoais', 'edit')) with check (has_perm(org_id, 'equipe.dados_pessoais', 'edit'));
create policy employee_documents_delete on public.employee_documents for delete to authenticated using (has_perm(org_id, 'equipe.dados_pessoais', 'delete'));

alter table public.announcements enable row level security;
create policy announcements_select on public.announcements for select to authenticated
  using (is_member(org_id) and (has_perm(org_id, 'equipe.gestao', 'view') or created_by = auth.uid()
         or (published_at is not null and published_at <= now() and announcement_for(id, auth.uid()))));
create policy announcements_insert on public.announcements for insert to authenticated with check (has_perm(org_id, 'equipe.gestao', 'create'));
create policy announcements_update on public.announcements for update to authenticated using (has_perm(org_id, 'equipe.gestao', 'edit')) with check (has_perm(org_id, 'equipe.gestao', 'edit'));
create policy announcements_delete on public.announcements for delete to authenticated using (has_perm(org_id, 'equipe.gestao', 'delete'));

alter table public.announcement_reads enable row level security;
create policy announcement_reads_select on public.announcement_reads for select to authenticated
  using (user_id = auth.uid() or has_perm(org_id, 'equipe.gestao', 'view'));
create policy announcement_reads_own on public.announcement_reads for insert to authenticated with check (user_id = auth.uid());
create policy announcement_reads_upd on public.announcement_reads for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

alter table public.checklist_templates enable row level security;
create policy checklist_templates_select on public.checklist_templates for select to authenticated using (is_member(org_id));
create policy checklist_templates_insert on public.checklist_templates for insert to authenticated with check (has_perm(org_id, 'equipe.gestao', 'create'));
create policy checklist_templates_update on public.checklist_templates for update to authenticated using (has_perm(org_id, 'equipe.gestao', 'edit')) with check (has_perm(org_id, 'equipe.gestao', 'edit'));
create policy checklist_templates_delete on public.checklist_templates for delete to authenticated using (has_perm(org_id, 'equipe.gestao', 'delete'));

alter table public.checklist_template_items enable row level security;
create policy checklist_template_items_select on public.checklist_template_items for select to authenticated using (is_member(org_id));
create policy checklist_template_items_write on public.checklist_template_items for all to authenticated
  using (has_perm(org_id, 'equipe.gestao', 'edit'))
  with check (has_perm((select org_id from checklist_templates where id = template_id), 'equipe.gestao', 'edit'));

alter table public.checklist_runs enable row level security;
create policy checklist_runs_select on public.checklist_runs for select to authenticated using (is_member(org_id));
create policy checklist_runs_update on public.checklist_runs for update to authenticated using (can_run_checklist(id)) with check (is_member(org_id));
create policy checklist_runs_delete on public.checklist_runs for delete to authenticated using (has_perm(org_id, 'equipe.gestao', 'delete'));
-- criação só por start_checklist / generate_checklist_runs

alter table public.checklist_run_items enable row level security;
create policy checklist_run_items_select on public.checklist_run_items for select to authenticated using (is_member(org_id));
create policy checklist_run_items_update on public.checklist_run_items for update to authenticated using (can_run_checklist(run_id)) with check (can_run_checklist(run_id));

-- updated_at e auditoria
do $$ declare t text; begin
  foreach t in array array['job_roles','employees','employee_private','shifts','time_off_requests','employee_goals','training_tracks','training_lessons','training_assessments','performance_reviews','announcements','checklist_templates'] loop
    execute format('create trigger %I_updated_at before update on public.%I for each row execute function public.tg_set_updated_at()', t, t);
  end loop;
  foreach t in array array['job_roles','employees','shifts','time_entries','time_off_requests','employee_goals','commission_closings','training_tracks','training_assessments','announcements','checklist_templates','checklist_runs'] loop
    execute format('create trigger %I_audit after insert or update or delete on public.%I for each row execute function public.tg_audit()', t, t);
  end loop;
  foreach t in array array['employee_private','employee_compensation','performance_reviews','employee_documents'] loop
    execute format('create trigger %I_audit after insert or update or delete on public.%I for each row execute function public.tg_audit_private()', t, t);
  end loop;
end $$;

-- Grants: funções de serviço
revoke execute on function public.perm_of(uuid, uuid, text, public.perm_action), public.notify_perm(uuid, text, public.perm_action, text, text, text, uuid) from public;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke execute on function public.perm_of(uuid, uuid, text, public.perm_action), public.notify_perm(uuid, text, public.perm_action, text, text, text, uuid) from anon, authenticated';
  end if;
end $$;
