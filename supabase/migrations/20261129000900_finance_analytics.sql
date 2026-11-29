-- =====================================================================
-- 0009: Financeiro — DRE gerencial, fluxo de caixa projetado,
-- endividamento, visão para inteligência financeira e Central v2
-- Todas SECURITY INVOKER: o RLS das tabelas se aplica.
-- =====================================================================

-- ---------------------------------------------------------------------
-- DRE de um intervalo (competência ou caixa). Regras em BUSINESS_RULES.md §9.
-- ---------------------------------------------------------------------
create or replace function public.dre_period(p_org uuid, p_unit uuid, p_start date, p_end date, p_regime text default 'competencia')
returns jsonb language plpgsql stable security invoker set search_path = public as $$
declare
  v_tz text;
  rb numeric := 0; outras numeric := 0; descontos numeric := 0; impostos numeric := 0;
  cmv numeric := 0; cov numeric; fees numeric := 0; var numeric := 0; fixas numeric := 0; sem_cat numeric := 0;
  rf numeric := 0; df numeric := 0; inv numeric := 0; ret numeric := 0; compras numeric := 0; amort numeric := 0; capt numeric := 0;
  r record;
begin
  if not has_perm(p_org, 'financeiro.dre', 'view') then
    raise exception 'Sem permissão para ver o DRE.' using errcode = '42501';
  end if;
  select timezone into v_tz from organizations where id = p_org;

  if p_regime = 'competencia' then
    -- Vendas pela data da venda
    select coalesce(sum(subtotal), 0), coalesce(sum(discount), 0) into rb, descontos
      from sales s where s.org_id = p_org and s.status = 'concluida' and (p_unit is null or s.unit_id = p_unit)
       and (s.sold_at at time zone v_tz)::date between p_start and p_end;

    -- CMV = custo das mercadorias efetivamente vendidas (NÃO as compras do período)
    select coalesce(sum(si.quantity * si.unit_cost) filter (where si.unit_cost is not null), 0),
           round(100.0 * coalesce(sum(si.total) filter (where si.unit_cost is not null), 0) / nullif(sum(si.total), 0), 1)
      into cmv, cov
      from sale_items si join sales s on s.id = si.sale_id
     where s.org_id = p_org and s.status = 'concluida' and (p_unit is null or s.unit_id = p_unit)
       and (s.sold_at at time zone v_tz)::date between p_start and p_end;

    -- Títulos por competência (renegociações e dívidas entram só pelos juros)
    for r in
      select e.kind, e.amount, e.fee_amount, e.sale_id, e.debt_id, e.renegotiation_id, e.interest_portion, e.principal_portion, c.dre_group
        from financial_entries e left join financial_categories c on c.id = e.category_id
       where e.org_id = p_org and e.status <> 'cancelado' and (p_unit is null or e.unit_id = p_unit or e.unit_id is null)
         and e.competence_date between p_start and p_end
    loop
      if r.kind = 'receber' then
        if r.sale_id is not null then
          fees := fees + r.fee_amount;
        elsif r.dre_group = 'receita_financeira' then rf := rf + r.amount;
        elsif r.dre_group = 'captacao' then capt := capt + r.amount;
        else outras := outras + r.amount;
        end if;
      elsif r.debt_id is not null or r.renegotiation_id is not null then
        df := df + r.interest_portion;
        if r.debt_id is not null then amort := amort + coalesce(r.principal_portion, 0); end if;
      else
        case coalesce(r.dre_group::text, 'sem')
          when 'deducao' then impostos := impostos + r.amount;
          when 'custo_mercadoria' then compras := compras + r.amount;
          when 'despesa_variavel' then var := var + r.amount;
          when 'despesa_fixa' then fixas := fixas + r.amount;
          when 'despesa_operacional' then fixas := fixas + r.amount;
          when 'despesa_financeira' then df := df + r.amount;
          when 'investimento' then inv := inv + r.amount;
          when 'retirada_socios' then ret := ret + r.amount;
          when 'amortizacao' then amort := amort + r.amount;
          when 'captacao' then capt := capt + r.amount;
          else fixas := fixas + r.amount; sem_cat := sem_cat + r.amount;
        end case;
      end if;
    end loop;

    -- Encargos e descontos efetivos dos pagamentos (pela data do pagamento)
    select rf + coalesce(sum(case when e.kind = 'pagar' then p.discount else p.interest + p.fine end), 0),
           df + coalesce(sum(case when e.kind = 'pagar' then p.interest + p.fine else p.discount end), 0)
      into rf, df
      from financial_payments p join financial_entries e on e.id = p.entry_id
     where p.org_id = p_org and (p_unit is null or p.unit_id = p_unit or p.unit_id is null)
       and p.paid_at between p_start and p_end;
    var := var + fees;

  else -- regime de caixa: tudo pela data do pagamento efetivo
    for r in
      select e.kind, e.amount, e.fee_amount, e.sale_id, e.debt_id, e.renegotiation_id, e.interest_portion, c.dre_group,
             p.amount as pamt, p.interest, p.fine, p.discount
        from financial_payments p
        join financial_entries e on e.id = p.entry_id
        left join financial_categories c on c.id = e.category_id
       where p.org_id = p_org and (p_unit is null or p.unit_id = p_unit or p.unit_id is null)
         and p.paid_at between p_start and p_end
    loop
      if r.kind = 'receber' then
        if r.sale_id is not null then
          rb := rb + r.pamt * (r.amount + r.fee_amount) / r.amount;     -- bruto recebido
          fees := fees + r.pamt * r.fee_amount / r.amount;             -- taxa proporcional
        elsif r.dre_group = 'receita_financeira' then rf := rf + r.pamt;
        elsif r.dre_group = 'captacao' then capt := capt + r.pamt;
        else outras := outras + r.pamt;
        end if;
        rf := rf + r.interest + r.fine;
        df := df + r.discount;
      else
        declare
          v_int numeric := case when r.amount > 0 then r.pamt * coalesce(r.interest_portion, 0) / r.amount else 0 end;
          v_prin numeric := r.pamt - case when r.amount > 0 then r.pamt * coalesce(r.interest_portion, 0) / r.amount else 0 end;
        begin
          df := df + v_int + r.interest + r.fine;
          rf := rf + r.discount;
          case coalesce(r.dre_group::text, 'sem')
            when 'deducao' then impostos := impostos + v_prin;
            when 'custo_mercadoria' then compras := compras + v_prin;
            when 'despesa_variavel' then var := var + v_prin;
            when 'despesa_fixa' then fixas := fixas + v_prin;
            when 'despesa_operacional' then fixas := fixas + v_prin;
            when 'despesa_financeira' then df := df + v_prin;
            when 'investimento' then inv := inv + v_prin;
            when 'retirada_socios' then ret := ret + v_prin;
            when 'amortizacao' then amort := amort + v_prin;
            when 'captacao' then capt := capt + v_prin;
            else fixas := fixas + v_prin; sem_cat := sem_cat + v_prin;
          end case;
        end;
      end if;
    end loop;
    cmv := compras;   -- no caixa, a linha de custo mostra as compras de mercadoria PAGAS
    var := var + fees;
  end if;

  rb := rb + outras;
  return jsonb_build_object(
    'regime', p_regime, 'start', p_start, 'end', p_end,
    'receita_bruta', round(rb, 2), 'outras_receitas', round(outras, 2),
    'descontos', round(descontos, 2), 'impostos', round(impostos, 2),
    'deducoes', round(descontos + impostos, 2),
    'receita_liquida', round(rb - descontos - impostos, 2),
    'cmv', round(cmv, 2), 'cmv_cobertura', cov,
    'lucro_bruto', round(rb - descontos - impostos - cmv, 2),
    'taxas_cartao', round(fees, 2),
    'despesas_variaveis', round(var, 2),
    'margem_contribuicao', round(rb - descontos - impostos - cmv - var, 2),
    'despesas_fixas', round(fixas, 2), 'sem_categoria', round(sem_cat, 2),
    'resultado_operacional', round(rb - descontos - impostos - cmv - var - fixas, 2),
    'receitas_financeiras', round(rf, 2), 'despesas_financeiras', round(df, 2),
    'resultado_liquido', round(rb - descontos - impostos - cmv - var - fixas + rf - df, 2),
    'fora_do_resultado', jsonb_build_object(
      'compras_mercadoria', round(case when p_regime = 'competencia' then compras else 0 end, 2),
      'amortizacao_principal', round(amort, 2), 'investimentos', round(inv, 2),
      'retiradas_socios', round(ret, 2), 'captacoes', round(capt, 2))
  );
