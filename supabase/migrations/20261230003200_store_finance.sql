-- =====================================================================
-- v0.24.0 — Gestor financeiro da loja
--
--  * grupos de contas (Despesas fixas, Produtos, Colaboradores…) sobre as categorias que já existem;
--  * vendas do dia (maquininhas bruto/líquido e dinheiro), base do balanço;
--  * funções de leitura: contas por mês, fornecedores, balanço anual e contas a vencer (para as IAs).
-- Só acrescenta: nenhuma tabela, coluna ou dado é apagado ou renomeado.
-- =====================================================================

create table public.financial_groups (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references public.organizations(id) on delete cascade,
  name        text not null check (char_length(trim(name)) between 2 and 80),
  dre_group   public.dre_group not null default 'despesa_fixa',
  position    integer not null default 0,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (org_id, name)
);
comment on table public.financial_groups is 'Grupos das contas da loja (ex.: Despesas fixas). Cada linha do grupo é uma financial_categories com group_id.';

alter table public.financial_categories
  add column group_id uuid references public.financial_groups(id) on delete set null,
  add column position integer not null default 0;
create index financial_categories_group_idx on public.financial_categories(group_id);

create table public.daily_sales (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references public.organizations(id) on delete cascade,
  unit_id     uuid references public.units(id) on delete set null,
  day         date not null,
  card_gross  numeric(14,2) not null default 0 check (card_gross >= 0),
  card_net    numeric(14,2) not null default 0 check (card_net >= 0),
  cash        numeric(14,2) not null default 0 check (cash >= 0),
  worked      boolean not null default true,
  notes       text check (char_length(notes) <= 500),
  created_by  uuid default auth.uid(),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint daily_sales_net_check check (card_net <= card_gross),
  constraint daily_sales_day_key unique nulls not distinct (org_id, unit_id, day)
);
comment on table public.daily_sales is 'Vendas de cada dia: maquininhas bruto e líquido (crédito/débito/pix) e dinheiro. Uma linha por dia. Para gravar em lote use a função save_daily_sales.';

-- Com uma única unidade ativa, o dia sempre pertence a ela (evita o mesmo dia lançado duas vezes, com e sem unidade).
create or replace function public.tg_daily_sales_unit()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_units uuid[];
begin
  if new.unit_id is null then
    select array_agg(id) into v_units from units where org_id = new.org_id and active;
    if array_length(v_units, 1) = 1 then new.unit_id := v_units[1]; end if;
  elsif not exists (select 1 from units where id = new.unit_id and org_id = new.org_id) then
    raise exception 'Unidade inválida.' using errcode = '22023';
  end if;
  return new;
end $$;
create trigger daily_sales_unit before insert or update on public.daily_sales
  for each row execute function public.tg_daily_sales_unit();

-- O grupo precisa ser da mesma empresa da categoria.
create or replace function public.tg_category_group_check()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.group_id is not null and not exists (select 1 from financial_groups where id = new.group_id and org_id = new.org_id) then
    raise exception 'Grupo inválido.' using errcode = '22023';
  end if;
  return new;
end $$;
create trigger financial_categories_group before insert or update of group_id, org_id on public.financial_categories
  for each row execute function public.tg_category_group_check();

