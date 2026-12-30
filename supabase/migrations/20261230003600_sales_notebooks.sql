-- =====================================================================
-- Controles de vendas à parte ("cadernos"): anotação de vendas por dia de uma
-- pessoa da equipe. NÃO entram em vendas, balanço, resultado nem previsões.
-- O nome de cada controle é um dado da loja (aparece no menu).
-- =====================================================================
insert into public.permission_catalog (key, module, label, description, sort_order) values
  ('controles', 'financeiro', 'Controles de vendas à parte', 'Cadernos de vendas da equipe, separados do financeiro', 21)
on conflict (key) do nothing;

create table public.sales_notebooks (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references public.organizations(id) on delete cascade,
  name        text not null check (char_length(trim(name)) between 2 and 60),
  position    integer not null default 0,
  active      boolean not null default true,
  created_by  uuid default auth.uid(),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (org_id, name),
  unique (id, org_id)
);
create table public.sales_notebook_days (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null,
  notebook_id uuid not null,
  day         date not null,
  amount      numeric(14,2) not null check (amount >= 0),
  notes       text check (char_length(notes) <= 500),
  created_by  uuid default auth.uid(),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint sales_notebook_days_day_key unique (notebook_id, day),
  -- O dia é sempre da mesma empresa do controle
  foreign key (notebook_id, org_id) references public.sales_notebooks(id, org_id) on delete cascade
);
create index sales_notebook_days_org_idx on public.sales_notebook_days (org_id);
comment on table public.sales_notebooks is 'Controles de vendas à parte (caderno de alguém da equipe). Não entram em vendas, balanço nem resultado.';
comment on table public.sales_notebook_days is 'Valor anotado em cada dia de um controle à parte. Para gravar em lote use save_notebook_days. Não confundir com daily_sales, que é a venda oficial da loja.';

do $$
declare t text;
begin
  foreach t in array array['sales_notebooks', 'sales_notebook_days'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create trigger %I_updated_at before update on public.%I for each row execute function public.tg_set_updated_at()', t, t);
    execute format('create trigger %I_audit after insert or update or delete on public.%I for each row execute function public.tg_audit()', t, t);
    execute format('create policy %I_select on public.%I for select to authenticated using (public.has_perm(org_id, ''controles'', ''view''))', t, t);
    execute format('create policy %I_insert on public.%I for insert to authenticated with check (public.has_perm(org_id, ''controles'', ''create''))', t, t);
    execute format('create policy %I_update on public.%I for update to authenticated using (public.has_perm(org_id, ''controles'', ''edit'')) with check (public.has_perm(org_id, ''controles'', ''edit''))', t, t);
    execute format('create policy %I_delete on public.%I for delete to authenticated using (public.has_perm(org_id, ''controles'', ''delete''))', t, t);
  end loop;
end $$;

-- Grava um ou vários dias; dia já lançado é corrigido. p_rows: [{"day":"2026-12-30","amount":1500,"notes":""}]
create or replace function public.save_notebook_days(p_notebook uuid, p_rows jsonb)
returns integer language plpgsql security invoker set search_path = public as $$
declare v_org uuid; r jsonb; n integer := 0;
begin
  select org_id into v_org from sales_notebooks where id = p_notebook;
  if not found then raise exception 'Controle não encontrado ou sem permissão.' using errcode = 'P0002'; end if;
  if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) = 0 then raise exception 'Envie ao menos um dia.' using errcode = '22023'; end if;
  if jsonb_array_length(p_rows) > 1000 then raise exception 'Envie até 1.000 dias por vez.' using errcode = '22023'; end if;
  for r in select * from jsonb_array_elements(p_rows) loop
    if (r ->> 'day') is null or (r ->> 'amount') is null then raise exception 'Informe o dia e o valor.' using errcode = '22023'; end if;
    if (r ->> 'amount')::numeric < 0 then raise exception 'O valor não pode ser negativo (dia %).', to_char((r ->> 'day')::date, 'DD/MM/YYYY') using errcode = '22023'; end if;
    insert into sales_notebook_days (org_id, notebook_id, day, amount, notes)
    values (v_org, p_notebook, (r ->> 'day')::date, (r ->> 'amount')::numeric, nullif(trim(r ->> 'notes'), ''))
    on conflict on constraint sales_notebook_days_day_key do update set amount = excluded.amount, notes = excluded.notes;
    n := n + 1;
  end loop;
  return n;
end $$;

-- Total de cada mês de um controle.
create or replace function public.get_notebook_months(p_notebook uuid)
returns table (month date, total numeric, days integer, best numeric)
language sql stable security invoker set search_path = public as $$
  select date_trunc('month', d.day)::date, sum(d.amount), count(*) filter (where d.amount > 0)::integer, max(d.amount)
    from sales_notebook_days d where d.notebook_id = p_notebook group by 1 order by 1;
$$;

do $$
declare f text;
begin
  foreach f in array array['save_notebook_days(uuid, jsonb)', 'get_notebook_months(uuid)'] loop
    execute format('revoke execute on function public.%s from public', f);
    execute format('grant execute on function public.%s to authenticated', f);
    if exists (select 1 from pg_roles where rolname = 'anon') then execute format('revoke execute on function public.%s from anon', f); end if;
    if exists (select 1 from pg_roles where rolname = 'service_role') then execute format('grant execute on function public.%s to service_role', f); end if;
  end loop;
  grant select, insert, update, delete on public.sales_notebooks, public.sales_notebook_days to authenticated;
  if exists (select 1 from pg_roles where rolname = 'anon') then revoke all on public.sales_notebooks, public.sales_notebook_days from anon; end if;
  if exists (select 1 from pg_roles where rolname = 'service_role') then grant select, insert, update, delete on public.sales_notebooks, public.sales_notebook_days to service_role; end if;
end $$;
