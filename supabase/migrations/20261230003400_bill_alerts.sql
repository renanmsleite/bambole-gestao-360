-- =====================================================================
-- v0.25.0 — Avisos de boletos no celular (web push)
--  * push_subscriptions: aparelhos que cada pessoa autorizou (só ela enxerga os seus);
--  * push_keys: par de chaves do servidor, privada cifrada; só o servidor lê;
--  * bill_alerts: um aviso por pessoa e por dia, mesmo se o agendador repetir;
--  * claim_bill_alerts: quem deve ser avisado hoje e do quê (respeita a permissão do financeiro).
-- =====================================================================
create table public.push_subscriptions (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  endpoint   text not null unique check (endpoint like 'https://%' and length(endpoint) <= 1000),
  p256dh     text not null check (length(p256dh) <= 200),
  auth       text not null check (length(auth) <= 100),
  created_at timestamptz not null default now()
);
create index push_subscriptions_user_idx on public.push_subscriptions(user_id);
alter table public.push_subscriptions enable row level security;
create policy push_subscriptions_own_select on public.push_subscriptions for select to authenticated using (user_id = (select auth.uid()));
create policy push_subscriptions_own_delete on public.push_subscriptions for delete to authenticated using (user_id = (select auth.uid()));

create table public.push_keys (
  id          boolean primary key default true check (id),
  public_key  text not null,
  private_key text not null,
  created_at  timestamptz not null default now()
);
alter table public.push_keys enable row level security;

create table public.bill_alerts (
  org_id     uuid not null references public.organizations(id) on delete cascade,
  user_id    uuid not null references auth.users(id) on delete cascade,
  day        date not null,
  created_at timestamptz not null default now(),
  primary key (org_id, user_id, day)
);
alter table public.bill_alerts enable row level security;

-- O mesmo navegador pode trocar de pessoa: o aparelho passa a ser de quem ativou por último.
create function public.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Entre novamente para ativar os avisos.' using errcode = '42501'; end if;
  insert into push_subscriptions (user_id, endpoint, p256dh, auth) values (auth.uid(), p_endpoint, p_p256dh, p_auth)
  on conflict (endpoint) do update set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth, created_at = now();
end $$;

create function public.claim_bill_alerts()
returns table (org_id uuid, user_id uuid, overdue_n integer, overdue_sum numeric, today_n integer, today_sum numeric, soon_n integer, soon_sum numeric, next_day date, bills jsonb)
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
begin
  return query
  with o as (select id, (now() at time zone timezone)::date as today from organizations),
  b as (
    select e.org_id, o.today, e.due_date, e.amount - coalesce(e.paid_amount, 0) as v, coalesce(s.name, e.description) as who
      from financial_entries e join o on o.id = e.org_id left join suppliers s on s.id = e.supplier_id
     where e.kind = 'pagar' and e.status in ('pendente', 'parcial') and e.due_date <= o.today + 3
  ),
  t as (
    select b.org_id, b.today, (count(*) filter (where due_date < today))::integer n0, coalesce(sum(v) filter (where due_date < today), 0) v0,
           (count(*) filter (where due_date = today))::integer n1, coalesce(sum(v) filter (where due_date = today), 0) v1,
           (count(*) filter (where due_date > today))::integer n2, coalesce(sum(v) filter (where due_date > today), 0) v2, min(due_date) filter (where due_date > today) nx,
           (array_agg(jsonb_build_object('who', who, 'amount', v) order by (due_date < today), due_date, v desc))[1:3] top
      from b group by b.org_id, b.today
  ),
  c as (
    insert into bill_alerts (org_id, user_id, day)
    select t.org_id, m.user_id, t.today from t join memberships m on m.org_id = t.org_id and m.active and not m.is_api
     where perm_of(t.org_id, m.user_id, 'financeiro', 'view')
    on conflict do nothing returning bill_alerts.org_id, bill_alerts.user_id
  )
  select c.org_id, c.user_id, t.n0, t.v0::numeric, t.n1, t.v1::numeric, t.n2, t.v2::numeric, t.nx, to_jsonb(t.top) from c join t on t.org_id = c.org_id;
end $$;
comment on function public.claim_bill_alerts() is 'Reserva o aviso de hoje de cada pessoa com acesso ao financeiro: contas vencidas, de hoje e dos próximos 3 dias. Só o servidor executa.';

revoke all on public.push_subscriptions, public.push_keys, public.bill_alerts from public;
revoke execute on function public.save_push_subscription(text, text, text), public.claim_bill_alerts() from public;
revoke all on public.push_subscriptions, public.push_keys, public.bill_alerts from authenticated;
revoke execute on function public.claim_bill_alerts() from authenticated;
grant select, delete on public.push_subscriptions to authenticated;
grant execute on function public.save_push_subscription(text, text, text) to authenticated;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on public.push_subscriptions, public.push_keys, public.bill_alerts from anon';
    execute 'revoke execute on function public.save_push_subscription(text, text, text), public.claim_bill_alerts() from anon';
  end if;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    execute 'grant select, insert, update, delete on public.push_subscriptions, public.push_keys, public.bill_alerts to service_role';
    execute 'grant execute on function public.claim_bill_alerts() to service_role';
  end if;
end $$;
