-- =====================================================================
-- v0.25.0 — ERP da loja: vendas consolidadas por mês, compras por fornecedor e conferência
--
--  * get_store_balance passa a devolver também as vendas lançadas como total do mês (monthly_net)
--    e outras entradas (other_in). As colunas anteriores continuam iguais;
--  * get_supplier_months: pago e a pagar por fornecedor e mês;
--  * get_finance_checks: lançamentos que merecem conferência.
-- Nenhuma tabela ou dado é alterado.
-- =====================================================================

drop function public.get_store_balance(uuid, uuid, integer);
create function public.get_store_balance(p_org uuid, p_unit uuid, p_year integer)
returns table (month date, card_gross numeric, card_net numeric, cash numeric, days_worked integer, days_filled integer, paid numeric, open numeric,
               monthly_net numeric, other_in numeric)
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
  a as (select x.month as mm, sum(x.paid) p, sum(x.open) o from get_store_accounts(p_org, p_unit, v_from, v_to) x group by 1),
  r as (
    select date_trunc('month', p.paid_at)::date as mm,
           sum(p.total_paid) filter (where c.name = 'Vendas') v, sum(p.total_paid) filter (where c.name <> 'Vendas') x
      from financial_payments p join financial_entries e on e.id = p.entry_id join financial_categories c on c.id = e.category_id
     where e.org_id = p_org and e.kind = 'receber' and c.dre_group in ('receita', 'receita_financeira') and p.paid_at between v_from and v_to
       and (p_unit is null or e.unit_id = p_unit or e.unit_id is null)
     group by 1
  )
  select m.mm, coalesce(s.g, 0)::numeric, coalesce(s.n, 0)::numeric, coalesce(s.c, 0)::numeric, coalesce(s.w, 0)::integer, coalesce(s.f, 0)::integer,
         coalesce(a.p, 0)::numeric, coalesce(a.o, 0)::numeric, coalesce(r.v, 0)::numeric, coalesce(r.x, 0)::numeric
    from m left join s on s.mm = m.mm left join a on a.mm = m.mm left join r on r.mm = m.mm order by m.mm;
end $$;
comment on function public.get_store_balance(uuid, uuid, integer) is 'Balanço da loja por mês. Vendas: card_net + cash (dia a dia) ou monthly_net (total do mês lançado na categoria Vendas); use o maior dos dois, nunca a soma.';

create function public.get_supplier_months(p_org uuid, p_unit uuid, p_from date, p_to date)
returns table (supplier_id uuid, month date, paid numeric, open numeric)
language plpgsql stable security invoker set search_path = public as $$
begin
  if not has_perm(p_org, 'financeiro', 'view') then raise exception 'Você não tem permissão para ver o financeiro.' using errcode = '42501'; end if;
  return query
  select x.sid, x.mm, sum(x.p)::numeric, sum(x.o)::numeric from (
    select e.supplier_id sid, date_trunc('month', p.paid_at)::date mm, p.total_paid p, 0::numeric o
      from financial_payments p join financial_entries e on e.id = p.entry_id
     where e.org_id = p_org and e.kind = 'pagar' and e.supplier_id is not null and p.paid_at between p_from and p_to
       and (p_unit is null or e.unit_id = p_unit or e.unit_id is null)
    union all
    select e.supplier_id, date_trunc('month', e.due_date)::date, 0, e.amount - coalesce(e.paid_amount, 0)
      from financial_entries e
     where e.org_id = p_org and e.kind = 'pagar' and e.supplier_id is not null and e.status in ('pendente', 'parcial') and e.due_date between p_from and p_to
       and (p_unit is null or e.unit_id = p_unit or e.unit_id is null)
  ) x group by 1, 2;
end $$;
comment on function public.get_supplier_months(uuid, uuid, date, date) is 'Compras por fornecedor e mês: pago (data do pagamento) e a pagar (vencimento).';

-- Conferência: só aponta; quem decide é a pessoa.
--  total      = conta em aberto cujo valor é a soma exata das outras da mesma linha (coluna TOTAL da planilha lançada como conta)
--  duplicado  = mesma descrição, valor, vencimento, conta e fornecedor
--  sem_conta  = saída sem linha das contas escolhida
create function public.get_finance_checks(p_org uuid)
returns table (id uuid, kind text, description text, category_name text, supplier_name text, amount numeric, due_date date, status text, others integer)
language plpgsql stable security invoker set search_path = public as $$
begin
  if not has_perm(p_org, 'financeiro', 'view') then raise exception 'Você não tem permissão para ver o financeiro.' using errcode = '42501'; end if;
  return query
  with e as (
    select f.id, f.description, f.amount, f.due_date, f.status::text st, f.category_id cid, f.supplier_id sid, f.installment_total it,
           sum(f.amount) over w - f.amount as rest, (count(*) over w)::integer - 1 as n, max(f.due_date) over w as last_due,
           row_number() over (partition by f.kind, f.description, f.amount, f.due_date, f.category_id, f.supplier_id, f.document_number order by f.created_at, f.id) as dup
      from financial_entries f where f.org_id = p_org and f.kind = 'pagar' and f.status <> 'cancelado'
    window w as (partition by f.category_id, f.supplier_id)
  )
  select e.id, k.kind, e.description, c.name, s.name, e.amount::numeric, e.due_date, e.st, e.n
    from e cross join lateral (select case
           when e.cid is null then 'sem_conta'
           when e.dup > 1 then 'duplicado'
           when e.st = 'pendente' and e.n >= 3 and e.due_date = e.last_due and abs(e.amount - e.rest) < 0.02 then 'total' end as kind) k
    left join financial_categories c on c.id = e.cid left join suppliers s on s.id = e.sid
   where k.kind is not null order by k.kind desc, e.amount desc;
end $$;
comment on function public.get_finance_checks(uuid) is 'Lançamentos para conferir: total da planilha lançado como conta, duplicados e saídas sem conta escolhida.';

do $$
declare f text;
begin
  foreach f in array array['get_store_balance(uuid, uuid, integer)', 'get_supplier_months(uuid, uuid, date, date)', 'get_finance_checks(uuid)'] loop
    execute format('revoke execute on function public.%s from public', f);
    execute format('grant execute on function public.%s to authenticated', f);
    if exists (select 1 from pg_roles where rolname = 'anon') then execute format('revoke execute on function public.%s from anon', f); end if;
    if exists (select 1 from pg_roles where rolname = 'service_role') then execute format('grant execute on function public.%s to service_role', f); end if;
  end loop;
end $$;