end $$;

-- DRE mensal de um ano (ou intervalo de meses) + total
create or replace function public.get_dre(p_org uuid, p_unit uuid, p_from_month date, p_to_month date, p_regime text default 'competencia')
returns jsonb language plpgsql stable security invoker set search_path = public as $$
declare
  m date; v_months jsonb := '[]'::jsonb; v_total jsonb; k text;
  v_keys text[] := array['receita_bruta','outras_receitas','descontos','impostos','deducoes','receita_liquida','cmv','lucro_bruto',
                         'taxas_cartao','despesas_variaveis','margem_contribuicao','despesas_fixas','sem_categoria',
                         'resultado_operacional','receitas_financeiras','despesas_financeiras','resultado_liquido'];
begin
  if not has_perm(p_org, 'financeiro.dre', 'view') then
    raise exception 'Sem permissão para ver o DRE.' using errcode = '42501';
  end if;
  if p_regime not in ('competencia','caixa') then raise exception 'Regime inválido.' using errcode = '22023'; end if;
  m := date_trunc('month', p_from_month)::date;
  while m <= p_to_month loop
    v_months := v_months || jsonb_build_array(
      dre_period(p_org, p_unit, m, (m + interval '1 month - 1 day')::date, p_regime) || jsonb_build_object('month', m));
    m := (m + interval '1 month')::date;
  end loop;
  -- Total do período: recalculado no intervalo inteiro (cobertura de custo correta)
  v_total := dre_period(p_org, p_unit, date_trunc('month', p_from_month)::date,
                        (date_trunc('month', p_to_month) + interval '1 month - 1 day')::date, p_regime);
  return jsonb_build_object('months', v_months, 'total', v_total);
end $$;

-- ---------------------------------------------------------------------
-- Conjuntos auxiliares (substituem tabelas temporárias; respeitam RLS)
-- ---------------------------------------------------------------------
create or replace function public.cash_movements(p_org uuid, p_unit uuid)
returns table (paid_at date, signed numeric, kind public.entry_kind, category text)
language sql stable security invoker set search_path = public as $$
  select p.paid_at, case when e.kind = 'receber' then p.total_paid else -p.total_paid end, e.kind, coalesce(c.name, 'Sem categoria')
    from financial_payments p join financial_entries e on e.id = p.entry_id
    left join financial_categories c on c.id = e.category_id
   where p.org_id = p_org and (p_unit is null or p.unit_id = p_unit or p.unit_id is null);
$$;

create or replace function public.open_titles(p_org uuid, p_unit uuid)
returns table (kind public.entry_kind, due_date date, open_amount numeric)
language sql stable security invoker set search_path = public as $$
  select kind, due_date, amount - coalesce(paid_amount, 0) from financial_entries
   where org_id = p_org and status in ('pendente','parcial') and (p_unit is null or unit_id = p_unit or unit_id is null);
