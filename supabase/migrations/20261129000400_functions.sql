-- =====================================================================
-- 0004: Funções de negócio (RPC)
-- =====================================================================

-- ---------------------------------------------------------------------
-- Onboarding: cria a empresa, a primeira unidade e torna o usuário proprietário.
-- Também cria a configuração inicial (canais, marcas, categorias, conta caixa).
-- Isso é configuração, não dado demonstrativo: nenhuma venda/conta é criada.
-- ---------------------------------------------------------------------
create or replace function public.create_organization(
  p_name text,
  p_unit_name text default 'Loja principal',
  p_unit_address text default null,
  p_seed_brands boolean default true
)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_uid  uuid := auth.uid();
  v_org  uuid;
  v_unit uuid;
  v_name text;
  i      integer := 0;
begin
  if v_uid is null then
    raise exception 'Usuário não autenticado.' using errcode = '42501';
  end if;
  if coalesce(trim(p_name), '') = '' then
    raise exception 'Informe o nome da empresa.' using errcode = '22023';
  end if;

  perform set_config('app.bootstrap', 'on', true);

  insert into organizations (name) values (trim(p_name)) returning id into v_org;
  insert into units (org_id, name, address) values (v_org, coalesce(nullif(trim(p_unit_name), ''), 'Loja principal'), p_unit_address)
    returning id into v_unit;
  insert into memberships (org_id, user_id, role, job_title) values (v_org, v_uid, 'proprietario', 'Proprietário(a)');

  perform seed_default_permissions(v_org);

  foreach v_name in array array['Loja física','WhatsApp','Grupo VIP','Instagram','E-commerce'] loop
    i := i + 1;
    insert into sales_channels (org_id, name, sort_order) values (v_org, v_name, i);
  end loop;

  if p_seed_brands then
    foreach v_name in array array['Mini&Co','Milon','Pulla Bulla','Kyly','Ogochi','Gabriela Aquarela','Mania Jeans',
                                  'PinkX','Puket','Lupo','Fofinho','Rovitex','Chick Baby','Lecimar'] loop
      insert into brands (org_id, name) values (v_org, v_name);
    end loop;
  end if;

  insert into financial_categories (org_id, name, kind, dre_group) values
    (v_org, 'Vendas',                       'receber', 'receita'),
    (v_org, 'Outras receitas',              'receber', 'receita'),
    (v_org, 'Compra de mercadorias',        'pagar',   'custo_mercadoria'),
    (v_org, 'Aluguel e condomínio',         'pagar',   'despesa_operacional'),
    (v_org, 'Folha e encargos',             'pagar',   'despesa_operacional'),
    (v_org, 'Pró-labore',                   'pagar',   'despesa_operacional'),
    (v_org, 'Energia, água e internet',     'pagar',   'despesa_operacional'),
    (v_org, 'Marketing e tráfego pago',     'pagar',   'despesa_operacional'),
    (v_org, 'Influenciadoras e produção',   'pagar',   'despesa_operacional'),
    (v_org, 'Sistemas e assinaturas',       'pagar',   'despesa_operacional'),
    (v_org, 'Impostos sobre vendas',        'pagar',   'despesa_operacional'),
    (v_org, 'Contabilidade',                'pagar',   'despesa_operacional'),
    (v_org, 'Embalagens e materiais',       'pagar',   'despesa_operacional'),
    (v_org, 'Taxas bancárias e de cartão',  'pagar',   'despesa_financeira'),
    (v_org, 'Juros e multas',               'pagar',   'despesa_financeira'),
    (v_org, 'Empréstimos (amortização)',    'pagar',   'outros'),
    (v_org, 'Investimentos e reformas',     'pagar',   'investimento'),
    (v_org, 'Retirada de sócios',           'pagar',   'retirada_socios');

  insert into financial_accounts (org_id, unit_id, name, type) values (v_org, v_unit, 'Caixa da loja', 'caixa');

  perform set_config('app.bootstrap', 'off', true);
  return v_org;
end $$;

