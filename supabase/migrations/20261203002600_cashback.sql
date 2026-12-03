-- =====================================================================
-- v0.16.0 — Cashback de ponta a ponta (loja física)
--   * resgate no registro da venda (entra como desconto; DRE e financeiro corretos)
--   * limite de uso por compra (loyalty_programs.max_redeem_pct)
--   * a parte paga com cashback não gera cashback
--   * saldo por lotes (FIFO por vencimento) — corrige o saldo que descontava usos
--     antigos de créditos novos
--   * cancelamento devolve o cashback usado e estorna o ganho
--   * devolução parcial: estorno e devolução proporcionais
--   * passivo de cashback (quanto a loja deve aos clientes) e vencimentos
-- =====================================================================

-- Tipo novo no extrato: cashback devolvido ao cliente (cancelamento/devolução)
alter table public.loyalty_ledger drop constraint if exists loyalty_ledger_kind_check;
alter table public.loyalty_ledger add constraint loyalty_ledger_kind_check
  check (kind in ('pontos_credito','pontos_resgate','cashback_credito','cashback_uso','cashback_restituido','cupom_uso','estorno','ajuste'));
create index if not exists loyalty_ledger_sale_idx on public.loyalty_ledger(sale_id) where sale_id is not null;

-- Parte do desconto da venda que foi paga com cashback
alter table public.sales add column if not exists cashback_used numeric(12,2) not null default 0 check (cashback_used >= 0);
alter table public.sales drop constraint if exists sales_cashback_le_discount;
alter table public.sales add constraint sales_cashback_le_discount check (cashback_used <= discount);

-- ---------------------------------------------------------------------
-- Saldo de cashback por lotes. Cada crédito é um lote com vencimento; usos
-- consomem primeiro o lote que vence antes (entre os válidos na data do uso);
-- estornos de uma venda abatem o lote daquela venda. Saldo negativo (estorno
-- de crédito já gasto) fica como débito e abate os próximos créditos.
-- ---------------------------------------------------------------------
create or replace function public.cashback_position(p_customer uuid, p_today date default null)
returns table (available numeric, expiring_7d numeric, next_expiry date, debt numeric)
language plpgsql stable security invoker set search_path = public as $$
declare
  v_today date := coalesce(p_today, (now() at time zone 'America/Sao_Paulo')::date);
  ex date[] := '{}'; rem numeric[] := '{}'; src uuid[] := '{}';
  r record; v_need numeric; v_debt numeric := 0; i int; best int; v_take numeric;
begin
  for r in
    select l.kind, l.amount, l.sale_id, l.expires_on, (l.created_at at time zone 'America/Sao_Paulo')::date as d
      from loyalty_ledger l
     where l.customer_id = p_customer and l.amount <> 0
       and l.kind in ('cashback_credito','cashback_uso','cashback_restituido','estorno','ajuste')
     order by l.created_at, l.id
  loop
    if r.amount > 0 then
      ex := ex || coalesce(r.expires_on, 'infinity'::date); rem := rem || r.amount; src := src || r.sale_id;
      if v_debt > 0 then   -- débito anterior abate o crédito novo
        v_take := least(v_debt, rem[array_length(rem, 1)]);
        rem[array_length(rem, 1)] := rem[array_length(rem, 1)] - v_take; v_debt := v_debt - v_take;
      end if;
    else
      v_need := -r.amount;
      if r.kind = 'estorno' and r.sale_id is not null then   -- estorno abate o lote da própria venda
        for i in 1..coalesce(array_length(rem, 1), 0) loop
          exit when v_need <= 0;
          if src[i] = r.sale_id and rem[i] > 0 then
            v_take := least(v_need, rem[i]); rem[i] := rem[i] - v_take; v_need := v_need - v_take;
          end if;
        end loop;
      end if;
      while v_need > 0 loop                                   -- demais: vence-primeiro, válidos na data
        best := null;
        for i in 1..coalesce(array_length(rem, 1), 0) loop
          if rem[i] > 0 and ex[i] >= r.d and (best is null or ex[i] < ex[best]) then best := i; end if;
        end loop;
        if best is null then v_debt := v_debt + v_need; v_need := 0; exit; end if;
        v_take := least(v_need, rem[best]); rem[best] := rem[best] - v_take; v_need := v_need - v_take;
      end loop;
    end if;
  end loop;

  available := 0; expiring_7d := 0; next_expiry := null; debt := v_debt;
  for i in 1..coalesce(array_length(rem, 1), 0) loop
    if rem[i] > 0 and ex[i] >= v_today then
      available := available + rem[i];
      if ex[i] <= v_today + 7 then expiring_7d := expiring_7d + rem[i]; end if;
      if next_expiry is null or ex[i] < next_expiry then next_expiry := ex[i]; end if;
    end if;
  end loop;
  available := round(available, 2); expiring_7d := round(expiring_7d, 2);
  return next;