$$;

create or replace function public.debt_principal_payments(p_org uuid)
returns table (debt_id uuid, reneg_id uuid, paid_at date, principal numeric)
language sql stable security invoker set search_path = public as $$
  select e.debt_id, e.renegotiation_id, p.paid_at, p.amount * coalesce(e.principal_portion, e.amount) / e.amount
    from financial_payments p join financial_entries e on e.id = p.entry_id
   where p.org_id = p_org and e.kind = 'pagar' and (e.debt_id is not null or e.renegotiation_id is not null);
$$;

-- ---------------------------------------------------------------------
-- Fluxo de caixa: realizado + projetado
-- ---------------------------------------------------------------------
create or replace function public.get_cash_flow(p_org uuid, p_unit uuid, p_from date, p_to date, p_today date default null)
returns jsonb language plpgsql stable security invoker set search_path = public as $$
declare
  v_today date; v_opening numeric; v_before numeric; v_in numeric; v_out numeric; v_now numeric;
  v_proj jsonb := '[]'::jsonb; h int; v_daily jsonb; v_future jsonb; v_cats jsonb;
begin
  if not has_perm(p_org, 'financeiro', 'view') then raise exception 'Sem permissão.' using errcode = '42501'; end if;
  v_today := coalesce(p_today, (now() at time zone (select timezone from organizations where id = p_org))::date);

  select coalesce(sum(opening_balance), 0) into v_opening from financial_accounts
   where org_id = p_org and active and (p_unit is null or unit_id = p_unit or unit_id is null);

  select coalesce(sum(signed), 0) into v_before from cash_movements(p_org, p_unit) where paid_at < p_from;
  select coalesce(sum(signed) filter (where kind = 'receber'), 0), coalesce(-sum(signed) filter (where kind = 'pagar'), 0)
    into v_in, v_out from cash_movements(p_org, p_unit) where paid_at between p_from and p_to;
  select v_opening + coalesce(sum(signed), 0) into v_now from cash_movements(p_org, p_unit) where paid_at <= v_today;

  foreach h in array array[7, 15, 30, 60, 90, 180] loop
    v_proj := v_proj || jsonb_build_array(jsonb_build_object(
      'days', h, 'date', v_today + h,
      'receber', coalesce((select sum(open_amount) from open_titles(p_org, p_unit) where kind = 'receber' and due_date between v_today - 30 and v_today + h), 0),
      'pagar', coalesce((select sum(open_amount) from open_titles(p_org, p_unit) where kind = 'pagar' and due_date <= v_today + h), 0),
      'saldo', v_now
        + coalesce((select sum(open_amount) from open_titles(p_org, p_unit) where kind = 'receber' and due_date between v_today - 30 and v_today + h), 0)
        - coalesce((select sum(open_amount) from open_titles(p_org, p_unit) where kind = 'pagar' and due_date <= v_today + h), 0)));
  end loop;

  -- Saldo diário realizado no intervalo (até hoje)
  select coalesce(jsonb_agg(jsonb_build_object('date', g::date,
           'saldo', v_opening + coalesce((select sum(signed) from cash_movements(p_org, p_unit) where paid_at <= g::date), 0)) order by g), '[]'::jsonb)
    into v_daily
    from generate_series(p_from, least(p_to, v_today), interval '1 day') g;

  -- Saldo diário projetado (próximos 90 dias; vencidos entram hoje, recebíveis vencidos há > 30 dias ficam fora)
  select coalesce(jsonb_agg(jsonb_build_object('date', g::date,
           'saldo', v_now
             + coalesce((select sum(open_amount) from open_titles(p_org, p_unit) where kind = 'receber' and due_date between v_today - 30 and g::date), 0)
             - coalesce((select sum(open_amount) from open_titles(p_org, p_unit) where kind = 'pagar' and due_date <= g::date), 0)) order by g), '[]'::jsonb)
    into v_future
    from generate_series(v_today, v_today + 90, interval '1 day') g;

  select coalesce(jsonb_agg(jsonb_build_object('category', category, 'kind', kind, 'total', abs(t)) order by abs(t) desc), '[]'::jsonb)
    into v_cats
    from (select category, kind, sum(signed) t from cash_movements(p_org, p_unit) where paid_at between p_from and p_to group by 1, 2) x;

  return jsonb_build_object(
    'from', p_from, 'to', p_to, 'today', v_today,
    'saldo_inicial', round(v_opening + v_before, 2),
    'entradas', round(v_in, 2), 'saidas', round(v_out, 2),
    'saldo_final', round(v_opening + v_before + v_in - v_out, 2),
    'saldo_disponivel', round(v_now, 2),
    'saldo_comprometido', round(coalesce((select sum(open_amount) from open_titles(p_org, p_unit) where kind = 'pagar' and due_date <= v_today + 30), 0), 2),
    'receber_30', round(coalesce((select sum(open_amount) from open_titles(p_org, p_unit) where kind = 'receber' and due_date between v_today - 30 and v_today + 30), 0), 2),
    'receber_incertos', round(coalesce((select sum(open_amount) from open_titles(p_org, p_unit) where kind = 'receber' and due_date < v_today - 30), 0), 2),
    'saldo_projetado', round(v_now
        + coalesce((select sum(open_amount) from open_titles(p_org, p_unit) where kind = 'receber' and due_date between v_today - 30 and v_today + 30), 0)
        - coalesce((select sum(open_amount) from open_titles(p_org, p_unit) where kind = 'pagar' and due_date <= v_today + 30), 0), 2),
    'projecoes', v_proj, 'diario', v_daily, 'futuro', v_future, 'categorias', v_cats
  );
