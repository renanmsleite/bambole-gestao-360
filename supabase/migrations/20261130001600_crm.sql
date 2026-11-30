-- =====================================================================
-- 0016: CRM de moda infantil
-- Cadastro ampliado, consentimentos por canal, dados mínimos de crianças
-- (LGPD art. 14), atendimentos, pós-venda automático, segmentos, RFM,
-- oportunidades cruzadas com estoque, fila diária, fidelidade (ativação só
-- por proprietários) e importação com deduplicação.
-- Nenhuma mensagem é enviada pela plataforma.
-- =====================================================================

insert into public.permission_catalog (key, module, label, description, sort_order) values
  ('crm.importacao',  'crm', 'Importação de clientes', 'Importar clientes por planilha', 51),
  ('crm.fidelidade',  'crm', 'Programa de fidelidade', 'Configurar pontos, cashback e cupons (ativação só por proprietários)', 52)
on conflict (key) do nothing;

create or replace function public.seed_crm_permissions(p_org uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  insert into role_permissions (org_id, role, permission_key, can_view, can_create, can_edit, can_delete, can_export) values
    (p_org, 'administrador', 'crm.importacao', true, true, true, true, true),
    (p_org, 'administrador', 'crm.fidelidade', true, true, true, false, true),
    (p_org, 'marketing',     'crm.importacao', true, true, false, false, true),
    (p_org, 'marketing',     'crm.fidelidade', true, false, false, false, true),
    (p_org, 'vendedor',      'crm.fidelidade', true, true, false, false, false),
    (p_org, 'financeiro',    'crm.fidelidade', true, false, false, false, true)
  on conflict (org_id, role, permission_key) do nothing;
end $$;
do $$ declare o uuid; begin for o in select id from public.organizations loop perform public.seed_crm_permissions(o); end loop; end $$;
create or replace function public.tg_org_crm_seed() returns trigger language plpgsql security definer set search_path = public as $$
begin perform seed_crm_permissions(new.id); return new; end $$;
create trigger organizations_crm_seed after insert on public.organizations for each row execute function public.tg_org_crm_seed();

-- Parâmetros do CRM
alter table public.organizations
  add column crm_new_days             integer not null default 30 check (crm_new_days between 7 and 180),
  add column crm_vip_min_spent        numeric(12,2) not null default 2000 check (crm_vip_min_spent >= 0),
  add column crm_recurrent_min_orders integer not null default 3 check (crm_recurrent_min_orders between 2 and 50),
  add column crm_auto_post_sale       boolean not null default true,
  add column crm_thanks_days          integer not null default 0 check (crm_thanks_days between 0 and 7),
  add column crm_satisfaction_days    integer not null default 7 check (crm_satisfaction_days between 1 and 60);

-- ---------------------------------------------------------------------
-- Cadastro ampliado
-- ---------------------------------------------------------------------
alter table public.customers
  add column registered_on        date,
  add column preferred_brand_ids  uuid[] not null default '{}',
  add column usual_sizes          text[] not null default '{}',
  add column interest_categories  text[] not null default '{}',
  add column preferred_contact    text check (preferred_contact in ('whatsapp','email','ligacao','loja','instagram')),
  add column phone_digits         text generated always as (nullif(regexp_replace(coalesce(phone, ''), '\D', '', 'g'), '')) stored,
  add column email_lower          text generated always as (nullif(lower(trim(coalesce(email, ''))), '')) stored,
  add column import_batch_id      uuid references public.import_batches(id) on delete set null;
update public.customers set registered_on = (created_at at time zone 'America/Sao_Paulo')::date where registered_on is null;
alter table public.customers alter column registered_on set default ((now() at time zone 'America/Sao_Paulo')::date);
alter table public.customers alter column registered_on set not null;
alter table public.import_batches drop constraint import_batches_module_check;
alter table public.import_batches add constraint import_batches_module_check check (module in ('comercial','financeiro','compras','crm'));
create index customers_phone_digits_idx on public.customers(org_id, phone_digits) where phone_digits is not null and anonymized_at is null;
create index customers_email_idx on public.customers(org_id, email_lower) where email_lower is not null and anonymized_at is null;

-- Carimbo de consentimento respeita data informada (importação de histórico)
create or replace function public.tg_customers_consent()
returns trigger language plpgsql as $$
begin
  if new.marketing_consent and (tg_op = 'INSERT' or not old.marketing_consent) then
    new.consent_at := coalesce(case when tg_op = 'INSERT' then new.consent_at end, now());
  elsif not new.marketing_consent then
    new.consent_at := null;
  end if;
  return new;
end $$;

-- Consentimentos por canal e finalidade (registro de prova; o campo marketing_consent resume)
create table public.customer_consents (
  id           uuid primary key default gen_random_uuid(),
  org_id       uuid not null references public.organizations(id) on delete cascade,
  customer_id  uuid not null references public.customers(id) on delete cascade,
  channel      text not null check (channel in ('whatsapp','email','sms','ligacao')),
  purpose      text not null default 'marketing' check (purpose in ('marketing','pos_venda','pesquisa')),
  granted      boolean not null,
  source       text not null check (source in ('loja','whatsapp','site','formulario','importacao','outro')),
  evidence     text,
  recorded_by  uuid default auth.uid() references auth.users(id) on delete set null,
  recorded_at  timestamptz not null default now()
);
create index customer_consents_idx on public.customer_consents(customer_id, channel, purpose, recorded_at desc);

-- Situação atual = último registro de cada canal/finalidade
create or replace function public.customer_consent_status(p_customer uuid)
returns jsonb language sql stable security invoker set search_path = public as $$
  select coalesce(jsonb_object_agg(channel || ':' || purpose, jsonb_build_object('granted', granted, 'at', recorded_at, 'source', source)), '{}'::jsonb)
    from (select distinct on (channel, purpose) channel, purpose, granted, recorded_at, source from customer_consents
           where customer_id = p_customer order by channel, purpose, recorded_at desc) x
$$;

create or replace function public.tg_consents_sync()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  update customers c set marketing_consent = exists (
      select 1 from (select distinct on (channel) channel, granted from customer_consents
                      where customer_id = new.customer_id and purpose = 'marketing' order by channel, recorded_at desc) x where x.granted)
   where c.id = new.customer_id;
  return new;
end $$;
create trigger customer_consents_sync after insert on public.customer_consents for each row execute function public.tg_consents_sync();

-- Crianças: dados mínimos, finalidade declarada e consentimento específico do responsável (LGPD art. 14)
create table public.customer_children (
  id                uuid primary key default gen_random_uuid(),
  org_id            uuid not null references public.organizations(id) on delete cascade,
  customer_id       uuid not null references public.customers(id) on delete cascade,
  nickname          text check (nickname is null or char_length(nickname) <= 30),
  birth_month       date check (birth_month is null or extract(day from birth_month) = 1),
  current_size      text check (current_size is null or char_length(current_size) <= 10),
  guardian_consent  boolean not null check (guardian_consent),
  consent_at        timestamptz not null default now(),
  purpose           text not null default 'Sugerir tamanhos e lembrar o mês de aniversário com ofertas adequadas',
  created_at        timestamptz not null default now()
);
comment on table public.customer_children is 'Dados mínimos da criança (apelido opcional, mês/ano de nascimento, tamanho). Sem nome completo, documento, foto ou dia de nascimento. Exige consentimento específico do responsável.';

-- Anonimização remove também dados das crianças, preferências e atendimentos
create or replace function public.anonymize_customer(p_customer uuid)
returns void language plpgsql security invoker set search_path = public as $$
begin
  update customers
     set name = 'Cliente anonimizado', phone = null, email = null, instagram = null, city = null, notes = null, marketing_consent = false,
         preferred_brand_ids = '{}', usual_sizes = '{}', interest_categories = '{}', preferred_contact = null, anonymized_at = now()
   where id = p_customer;
  if not found then raise exception 'Cliente não encontrado ou sem permissão.' using errcode = 'P0002'; end if;
  delete from customer_children where customer_id = p_customer;
  update customer_interactions set summary = 'Registro anonimizado', outcome = null where customer_id = p_customer;
end $$;

-- ---------------------------------------------------------------------
-- Atendimentos e tarefas
-- ---------------------------------------------------------------------
create table public.customer_interactions (
  id           uuid primary key default gen_random_uuid(),
  org_id       uuid not null references public.organizations(id) on delete cascade,
  customer_id  uuid not null references public.customers(id) on delete cascade,
  occurred_at  timestamptz not null default now(),
  channel      text not null check (channel in ('whatsapp','loja','ligacao','email','instagram','outro')),
  kind         text not null default 'atendimento' check (kind in ('atendimento','pos_venda','oferta','reclamacao','troca','duvida','relacionamento')),
  summary      text not null check (char_length(summary) between 2 and 2000),
  outcome      text check (outcome in ('respondeu','sem_resposta','comprou','agendou','nao_quer_contato','resolvido')),
  task_id      uuid,
  seller_id    uuid references public.sellers(id) on delete set null,
  created_by   uuid default auth.uid() references auth.users(id) on delete set null,
  created_at   timestamptz not null default now()
);
create index customer_interactions_idx on public.customer_interactions(customer_id, occurred_at desc);

create table public.crm_tasks (
  id                 uuid primary key default gen_random_uuid(),
  org_id             uuid not null references public.organizations(id) on delete cascade,
  customer_id        uuid not null references public.customers(id) on delete cascade,
  kind               text not null check (kind in ('agradecimento','satisfacao','novidades','reativacao','relacionamento','recompra','oferta','complementar','upgrade','fidelizacao','aniversario')),
  due_date           date not null,
  status             text not null default 'pendente' check (status in ('pendente','feita','sem_resposta','cancelada')),
  seller_id          uuid references public.sellers(id) on delete set null,
  sale_id            uuid references public.sales(id) on delete cascade,
  reason             text,
  suggested_products jsonb,
  source             text not null default 'manual' check (source in ('manual','pos_venda','fila')),
  done_at            timestamptz,
  done_by            uuid references auth.users(id) on delete set null,
  result             text,
  created_by         uuid default auth.uid() references auth.users(id) on delete set null,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
create unique index crm_tasks_sale_kind on public.crm_tasks(sale_id, kind) where sale_id is not null;
create unique index crm_tasks_queue_day on public.crm_tasks(customer_id, kind, due_date) where source = 'fila';
create index crm_tasks_due_idx on public.crm_tasks(org_id, status, due_date);
alter table public.customer_interactions add constraint customer_interactions_task_fk foreign key (task_id) references public.crm_tasks(id) on delete set null;

-- Pós-venda automático: agradecimento e satisfação para vendas com cliente (tarefa, não mensagem)
create or replace function public.tg_sales_post_sale()
returns trigger language plpgsql security definer set search_path = public as $$
declare o organizations; d date;
begin
  if new.customer_id is null or new.status <> 'concluida' then return new; end if;
  select * into o from organizations where id = new.org_id;
  if not o.crm_auto_post_sale then return new; end if;
  d := (new.sold_at at time zone o.timezone)::date;
  if d < (now() at time zone o.timezone)::date - 30 then return new; end if;  -- histórico importado não gera tarefas
  insert into crm_tasks (org_id, customer_id, kind, due_date, seller_id, sale_id, reason, source) values
    (new.org_id, new.customer_id, 'agradecimento', d + o.crm_thanks_days, new.salesperson_id, new.id, 'Agradecer a compra', 'pos_venda'),
    (new.org_id, new.customer_id, 'satisfacao', d + o.crm_satisfaction_days, new.salesperson_id, new.id, 'Perguntar se as peças serviram e se a família gostou', 'pos_venda')
  on conflict do nothing;
  return new;
end $$;
create trigger sales_post_sale after insert on public.sales for each row execute function public.tg_sales_post_sale();

create or replace function public.tg_sales_cancel_tasks()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'cancelada' and old.status <> 'cancelada' then
    update crm_tasks set status = 'cancelada' where sale_id = new.id and status = 'pendente';
  end if;
  return new;
end $$;
create trigger sales_cancel_tasks after update of status on public.sales for each row execute function public.tg_sales_cancel_tasks();

-- ---------------------------------------------------------------------
-- Segmentos personalizados (regras em JSON, avaliadas no servidor)
-- rules: {min_spent, max_spent, min_orders, max_orders, min_days, max_days, brand_id, size, category, city, channel_id, rfm, consent}
-- ---------------------------------------------------------------------
create table public.crm_segments (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references public.organizations(id) on delete cascade,
  name        text not null check (char_length(name) between 2 and 80),
  description text,
  rules       jsonb not null default '{}'::jsonb,
  created_by  uuid default auth.uid() references auth.users(id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (org_id, name)
);

-- ---------------------------------------------------------------------
-- Fidelidade (rascunho até um proprietário ativar)
-- ---------------------------------------------------------------------
create table public.loyalty_programs (
  org_id                 uuid primary key references public.organizations(id) on delete cascade,
  status                 text not null default 'rascunho' check (status in ('rascunho','aguardando_aprovacao','ativo','pausado')),
  points_enabled         boolean not null default false,
  points_per_real        numeric(8,2) not null default 1 check (points_per_real >= 0),
  point_value            numeric(8,4) not null default 0.05 check (point_value >= 0),
  points_validity_days   integer not null default 365 check (points_validity_days between 30 and 1095),
  min_points_redeem      integer not null default 100 check (min_points_redeem >= 0),
  cashback_enabled       boolean not null default false,
  cashback_pct           numeric(5,2) not null default 5 check (cashback_pct between 0 and 30),
  cashback_validity_days integer not null default 90 check (cashback_validity_days between 7 and 365),
  cashback_min_purchase  numeric(12,2) not null default 0 check (cashback_min_purchase >= 0),
  max_redeem_pct         numeric(5,2) not null default 30 check (max_redeem_pct between 0 and 100),
  vip_benefits           text,
  rules_text             text,
  approved_by            uuid references auth.users(id) on delete set null,
  approved_at            timestamptz,
  updated_at             timestamptz not null default now()
);

create table public.loyalty_coupons (
  id            uuid primary key default gen_random_uuid(),
  org_id        uuid not null references public.organizations(id) on delete cascade,
  code          text not null check (code ~ '^[A-Z0-9_-]{3,30}$'),
  description   text,
  kind          text not null check (kind in ('percentual','valor','brinde')),
  value         numeric(12,2) not null default 0 check (value >= 0),
  min_purchase  numeric(12,2) not null default 0 check (min_purchase >= 0),
  valid_from    date not null,
  valid_until   date not null,
  max_uses      integer check (max_uses is null or max_uses > 0),
  customer_id   uuid references public.customers(id) on delete cascade,
  segment_id    uuid references public.crm_segments(id) on delete set null,
  status        text not null default 'rascunho' check (status in ('rascunho','ativo','encerrado')),
  approved_by   uuid references auth.users(id) on delete set null,
  approved_at   timestamptz,
  created_by    uuid default auth.uid() references auth.users(id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (org_id, code),
  check (valid_until >= valid_from),
  check (kind <> 'percentual' or value <= 100)
);

create table public.loyalty_ledger (
  id           uuid primary key default gen_random_uuid(),
  org_id       uuid not null references public.organizations(id) on delete cascade,
  customer_id  uuid not null references public.customers(id) on delete cascade,
  kind         text not null check (kind in ('pontos_credito','pontos_resgate','cashback_credito','cashback_uso','cupom_uso','estorno','ajuste')),
  points       integer not null default 0,
  amount       numeric(12,2) not null default 0,
  sale_id      uuid references public.sales(id) on delete set null,
  coupon_id    uuid references public.loyalty_coupons(id) on delete set null,
  expires_on   date,
  notes        text,
  created_by   uuid default auth.uid() references auth.users(id) on delete set null,
  created_at   timestamptz not null default now()
);
create index loyalty_ledger_customer_idx on public.loyalty_ledger(customer_id, created_at desc);
create unique index loyalty_ledger_sale_credit on public.loyalty_ledger(sale_id, kind) where sale_id is not null and kind in ('pontos_credito','cashback_credito');

-- Ativar benefício financeiro: somente proprietários
create or replace function public.is_owner(p_org uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from memberships where org_id = p_org and user_id = auth.uid() and active and role = 'proprietario')
$$;
create or replace function public.tg_loyalty_program_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'ativo' and (tg_op = 'INSERT' or old.status <> 'ativo') then
    if not is_owner(new.org_id) then raise exception 'Somente proprietários podem ativar o programa de fidelidade.' using errcode = '42501'; end if;
    new.approved_by := auth.uid(); new.approved_at := now();
  end if;
  -- Mudou regra financeira com o programa ativo: volta para aprovação
  if tg_op = 'UPDATE' and old.status = 'ativo' and new.status = 'ativo' and not is_owner(new.org_id)
     and (new.points_per_real, new.point_value, new.cashback_pct, new.cashback_enabled, new.points_enabled, new.max_redeem_pct, new.cashback_validity_days, new.points_validity_days)
         is distinct from (old.points_per_real, old.point_value, old.cashback_pct, old.cashback_enabled, old.points_enabled, old.max_redeem_pct, old.cashback_validity_days, old.points_validity_days) then
    new.status := 'aguardando_aprovacao'; new.approved_by := null; new.approved_at := null;
  end if;
  new.updated_at := now();
  return new;
end $$;
create trigger loyalty_programs_guard before insert or update on public.loyalty_programs for each row execute function public.tg_loyalty_program_guard();

create or replace function public.tg_loyalty_coupon_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'ativo' and (tg_op = 'INSERT' or old.status <> 'ativo') then
    if not is_owner(new.org_id) then raise exception 'Somente proprietários podem ativar cupons.' using errcode = '42501'; end if;
    new.approved_by := auth.uid(); new.approved_at := now();
  end if;
  if tg_op = 'UPDATE' and old.status = 'ativo' and not is_owner(new.org_id)
     and (new.kind, new.value, new.min_purchase, new.valid_until, new.max_uses) is distinct from (old.kind, old.value, old.min_purchase, old.valid_until, old.max_uses) then
    raise exception 'Cupom ativo só pode ser alterado por proprietários.' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger loyalty_coupons_guard before insert or update on public.loyalty_coupons for each row execute function public.tg_loyalty_coupon_guard();

-- Acúmulo automático na venda (só com programa ativo) e estorno no cancelamento
create or replace function public.tg_sales_loyalty()
returns trigger language plpgsql security definer set search_path = public as $$
declare p loyalty_programs; o organizations; d date; v_base numeric;
begin
  if tg_op = 'INSERT' then
    if new.customer_id is null or new.status <> 'concluida' then return new; end if;
    select * into p from loyalty_programs where org_id = new.org_id;
    if not found or p.status <> 'ativo' then return new; end if;
    select * into o from organizations where id = new.org_id;
    d := (new.sold_at at time zone o.timezone)::date;
    v_base := new.subtotal - new.discount - new.credit_used;
    if p.points_enabled and p.points_per_real > 0 and floor(v_base * p.points_per_real) > 0 then
      insert into loyalty_ledger (org_id, customer_id, kind, points, sale_id, expires_on, notes)
      values (new.org_id, new.customer_id, 'pontos_credito', floor(v_base * p.points_per_real)::int, new.id, d + p.points_validity_days, 'Compra')
      on conflict do nothing;
    end if;
    if p.cashback_enabled and p.cashback_pct > 0 and v_base >= p.cashback_min_purchase and round(v_base * p.cashback_pct / 100, 2) > 0 then
      insert into loyalty_ledger (org_id, customer_id, kind, amount, sale_id, expires_on, notes)
      values (new.org_id, new.customer_id, 'cashback_credito', round(v_base * p.cashback_pct / 100, 2), new.id, d + p.cashback_validity_days, 'Compra')
      on conflict do nothing;
    end if;
  elsif new.status = 'cancelada' and old.status <> 'cancelada' then
    insert into loyalty_ledger (org_id, customer_id, kind, points, amount, sale_id, notes)
    select org_id, customer_id, 'estorno', -sum(points), -sum(amount), new.id, 'Venda cancelada'
      from loyalty_ledger where sale_id = new.id and kind in ('pontos_credito','cashback_credito')
     group by org_id, customer_id having sum(points) <> 0 or sum(amount) <> 0;
  end if;
  return new;
end $$;
create trigger sales_loyalty_insert after insert on public.sales for each row execute function public.tg_sales_loyalty();
create trigger sales_loyalty_cancel after update of status on public.sales for each row execute function public.tg_sales_loyalty();

-- Saldo: créditos válidos − usos e estornos (usos abatem do saldo total válido)
create or replace function public.loyalty_balance(p_customer uuid)
returns jsonb language sql stable security invoker set search_path = public as $$
  with l as (select * from loyalty_ledger where customer_id = p_customer),
       t as (select (now() at time zone 'America/Sao_Paulo')::date as d)
  select jsonb_build_object(
    'pontos', greatest(0, coalesce((select sum(points) from l, t where points > 0 and kind <> 'estorno' and (expires_on is null or expires_on >= t.d)), 0)
                        + coalesce((select sum(points) from l where points < 0 or kind = 'estorno'), 0)),
    'cashback', greatest(0, coalesce((select sum(amount) from l, t where amount > 0 and kind <> 'estorno' and (expires_on is null or expires_on >= t.d)), 0)
                          + coalesce((select sum(amount) from l where amount < 0 or kind = 'estorno'), 0)),
    'pontos_a_vencer_30d', coalesce((select sum(points) from l, t where points > 0 and expires_on between t.d and t.d + 30), 0),
    'cashback_a_vencer_30d', coalesce((select sum(amount) from l, t where amount > 0 and expires_on between t.d and t.d + 30), 0))
$$;

-- Resgate (registro de uso; o desconto entra na venda)
create or replace function public.redeem_loyalty(p_customer uuid, p_kind text, p_value numeric, p_sale uuid default null, p_coupon uuid default null, p_notes text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare c customers; p loyalty_programs; b jsonb; v_id uuid; k loyalty_coupons; v_uses int;
begin
  select * into c from customers where id = p_customer;
  if not found or not has_perm(c.org_id, 'crm.fidelidade', 'create') then raise exception 'Sem permissão.' using errcode = '42501'; end if;
  select * into p from loyalty_programs where org_id = c.org_id;
  if p_kind in ('pontos_resgate','cashback_uso') and (not found or p.status <> 'ativo') then raise exception 'Programa de fidelidade não está ativo.' using errcode = '22023'; end if;
  b := loyalty_balance(p_customer);
  if p_kind = 'pontos_resgate' then
    if p_value < p.min_points_redeem then raise exception 'Mínimo de % pontos para resgate.', p.min_points_redeem using errcode = '22023'; end if;
    if p_value > (b ->> 'pontos')::numeric then raise exception 'Saldo de pontos insuficiente (%).', b ->> 'pontos' using errcode = '22023'; end if;
    insert into loyalty_ledger (org_id, customer_id, kind, points, amount, sale_id, notes)
    values (c.org_id, p_customer, 'pontos_resgate', -p_value::int, -round(p_value * p.point_value, 2), p_sale, p_notes) returning id into v_id;
  elsif p_kind = 'cashback_uso' then
    if p_value <= 0 or p_value > (b ->> 'cashback')::numeric then raise exception 'Saldo de cashback insuficiente (R$ %).', b ->> 'cashback' using errcode = '22023'; end if;
    insert into loyalty_ledger (org_id, customer_id, kind, amount, sale_id, notes) values (c.org_id, p_customer, 'cashback_uso', -p_value, p_sale, p_notes) returning id into v_id;
  elsif p_kind = 'cupom_uso' then
    select * into k from loyalty_coupons where id = p_coupon and org_id = c.org_id for update;
    if not found or k.status <> 'ativo' then raise exception 'Cupom inexistente ou não ativo.' using errcode = '22023'; end if;
    if (now() at time zone 'America/Sao_Paulo')::date not between k.valid_from and k.valid_until then raise exception 'Cupom fora da validade.' using errcode = '22023'; end if;
    if k.customer_id is not null and k.customer_id <> p_customer then raise exception 'Cupom pessoal de outro cliente.' using errcode = '22023'; end if;
    select count(*) into v_uses from loyalty_ledger where coupon_id = k.id and kind = 'cupom_uso';
    if k.max_uses is not null and v_uses >= k.max_uses then raise exception 'Cupom esgotado.' using errcode = '22023'; end if;
    insert into loyalty_ledger (org_id, customer_id, kind, amount, sale_id, coupon_id, notes) values (c.org_id, p_customer, 'cupom_uso', 0, p_sale, k.id, p_notes) returning id into v_id;
  else raise exception 'Tipo de resgate inválido.' using errcode = '22023';
  end if;
  return v_id;
end $$;

-- ---------------------------------------------------------------------
-- RLS e auditoria
-- ---------------------------------------------------------------------
do $$ declare t text; begin
  foreach t in array array['crm_tasks','crm_segments','loyalty_coupons'] loop
    execute format('create trigger %I_updated_at before update on public.%I for each row execute function public.tg_set_updated_at()', t, t);
  end loop;
  foreach t in array array['customer_consents','customer_children','customer_interactions','crm_tasks','crm_segments'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy %I_select on public.%I for select to authenticated using (public.has_perm(org_id, ''crm'', ''view''))', t, t);
    execute format('create policy %I_insert on public.%I for insert to authenticated with check (public.has_perm(org_id, ''crm'', ''create''))', t, t);
    execute format('create policy %I_update on public.%I for update to authenticated using (public.has_perm(org_id, ''crm'', ''edit'')) with check (public.has_perm(org_id, ''crm'', ''edit''))', t, t);
    execute format('create policy %I_delete on public.%I for delete to authenticated using (public.has_perm(org_id, ''crm'', ''delete''))', t, t);
    execute format('create trigger %I_audit after insert or update or delete on public.%I for each row execute function public.tg_audit()', t, t);
  end loop;
  foreach t in array array['loyalty_programs','loyalty_coupons','loyalty_ledger'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy %I_select on public.%I for select to authenticated using (public.has_perm(org_id, ''crm.fidelidade'', ''view''))', t, t);
    execute format('create trigger %I_audit after insert or update or delete on public.%I for each row execute function public.tg_audit()', t, t);
  end loop;
end $$;
-- Consentimento é prova: não se edita nem apaga, só se registra um novo
drop policy customer_consents_update on public.customer_consents;
drop policy customer_consents_delete on public.customer_consents;
-- Vendedor conclui as próprias tarefas da fila
create policy crm_tasks_update_seller on public.crm_tasks for update to authenticated
  using (public.has_perm(org_id, 'crm', 'create')) with check (public.has_perm(org_id, 'crm', 'create'));
create policy loyalty_programs_write on public.loyalty_programs for insert to authenticated with check (public.has_perm(org_id, 'crm.fidelidade', 'edit'));
create policy loyalty_programs_update on public.loyalty_programs for update to authenticated
  using (public.has_perm(org_id, 'crm.fidelidade', 'edit')) with check (public.has_perm(org_id, 'crm.fidelidade', 'edit'));
create policy loyalty_coupons_insert on public.loyalty_coupons for insert to authenticated with check (public.has_perm(org_id, 'crm.fidelidade', 'edit'));
create policy loyalty_coupons_update on public.loyalty_coupons for update to authenticated
  using (public.has_perm(org_id, 'crm.fidelidade', 'edit')) with check (public.has_perm(org_id, 'crm.fidelidade', 'edit'));
create policy loyalty_coupons_delete on public.loyalty_coupons for delete to authenticated using (public.has_perm(org_id, 'crm.fidelidade', 'edit') and status = 'rascunho');
create policy loyalty_ledger_adjust on public.loyalty_ledger for insert to authenticated
  with check (public.has_perm(org_id, 'crm.fidelidade', 'edit') and kind = 'ajuste');

-- ---------------------------------------------------------------------
-- Métricas por cliente, RFM e segmentos automáticos
-- ---------------------------------------------------------------------
create or replace function public.crm_customer_stats(p_org uuid)
returns table (
  customer_id uuid, name text, phone text, email text, city text, registered_on date, channel_id uuid, marketing_consent boolean,
  orders int, total_spent numeric, avg_ticket numeric, first_purchase date, last_purchase date, days_since int, avg_interval numeric,
  spent_12m numeric, orders_12m int, top_brands jsonb, top_categories jsonb, top_sizes jsonb, preferred_channel text,
  r_score int, f_score int, m_score int, rfm_segment text, segments text[]
) language plpgsql stable security invoker set search_path = public as $$
#variable_conflict use_column
declare o organizations; t date;
begin
  if not has_perm(p_org, 'crm', 'view') then raise exception 'Sem permissão.' using errcode = '42501'; end if;
  select * into o from organizations where id = p_org;
  t := (now() at time zone o.timezone)::date;
  return query
  with s as (
    select sa.id, sa.customer_id, sa.total, (sa.sold_at at time zone o.timezone)::date d, sa.channel_id
      from sales sa where sa.org_id = p_org and sa.status = 'concluida' and sa.customer_id is not null
  ), r as (
    select sr.sale_id, sum(sr.value) v from sale_returns sr where sr.org_id = p_org group by 1
  ), agg as (
    select s.customer_id, count(*)::int n, sum(s.total - coalesce(r.v, 0)) total, min(s.d) f, max(s.d) l,
           sum(s.total - coalesce(r.v, 0)) filter (where s.d > t - 365) s12, (count(*) filter (where s.d > t - 365))::int n12
      from s left join r on r.sale_id = s.id group by 1
  ), intervals as (
    select x.customer_id, avg(x.gap)::numeric gap from (
      select s.customer_id, s.d - lag(s.d) over (partition by s.customer_id order by s.d) gap from (select distinct customer_id, d from s) s) x
     where x.gap is not null group by 1
  ), base as (
    select c.id, c.name, c.phone, c.email, c.city, c.registered_on, c.source_channel_id, c.marketing_consent, c.usual_sizes, c.interest_categories, c.preferred_brand_ids,
           coalesce(a.n, 0) n, coalesce(a.total, 0) total, a.f as fd, a.l as ld, case when a.l is not null then t - a.l end ds, i.gap, coalesce(a.s12, 0) s12, coalesce(a.n12, 0) n12
      from customers c left join agg a on a.customer_id = c.id left join intervals i on i.customer_id = c.id
     where c.org_id = p_org and c.anonymized_at is null
  ), scored as (
    select b.*,
           case when b.n > 0 then 6 - ntile(5) over (partition by (b.n > 0) order by b.ds asc) end r,
           case when b.n > 0 then ntile(5) over (partition by (b.n > 0) order by b.n asc, b.total asc) end f,
           case when b.n > 0 then ntile(5) over (partition by (b.n > 0) order by b.total asc) end m
      from base b
  )
  select sc.id, sc.name, sc.phone, sc.email, sc.city, sc.registered_on, sc.source_channel_id, sc.marketing_consent,
         sc.n, round(sc.total, 2), case when sc.n > 0 then round(sc.total / sc.n, 2) end, sc.fd, sc.ld, sc.ds, round(sc.gap, 1),
         round(sc.s12, 2), sc.n12,
         coalesce((select jsonb_agg(x order by x.q desc) from (select b.name nome, b.id, sum(si.quantity) q from sale_items si join s on s.id = si.sale_id join brands b on b.id = si.brand_id
                    where s.customer_id = sc.id group by b.id, b.name order by 3 desc limit 3) x), '[]'::jsonb),
         coalesce((select jsonb_agg(x order by x.q desc) from (select coalesce(nullif(si.category, ''), p.category) nome, sum(si.quantity) q from sale_items si join s on s.id = si.sale_id left join products p on p.id = si.product_id
                    where s.customer_id = sc.id and coalesce(nullif(si.category, ''), p.category) is not null group by 1 order by 2 desc limit 3) x), '[]'::jsonb),
         coalesce((select jsonb_agg(x order by x.q desc) from (select si.size nome, sum(si.quantity) q, max(s.d) ultima from sale_items si join s on s.id = si.sale_id
                    where s.customer_id = sc.id and si.size is not null group by 1 order by 2 desc limit 4) x), '[]'::jsonb),
         (select ch.name from s join sales_channels ch on ch.id = s.channel_id where s.customer_id = sc.id group by ch.name order by count(*) desc limit 1),
         sc.r, sc.f, sc.m,
         case when sc.n = 0 then 'Sem compras'
              when sc.r >= 4 and sc.f >= 4 and sc.m >= 4 then 'Campeões'
              when sc.r >= 3 and sc.f >= 4 then 'Leais'
              when sc.r >= 4 and sc.f <= 2 then 'Novos/Promissores'
              when sc.r >= 3 and sc.f between 2 and 3 then 'Potenciais leais'
              when sc.r <= 2 and sc.f >= 4 then 'Não pode perder'
              when sc.r <= 2 and sc.f >= 2 then 'Em risco'
              when sc.r = 1 then 'Perdidos'
              else 'Hibernando' end,
         array_remove(array[
           case when sc.fd is not null and sc.fd >= t - o.crm_new_days then 'novos' end,
           case when sc.s12 >= o.crm_vip_min_spent and o.crm_vip_min_spent > 0 then 'vip' end,
           case when sc.n12 >= o.crm_recurrent_min_orders then 'recorrentes' end,
           case when sc.m = 5 then 'alto_valor' end,
           case when sc.n = 0 or (sc.n = 1 and sc.ds <= 90) then 'potenciais' end,
           case when sc.ds >= 30 then 'inativos_30' end, case when sc.ds >= 60 then 'inativos_60' end,
           case when sc.ds >= 90 then 'inativos_90' end, case when sc.ds >= 180 then 'inativos_180' end
         ], null)
    from scored sc;
end $$;

-- ---------------------------------------------------------------------
-- Oportunidades cruzadas com estoque real
-- ---------------------------------------------------------------------
create or replace function public.crm_size_rank(p text)
returns int language sql immutable as $$
  select case upper(trim(coalesce(p, '')))
    when 'PREMATURO' then 1 when 'PM' then 1 when 'RN' then 2 when 'P' then 3 when 'M' then 4 when 'G' then 5 when 'GG' then 6
    when '1' then 7 when '2' then 8 when '3' then 9 when '4' then 10 when '5' then 11 when '6' then 12 when '7' then 13 when '8' then 14
    when '10' then 15 when '12' then 16 when '14' then 17 when '16' then 18 when '18' then 19 when '20' then 20 else null end
$$;

create or replace function public.get_crm_opportunities(p_org uuid, p_limit int default 300)
returns jsonb language plpgsql stable security invoker set search_path = public as $$
declare o organizations; t date; v_has_stock boolean; can_stock boolean := has_perm(p_org, 'estoque', 'view') or has_perm(p_org, 'comercial', 'view');
begin
  if not has_perm(p_org, 'crm', 'view') then raise exception 'Sem permissão.' using errcode = '42501'; end if;
  select * into o from organizations where id = p_org;
  t := (now() at time zone o.timezone)::date;
  select exists (select 1 from stock_levels where org_id = p_org and quantity > 0) into v_has_stock;
  return (
  with st as (select * from crm_customer_stats(p_org) where orders > 0),
  stock as (
    select p.id, p.name, p.sku, p.brand_id, p.size, p.category, p.sale_price, p.cost_price, sum(sl.quantity)::int qty, p.created_at,
           (select max(sa.sold_at) from sale_items si join sales sa on sa.id = si.sale_id where si.product_id = p.id and sa.status = 'concluida') last_sale,
           (p.created_at >= now() - interval '30 days' or exists (select 1 from delivery_items di join purchase_order_items poi on poi.id = di.po_item_id join deliveries dv on dv.id = di.delivery_id
              where poi.product_id = p.id and dv.delivery_date >= t - 30)) arrived
      from products p join stock_levels sl on sl.product_id = p.id and sl.quantity > 0 where p.org_id = p_org and p.active and can_stock
     group by p.id
  ),
  opp as (
    select st.customer_id, st.name, st.phone, st.marketing_consent, st.days_since, st.orders, st.total_spent, st.avg_interval, st.rfm_segment,
           st.top_brands, st.top_sizes, st.top_categories,
           (select array_agg((b ->> 'id')::uuid) from jsonb_array_elements(st.top_brands) b) brand_ids,
           (select array_agg(z ->> 'nome') from jsonb_array_elements(st.top_sizes) z) sizes,
           (select max(crm_size_rank(z ->> 'nome')) from jsonb_array_elements(st.top_sizes) z where (z ->> 'ultima')::date <= t - 150) old_size_rank,
           k.kind, k.reason, k.priority
      from st cross join lateral (values
        ('recompra', 'Comprou a cada ' || round(st.avg_interval) || ' dias em média e está há ' || st.days_since || ' dias sem comprar', 1,
           st.orders >= 2 and st.avg_interval > 0 and st.days_since >= st.avg_interval * 0.9 and st.days_since <= st.avg_interval * 2),
        ('reativacao', 'Sem comprar há ' || st.days_since || ' dias', case when st.total_spent >= o.crm_vip_min_spent then 1 else 2 end,
           st.days_since between 60 and 400),
        ('fidelizacao', 'Fez só 1 compra há ' || st.days_since || ' dias: segunda compra transforma em cliente recorrente', 2,
           st.orders = 1 and st.days_since between 15 and 60),
        ('fidelizacao', 'Perto de virar VIP: ' || to_char(st.spent_12m, 'FM999G990D00') || ' gastos em 12 meses', 2,
           o.crm_vip_min_spent > 0 and st.spent_12m >= o.crm_vip_min_spent * 0.75 and st.spent_12m < o.crm_vip_min_spent),
        ('complementar', 'Última compra recente com poucas peças', 3, st.days_since <= 30 and st.orders >= 1)
      ) as k(kind, reason, priority, ok)
     where k.ok
  ),
  with_stock as (
    select op.*,
      case when not can_stock or not v_has_stock then null else coalesce((
        select jsonb_agg(jsonb_build_object('id', x.id, 'nome', x.name, 'sku', x.sku, 'tamanho', x.size, 'preco', x.sale_price, 'qtd', x.qty, 'novidade', x.arrived) order by x.arrived desc, x.qty desc)
          from (select * from stock sk
                 where (op.brand_ids is null or sk.brand_id = any(op.brand_ids))
                   and (op.sizes is null or sk.size is null or sk.size = any(op.sizes)
                        or (op.kind = 'upgrade' and crm_size_rank(sk.size) > op.old_size_rank))
                 order by sk.arrived desc, sk.qty desc limit 3) x), '[]'::jsonb) end as produtos
      from opp op
    union all
    -- Upgrade de tamanho: tamanho mais comprado há 5+ meses → próximo tamanho em estoque
    select st.customer_id, st.name, st.phone, st.marketing_consent, st.days_since, st.orders, st.total_spent, st.avg_interval, st.rfm_segment,
           st.top_brands, st.top_sizes, st.top_categories, null, null, null, 'upgrade',
           'Comprava tamanho ' || (select z ->> 'nome' from jsonb_array_elements(st.top_sizes) z order by crm_size_rank(z ->> 'nome') desc nulls last limit 1) || ' há mais de 5 meses: a criança deve ter crescido', 2,
           case when not can_stock or not v_has_stock then null else coalesce((
             select jsonb_agg(jsonb_build_object('id', sk.id, 'nome', sk.name, 'sku', sk.sku, 'tamanho', sk.size, 'preco', sk.sale_price, 'qtd', sk.qty, 'novidade', sk.arrived))
               from (select * from stock sk where crm_size_rank(sk.size) = (select max(crm_size_rank(z ->> 'nome')) from jsonb_array_elements(st.top_sizes) z) + 1
                     order by sk.qty desc limit 3) sk), '[]'::jsonb) end
      from st
     where exists (select 1 from jsonb_array_elements(st.top_sizes) z where crm_size_rank(z ->> 'nome') is not null)
       and (select max((z ->> 'ultima')::date) from jsonb_array_elements(st.top_sizes) z) <= t - 150 and st.days_since <= 400
    union all
    -- Novidades da marca preferida (estoque recebido nos últimos 30 dias)
    select st.customer_id, st.name, st.phone, st.marketing_consent, st.days_since, st.orders, st.total_spent, st.avg_interval, st.rfm_segment,
           st.top_brands, st.top_sizes, st.top_categories, null, null, null, 'novidades', 'Chegou novidade das marcas que mais compra', 2,
           (select jsonb_agg(jsonb_build_object('id', sk.id, 'nome', sk.name, 'sku', sk.sku, 'tamanho', sk.size, 'preco', sk.sale_price, 'qtd', sk.qty, 'novidade', true))
              from (select * from stock sk where sk.arrived and sk.brand_id in (select (b ->> 'id')::uuid from jsonb_array_elements(st.top_brands) b)
                      and (sk.size is null or sk.size in (select z ->> 'nome' from jsonb_array_elements(st.top_sizes) z) or jsonb_array_length(st.top_sizes) = 0)
                    order by sk.qty desc limit 3) sk)
      from st
     where can_stock and exists (select 1 from stock sk where sk.arrived and sk.brand_id in (select (b ->> 'id')::uuid from jsonb_array_elements(st.top_brands) b))
    union all
    -- Oferta personalizada: estoque parado nas marcas e tamanhos do cliente, com espaço de desconto
    select st.customer_id, st.name, st.phone, st.marketing_consent, st.days_since, st.orders, st.total_spent, st.avg_interval, st.rfm_segment,
           st.top_brands, st.top_sizes, st.top_categories, null, null, null, 'oferta', 'Peças paradas da marca e do tamanho que compra, com margem para condição especial', 3,
           (select jsonb_agg(jsonb_build_object('id', sk.id, 'nome', sk.name, 'sku', sk.sku, 'tamanho', sk.size, 'preco', sk.sale_price, 'qtd', sk.qty,
                   'desconto_maximo_pct', greatest(0, round(100 * (1 - sk.cost_price / (sk.sale_price * (1 - o.marketing_min_margin_pct / 100))), 1))))
              from (select * from stock sk where coalesce(sk.last_sale, sk.created_at) < now() - make_interval(days => o.stale_stock_days)
                      and sk.cost_price is not null and sk.sale_price > 0 and sk.cost_price < sk.sale_price * (1 - o.marketing_min_margin_pct / 100)
                      and sk.brand_id in (select (b ->> 'id')::uuid from jsonb_array_elements(st.top_brands) b)
                      and (sk.size is null or sk.size in (select z ->> 'nome' from jsonb_array_elements(st.top_sizes) z))
                    order by sk.qty desc limit 3) sk)
      from st
     where can_stock and v_has_stock
  )
  select jsonb_build_object('today', t, 'estoque_disponivel', case when can_stock then v_has_stock end,
    'oportunidades', coalesce((select jsonb_agg(row_to_json(w)::jsonb order by w.priority, w.total_spent desc) from (
       select ws.customer_id, ws.name, ws.phone, ws.marketing_consent, ws.days_since, ws.orders, ws.total_spent, ws.rfm_segment, ws.kind, ws.reason, ws.priority,
              ws.produtos, ws.top_brands, ws.top_sizes, ws.top_categories,
              exists (select 1 from crm_tasks ct where ct.customer_id = ws.customer_id and ct.status = 'pendente' and (ct.kind = ws.kind or ct.source = 'fila')) as tem_tarefa
         from with_stock ws
        where ws.kind not in ('novidades','oferta') or (ws.produtos is not null and jsonb_array_length(ws.produtos) > 0)
        order by ws.priority, ws.total_spent desc limit p_limit) w), '[]'::jsonb))
  );
end $$;

-- Fila diária: cria tarefas (idempotente no dia) a partir das oportunidades + aniversários do mês
create or replace function public.generate_crm_queue(p_org uuid, p_max int default 30)
returns int language plpgsql security invoker set search_path = public as $$
declare v jsonb; t date; n int := 0; x jsonb; v_seller uuid; v_bday int;
begin
  if not has_perm(p_org, 'crm', 'create') then raise exception 'Sem permissão.' using errcode = '42501'; end if;
  t := (now() at time zone (select timezone from organizations where id = p_org))::date;
  v := get_crm_opportunities(p_org, 500);
  for x in select * from jsonb_array_elements(v -> 'oportunidades') loop
    exit when n >= p_max;
    continue when (x ->> 'tem_tarefa')::boolean
      or exists (select 1 from crm_tasks where customer_id = (x ->> 'customer_id')::uuid and source = 'fila' and due_date = t);
    select salesperson_id into v_seller from sales where customer_id = (x ->> 'customer_id')::uuid and salesperson_id is not null order by sold_at desc limit 1;
    insert into crm_tasks (org_id, customer_id, kind, due_date, seller_id, reason, suggested_products, source)
    values (p_org, (x ->> 'customer_id')::uuid, x ->> 'kind', t, v_seller, x ->> 'reason', x -> 'produtos', 'fila')
    on conflict do nothing;
    if found then n := n + 1; end if;
  end loop;
  -- Mês de aniversário da criança (dado opcional com consentimento do responsável)
  insert into crm_tasks (org_id, customer_id, kind, due_date, reason, source)
  select distinct p_org, ch.customer_id, 'aniversario', t, 'Aniversário de criança neste mês: lembrete com sugestão de presente', 'fila'
    from customer_children ch join customers c on c.id = ch.customer_id
   where ch.org_id = p_org and c.anonymized_at is null and extract(month from ch.birth_month) = extract(month from t)
     and not exists (select 1 from crm_tasks ct where ct.customer_id = ch.customer_id and ct.kind = 'aniversario' and date_trunc('month', ct.due_date) = date_trunc('month', t))
  on conflict do nothing;
  get diagnostics v_bday = row_count;
  return n + v_bday;
end $$;

-- Painel do CRM
create or replace function public.get_crm_overview(p_org uuid)
returns jsonb language plpgsql stable security invoker set search_path = public as $$
declare t date;
begin
  if not has_perm(p_org, 'crm', 'view') then raise exception 'Sem permissão.' using errcode = '42501'; end if;
  t := (now() at time zone (select timezone from organizations where id = p_org))::date;
  return (
  with st as (select * from crm_customer_stats(p_org))
  select jsonb_build_object(
    'clientes', (select count(*) from st), 'com_compra', (select count(*) from st where orders > 0),
    'com_consentimento', (select count(*) from st where marketing_consent),
    'segmentos', (select jsonb_object_agg(s, n) from (select unnest(segments) s, count(*) n from st group by 1) x),
    'rfm', coalesce((select jsonb_object_agg(rfm_segment, jsonb_build_object('clientes', n, 'valor', v)) from (select rfm_segment, count(*) n, round(sum(total_spent), 2) v from st group by 1) x), '{}'::jsonb),
    'rfm_matriz', coalesce((select jsonb_agg(jsonb_build_object('r', r_score, 'f', f_score, 'n', n)) from (select r_score, f_score, count(*) n from st where orders > 0 group by 1, 2) x), '[]'::jsonb),
    'recorrencia', (select round(100.0 * count(*) filter (where orders >= 2) / nullif(count(*) filter (where orders >= 1), 0), 1) from st),
    'ltv_medio', (select round(avg(total_spent), 2) from st where orders > 0),
    'ticket_medio', (select round(sum(total_spent) / nullif(sum(orders), 0), 2) from st),
    'intervalo_medio', (select round(avg(avg_interval), 0) from st where avg_interval is not null),
    'novos_30d', (select count(*) from st where registered_on > t - 30),
    'tarefas', jsonb_build_object(
       'hoje', (select count(*) from crm_tasks where org_id = p_org and status = 'pendente' and due_date = t),
       'atrasadas', (select count(*) from crm_tasks where org_id = p_org and status = 'pendente' and due_date < t),
       'feitas_7d', (select count(*) from crm_tasks where org_id = p_org and status in ('feita','sem_resposta') and done_at >= now() - interval '7 days')),
    'vendas_com_cliente_pct', (select round(100.0 * count(*) filter (where customer_id is not null) / nullif(count(*), 0), 1) from sales
        where org_id = p_org and status = 'concluida' and sold_at >= now() - interval '90 days'),
    'faixas_gasto', coalesce((select jsonb_agg(jsonb_build_object('faixa', fx, 'clientes', n, 'valor', v) order by o) from (
        select case when total_spent < 200 then 'Até R$ 199' when total_spent < 500 then 'R$ 200 a 499' when total_spent < 1000 then 'R$ 500 a 999'
                    when total_spent < 2000 then 'R$ 1.000 a 1.999' else 'R$ 2.000 ou mais' end fx,
               case when total_spent < 200 then 1 when total_spent < 500 then 2 when total_spent < 1000 then 3 when total_spent < 2000 then 4 else 5 end o,
               count(*) n, round(sum(total_spent), 2) v from st where orders > 0 group by 1, 2) x), '[]'::jsonb)
  ));
end $$;

-- ---------------------------------------------------------------------
-- Importação de clientes com deduplicação (telefone ou e-mail)
-- p_rows: [{name, phone, email, city, channel_name, registered_on, consent (bool), consent_at, brands[], sizes[], categories[], notes, instagram}]
-- p_mode: 'mesclar' (completa campos vazios) | 'ignorar' (pula existentes)
-- ---------------------------------------------------------------------
create or replace function public.import_customers(p_org uuid, p_rows jsonb, p_mode text default 'mesclar', p_file text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_batch uuid; x jsonb; v_id uuid; v_phone text; v_email text; v_ch uuid; v_brands uuid[]; v_created int := 0; v_merged int := 0; v_skipped int := 0;
  v_errors jsonb := '[]'::jsonb; i int := 0; b text;
begin
  if not has_perm(p_org, 'crm.importacao', 'create') then raise exception 'Sem permissão para importar clientes.' using errcode = '42501'; end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 10000 then raise exception 'Envie até 10.000 clientes por arquivo.' using errcode = '22023'; end if;
  insert into import_batches (org_id, module, source, file_name, total_rows, options)
  values (p_org, 'crm', 'planilha', coalesce(p_file, 'clientes'), jsonb_array_length(p_rows), jsonb_build_object('tipo', 'clientes', 'modo', p_mode)) returning id into v_batch;
  for x in select * from jsonb_array_elements(p_rows) loop
    i := i + 1;
    begin
      if coalesce(trim(x ->> 'name'), '') = '' or char_length(trim(x ->> 'name')) < 2 then raise exception 'Nome ausente.'; end if;
      v_phone := nullif(regexp_replace(coalesce(x ->> 'phone', ''), '\D', '', 'g'), '');
      if v_phone is not null and length(v_phone) between 10 and 11 then v_phone := '55' || v_phone; end if;
      v_email := nullif(lower(trim(coalesce(x ->> 'email', ''))), '');
      if v_email is not null and v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'E-mail inválido: %', v_email; end if;
      v_id := null;
      if v_phone is not null then
        select id into v_id from customers where org_id = p_org and anonymized_at is null
           and (phone_digits = v_phone or phone_digits = substr(v_phone, 3) or '55' || phone_digits = v_phone) limit 1;
      end if;
      if v_id is null and v_email is not null then select id into v_id from customers where org_id = p_org and anonymized_at is null and email_lower = v_email limit 1; end if;
      v_ch := null;
      if nullif(trim(x ->> 'channel_name'), '') is not null then
        select id into v_ch from sales_channels where org_id = p_org and lower(name) = lower(trim(x ->> 'channel_name'));
      end if;
      v_brands := '{}';
      for b in select jsonb_array_elements_text(coalesce(x -> 'brands', '[]'::jsonb)) loop
        v_brands := v_brands || coalesce((select id from brands where org_id = p_org and lower(name) = lower(trim(b))), null::uuid);
      end loop;
      v_brands := array_remove(v_brands, null);
      if v_id is null then
        insert into customers (org_id, name, phone, email, city, instagram, notes, source_channel_id, registered_on, preferred_brand_ids, usual_sizes, interest_categories, import_batch_id)
        values (p_org, trim(x ->> 'name'), nullif(trim(x ->> 'phone'), ''), v_email, nullif(trim(x ->> 'city'), ''), nullif(trim(x ->> 'instagram'), ''), nullif(trim(x ->> 'notes'), ''), v_ch,
                coalesce(nullif(x ->> 'registered_on', '')::date, (now() at time zone 'America/Sao_Paulo')::date), v_brands,
                coalesce((select array_agg(trim(z)) from jsonb_array_elements_text(coalesce(x -> 'sizes', '[]'::jsonb)) z), '{}'),
                coalesce((select array_agg(trim(z)) from jsonb_array_elements_text(coalesce(x -> 'categories', '[]'::jsonb)) z), '{}'), v_batch)
        returning id into v_id;
        v_created := v_created + 1;
      elsif p_mode = 'ignorar' then
        v_skipped := v_skipped + 1; continue;
      else
        update customers set email = coalesce(email, v_email), city = coalesce(city, nullif(trim(x ->> 'city'), '')), phone = coalesce(phone, nullif(trim(x ->> 'phone'), '')),
               instagram = coalesce(instagram, nullif(trim(x ->> 'instagram'), '')), source_channel_id = coalesce(source_channel_id, v_ch),
               notes = coalesce(notes, nullif(trim(x ->> 'notes'), '')),
               preferred_brand_ids = case when cardinality(preferred_brand_ids) = 0 then v_brands else preferred_brand_ids end,
               usual_sizes = case when cardinality(usual_sizes) = 0 then coalesce((select array_agg(trim(z)) from jsonb_array_elements_text(coalesce(x -> 'sizes', '[]'::jsonb)) z), '{}') else usual_sizes end,
               interest_categories = case when cardinality(interest_categories) = 0 then coalesce((select array_agg(trim(z)) from jsonb_array_elements_text(coalesce(x -> 'categories', '[]'::jsonb)) z), '{}') else interest_categories end
         where id = v_id;
        v_merged := v_merged + 1;
      end if;
      -- Consentimento só entra com informação explícita na planilha (sim/não); vazio não vira consentimento
      if x ? 'consent' and x ->> 'consent' in ('true','false') then
        insert into customer_consents (org_id, customer_id, channel, purpose, granted, source, evidence, recorded_at)
        values (p_org, v_id, 'whatsapp', 'marketing', (x ->> 'consent')::boolean, 'importacao', 'Planilha ' || coalesce(p_file, ''),
                coalesce(nullif(x ->> 'consent_at', '')::timestamptz, now()));
      end if;
    exception when others then
      v_errors := v_errors || jsonb_build_array(jsonb_build_object('linha', i, 'erro', sqlerrm));
    end;
  end loop;
  update import_batches set created_count = v_created, skipped_count = v_skipped + v_merged, error_count = jsonb_array_length(v_errors), errors = v_errors where id = v_batch;
  return jsonb_build_object('criados', v_created, 'mesclados', v_merged, 'ignorados', v_skipped, 'erros', v_errors);
end $$;

-- Cliente único por telefone para cadastro manual (evita duplicar ao cadastrar)
create or replace function public.find_customer_duplicate(p_org uuid, p_phone text, p_email text, p_except uuid default null)
returns uuid language sql stable security invoker set search_path = public as $$
  select id from customers where org_id = p_org and anonymized_at is null and (p_except is null or id <> p_except)
     and ((nullif(regexp_replace(coalesce(p_phone, ''), '\D', '', 'g'), '') is not null and right(phone_digits, 11) = right(regexp_replace(p_phone, '\D', '', 'g'), 11))
       or (nullif(lower(trim(coalesce(p_email, ''))), '') is not null and email_lower = lower(trim(p_email)))) limit 1
$$;

revoke execute on function public.seed_crm_permissions(uuid) from public;
do $$ begin if exists (select 1 from pg_roles where rolname = 'anon') then
  execute 'revoke execute on function public.seed_crm_permissions(uuid) from anon, authenticated';
  execute 'revoke execute on function public.crm_customer_stats(uuid), public.get_crm_opportunities(uuid, int), public.generate_crm_queue(uuid, int), public.get_crm_overview(uuid), public.import_customers(uuid, jsonb, text, text), public.redeem_loyalty(uuid, text, numeric, uuid, uuid, text), public.loyalty_balance(uuid), public.customer_consent_status(uuid), public.find_customer_duplicate(uuid, text, text, uuid) from anon';
end if; end $$;