do $$
declare t text;
begin
  foreach t in array array['financial_groups', 'daily_sales'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create trigger %I_updated_at before update on public.%I for each row execute function public.tg_set_updated_at()', t, t);
    execute format('create trigger %I_audit after insert or update or delete on public.%I for each row execute function public.tg_audit()', t, t);
    execute format('create policy %I_select on public.%I for select to authenticated using (public.has_perm(org_id, ''financeiro'', ''view''))', t, t);
    execute format('create policy %I_insert on public.%I for insert to authenticated with check (public.has_perm(org_id, ''financeiro'', ''create''))', t, t);
    execute format('create policy %I_update on public.%I for update to authenticated using (public.has_perm(org_id, ''financeiro'', ''edit'')) with check (public.has_perm(org_id, ''financeiro'', ''edit''))', t, t);
    execute format('create policy %I_delete on public.%I for delete to authenticated using (public.has_perm(org_id, ''financeiro'', ''delete''))', t, t);
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- Vendas do dia: grava um ou vários dias; dia já lançado é corrigido.
-- p_rows: [{"day":"2026-12-30","card_gross":1500,"card_net":1430.5,"cash":200,"worked":true,"notes":""}]
-- ---------------------------------------------------------------------
create or replace function public.save_daily_sales(p_org uuid, p_rows jsonb, p_unit uuid default null)
returns integer language plpgsql security invoker set search_path = public as $$
declare
  r jsonb; n integer := 0; v_unit uuid := p_unit; v_units uuid[];
  v_day date; v_gross numeric; v_net numeric; v_cash numeric;
begin
  if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) = 0 then
    raise exception 'Envie ao menos um dia.' using errcode = '22023';
  end if;
  if jsonb_array_length(p_rows) > 1000 then raise exception 'Envie até 1.000 dias por vez.' using errcode = '22023'; end if;
  if v_unit is null then
    select array_agg(id) into v_units from units where org_id = p_org and active;
    if array_length(v_units, 1) = 1 then v_unit := v_units[1]; end if;
  end if;
  for r in select * from jsonb_array_elements(p_rows) loop
    v_day := (r ->> 'day')::date;
    v_gross := coalesce((r ->> 'card_gross')::numeric, 0);
    v_net := coalesce((r ->> 'card_net')::numeric, 0);
    v_cash := coalesce((r ->> 'cash')::numeric, 0);
    if v_day is null then raise exception 'Informe a data do dia.' using errcode = '22023'; end if;
    if v_gross < 0 or v_net < 0 or v_cash < 0 then raise exception 'Valores não podem ser negativos (dia %).', to_char(v_day, 'DD/MM/YYYY') using errcode = '22023'; end if;
    if v_net > v_gross then raise exception 'O líquido das maquininhas não pode ser maior que o bruto (dia %).', to_char(v_day, 'DD/MM/YYYY') using errcode = '22023'; end if;
    if v_gross > 0 and (r ->> 'card_net') is null then raise exception 'Informe também o valor líquido das maquininhas (dia %).', to_char(v_day, 'DD/MM/YYYY') using errcode = '22023'; end if;
    insert into daily_sales (org_id, unit_id, day, card_gross, card_net, cash, worked, notes)
    values (p_org, v_unit, v_day, v_gross, v_net, v_cash, coalesce((r ->> 'worked')::boolean, true), nullif(trim(r ->> 'notes'), ''))
    on conflict on constraint daily_sales_day_key do update
      set card_gross = excluded.card_gross, card_net = excluded.card_net, cash = excluded.cash,
          worked = excluded.worked, notes = excluded.notes;
    n := n + 1;
  end loop;
  return n;
end $$;
comment on function public.save_daily_sales(uuid, jsonb, uuid) is 'Grava vendas do dia em lote (maquininhas bruto/líquido e dinheiro). Dia já lançado é corrigido.';