end $$;

-- ---------------------------------------------------------------------
-- Endividamento
-- ---------------------------------------------------------------------
create or replace function public.get_debt_overview(p_org uuid, p_today date default null)
returns jsonb language plpgsql stable security invoker set search_path = public as $$
declare v_today date; v_debts jsonb; v_evol jsonb; v_sched jsonb; v_obl jsonb; v_sup jsonb; v_ren jsonb;
begin
  if not has_perm(p_org, 'financeiro', 'view') then raise exception 'Sem permissão.' using errcode = '42501'; end if;
  v_today := coalesce(p_today, (now() at time zone (select timezone from organizations where id = p_org))::date);

  -- Principal pago por parcela = pagamento × (principal da parcela ÷ valor da parcela)
  select coalesce(jsonb_agg(row_to_json(x)::jsonb order by x.saldo_devedor desc), '[]'::jsonb) into v_debts from (
    select d.id, d.kind, d.creditor, d.description, d.principal, d.monthly_rate, d.system, d.installments, d.status, d.critical,
           d.start_date,
           round(coalesce((select sum(principal) from debt_principal_payments(p_org) dp where dp.debt_id = d.id), 0), 2) as principal_pago,
           round(case when d.status in ('ativa','quitada') then d.principal - coalesce((select sum(principal) from debt_principal_payments(p_org) dp where dp.debt_id = d.id), 0) else 0 end, 2) as saldo_devedor,
           (select count(*) from financial_entries e where e.debt_id = d.id and e.kind = 'pagar' and e.status in ('pendente','parcial')) as parcelas_restantes,
           (select min(due_date) from financial_entries e where e.debt_id = d.id and e.kind = 'pagar' and e.status in ('pendente','parcial')) as proximo_vencimento,
           coalesce((select sum(amount - paid_amount) from financial_entries e where e.debt_id = d.id and e.kind = 'pagar' and e.status in ('pendente','parcial') and e.due_date < v_today), 0) as em_atraso,
           coalesce((select sum(amount - paid_amount) from financial_entries e where e.debt_id = d.id and e.kind = 'pagar' and e.status in ('pendente','parcial')), 0) as total_a_pagar
      from debts d where d.org_id = p_org and d.status <> 'cancelada') x;

  -- Obrigações renegociadas em aberto
  select jsonb_build_object(
      'saldo', coalesce(sum(e.principal_portion * (e.amount - e.paid_amount) / e.amount), 0),
      'total_a_pagar', coalesce(sum(e.amount - e.paid_amount), 0),
      'em_atraso', coalesce(sum(e.amount - e.paid_amount) filter (where e.due_date < v_today), 0),
      'quantidade', count(distinct e.renegotiation_id))
    into v_ren
    from financial_entries e where e.org_id = p_org and e.renegotiation_id is not null and e.status in ('pendente','parcial');

  -- Fornecedores (contas a pagar operacionais em aberto)
  select jsonb_build_object(
      'total', coalesce(sum(e.amount - e.paid_amount), 0),
      'em_atraso', coalesce(sum(e.amount - e.paid_amount) filter (where e.due_date < v_today), 0),
      'quantidade', count(*))
    into v_sup
    from financial_entries e left join financial_categories c on c.id = e.category_id
   where e.org_id = p_org and e.kind = 'pagar' and e.status in ('pendente','parcial') and e.debt_id is null and e.renegotiation_id is null
     and (e.supplier_id is not null or c.dre_group = 'custo_mercadoria');

  -- Evolução do saldo devedor (empréstimos, financiamentos, cartões, renegociações) nos últimos 12 meses
  select coalesce(jsonb_agg(jsonb_build_object('month', g::date, 'saldo', round(
      coalesce((select sum(d.principal) from debts d where d.org_id = p_org and d.status <> 'cancelada'
                 and d.start_date <= (g + interval '1 month - 1 day')::date), 0)
    + coalesce((select sum(r.new_total - (select coalesce(sum(e.interest_portion), 0) from financial_entries e where e.renegotiation_id = r.id))
                  from renegotiations r where r.org_id = p_org and r.created_at::date <= (g + interval '1 month - 1 day')::date), 0)
    - coalesce((select sum(principal) from debt_principal_payments(p_org) where paid_at <= (g + interval '1 month - 1 day')::date), 0), 2)) order by g), '[]'::jsonb)
    into v_evol
    from generate_series(date_trunc('month', v_today) - interval '11 months', date_trunc('month', v_today), interval '1 month') g;

  -- Cronograma de amortização (próximos 12 meses)
  select coalesce(jsonb_agg(jsonb_build_object('month', g::date,
      'principal', coalesce((select sum(coalesce(e.principal_portion, e.amount) * (e.amount - e.paid_amount) / e.amount) from financial_entries e
                     where e.org_id = p_org and (e.debt_id is not null or e.renegotiation_id is not null) and e.kind = 'pagar'
                       and e.status in ('pendente','parcial') and date_trunc('month', e.due_date) = g), 0),
      'juros', coalesce((select sum(e.interest_portion * (e.amount - e.paid_amount) / e.amount) from financial_entries e
                     where e.org_id = p_org and (e.debt_id is not null or e.renegotiation_id is not null) and e.kind = 'pagar'
                       and e.status in ('pendente','parcial') and date_trunc('month', e.due_date) = g), 0)) order by g), '[]'::jsonb)
    into v_sched
    from generate_series(date_trunc('month', v_today), date_trunc('month', v_today) + interval '11 months', interval '1 month') g;

  -- Obrigações em aberto (vencidas ou nos próximos 45 dias) para priorização
  select coalesce(jsonb_agg(row_to_json(o)::jsonb), '[]'::jsonb) into v_obl from (
    select e.id, e.description, coalesce(s.name, e.counterparty, d.creditor) as creditor, e.due_date,
           e.amount - e.paid_amount as open_amount, c.name as category, c.dre_group,
           coalesce(d.monthly_rate, e.interest_month_pct, 0) as monthly_rate, e.fine_pct,
           coalesce(d.critical, false) as critical, e.debt_id is not null as is_debt, e.renegotiation_id is not null as is_renegotiated,
           greatest(v_today - e.due_date, 0) as days_late
      from financial_entries e
      left join financial_categories c on c.id = e.category_id
      left join suppliers s on s.id = e.supplier_id
      left join debts d on d.id = e.debt_id
     where e.org_id = p_org and e.kind = 'pagar' and e.status in ('pendente','parcial') and e.due_date <= v_today + 45
     order by e.due_date limit 200) o;

  return jsonb_build_object('today', v_today, 'debts', v_debts, 'renegociadas', v_ren, 'fornecedores', v_sup,
                            'evolucao', v_evol, 'cronograma', v_sched, 'obrigacoes', v_obl);