-- ---------------------------------------------------------------------
-- Vincula um usuário existente à empresa (usado após o convite por e-mail)
-- ---------------------------------------------------------------------
create or replace function public.add_member(
  p_org uuid, p_user uuid, p_role public.app_role, p_unit uuid default null, p_job_title text default null
)
returns uuid language plpgsql security invoker set search_path = public as $$
declare v_id uuid;
begin
  insert into memberships (org_id, user_id, role, unit_id, job_title)
  values (p_org, p_user, p_role, p_unit, p_job_title)
  on conflict (org_id, user_id) do update
    set role = excluded.role, unit_id = excluded.unit_id, job_title = excluded.job_title, active = true
  returning id into v_id;
  return v_id;
end $$;

-- ---------------------------------------------------------------------
-- Registro de venda (atômico): venda + itens + recebíveis no financeiro
-- ---------------------------------------------------------------------
create or replace function public.register_sale(p jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_org        uuid := (p ->> 'org_id')::uuid;
  v_unit       uuid := (p ->> 'unit_id')::uuid;
  v_org_row    organizations;
  v_sale       uuid;
  v_customer   uuid := nullif(p ->> 'customer_id', '')::uuid;
  v_method     payment_method := (p ->> 'payment_method')::payment_method;
  v_inst       integer := greatest(1, least(24, coalesce((p ->> 'installments')::int, 1)));
  v_discount   numeric(12,2) := coalesce((p ->> 'discount')::numeric, 0);
  v_sold_at    timestamptz := coalesce((p ->> 'sold_at')::timestamptz, now());
  v_subtotal   numeric(12,2) := 0;
  v_total      numeric(12,2);
  v_local_date date;
  v_cat        uuid;
  v_item       jsonb;
  v_fee_pct    numeric := 0;
  v_days       integer := 0;
  v_parcel     numeric(14,2);
  v_parcel_fee numeric(14,2);
  v_acc_amt    numeric(14,2) := 0;
  v_acc_fee    numeric(14,2) := 0;
  v_gross      numeric(14,2);
  n            integer;
begin
  if not has_perm(v_org, 'comercial', 'create') or not can_access_unit(v_org, v_unit) then
    raise exception 'Sem permissão para registrar vendas nesta unidade.' using errcode = '42501';
  end if;
  if not exists (select 1 from units where id = v_unit and org_id = v_org and active) then
    raise exception 'Unidade inválida.' using errcode = '22023';
  end if;
  if jsonb_typeof(p -> 'items') <> 'array' or jsonb_array_length(p -> 'items') = 0 then
    raise exception 'Informe ao menos um item.' using errcode = '22023';
  end if;
  if v_method in ('dinheiro','pix','cartao_debito','transferencia') then
    v_inst := 1;
  end if;

  select * into v_org_row from organizations where id = v_org;
  v_local_date := (v_sold_at at time zone v_org_row.timezone)::date;

  -- Cliente novo informado só pelo nome (requer permissão de CRM)
  if v_customer is null and coalesce(trim(p ->> 'customer_name'), '') <> '' then
    if has_perm(v_org, 'crm', 'create') then
      insert into customers (org_id, unit_id, name, phone, source_channel_id)
      values (v_org, v_unit, trim(p ->> 'customer_name'), nullif(trim(p ->> 'customer_phone'), ''),
              nullif(p ->> 'channel_id', '')::uuid)
      returning id into v_customer;
    end if;
  elsif v_customer is not null and not exists (select 1 from customers where id = v_customer and org_id = v_org) then
    raise exception 'Cliente inválido.' using errcode = '22023';
  end if;

  for v_item in select * from jsonb_array_elements(p -> 'items') loop
    if coalesce((v_item ->> 'quantity')::int, 0) <= 0 or coalesce((v_item ->> 'unit_price')::numeric, -1) < 0 then
      raise exception 'Item com quantidade ou preço inválido.' using errcode = '22023';
    end if;
    v_subtotal := v_subtotal + (v_item ->> 'quantity')::int * (v_item ->> 'unit_price')::numeric;
  end loop;

  if v_discount < 0 or v_discount > v_subtotal then
    raise exception 'Desconto inválido.' using errcode = '22023';
  end if;
  v_total := v_subtotal - v_discount;

  insert into sales (org_id, unit_id, sold_at, channel_id, customer_id, seller_id, payment_method, installments,
                     subtotal, discount, notes)
  values (v_org, v_unit, v_sold_at, nullif(p ->> 'channel_id', '')::uuid, v_customer,
          coalesce(nullif(p ->> 'seller_id', '')::uuid, auth.uid()), v_method, v_inst,
          v_subtotal, v_discount, nullif(trim(p ->> 'notes'), ''))
  returning id into v_sale;

  for v_item in select * from jsonb_array_elements(p -> 'items') loop
    insert into sale_items (sale_id, org_id, product_id, brand_id, description, size, quantity, unit_price, unit_cost)
    values (v_sale, v_org, nullif(v_item ->> 'product_id', '')::uuid, nullif(v_item ->> 'brand_id', '')::uuid,
            coalesce(nullif(trim(v_item ->> 'description'), ''), 'Item'), nullif(trim(v_item ->> 'size'), ''),
            (v_item ->> 'quantity')::int, (v_item ->> 'unit_price')::numeric,
            nullif(v_item ->> 'unit_cost', '')::numeric);
  end loop;

  if v_total = 0 then
    return v_sale;
  end if;

  -- Recebíveis gerados automaticamente
  select id into v_cat from financial_categories where org_id = v_org and kind = 'receber' and name = 'Vendas';

  if v_method in ('dinheiro','pix','transferencia') then
    insert into financial_entries (org_id, unit_id, kind, description, category_id, amount, due_date, competence_date,
                                   status, paid_at, paid_amount, payment_method, sale_id)
    values (v_org, v_unit, 'receber', 'Venda ' || left(v_sale::text, 8), v_cat, v_total, v_local_date, v_local_date,
            'pago', v_local_date, v_total, v_method, v_sale);
    return v_sale;
  end if;

  if v_method = 'cartao_debito' then
    v_fee_pct := v_org_row.card_fee_debit_pct; v_days := v_org_row.card_debit_days;
  elsif v_method = 'cartao_credito' then
    v_fee_pct := v_org_row.card_fee_credit_pct; v_days := v_org_row.card_credit_days;
  else
    v_fee_pct := 0; v_days := 30;
  end if;

  for n in 1..v_inst loop
    if n < v_inst then
      v_gross := round(v_total / v_inst, 2);
    else
      v_gross := v_total - round(v_total / v_inst, 2) * (v_inst - 1);
    end if;
    v_parcel_fee := round(v_gross * v_fee_pct / 100, 2);
    v_parcel := v_gross - v_parcel_fee;
    insert into financial_entries (org_id, unit_id, kind, description, category_id, amount, fee_amount, due_date,
                                   competence_date, status, payment_method, installment_number, installment_total, sale_id)
    values (v_org, v_unit, 'receber',
            'Venda ' || left(v_sale::text, 8) || case when v_inst > 1 then ' (' || n || '/' || v_inst || ')' else '' end,
            v_cat, v_parcel, v_parcel_fee,
            case when v_method in ('cartao_debito','cartao_credito') then v_local_date + v_days * n
                 else v_local_date + 30 * n end,
            v_local_date, 'pendente', v_method, n, v_inst, v_sale);
  end loop;

  return v_sale;
end $$;

-- Cancelamento de venda: mantém histórico, cancela recebíveis pendentes
create or replace function public.cancel_sale(p_sale uuid, p_reason text default null)
returns void language plpgsql security definer set search_path = public as $$
declare v_s sales;
begin
  select * into v_s from sales where id = p_sale;
  if not found or not has_perm(v_s.org_id, 'comercial', 'edit') or not can_access_unit(v_s.org_id, v_s.unit_id) then
    raise exception 'Sem permissão para cancelar esta venda.' using errcode = '42501';
  end if;
  update sales set status = 'cancelada',
         notes = concat_ws(E'\n', notes, 'Cancelada: ' || coalesce(p_reason, 'sem motivo informado'))
   where id = p_sale;
  update financial_entries set status = 'cancelado', paid_at = null
   where sale_id = p_sale and status = 'pendente';
end $$;

-- Baixa de lançamento financeiro
create or replace function public.settle_entry(p_entry uuid, p_paid_at date default null, p_amount numeric default null)
returns void language plpgsql security invoker set search_path = public as $$
begin
  update financial_entries
     set status = 'pago',
         paid_at = coalesce(p_paid_at, (now() at time zone (select o.timezone from organizations o where o.id = financial_entries.org_id))::date),
         paid_amount = coalesce(p_amount, amount)
   where id = p_entry and status = 'pendente';
  if not found then
    raise exception 'Lançamento não encontrado, já baixado ou sem permissão.' using errcode = 'P0002';
  end if;
end $$;

-- LGPD: anonimização de cliente (preserva histórico de vendas sem dados pessoais)
create or replace function public.anonymize_customer(p_customer uuid)
returns void language plpgsql security invoker set search_path = public as $$
begin
  update customers
     set name = 'Cliente anonimizado', phone = null, email = null, instagram = null, city = null,
         notes = null, marketing_consent = false, anonymized_at = now()
   where id = p_customer;
  if not found then
    raise exception 'Cliente não encontrado ou sem permissão.' using errcode = 'P0002';
  end if;
end $$;

-- ---------------------------------------------------------------------
-- Central de Comando: todos os indicadores em uma chamada.
-- SECURITY INVOKER: o RLS de cada tabela se aplica; blocos sem permissão
-- retornam null (a interface mostra "sem acesso", nunca zero falso).
-- ---------------------------------------------------------------------
create or replace function public.get_command_center(
  p_org uuid, p_unit uuid default null, p_today date default null, p_from date default null, p_to date default null
)
returns jsonb language plpgsql stable security invoker set search_path = public as $$
declare
  v_tz        text;
  v_today     date;
  v_from      date;
  v_to        date;
  v_week      date;
  v_month     date;
  v_year      date;
  v_active_days integer;
  can_sales   boolean := has_perm(p_org, 'comercial', 'view');
  can_fin     boolean := has_perm(p_org, 'central.financeiro', 'view') and has_perm(p_org, 'financeiro', 'view');
  can_crm     boolean := has_perm(p_org, 'crm', 'view');
  can_mkt     boolean := has_perm(p_org, 'marketing', 'view');
  can_stock   boolean := has_perm(p_org, 'estoque', 'view');
  can_goal    boolean := has_perm(p_org, 'central', 'view');
  v_sales     jsonb;
  v_fin       jsonb;
  v_result    jsonb;
begin
  if not is_member(p_org) then
    raise exception 'Acesso negado.' using errcode = '42501';
  end if;

  select timezone, active_customer_days into v_tz, v_active_days from organizations where id = p_org;
  v_today := coalesce(p_today, (now() at time zone v_tz)::date);
  v_week  := date_trunc('week', v_today)::date;    -- semana começa na segunda-feira
  v_month := date_trunc('month', v_today)::date;
  v_year  := date_trunc('year', v_today)::date;
  v_from  := coalesce(p_from, v_month);
  v_to    := coalesce(p_to, v_today);

  -- -------------------------------------------------------------- vendas
  if can_sales then
    with s as (
      select sa.*, (sa.sold_at at time zone v_tz)::date as d
        from sales sa
       where sa.org_id = p_org and sa.status = 'concluida'
         and (p_unit is null or sa.unit_id = p_unit)
         and (sa.sold_at at time zone v_tz)::date between least(v_year, v_from, v_today - 400) and greatest(v_today, v_to)
    ),
    items as (
      select si.*, s.d, s.total as sale_total, s.subtotal as sale_subtotal
        from sale_items si join s on s.id = si.sale_id
    )
    select jsonb_build_object(
      'today',        coalesce((select sum(total) from s where d = v_today), 0),
      'week',         coalesce((select sum(total) from s where d between v_week and v_today), 0),
      'month',        coalesce((select sum(total) from s where d between v_month and v_today), 0),
      'year',         coalesce((select sum(total) from s where d between v_year and v_today), 0),
      'period',       coalesce((select sum(total) from s where d between v_from and v_to), 0),
      'month_count',  (select count(*) from s where d between v_month and v_today),
      'period_count', (select count(*) from s where d between v_from and v_to),
      'daily_month',  coalesce((
          select jsonb_agg(jsonb_build_object('date', g::date, 'total', coalesce(x.t, 0)) order by g)
            from generate_series(v_month, (v_month + interval '1 month - 1 day')::date, interval '1 day') g
            left join (select d, sum(total) t from s group by d) x on x.d = g::date
          ), '[]'::jsonb),
      'monthly_12',   coalesce((
          select jsonb_agg(jsonb_build_object('month', g::date, 'total', coalesce(x.t, 0)) order by g)
            from generate_series((v_month - interval '11 months')::date, v_month, interval '1 month') g
            left join (select date_trunc('month', d)::date m, sum(total) t from s group by 1) x on x.m = g::date
          ), '[]'::jsonb),
      'by_channel',   coalesce((
          select jsonb_agg(jsonb_build_object('name', coalesce(c.name, 'Sem canal'), 'total', t, 'count', n) order by t desc)
            from (select channel_id, sum(total) t, count(*) n from s where d between v_from and v_to group by channel_id) x
            left join sales_channels c on c.id = x.channel_id
          ), '[]'::jsonb),
      'by_brand',     coalesce((
          select jsonb_agg(jsonb_build_object('name', coalesce(b.name, 'Sem marca'), 'total', t, 'qty', q) order by t desc)
            from (
              select brand_id,
                     -- desconto da venda rateado proporcionalmente entre os itens
                     round(sum(case when sale_subtotal > 0 then total * sale_total / sale_subtotal else 0 end), 2) t,
                     sum(quantity) q
                from items where d between v_from and v_to group by brand_id
            ) x left join brands b on b.id = x.brand_id
          ), '[]'::jsonb),
      'by_seller',    coalesce((
          select jsonb_agg(jsonb_build_object('user_id', seller_id, 'name', coalesce(pr.full_name, pr.email, 'Sem vendedor'),
                                              'total', t, 'count', n, 'ticket', round(t / nullif(n, 0), 2)) order by t desc)
            from (select seller_id, sum(total) t, count(*) n from s where d between v_from and v_to group by seller_id) x
            left join profiles pr on pr.id = x.seller_id
          ), '[]'::jsonb),
      'cogs_month',   coalesce((select sum(quantity * unit_cost) from items where d between v_month and v_today and unit_cost is not null), 0),
      'cogs_coverage', (select round(100.0 * coalesce(sum(total) filter (where unit_cost is not null), 0) / nullif(sum(total), 0), 1)
                          from items where d between v_month and v_today),
      'has_any',      exists (select 1 from sales where org_id = p_org)
    ) into v_sales;
  end if;

  -- ----------------------------------------------------------- financeiro
  if can_fin then
    with e as (
      select fe.*, fc.dre_group
        from financial_entries fe
        left join financial_categories fc on fc.id = fe.category_id
       where fe.org_id = p_org and fe.status <> 'cancelado'
         and (p_unit is null or fe.unit_id = p_unit or fe.unit_id is null)
    )
    select jsonb_build_object(
      'balance',
         coalesce((select sum(opening_balance) from financial_accounts
                    where org_id = p_org and active and (p_unit is null or unit_id = p_unit or unit_id is null)), 0)
       + coalesce((select sum(coalesce(paid_amount, amount)) from e where kind = 'receber' and status = 'pago'), 0)
       - coalesce((select sum(coalesce(paid_amount, amount)) from e where kind = 'pagar' and status = 'pago'), 0),
      'payable_pending',    coalesce((select sum(amount) from e where kind = 'pagar' and status = 'pendente'), 0),
      'payable_count',      (select count(*) from e where kind = 'pagar' and status = 'pendente'),
      'payable_next7',      coalesce((select sum(amount) from e where kind = 'pagar' and status = 'pendente'
                                         and due_date between v_today and v_today + 7), 0),
      'receivable_pending', coalesce((select sum(amount) from e where kind = 'receber' and status = 'pendente'
                                         and coalesce(payment_method::text, '') not in ('cartao_debito','cartao_credito')), 0),
      'card_receivables',   coalesce((select sum(amount) from e where kind = 'receber' and status = 'pendente'
                                         and payment_method in ('cartao_debito','cartao_credito')), 0),
      'card_overdue_count', (select count(*) from e where kind = 'receber' and status = 'pendente'
                                         and payment_method in ('cartao_debito','cartao_credito') and due_date < v_today),
      'overdue_total',      coalesce((select sum(amount) from e where kind = 'pagar' and status = 'pendente' and due_date < v_today), 0),
      'overdue_count',      (select count(*) from e where kind = 'pagar' and status = 'pendente' and due_date < v_today),
      'expenses_month',     coalesce((select sum(amount) from e where kind = 'pagar'
                                         and competence_date between v_month and (v_month + interval '1 month - 1 day')::date
                                         and dre_group in ('despesa_operacional','despesa_financeira')), 0),
      'card_fees_month',    coalesce((select sum(fee_amount) from e where kind = 'receber'
                                         and competence_date between v_month and v_today), 0),
      'cash_flow_6m',       coalesce((
          select jsonb_agg(jsonb_build_object('month', g::date, 'in', coalesce(x.i, 0), 'out', coalesce(x.o, 0)) order by g)
            from generate_series((v_month - interval '5 months')::date, v_month, interval '1 month') g
            left join (
              select date_trunc('month', paid_at)::date m,
                     sum(coalesce(paid_amount, amount)) filter (where kind = 'receber') i,
                     sum(coalesce(paid_amount, amount)) filter (where kind = 'pagar') o
                from e where status = 'pago' group by 1
            ) x on x.m = g::date
          ), '[]'::jsonb),
      'upcoming',           coalesce((
          select jsonb_agg(row_to_json(u)::jsonb order by u.due_date)
            from (select id, kind, description, counterparty, amount, due_date
                    from e where status = 'pendente' and due_date <= v_today + 7
                   order by due_date limit 8) u
          ), '[]'::jsonb),
      'has_any',            exists (select 1 from financial_entries where org_id = p_org)
    ) into v_fin;
  end if;

  v_result := jsonb_build_object(
    'reference', jsonb_build_object('today', v_today, 'week_start', v_week, 'month_start', v_month,
                                    'year_start', v_year, 'from', v_from, 'to', v_to, 'timezone', v_tz),
    'access', jsonb_build_object('sales', can_sales, 'finance', can_fin, 'crm', can_crm,
                                 'marketing', can_mkt, 'stock', can_stock),
    'sales', v_sales,
    'finance', v_fin,
    'goal', case when can_goal then (
        select jsonb_build_object('amount', amount, 'scope', case when unit_id is null then 'empresa' else 'unidade' end)
          from sales_goals
         where org_id = p_org and month = v_month and (unit_id is not distinct from p_unit)
         limit 1) end,
    'working_weekdays', (select to_jsonb(working_weekdays) from organizations where id = p_org),
    'stock', case when can_stock then (
        select jsonb_build_object(
          'cost',  coalesce(sum(sl.quantity * p.cost_price), 0),
          'sale',  coalesce(sum(sl.quantity * p.sale_price), 0),
          'units', coalesce(sum(sl.quantity), 0),
          'skus',  count(distinct p.id),
          'missing_cost', count(*) filter (where p.cost_price is null and sl.quantity > 0),
          'low',   count(*) filter (where sl.quantity <= sl.min_qty and sl.min_qty > 0))
          from stock_levels sl join products p on p.id = sl.product_id
         where sl.org_id = p_org and sl.quantity > 0 and (p_unit is null or sl.unit_id = p_unit)) end,
    'customers', case when can_crm then jsonb_build_object(
        'active', (select count(distinct s.customer_id) from sales s
                    where s.org_id = p_org and s.status = 'concluida' and s.customer_id is not null
                      and (s.sold_at at time zone v_tz)::date > v_today - v_active_days
                      and (p_unit is null or s.unit_id = p_unit)),
        'total',  (select count(*) from customers where org_id = p_org and anonymized_at is null),
        'active_days', v_active_days) end,
    'campaigns', case when can_mkt then coalesce((
        select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'starts_on', starts_on, 'ends_on', ends_on) order by starts_on)
          from campaigns
         where org_id = p_org and status = 'ativa' and starts_on <= v_today and (ends_on is null or ends_on >= v_today)
           and (p_unit is null or unit_id = p_unit or unit_id is null)), '[]'::jsonb) end,
    'tasks', coalesce((
        select jsonb_agg(row_to_json(t)::jsonb)
          from (select id, title, priority, status, due_date, assigned_to
                  from tasks
                 where org_id = p_org and status in ('a_fazer','em_andamento')
                   and (p_unit is null or unit_id = p_unit or unit_id is null)
                 order by case priority when 'urgente' then 0 when 'alta' then 1 when 'media' then 2 else 3 end,
                          due_date nulls last
                 limit 8) t), '[]'::jsonb)
  );
  return v_result;