-- ---------------------------------------------------------------------
-- Contas da loja por categoria e mês.
-- Pago = pela data do pagamento (com juros, multa e desconto). Em aberto = pelo vencimento.
-- ---------------------------------------------------------------------
create or replace function public.get_store_accounts(p_org uuid, p_unit uuid, p_from date, p_to date)
returns table (category_id uuid, month date, paid numeric, open numeric)
language plpgsql stable security invoker set search_path = public as $$
begin
  if not has_perm(p_org, 'financeiro', 'view') then raise exception 'Você não tem permissão para ver o financeiro.' using errcode = '42501'; end if;
  return query
  select x.category_id, x.month, sum(x.paid)::numeric, sum(x.open)::numeric from (
    select e.category_id, date_trunc('month', p.paid_at)::date as month, p.total_paid as paid, 0::numeric as open
      from financial_payments p join financial_entries e on e.id = p.entry_id
     where e.org_id = p_org and e.kind = 'pagar' and p.paid_at between p_from and p_to
       and (p_unit is null or e.unit_id = p_unit or e.unit_id is null)
    union all
    select e.category_id, date_trunc('month', e.due_date)::date, 0, e.amount - coalesce(e.paid_amount, 0)
      from financial_entries e
     where e.org_id = p_org and e.kind = 'pagar' and e.status in ('pendente', 'parcial') and e.due_date between p_from and p_to
       and (p_unit is null or e.unit_id = p_unit or e.unit_id is null)
  ) x group by 1, 2;
end $$;
comment on function public.get_store_accounts(uuid, uuid, date, date) is 'Contas da loja por categoria e mês: pago (data do pagamento) e em aberto (vencimento).';

-- ---------------------------------------------------------------------
-- Fornecedores: pago, vencido, a vencer e próximo vencimento.
-- ---------------------------------------------------------------------
create or replace function public.get_supplier_totals(p_org uuid, p_unit uuid, p_today date)
returns table (supplier_id uuid, paid numeric, overdue numeric, upcoming numeric, open_count integer, next_due date, next_amount numeric)
language plpgsql stable security invoker set search_path = public as $$
begin
  if not has_perm(p_org, 'financeiro', 'view') then raise exception 'Você não tem permissão para ver o financeiro.' using errcode = '42501'; end if;
  return query
  with e as (
    select f.id, f.supplier_id as sid, f.status, f.due_date, f.amount - coalesce(f.paid_amount, 0) as bal,
           (select coalesce(sum(p.total_paid), 0) from financial_payments p where p.entry_id = f.id) as tot
      from financial_entries f
     where f.org_id = p_org and f.kind = 'pagar' and f.supplier_id is not null and f.status <> 'cancelado'
       and (p_unit is null or f.unit_id = p_unit or f.unit_id is null)
  ), nd as (select e.sid, min(e.due_date) as d from e where e.status in ('pendente', 'parcial') and e.due_date >= p_today group by 1)
  select e.sid, sum(e.tot)::numeric,
         coalesce(sum(e.bal) filter (where e.status in ('pendente', 'parcial') and e.due_date < p_today), 0)::numeric,
         coalesce(sum(e.bal) filter (where e.status in ('pendente', 'parcial') and e.due_date >= p_today), 0)::numeric,
         (count(*) filter (where e.status in ('pendente', 'parcial')))::integer,
         nd.d, sum(e.bal) filter (where e.status in ('pendente', 'parcial') and e.due_date = nd.d)::numeric
    from e left join nd on nd.sid = e.sid group by e.sid, nd.d;
end $$;

-- ---------------------------------------------------------------------
-- Balanço da loja: um registro por mês, de dezembro do ano anterior (para a evolução de janeiro) a dezembro.
-- ---------------------------------------------------------------------
create or replace function public.get_store_balance(p_org uuid, p_unit uuid, p_year integer)
returns table (month date, card_gross numeric, card_net numeric, cash numeric, days_worked integer, days_filled integer, paid numeric, open numeric)
language plpgsql stable security invoker set search_path = public as $$
declare v_from date := make_date(p_year - 1, 12, 1); v_to date := make_date(p_year, 12, 31);
begin
  if not has_perm(p_org, 'financeiro', 'view') then raise exception 'Você não tem permissão para ver o financeiro.' using errcode = '42501'; end if;
  return query
  with m as (select generate_series(v_from, v_to, interval '1 month')::date as mm),
  s as (
    select date_trunc('month', d.day)::date as mm, sum(d.card_gross) g, sum(d.card_net) n, sum(d.cash) c,
           count(distinct d.day) filter (where d.worked) w, count(distinct d.day) f
      from daily_sales d where d.org_id = p_org and d.day between v_from and v_to and (p_unit is null or d.unit_id = p_unit or d.unit_id is null)
     group by 1
  ),
  a as (select x.month as mm, sum(x.paid) p, sum(x.open) o from get_store_accounts(p_org, p_unit, v_from, v_to) x group by 1)
  select m.mm, coalesce(s.g, 0)::numeric, coalesce(s.n, 0)::numeric, coalesce(s.c, 0)::numeric, coalesce(s.w, 0)::integer, coalesce(s.f, 0)::integer,
         coalesce(a.p, 0)::numeric, coalesce(a.o, 0)::numeric
    from m left join s on s.mm = m.mm left join a on a.mm = m.mm order by m.mm;