end $$;

-- ---------------------------------------------------------------------
-- Visão para a inteligência financeira (dados verificáveis)
-- ---------------------------------------------------------------------
create or replace function public.get_finance_overview(p_org uuid, p_unit uuid default null, p_today date default null)
returns jsonb language plpgsql stable security invoker set search_path = public as $$
declare
  v_today date; v_month date; v_cash jsonb; v_margins jsonb := '[]'::jsonb; v_exp jsonb; v_conc jsonb; v_div jsonb; v_wc jsonb;
  v_debt_now numeric; v_debt_3m numeric; v_dre jsonb; m date; i int; can_dre boolean := has_perm(p_org, 'financeiro.dre', 'view');
  v_fixed numeric := 0; v_rev numeric := 0; v_n int := 0;
begin
  if not has_perm(p_org, 'financeiro', 'view') then raise exception 'Sem permissão.' using errcode = '42501'; end if;
  v_today := coalesce(p_today, (now() at time zone (select timezone from organizations where id = p_org))::date);
  v_month := date_trunc('month', v_today)::date;
  v_cash := get_cash_flow(p_org, p_unit, v_month, v_today, v_today);

  -- Margens e médias dos últimos meses (competência)
  if can_dre then
    for i in reverse 3..0 loop
      m := (v_month - make_interval(months => i))::date;
      v_dre := dre_period(p_org, p_unit, m, least((m + interval '1 month - 1 day')::date, v_today), 'competencia');
      v_margins := v_margins || jsonb_build_array(jsonb_build_object('month', m,
        'receita_liquida', v_dre -> 'receita_liquida', 'lucro_bruto', v_dre -> 'lucro_bruto',
        'cmv_cobertura', v_dre -> 'cmv_cobertura', 'despesas_fixas', v_dre -> 'despesas_fixas',
        'margem_contribuicao', v_dre -> 'margem_contribuicao', 'parcial', i = 0));
      if i > 0 then
        v_fixed := v_fixed + (v_dre ->> 'despesas_fixas')::numeric;
        v_rev := v_rev + (v_dre ->> 'receita_liquida')::numeric;
        v_n := v_n + 1;
      end if;
    end loop;
  end if;

  -- Despesas por categoria: mês atual x média dos 3 meses anteriores x orçamento
  select coalesce(jsonb_agg(row_to_json(x)::jsonb order by x.atual desc), '[]'::jsonb) into v_exp from (
    select c.id, c.name, c.dre_group,
           coalesce(sum(e.amount) filter (where e.competence_date >= v_month), 0) as atual,
           round(coalesce(sum(e.amount) filter (where e.competence_date >= v_month - interval '3 months' and e.competence_date < v_month), 0) / 3, 2) as media_3m,
           (select b.amount from financial_budgets b where b.org_id = p_org and b.category_id = c.id and b.month = v_month) as orcamento
      from financial_categories c
      join financial_entries e on e.category_id = c.id
     where c.org_id = p_org and c.kind = 'pagar' and e.status <> 'cancelado' and e.renegotiation_id is null and e.debt_id is null
       and e.competence_date >= v_month - interval '3 months' and e.competence_date <= (v_month + interval '1 month - 1 day')::date
       and c.dre_group in ('despesa_fixa','despesa_operacional','despesa_variavel','despesa_financeira','deducao')
     group by c.id, c.name, c.dre_group) x;

  -- Concentração de vencimentos nos próximos 30 dias
  select jsonb_build_object(
      'total', coalesce(sum(t), 0),
      'max_dia', coalesce(max(t), 0),
      'max_dia_data', (array_agg(d order by t desc))[1],
      'max_semana', coalesce((select max(w) from (select sum(amount - paid_amount) w from financial_entries
                                where org_id = p_org and kind = 'pagar' and status in ('pendente','parcial') and due_date between v_today and v_today + 30
                                group by date_trunc('week', due_date)) ws), 0))
    into v_conc
    from (select due_date d, sum(amount - paid_amount) t from financial_entries
           where org_id = p_org and kind = 'pagar' and status in ('pendente','parcial') and due_date between v_today and v_today + 30
             and (p_unit is null or unit_id = p_unit or unit_id is null)
           group by due_date) x;

  -- Divergências de recebimento (60 dias) e cartões vencidos sem baixa
  select jsonb_build_object(
      'quantidade', count(*) filter (where p.is_divergence),
      'valor', coalesce(sum(p.discount) filter (where p.is_divergence), 0),
      'cartao_vencido', (select count(*) from financial_entries e where e.org_id = p_org and e.kind = 'receber'
                          and e.status in ('pendente','parcial') and e.payment_method in ('cartao_debito','cartao_credito') and e.due_date < v_today))
    into v_div
    from financial_payments p join financial_entries e on e.id = p.entry_id
   where p.org_id = p_org and e.kind = 'receber' and p.paid_at >= v_today - 60;

  -- Capital de giro
  select jsonb_build_object(
      'receber', coalesce((select sum(amount - paid_amount) from financial_entries where org_id = p_org and kind = 'receber' and status in ('pendente','parcial') and due_date >= v_today - 30), 0),
      'pagar_operacional', coalesce((select sum(e.amount - e.paid_amount) from financial_entries e left join financial_categories c on c.id = e.category_id
                                      where e.org_id = p_org and e.kind = 'pagar' and e.status in ('pendente','parcial') and e.debt_id is null
                                        and e.due_date <= v_today + 90 and coalesce(c.dre_group::text, '') not in ('amortizacao','investimento','retirada_socios')), 0),
      'estoque_custo', coalesce((select sum(sl.quantity * pr.cost_price) from stock_levels sl join products pr on pr.id = sl.product_id
                                  where sl.org_id = p_org and sl.quantity > 0), 0),
      'despesas_fixas_media', case when v_n > 0 then round(v_fixed / v_n, 2) end,
      'receita_liquida_media', case when v_n > 0 then round(v_rev / v_n, 2) end)
    into v_wc;

  -- Endividamento hoje x 90 dias atrás
  select coalesce((x -> -1 ->> 'saldo')::numeric, 0), coalesce((x -> -4 ->> 'saldo')::numeric, 0) into v_debt_now, v_debt_3m
    from (select get_debt_overview(p_org, v_today) -> 'evolucao' as x) d;

  return jsonb_build_object('today', v_today, 'cash', v_cash, 'margins', v_margins, 'expenses', v_exp,
    'concentration', v_conc, 'divergences', v_div, 'working_capital', v_wc,
    'debt', jsonb_build_object('now', v_debt_now, 'three_months_ago', v_debt_3m), 'can_dre', can_dre);
