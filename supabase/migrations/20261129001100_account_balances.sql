-- =====================================================================
-- 0011: Saldo por conta (saldo inicial + pagamentos + transferências)
-- =====================================================================
create or replace function public.account_balances(p_org uuid, p_until date default null)
returns table (id uuid, name text, type public.account_type, active boolean, opening_balance numeric,
               entradas numeric, saidas numeric, transf_in numeric, transf_out numeric, saldo numeric, ultimo_movimento date)
language sql stable security invoker set search_path = public as $$
  select a.id, a.name, a.type, a.active, a.opening_balance,
         coalesce(p.inn, 0), coalesce(p.out, 0), coalesce(ti.v, 0), coalesce(tout.v, 0),
         a.opening_balance + coalesce(p.inn, 0) - coalesce(p.out, 0) + coalesce(ti.v, 0) - coalesce(tout.v, 0),
         greatest(p.last, ti.last, tout.last)
    from financial_accounts a
    left join lateral (
      select sum(fp.total_paid) filter (where e.kind = 'receber') inn, sum(fp.total_paid) filter (where e.kind = 'pagar') out, max(fp.paid_at) last
        from financial_payments fp join financial_entries e on e.id = fp.entry_id
       where fp.account_id = a.id and (p_until is null or fp.paid_at <= p_until)) p on true
    left join lateral (select sum(amount) v, max(transfer_date) last from account_transfers t
                        where t.to_account_id = a.id and (p_until is null or t.transfer_date <= p_until)) ti on true
    left join lateral (select sum(amount) v, max(transfer_date) last from account_transfers t
                        where t.from_account_id = a.id and (p_until is null or t.transfer_date <= p_until)) tout on true
   where a.org_id = p_org and public.has_perm(p_org, 'financeiro', 'view')
   order by a.active desc, a.name;
$$;
revoke execute on function public.account_balances(uuid, date) from public;
grant execute on function public.account_balances(uuid, date) to authenticated;