end $$;
comment on function public.get_store_balance(uuid, uuid, integer) is 'Balanço da loja por mês: vendas (maquininhas bruto/líquido, dinheiro), dias trabalhados, saídas pagas e em aberto.';

-- ---------------------------------------------------------------------
-- Alertas de pagamento para o Muse e outras IAs: vencidas, de hoje e dos próximos dias.
-- ---------------------------------------------------------------------
create or replace function public.contas_a_vencer(p_org uuid, p_dias integer default 7)
returns table (id uuid, situacao text, vencimento date, dias integer, descricao text, fornecedor text, conta text,
               valor_em_aberto numeric, linha_digitavel text, tem_boleto_anexado boolean)
language plpgsql stable security invoker set search_path = public as $$
declare v_today date;
begin
  if not has_perm(p_org, 'financeiro', 'view') then raise exception 'Você não tem permissão para ver o financeiro.' using errcode = '42501'; end if;
  select (now() at time zone o.timezone)::date into v_today from organizations o where o.id = p_org;
  return query
  select v.id, case when v.due_date < v_today then 'vencida' when v.due_date = v_today then 'vence hoje' else 'a vencer' end,
         v.due_date, v.due_date - v_today, v.description, coalesce(v.supplier_name, v.counterparty), v.category_name,
         v.open_amount::numeric, v.barcode, v.attachments_count > 0
    from v_financial_entries v
   where v.org_id = p_org and v.kind = 'pagar' and v.status in ('pendente', 'parcial')
     and v.due_date <= v_today + least(greatest(coalesce(p_dias, 7), 0), 365)
   order by v.due_date, v.description;
end $$;
comment on function public.contas_a_vencer(uuid, integer) is 'Contas e boletos vencidos, de hoje e dos próximos N dias (padrão 7), com valor e linha digitável. Use para lembrar pagamentos.';

-- Só pessoas logadas (e chaves de API) executam.
do $$
declare f text;
begin
  foreach f in array array['save_daily_sales(uuid, jsonb, uuid)', 'get_store_accounts(uuid, uuid, date, date)', 'get_supplier_totals(uuid, uuid, date)',
                           'get_store_balance(uuid, uuid, integer)', 'contas_a_vencer(uuid, integer)'] loop
    execute format('revoke execute on function public.%s from public', f);
    execute format('grant execute on function public.%s to authenticated', f);
    if exists (select 1 from pg_roles where rolname = 'anon') then execute format('revoke execute on function public.%s from anon', f); end if;
    if exists (select 1 from pg_roles where rolname = 'service_role') then execute format('grant execute on function public.%s to service_role', f); end if;
  end loop;
end $$;
revoke execute on function public.tg_daily_sales_unit(), public.tg_category_group_check() from public;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke execute on function public.tg_daily_sales_unit(), public.tg_category_group_check() from anon, authenticated';
    execute 'revoke all on public.financial_groups, public.daily_sales from anon';
  end if;
end $$;
grant select, insert, update, delete on public.financial_groups, public.daily_sales to authenticated;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    execute 'grant select, insert, update, delete on public.financial_groups, public.daily_sales to service_role';
  end if;
end $$;