end $$;

-- ---------------------------------------------------------------------
-- Central de Comando v2: financeiro baseado em pagamentos e saldos em aberto
-- ---------------------------------------------------------------------
create or replace function public.get_command_center(
  p_org uuid, p_unit uuid default null, p_today date default null, p_from date default null, p_to date default null
)
returns jsonb language plpgsql stable security invoker set search_path = public as $$
declare
  v_tz text; v_today date; v_from date; v_to date; v_week date; v_month date; v_year date; v_active_days integer;
  can_sales boolean := has_perm(p_org, 'comercial', 'view');
  can_fin boolean := has_perm(p_org, 'central.financeiro', 'view') and has_perm(p_org, 'financeiro', 'view');
  can_crm boolean := has_perm(p_org, 'crm', 'view');
  can_mkt boolean := has_perm(p_org, 'marketing', 'view');
  can_stock boolean := has_perm(p_org, 'estoque', 'view');
  can_goal boolean := has_perm(p_org, 'central', 'view');
  v_sales jsonb; v_fin jsonb; v_cf jsonb; v_dre jsonb;
begin
  if not is_member(p_org) then raise exception 'Acesso negado.' using errcode = '42501'; end if;
  select timezone, active_customer_days into v_tz, v_active_days from organizations where id = p_org;
  v_today := coalesce(p_today, (now() at time zone v_tz)::date);
  v_week := date_trunc('week', v_today)::date; v_month := date_trunc('month', v_today)::date; v_year := date_trunc('year', v_today)::date;
  v_from := coalesce(p_from, v_month); v_to := coalesce(p_to, v_today);

  if can_sales then
    with s as (
      select sa.*, (sa.sold_at at time zone v_tz)::date as d from sales sa
       where sa.org_id = p_org and sa.status = 'concluida' and (p_unit is null or sa.unit_id = p_unit)
         and (sa.sold_at at time zone v_tz)::date between least(v_year, v_from, v_today - 400) and greatest(v_today, v_to)
    ), items as (
      select si.*, s.d, s.total as sale_total, s.subtotal as sale_subtotal from sale_items si join s on s.id = si.sale_id
    )
    select jsonb_build_object(
      'today', coalesce((select sum(total) from s where d = v_today), 0),
      'week', coalesce((select sum(total) from s where d between v_week and v_today), 0),
      'month', coalesce((select sum(total) from s where d between v_month and v_today), 0),
      'year', coalesce((select sum(total) from s where d between v_year and v_today), 0),
      'period', coalesce((select sum(total) from s where d between v_from and v_to), 0),
      'month_count', (select count(*) from s where d between v_month and v_today),
      'period_count', (select count(*) from s where d between v_from and v_to),
      'daily_month', coalesce((select jsonb_agg(jsonb_build_object('date', g::date, 'total', coalesce(x.t, 0)) order by g)
            from generate_series(v_month, (v_month + interval '1 month - 1 day')::date, interval '1 day') g
            left join (select d, sum(total) t from s group by d) x on x.d = g::date), '[]'::jsonb),
      'monthly_12', coalesce((select jsonb_agg(jsonb_build_object('month', g::date, 'total', coalesce(x.t, 0)) order by g)
            from generate_series((v_month - interval '11 months')::date, v_month, interval '1 month') g
            left join (select date_trunc('month', d)::date m, sum(total) t from s group by 1) x on x.m = g::date), '[]'::jsonb),
      'by_channel', coalesce((select jsonb_agg(jsonb_build_object('name', coalesce(c.name, 'Sem canal'), 'total', t, 'count', n) order by t desc)
            from (select channel_id, sum(total) t, count(*) n from s where d between v_from and v_to group by channel_id) x
            left join sales_channels c on c.id = x.channel_id), '[]'::jsonb),
      'by_brand', coalesce((select jsonb_agg(jsonb_build_object('name', coalesce(b.name, 'Sem marca'), 'total', t, 'qty', q) order by t desc)
            from (select brand_id, round(sum(case when sale_subtotal > 0 then total * sale_total / sale_subtotal else 0 end), 2) t, sum(quantity) q
                    from items where d between v_from and v_to group by brand_id) x left join brands b on b.id = x.brand_id), '[]'::jsonb),
      'by_seller', coalesce((select jsonb_agg(jsonb_build_object('user_id', seller_id, 'name', coalesce(pr.full_name, pr.email, 'Sem vendedor'),
                                              'total', t, 'count', n, 'ticket', round(t / nullif(n, 0), 2)) order by t desc)
            from (select seller_id, sum(total) t, count(*) n from s where d between v_from and v_to group by seller_id) x
            left join profiles pr on pr.id = x.seller_id), '[]'::jsonb),
      'cogs_month', coalesce((select sum(quantity * unit_cost) from items where d between v_month and v_today and unit_cost is not null), 0),
      'cogs_coverage', (select round(100.0 * coalesce(sum(total) filter (where unit_cost is not null), 0) / nullif(sum(total), 0), 1)
                          from items where d between v_month and v_today),
      'has_any', exists (select 1 from sales where org_id = p_org)
    ) into v_sales;
  end if;

  if can_fin then
    v_cf := get_cash_flow(p_org, p_unit, (v_month - interval '5 months')::date, v_today, v_today);
    v_dre := case when has_perm(p_org, 'financeiro.dre', 'view') then dre_period(p_org, p_unit, v_month, v_today, 'competencia') end;
    with e as (
      select fe.*, fe.amount - coalesce(fe.paid_amount, 0) as open_amt from financial_entries fe
       where fe.org_id = p_org and fe.status in ('pendente','parcial') and (p_unit is null or fe.unit_id = p_unit or fe.unit_id is null)
    )
    select jsonb_build_object(
      'balance', v_cf -> 'saldo_disponivel',
      'payable_pending', coalesce((select sum(open_amt) from e where kind = 'pagar'), 0),
      'payable_count', (select count(*) from e where kind = 'pagar'),
      'payable_next7', coalesce((select sum(open_amt) from e where kind = 'pagar' and due_date between v_today and v_today + 7), 0),
      'receivable_pending', coalesce((select sum(open_amt) from e where kind = 'receber' and coalesce(payment_method::text, '') not in ('cartao_debito','cartao_credito')), 0),
      'card_receivables', coalesce((select sum(open_amt) from e where kind = 'receber' and payment_method in ('cartao_debito','cartao_credito')), 0),
      'card_overdue_count', (select count(*) from e where kind = 'receber' and payment_method in ('cartao_debito','cartao_credito') and due_date < v_today),
      'overdue_total', coalesce((select sum(open_amt) from e where kind = 'pagar' and due_date < v_today), 0),
      'overdue_count', (select count(*) from e where kind = 'pagar' and due_date < v_today),
      'expenses_month', coalesce((v_dre ->> 'despesas_fixas')::numeric, 0) + coalesce((v_dre ->> 'despesas_variaveis')::numeric, 0) - coalesce((v_dre ->> 'taxas_cartao')::numeric, 0),
      'card_fees_month', coalesce((v_dre ->> 'taxas_cartao')::numeric, 0),
      'operating_result_month', v_dre -> 'resultado_operacional',
      'cash_flow_6m', coalesce((select jsonb_agg(jsonb_build_object('month', g::date,
            'in', coalesce((select sum(p.total_paid) from financial_payments p join financial_entries x on x.id = p.entry_id
                            where p.org_id = p_org and x.kind = 'receber' and date_trunc('month', p.paid_at) = g
                              and (p_unit is null or p.unit_id = p_unit or p.unit_id is null)), 0),
            'out', coalesce((select sum(p.total_paid) from financial_payments p join financial_entries x on x.id = p.entry_id
                            where p.org_id = p_org and x.kind = 'pagar' and date_trunc('month', p.paid_at) = g
                              and (p_unit is null or p.unit_id = p_unit or p.unit_id is null)), 0)) order by g)
          from generate_series((v_month - interval '5 months')::date, v_month, interval '1 month') g), '[]'::jsonb),
      'upcoming', coalesce((select jsonb_agg(row_to_json(u)::jsonb order by u.due_date)
          from (select id, kind, description, counterparty, open_amt as amount, due_date from e
                 where due_date <= v_today + 7 order by due_date limit 8) u), '[]'::jsonb),
      'has_any', exists (select 1 from financial_entries where org_id = p_org)
    ) into v_fin;
  end if;

  return jsonb_build_object(
    'reference', jsonb_build_object('today', v_today, 'week_start', v_week, 'month_start', v_month, 'year_start', v_year,
                                    'from', v_from, 'to', v_to, 'timezone', v_tz),
    'access', jsonb_build_object('sales', can_sales, 'finance', can_fin, 'crm', can_crm, 'marketing', can_mkt, 'stock', can_stock),
    'sales', v_sales, 'finance', v_fin,
    'goal', case when can_goal then (select jsonb_build_object('amount', amount, 'scope', case when unit_id is null then 'empresa' else 'unidade' end)
          from sales_goals where org_id = p_org and month = v_month and (unit_id is not distinct from p_unit) limit 1) end,
    'working_weekdays', (select to_jsonb(working_weekdays) from organizations where id = p_org),
    'stock', case when can_stock then (select jsonb_build_object(
          'cost', coalesce(sum(sl.quantity * p.cost_price), 0), 'sale', coalesce(sum(sl.quantity * p.sale_price), 0),
          'units', coalesce(sum(sl.quantity), 0), 'skus', count(distinct p.id),
          'missing_cost', count(*) filter (where p.cost_price is null and sl.quantity > 0),
          'low', count(*) filter (where sl.quantity <= sl.min_qty and sl.min_qty > 0))
        from stock_levels sl join products p on p.id = sl.product_id
       where sl.org_id = p_org and sl.quantity > 0 and (p_unit is null or sl.unit_id = p_unit)) end,
    'customers', case when can_crm then jsonb_build_object(
        'active', (select count(distinct s.customer_id) from sales s where s.org_id = p_org and s.status = 'concluida' and s.customer_id is not null
                     and (s.sold_at at time zone v_tz)::date > v_today - v_active_days and (p_unit is null or s.unit_id = p_unit)),
        'total', (select count(*) from customers where org_id = p_org and anonymized_at is null), 'active_days', v_active_days) end,
    'campaigns', case when can_mkt then coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'starts_on', starts_on, 'ends_on', ends_on) order by starts_on)
          from campaigns where org_id = p_org and status = 'ativa' and starts_on <= v_today and (ends_on is null or ends_on >= v_today)
           and (p_unit is null or unit_id = p_unit or unit_id is null)), '[]'::jsonb) end,
    'tasks', coalesce((select jsonb_agg(row_to_json(t)::jsonb) from (select id, title, priority, status, due_date, assigned_to from tasks
          where org_id = p_org and status in ('a_fazer','em_andamento') and (p_unit is null or unit_id = p_unit or unit_id is null)
          order by case priority when 'urgente' then 0 when 'alta' then 1 when 'media' then 2 else 3 end, due_date nulls last limit 8) t), '[]'::jsonb)
  );