end $$;

-- ---------------------------------------------------------------------
-- Busca global (respeita RLS: cada um só encontra o que pode ver)
-- ---------------------------------------------------------------------
create or replace function public.global_search(p_org uuid, p_query text, p_limit integer default 6)
returns table (kind text, id uuid, title text, subtitle text, href text)
language sql stable security invoker set search_path = public as $$
  with q as (select '%' || replace(replace(trim(p_query), '%', ''), '_', '') || '%' as pat)
  (select 'cliente', c.id, c.name, coalesce(c.phone, c.email, ''), '/clientes?id=' || c.id
     from customers c, q where c.org_id = p_org and c.anonymized_at is null
      and (c.name ilike q.pat or c.phone ilike q.pat or c.email ilike q.pat) limit p_limit)
  union all
  (select 'tarefa', t.id, t.title, t.status::text, '/agenda?id=' || t.id
     from tasks t, q where t.org_id = p_org and t.title ilike q.pat limit p_limit)
  union all
  (select 'financeiro', f.id, f.description, f.kind::text || ' · ' || to_char(f.due_date, 'DD/MM/YYYY'), '/financeiro?id=' || f.id
     from financial_entries f, q where f.org_id = p_org and (f.description ilike q.pat or f.counterparty ilike q.pat) limit p_limit)
  union all
  (select 'campanha', m.id, m.name, m.status::text, '/marketing?id=' || m.id
     from campaigns m, q where m.org_id = p_org and m.name ilike q.pat limit p_limit)
  union all
  (select 'marca', b.id, b.name, 'Marca', '/configuracoes/canais-e-marcas'
     from brands b, q where b.org_id = p_org and b.name ilike q.pat limit p_limit);
$$;

-- Notificações: marcar todas como lidas
create or replace function public.mark_all_notifications_read(p_org uuid)
returns void language sql security invoker set search_path = public as $$
  update notifications set read_at = now() where org_id = p_org and user_id = auth.uid() and read_at is null;
$$;

-- Permissões de execução: só usuários autenticados
revoke execute on all functions in schema public from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke execute on all functions in schema public from anon';
  end if;
end $$;
grant execute on function
  public.create_organization(text, text, text, boolean),
  public.add_member(uuid, uuid, public.app_role, uuid, text),
  public.register_sale(jsonb),
  public.cancel_sale(uuid, text),
  public.settle_entry(uuid, date, numeric),
  public.anonymize_customer(uuid),
  public.get_command_center(uuid, uuid, date, date, date),
  public.global_search(uuid, text, integer),
  public.mark_all_notifications_read(uuid),
  public.my_permissions(uuid),
  public.has_perm(uuid, text, public.perm_action),
  public.is_member(uuid),
  public.can_access_unit(uuid, uuid),
  public.shares_org_with(uuid),
  public.current_role_in(uuid)
to authenticated;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    execute 'grant execute on all functions in schema public to service_role';
  end if;
end $$;