end $$;
revoke execute on function public.cashback_position(uuid, date) from public, anon;
grant execute on function public.cashback_position(uuid, date) to authenticated, service_role;

-- Saldo exibido na ficha: cashback pelos lotes (pontos seguem a regra anterior)
create or replace function public.loyalty_balance(p_customer uuid)
returns jsonb language sql stable security invoker set search_path = public as $$
  with l as (select * from loyalty_ledger where customer_id = p_customer),
       t as (select (now() at time zone 'America/Sao_Paulo')::date as d),
       c as (select * from cashback_position(p_customer))
  select jsonb_build_object(
    'pontos', greatest(0, coalesce((select sum(points) from l, t where points > 0 and kind <> 'estorno' and (expires_on is null or expires_on >= t.d)), 0)
                        + coalesce((select sum(points) from l where points < 0 or kind = 'estorno'), 0)),
    'cashback', (select available from c),
    'cashback_vence_7d', (select expiring_7d from c),
    'cashback_proximo_vencimento', (select next_expiry from c),
    'pontos_a_vencer_30d', coalesce((select sum(points) from l, t where points > 0 and expires_on between t.d and t.d + 30), 0),
    'cashback_a_vencer_30d', (select expiring_7d from c))
$$;

-- Quanto o cliente pode usar numa compra (para a tela do caixa)
create or replace function public.cashback_for_sale(p_customer uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare c customers; p loyalty_programs; pos record;
begin
  select * into c from customers where id = p_customer;
  if not found or not has_perm(c.org_id, 'comercial', 'create') then raise exception 'Sem permissão.' using errcode = '42501'; end if;
  select * into p from loyalty_programs where org_id = c.org_id;
  if not found or p.status <> 'ativo' or not p.cashback_enabled then
    return jsonb_build_object('ativo', false, 'saldo', 0, 'max_pct', 0);
  end if;
  select * into pos from cashback_position(p_customer);
  return jsonb_build_object('ativo', true, 'saldo', pos.available, 'max_pct', p.max_redeem_pct,
                            'vence_7d', pos.expiring_7d, 'proximo_vencimento', pos.next_expiry);
end $$;
revoke execute on function public.cashback_for_sale(uuid) from public, anon;
grant execute on function public.cashback_for_sale(uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------
-- Registro de venda com uso de cashback
-- ---------------------------------------------------------------------
create or replace function public.register_sale(p jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_org uuid := (p ->> 'org_id')::uuid; v_unit uuid := (p ->> 'unit_id')::uuid;
  v_cb numeric(12,2) := round(coalesce(nullif(p ->> 'cashback_used', '')::numeric, 0), 2);
  v_customer uuid := nullif(p ->> 'customer_id', '')::uuid;
  v_discount numeric(12,2) := coalesce(nullif(p ->> 'discount', '')::numeric, 0);
  v_subtotal numeric(12,2) := 0; v_item jsonb; v_prog loyalty_programs; v_avail numeric; v_max numeric; v_sale uuid;
begin
  if not has_perm(v_org, 'comercial', 'create') or not can_access_unit(v_org, v_unit) then
    raise exception 'Sem permissão para registrar vendas nesta unidade.' using errcode = '42501';
  end if;
  if v_cb < 0 then raise exception 'Valor de cashback inválido.' using errcode = '22023'; end if;

  if v_cb > 0 then
    if v_customer is null then raise exception 'Selecione o cliente para usar o cashback.' using errcode = '22023'; end if;
    perform 1 from customers where id = v_customer and org_id = v_org for update;   -- serializa usos do mesmo cliente
    if not found then raise exception 'Cliente inválido.' using errcode = '22023'; end if;
    select * into v_prog from loyalty_programs where org_id = v_org;
    if not found or v_prog.status <> 'ativo' or not v_prog.cashback_enabled then
      raise exception 'O cashback não está ativo.' using errcode = '22023';
    end if;
    if jsonb_typeof(p -> 'items') = 'array' then
      for v_item in select * from jsonb_array_elements(p -> 'items') loop
        v_subtotal := v_subtotal + coalesce((v_item ->> 'quantity')::int, 0) * coalesce((v_item ->> 'unit_price')::numeric, 0);
      end loop;
    end if;
    select available into v_avail from cashback_position(v_customer);
    if v_cb > v_avail then
      raise exception 'Saldo de cashback insuficiente: R$ %.', to_char(v_avail, 'FM999G999G990D00') using errcode = '22023';
    end if;
    v_max := floor((v_subtotal - v_discount) * v_prog.max_redeem_pct) / 100;
    if v_cb > v_max then
      raise exception 'O cashback pode pagar no máximo % %% da compra (R$ %).', replace(trim_scale(v_prog.max_redeem_pct)::text, '.', ','),
        to_char(v_max, 'FM999G999G990D00') using errcode = '22023';
    end if;
  end if;

  -- O cashback entra como desconto: a receita a receber e a base do novo cashback já saem sem ele.
  v_sale := create_sale_core((p - 'source' - 'external_id' - 'import_batch_id' - 'allow_customer_create' - 'time_known' - 'cashback_used' - 'discount')
                             || jsonb_build_object('source', 'manual', 'discount', v_discount + v_cb), true, true);
  if v_cb > 0 then
    update sales set cashback_used = v_cb where id = v_sale;
    insert into loyalty_ledger (org_id, customer_id, kind, amount, sale_id, notes)
    values (v_org, v_customer, 'cashback_uso', -v_cb, v_sale, 'Usado na venda');
  end if;
  return v_sale;
end $$;
revoke execute on function public.register_sale(jsonb) from public, anon;
grant execute on function public.register_sale(jsonb) to authenticated, service_role;

-- Uso avulso de cashback (fora de uma venda) deixa de existir: era a origem de
-- descontos que não apareciam na venda nem no financeiro.
create or replace function public.tg_loyalty_no_loose_cashback() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.kind = 'cashback_uso' and new.sale_id is null then
    raise exception 'Use o cashback no registro da venda, para que o desconto entre no caixa e no financeiro.' using errcode = '22023';
  end if;
  return new;
end $$;
drop trigger if exists loyalty_ledger_no_loose_cashback on public.loyalty_ledger;
create trigger loyalty_ledger_no_loose_cashback before insert on public.loyalty_ledger
  for each row execute function public.tg_loyalty_no_loose_cashback();

-- ---------------------------------------------------------------------
-- Cancelamento: estorna o que foi ganho (líquido) e devolve o que foi usado
-- ---------------------------------------------------------------------
create or replace function public.tg_sales_loyalty()
returns trigger language plpgsql security definer set search_path = public as $$
declare p loyalty_programs; o organizations; d date; v_base numeric; v_used numeric;
begin
  if tg_op = 'INSERT' then
    if new.customer_id is null or new.status <> 'concluida' then return new; end if;
    select * into p from loyalty_programs where org_id = new.org_id;
    if not found or p.status <> 'ativo' then return new; end if;
    select * into o from organizations where id = new.org_id;
    d := (new.sold_at at time zone o.timezone)::date;
    v_base := new.subtotal - new.discount - new.credit_used;   -- desconto já inclui o cashback usado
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
    -- estorno do ganho, líquido de estornos parciais já feitos (devoluções)
    insert into loyalty_ledger (org_id, customer_id, kind, points, amount, sale_id, notes)
    select org_id, customer_id, 'estorno', -sum(points), -sum(amount), new.id, 'Venda cancelada'
      from loyalty_ledger where sale_id = new.id and kind in ('pontos_credito','cashback_credito','estorno')
     group by org_id, customer_id having sum(points) <> 0 or sum(amount) <> 0;
    -- devolução do cashback usado, líquida do que já voltou
    select coalesce(sum(-amount) filter (where kind = 'cashback_uso'), 0) - coalesce(sum(amount) filter (where kind = 'cashback_restituido'), 0)
      into v_used from loyalty_ledger where sale_id = new.id;
    if v_used > 0 and new.customer_id is not null then
      select * into p from loyalty_programs where org_id = new.org_id;
      insert into loyalty_ledger (org_id, customer_id, kind, amount, sale_id, expires_on, notes)
      values (new.org_id, new.customer_id, 'cashback_restituido', v_used, new.id,
              (now() at time zone 'America/Sao_Paulo')::date + coalesce(p.cashback_validity_days, 30), 'Venda cancelada: cashback devolvido');
    end if;
  end if;
  return new;
end $$;

-- ---------------------------------------------------------------------
-- Devolução/troca parcial: proporcional ao valor devolvido
-- ---------------------------------------------------------------------
create or replace function public.tg_returns_loyalty() returns trigger
language plpgsql security definer set search_path = public as $$
declare s sales; p loyalty_programs; v_paid numeric; v_ratio numeric; v_earned numeric; v_earned_left numeric;
        v_used_left numeric; v_rev numeric; v_back numeric;
begin
  select * into s from sales where id = new.sale_id;
  if not found or s.customer_id is null then return new; end if;
  v_paid := s.subtotal - s.discount;
  v_ratio := new.value - case when tg_op = 'UPDATE' then old.value else 0 end;   -- só o valor novo
  if v_paid <= 0 or v_ratio <= 0 then return new; end if;
  v_ratio := least(1, v_ratio / v_paid);

  select coalesce(sum(amount) filter (where kind = 'cashback_credito'), 0),
         coalesce(sum(amount) filter (where kind in ('cashback_credito','estorno')), 0),
         coalesce(sum(-amount) filter (where kind = 'cashback_uso'), 0) - coalesce(sum(amount) filter (where kind = 'cashback_restituido'), 0)
    into v_earned, v_earned_left, v_used_left
    from loyalty_ledger where sale_id = s.id;

  v_rev := least(round(v_earned * v_ratio, 2), greatest(v_earned_left, 0));
  if v_rev > 0 then
    insert into loyalty_ledger (org_id, customer_id, kind, amount, sale_id, notes)
    values (s.org_id, s.customer_id, 'estorno', -v_rev, s.id, 'Devolução parcial');
  end if;
  v_back := least(round(s.cashback_used * v_ratio, 2), greatest(v_used_left, 0));
  if v_back > 0 then
    select * into p from loyalty_programs where org_id = s.org_id;
    insert into loyalty_ledger (org_id, customer_id, kind, amount, sale_id, expires_on, notes)
    values (s.org_id, s.customer_id, 'cashback_restituido', v_back, s.id,
            new.return_date + coalesce(p.cashback_validity_days, 30), 'Devolução parcial: cashback devolvido');
  end if;
  return new;
end $$;
drop trigger if exists sale_returns_loyalty on public.sale_returns;
-- register_return grava a devolução com valor 0 e atualiza o valor depois dos itens
create trigger sale_returns_loyalty after insert or update of value on public.sale_returns
  for each row execute function public.tg_returns_loyalty();

-- ---------------------------------------------------------------------
-- Passivo de cashback: quanto a loja deve aos clientes e o que vence
-- ---------------------------------------------------------------------
create or replace function public.cashback_liability(p_org uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare r record; pos record; v_total numeric := 0; v_7d numeric := 0; n int := 0; v_list jsonb := '[]'::jsonb;
        v_month date := date_trunc('month', (now() at time zone 'America/Sao_Paulo'))::date;
begin
  if not (has_perm(p_org, 'crm.fidelidade', 'view') or has_perm(p_org, 'financeiro', 'view')) then
    raise exception 'Sem permissão.' using errcode = '42501';
  end if;
  for r in
    select c.id, c.name, c.phone, c.marketing_consent
      from customers c
     where c.org_id = p_org and c.anonymized_at is null
       and exists (select 1 from loyalty_ledger l where l.customer_id = c.id and l.amount <> 0)
  loop
    select * into pos from cashback_position(r.id);
    if pos.available > 0 then
      n := n + 1; v_total := v_total + pos.available; v_7d := v_7d + pos.expiring_7d;
      v_list := v_list || jsonb_build_object('customer_id', r.id, 'name', r.name, 'phone', r.phone, 'consent', r.marketing_consent,
                                             'saldo', pos.available, 'vence_7d', pos.expiring_7d, 'proximo_vencimento', pos.next_expiry);
    end if;
  end loop;
  return jsonb_build_object(
    'total_aberto', round(v_total, 2), 'clientes', n, 'vence_7d', round(v_7d, 2),
    'concedido_mes', coalesce((select sum(amount) from loyalty_ledger where org_id = p_org and kind = 'cashback_credito'
                                and (created_at at time zone 'America/Sao_Paulo')::date >= v_month), 0),
    'usado_mes', coalesce((select sum(-amount) from loyalty_ledger where org_id = p_org and kind = 'cashback_uso'
                            and (created_at at time zone 'America/Sao_Paulo')::date >= v_month), 0),
    'clientes_lista', coalesce((select jsonb_agg(x order by (x ->> 'proximo_vencimento'), (x ->> 'saldo')::numeric desc)
                                  from jsonb_array_elements(v_list) x), '[]'::jsonb));
end $$;
revoke execute on function public.cashback_liability(uuid) from public, anon;
grant execute on function public.cashback_liability(uuid) to authenticated, service_role;