end $$;

-- Busca global: inclui fornecedores e dívidas
create or replace function public.global_search(p_org uuid, p_query text, p_limit integer default 6)
returns table (kind text, id uuid, title text, subtitle text, href text)
language sql stable security invoker set search_path = public as $$
  with q as (select '%' || replace(replace(trim(p_query), '%', ''), '_', '') || '%' as pat)
  (select 'cliente', c.id, c.name, coalesce(c.phone, c.email, ''), '/clientes?id=' || c.id
     from customers c, q where c.org_id = p_org and c.anonymized_at is null
      and (c.name ilike q.pat or c.phone ilike q.pat or c.email ilike q.pat) limit p_limit)
  union all
  (select 'tarefa', t.id, t.title, t.status::text, '/agenda?id=' || t.id from tasks t, q where t.org_id = p_org and t.title ilike q.pat limit p_limit)
  union all
  (select 'financeiro', f.id, f.description, f.kind::text || ' · ' || to_char(f.due_date, 'DD/MM/YYYY'),
          case when f.kind = 'pagar' then '/financeiro/contas-a-pagar?q=' else '/financeiro/contas-a-receber?q=' end || f.description
     from financial_entries f, q where f.org_id = p_org and (f.description ilike q.pat or f.counterparty ilike q.pat or f.document_number ilike q.pat) limit p_limit)
  union all
  (select 'fornecedor', s.id, s.name, coalesce(s.document, 'Fornecedor'), '/financeiro/contas-a-pagar?fornecedor=' || s.id
     from suppliers s, q where s.org_id = p_org and (s.name ilike q.pat or s.document ilike q.pat) limit p_limit)
  union all
  (select 'campanha', m.id, m.name, m.status::text, '/marketing?id=' || m.id from campaigns m, q where m.org_id = p_org and m.name ilike q.pat limit p_limit)
  union all
  (select 'marca', b.id, b.name, 'Marca', '/configuracoes/canais-e-marcas' from brands b, q where b.org_id = p_org and b.name ilike q.pat limit p_limit);
$$;

-- Execução: apenas autenticados
revoke execute on all functions in schema public from public;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') then execute 'revoke execute on all functions in schema public from anon'; end if;
end $$;
grant execute on function
  public.cash_movements(uuid, uuid), public.open_titles(uuid, uuid), public.debt_principal_payments(uuid),
  public.dre_period(uuid, uuid, date, date, text), public.get_dre(uuid, uuid, date, date, text),
  public.get_cash_flow(uuid, uuid, date, date, date), public.get_debt_overview(uuid, date),
  public.get_finance_overview(uuid, uuid, date), public.get_command_center(uuid, uuid, date, date, date),
  public.global_search(uuid, text, integer), public.create_organization(text, text, text, boolean),
  public.register_sale(jsonb), public.cancel_sale(uuid, text), public.settle_entry(uuid, date, numeric),
  public.create_financial_entries(jsonb), public.register_payment(uuid, date, numeric, numeric, numeric, numeric, uuid, public.payment_method, text, boolean),
  public.cancel_entry(uuid, text), public.renegotiate_entries(jsonb), public.create_debt(jsonb),
  public.transfer_between_accounts(uuid, uuid, uuid, numeric, date, text), public.reconciliation_suggestions(uuid, uuid),
  public.reconcile_line(uuid, uuid, uuid), public.card_fee_for(uuid, uuid, text, text, int),
  public.add_member(uuid, uuid, public.app_role, uuid, text), public.anonymize_customer(uuid),
  public.mark_all_notifications_read(uuid), public.my_permissions(uuid), public.has_perm(uuid, text, public.perm_action),
  public.is_member(uuid), public.can_access_unit(uuid, uuid), public.shares_org_with(uuid), public.current_role_in(uuid)
to authenticated;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then execute 'grant execute on all functions in schema public to service_role'; end if;
end $$;
