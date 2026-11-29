-- =====================================================================
-- 0008: Financeiro — view de títulos e funções transacionais
-- =====================================================================

-- ---------------------------------------------------------------------
-- Onboarding atualizado (categorias já no padrão do DRE gerencial)
-- ---------------------------------------------------------------------
create or replace function public.create_organization(
  p_name text, p_unit_name text default 'Loja principal', p_unit_address text default null, p_seed_brands boolean default true
)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid(); v_org uuid; v_unit uuid; v_name text; i integer := 0;
begin
  if v_uid is null then raise exception 'Usuário não autenticado.' using errcode = '42501'; end if;
  if coalesce(trim(p_name), '') = '' then raise exception 'Informe o nome da empresa.' using errcode = '22023'; end if;
  perform set_config('app.bootstrap', 'on', true);

  insert into organizations (name) values (trim(p_name)) returning id into v_org;
  insert into units (org_id, name, address) values (v_org, coalesce(nullif(trim(p_unit_name), ''), 'Loja principal'), p_unit_address)
    returning id into v_unit;
  insert into memberships (org_id, user_id, role, job_title) values (v_org, v_uid, 'proprietario', 'Proprietário(a)');
  perform seed_default_permissions(v_org);
  perform seed_finance_permissions(v_org);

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
    (v_org, 'Impostos sobre vendas',        'pagar',   'deducao'),
    (v_org, 'Taxas bancárias e de cartão',  'pagar',   'despesa_variavel'),
    (v_org, 'Embalagens e materiais',       'pagar',   'despesa_variavel'),
    (v_org, 'Aluguel e condomínio',         'pagar',   'despesa_fixa'),
    (v_org, 'Folha e encargos',             'pagar',   'despesa_fixa'),
    (v_org, 'Pró-labore',                   'pagar',   'despesa_fixa'),
    (v_org, 'Energia, água e internet',     'pagar',   'despesa_fixa'),
    (v_org, 'Marketing e tráfego pago',     'pagar',   'despesa_fixa'),
    (v_org, 'Influenciadoras e produção',   'pagar',   'despesa_fixa'),
    (v_org, 'Sistemas e assinaturas',       'pagar',   'despesa_fixa'),
    (v_org, 'Contabilidade',                'pagar',   'despesa_fixa'),
    (v_org, 'Juros e multas',               'pagar',   'despesa_financeira'),
    (v_org, 'Investimentos e reformas',     'pagar',   'investimento'),
    (v_org, 'Retirada de sócios',           'pagar',   'retirada_socios');
  perform seed_finance_defaults(v_org);

  insert into financial_accounts (org_id, unit_id, name, type) values (v_org, v_unit, 'Caixa da loja', 'caixa');
  perform set_config('app.bootstrap', 'off', true);
  return v_org;
end $$;

-- ---------------------------------------------------------------------
-- View de títulos (security_invoker: o RLS das tabelas vale)
-- display_status: a_vencer | vence_hoje | vencida | parcialmente_paga | paga | renegociada | cancelada
-- ---------------------------------------------------------------------
create or replace view public.v_financial_entries with (security_invoker = true) as
with base as (
  select fe.*,
         (now() at time zone o.timezone)::date as today,
         fe.amount - coalesce(fe.paid_amount, 0) as open_amount
    from financial_entries fe
    join organizations o on o.id = fe.org_id
)
select b.id, b.org_id, b.unit_id, b.kind, b.description, b.counterparty, b.supplier_id, s.name as supplier_name,
       b.category_id, c.name as category_name, c.dre_group, b.cost_center_id, cc.name as cost_center_name,
       b.account_id, a.name as account_name, b.amount, b.fee_amount, b.amount + b.fee_amount as gross_amount,
       coalesce(b.paid_amount, 0) as paid_amount, b.open_amount,
       b.issue_date, b.due_date, b.competence_date, b.paid_at, b.status, b.payment_method,
       b.installment_number, b.installment_total, b.installment_group, b.barcode, b.document_number, b.notes,
       b.sale_id, (sa.sold_at at time zone 'America/Sao_Paulo')::date as sale_date,
       b.debt_id, b.renegotiation_id, b.renegotiated_into, b.principal_portion, b.interest_portion,
       b.acquirer_id, ca.name as acquirer_name, b.card_brand, b.fine_pct, b.interest_month_pct, b.created_at,
       case
         when b.status = 'cancelado' then 'cancelada'
         when b.status = 'renegociado' then 'renegociada'
         when b.status = 'pago' then 'paga'
         when b.status = 'parcial' then 'parcialmente_paga'
         when b.due_date < b.today then 'vencida'
         when b.due_date = b.today then 'vence_hoje'
         else 'a_vencer'
       end as display_status,
       (b.status in ('pendente','parcial') and b.due_date < b.today) as is_overdue,
       greatest(b.today - b.due_date, 0) as days_late,
       case when b.status in ('pendente','parcial') and b.due_date < b.today
            then round(b.open_amount * b.fine_pct / 100, 2) else 0 end as est_fine,
       case when b.status in ('pendente','parcial') and b.due_date < b.today
            then round(b.open_amount * b.interest_month_pct / 100 * (b.today - b.due_date) / 30.0, 2) else 0 end as est_interest,
       b.open_amount
         + case when b.status in ('pendente','parcial') and b.due_date < b.today
                then round(b.open_amount * b.fine_pct / 100, 2)
                   + round(b.open_amount * b.interest_month_pct / 100 * (b.today - b.due_date) / 30.0, 2) else 0 end
         as updated_amount,
       (select coalesce(sum(p.total_paid), 0) from financial_payments p where p.entry_id = b.id) as total_paid,
       (select count(*) from attachments at where at.entity_type = 'financial_entry' and at.entity_id = b.id) as attachments_count
  from base b
  left join suppliers s on s.id = b.supplier_id
  left join financial_categories c on c.id = b.category_id
  left join cost_centers cc on cc.id = b.cost_center_id
  left join financial_accounts a on a.id = b.account_id
  left join sales sa on sa.id = b.sale_id
  left join card_acquirers ca on ca.id = b.acquirer_id;

grant select on public.v_financial_entries to authenticated;

-- ---------------------------------------------------------------------
-- Criação de títulos com parcelamento
-- p: {org_id, kind, description, supplier_id, counterparty, category_id, cost_center_id, account_id, unit_id,
--     amount (total), installments, first_due_date, interval_days (0 = mensal), issue_date, competence_date,
--     competence_mode ('unica'|'parcela'), payment_method, barcode, document_number, fine_pct, interest_month_pct,
--     notes, import_hash, paid (bool, só para parcela única), paid_at}
-- ---------------------------------------------------------------------
create or replace function public.create_financial_entries(p jsonb)
returns uuid[] language plpgsql security invoker set search_path = public as $$
declare
  v_org     uuid := (p ->> 'org_id')::uuid;
  v_n       integer := greatest(1, least(120, coalesce((p ->> 'installments')::int, 1)));
  v_total   numeric(14,2) := (p ->> 'amount')::numeric;
  v_first   date := (p ->> 'first_due_date')::date;
  v_int     integer := coalesce((p ->> 'interval_days')::int, 0);
  v_group   uuid := case when v_n > 1 then gen_random_uuid() end;
  v_comp    date := coalesce(nullif(p ->> 'competence_date', '')::date, v_first);
  v_paid    boolean := coalesce((p ->> 'paid')::boolean, false) and v_n = 1;
  v_ids     uuid[] := '{}';
  v_amt     numeric(14,2);
  v_due     date;
  v_id      uuid;
  n         integer;
begin
  if v_total is null or v_total <= 0 then raise exception 'Informe um valor maior que zero.' using errcode = '22023'; end if;
  if v_first is null then raise exception 'Informe o vencimento.' using errcode = '22023'; end if;
  if (p ->> 'kind') not in ('pagar','receber') then raise exception 'Tipo inválido.' using errcode = '22023'; end if;

  for n in 1..v_n loop
    v_amt := case when n < v_n then round(v_total / v_n, 2) else v_total - round(v_total / v_n, 2) * (v_n - 1) end;
    v_due := case when v_int > 0 then v_first + v_int * (n - 1) else (v_first + make_interval(months => n - 1))::date end;
    insert into financial_entries (org_id, unit_id, kind, description, counterparty, supplier_id, category_id, cost_center_id,
      account_id, amount, due_date, competence_date, issue_date, payment_method, barcode, document_number, fine_pct,
      interest_month_pct, notes, installment_number, installment_total, installment_group, import_hash, status, paid_at)
    values (v_org, nullif(p ->> 'unit_id', '')::uuid, (p ->> 'kind')::entry_kind,
      trim(p ->> 'description') || case when v_n > 1 then ' (' || n || '/' || v_n || ')' else '' end,
      nullif(trim(p ->> 'counterparty'), ''), nullif(p ->> 'supplier_id', '')::uuid, nullif(p ->> 'category_id', '')::uuid,
      nullif(p ->> 'cost_center_id', '')::uuid, nullif(p ->> 'account_id', '')::uuid, v_amt, v_due,
      case when coalesce(p ->> 'competence_mode', 'parcela') = 'unica' then v_comp
           else case when v_n = 1 then v_comp else v_due end end,
      nullif(p ->> 'issue_date', '')::date, nullif(p ->> 'payment_method', '')::payment_method,
      nullif(trim(p ->> 'barcode'), ''), nullif(trim(p ->> 'document_number'), ''),
      coalesce((p ->> 'fine_pct')::numeric, 0), coalesce((p ->> 'interest_month_pct')::numeric, 0),
      nullif(trim(p ->> 'notes'), ''), case when v_n > 1 then n end, case when v_n > 1 then v_n end, v_group,
      case when v_n = 1 then nullif(p ->> 'import_hash', '') else nullif(p ->> 'import_hash', '') || ':' || n end,
      case when v_paid then 'pago' else 'pendente' end::entry_status,
      case when v_paid then coalesce(nullif(p ->> 'paid_at', '')::date, v_due) end)
    returning id into v_id;
    v_ids := v_ids || v_id;
  end loop;
  return v_ids;
end $$;

-- ---------------------------------------------------------------------
-- Pagamento integral ou parcial
-- p_close_divergence: recebível recebido a menor; fecha o título e registra a diferença como divergência
-- ---------------------------------------------------------------------
create or replace function public.register_payment(
  p_entry uuid, p_paid_at date, p_amount numeric, p_interest numeric default 0, p_fine numeric default 0,
  p_discount numeric default 0, p_account uuid default null, p_method public.payment_method default null,
  p_notes text default null, p_close_divergence boolean default false
)
returns uuid language plpgsql security invoker set search_path = public as $$
declare
  e financial_entries; v_open numeric; v_id uuid; v_amount numeric := p_amount; v_discount numeric := coalesce(p_discount, 0);
  v_div boolean := false;
begin
  select * into e from financial_entries where id = p_entry;
  if not found then raise exception 'Lançamento não encontrado ou sem permissão.' using errcode = 'P0002'; end if;
  v_open := e.amount - coalesce(e.paid_amount, 0);
  if p_amount is null or p_amount <= 0 then raise exception 'Informe o valor pago.' using errcode = '22023'; end if;
  if p_close_divergence then
    if e.kind <> 'receber' then raise exception 'Divergência só se aplica a recebimentos.' using errcode = '22023'; end if;
    if p_amount >= v_open then raise exception 'Não há diferença a registrar.' using errcode = '22023'; end if;
    v_discount := v_open - p_amount;   -- valor que deixou de ser recebido
    v_amount := v_open;
    v_div := true;
  end if;
  insert into financial_payments (org_id, unit_id, entry_id, paid_at, amount, interest, fine, discount, is_divergence,
                                  account_id, payment_method, notes)
  values (e.org_id, e.unit_id, e.id, coalesce(p_paid_at, (now() at time zone 'America/Sao_Paulo')::date), v_amount,
          coalesce(p_interest, 0), coalesce(p_fine, 0), v_discount, v_div,
          coalesce(p_account, e.account_id), coalesce(p_method, e.payment_method), p_notes)
  returning id into v_id;
  return v_id;
end $$;

-- Compatibilidade: baixa integral do saldo em aberto
create or replace function public.settle_entry(p_entry uuid, p_paid_at date default null, p_amount numeric default null)
returns void language plpgsql security invoker set search_path = public as $$
declare e financial_entries;
begin
  select * into e from financial_entries where id = p_entry and status in ('pendente','parcial');
  if not found then raise exception 'Lançamento não encontrado, já baixado ou sem permissão.' using errcode = 'P0002'; end if;
  perform register_payment(p_entry, p_paid_at, coalesce(p_amount, e.amount - coalesce(e.paid_amount, 0)));
end $$;

create or replace function public.cancel_entry(p_entry uuid, p_reason text default null)
returns void language plpgsql security invoker set search_path = public as $$
begin
  update financial_entries
     set status = 'cancelado', paid_at = null,
         notes = concat_ws(E'\n', notes, 'Cancelado: ' || coalesce(nullif(trim(p_reason), ''), 'sem motivo informado'))
   where id = p_entry and status = 'pendente' and coalesce(paid_amount, 0) = 0;
  if not found then
    raise exception 'Só é possível cancelar títulos em aberto sem pagamentos. Estorne os pagamentos antes.' using errcode = '22023';
  end if;
end $$;

-- ---------------------------------------------------------------------
-- Renegociação: títulos em aberto -> novas parcelas
-- p: {org_id, entry_ids[], creditor, new_total, installments, first_due_date, notes}
-- A diferença (novo total - saldo original) é custo financeiro (juros) rateado nas parcelas.
-- ---------------------------------------------------------------------
create or replace function public.renegotiate_entries(p jsonb)
returns uuid language plpgsql security invoker set search_path = public as $$
declare
  v_org    uuid := (p ->> 'org_id')::uuid;
  v_ids    uuid[] := array(select jsonb_array_elements_text(p -> 'entry_ids')::uuid);
  v_total  numeric(14,2) := (p ->> 'new_total')::numeric;
  v_n      integer := greatest(1, least(120, coalesce((p ->> 'installments')::int, 1)));
  v_first  date := (p ->> 'first_due_date')::date;
  v_open   numeric(14,2);
  v_cnt    integer;
  v_reneg  uuid;
  v_ref    financial_entries;
  v_amt    numeric(14,2);
  v_int    numeric(14,2);
  v_int_acc numeric(14,2) := 0;
  n        integer;
begin
  if not has_perm(v_org, 'financeiro.endividamento', 'create') then
    raise exception 'Sem permissão para renegociar.' using errcode = '42501';
  end if;
  select count(*), coalesce(sum(amount - coalesce(paid_amount, 0)), 0) into v_cnt, v_open
    from financial_entries where id = any(v_ids) and org_id = v_org and kind = 'pagar' and status in ('pendente','parcial');
  if v_cnt = 0 or v_cnt <> coalesce(array_length(v_ids, 1), 0) then
    raise exception 'Selecione apenas contas a pagar em aberto.' using errcode = '22023';
  end if;
  if v_total is null or v_total <= 0 then raise exception 'Informe o novo valor total.' using errcode = '22023'; end if;
  if v_first is null then raise exception 'Informe o primeiro vencimento.' using errcode = '22023'; end if;

  insert into renegotiations (org_id, creditor, original_open, new_total, installments, first_due_date, notes)
  values (v_org, coalesce(nullif(trim(p ->> 'creditor'), ''), 'Credor'), v_open, v_total, v_n, v_first, nullif(trim(p ->> 'notes'), ''))
  returning id into v_reneg;

  update financial_entries set status = 'renegociado', renegotiated_into = v_reneg where id = any(v_ids);

  select * into v_ref from financial_entries where id = v_ids[1];
  for n in 1..v_n loop
    v_amt := case when n < v_n then round(v_total / v_n, 2) else v_total - round(v_total / v_n, 2) * (v_n - 1) end;
    v_int := case when n < v_n then round(greatest(v_total - v_open, 0) / v_n, 2) else greatest(v_total - v_open, 0) - v_int_acc end;
    v_int_acc := v_int_acc + v_int;
    insert into financial_entries (org_id, unit_id, kind, description, counterparty, supplier_id, category_id, cost_center_id,
      amount, due_date, competence_date, installment_number, installment_total, renegotiation_id, interest_portion, principal_portion)
    values (v_org, v_ref.unit_id, 'pagar', 'Renegociação ' || coalesce(nullif(trim(p ->> 'creditor'), ''), '') || ' (' || n || '/' || v_n || ')',
      v_ref.counterparty, v_ref.supplier_id, v_ref.category_id, v_ref.cost_center_id, v_amt,
      (v_first + make_interval(months => n - 1))::date, (v_first + make_interval(months => n - 1))::date,
      n, v_n, v_reneg, v_int, v_amt - v_int);
  end loop;
  return v_reneg;
end $$;

-- ---------------------------------------------------------------------
-- Dívidas: cadastro com cronograma (Price, SAC ou sem juros)
-- p: {org_id, unit_id, kind, creditor, supplier_id, description, principal, monthly_rate, system, start_date,
--     first_due_date, installments, critical, register_inflow (bool), account_id, notes}
-- ---------------------------------------------------------------------
create or replace function public.create_debt(p jsonb)
returns uuid language plpgsql security invoker set search_path = public as $$
declare
  v_org   uuid := (p ->> 'org_id')::uuid;
  v_debt  uuid;
  d       debts;
  v_rate  numeric;
  v_pmt   numeric;
  v_bal   numeric;
  v_int   numeric(14,2);
  v_prin  numeric(14,2);
  v_cat   uuid;
  v_cat_in uuid;
  n       integer;
begin
  insert into debts (org_id, unit_id, kind, creditor, supplier_id, description, principal, monthly_rate, system,
                     start_date, first_due_date, installments, critical, notes)
  values (v_org, nullif(p ->> 'unit_id', '')::uuid, p ->> 'kind', trim(p ->> 'creditor'), nullif(p ->> 'supplier_id', '')::uuid,
          nullif(trim(p ->> 'description'), ''), (p ->> 'principal')::numeric, coalesce((p ->> 'monthly_rate')::numeric, 0),
          coalesce(p ->> 'system', 'price'), (p ->> 'start_date')::date, (p ->> 'first_due_date')::date,
          (p ->> 'installments')::int, coalesce((p ->> 'critical')::boolean, false), nullif(trim(p ->> 'notes'), ''))
  returning * into d;

  v_rate := case when d.system = 'sem_juros' then 0 else d.monthly_rate / 100 end;
  v_bal := d.principal;
  v_pmt := case when v_rate = 0 then d.principal / d.installments
                else d.principal * v_rate / (1 - power(1 + v_rate, -d.installments)) end;

  select id into v_cat from financial_categories where org_id = v_org and name = 'Empréstimos e financiamentos' and kind = 'pagar';

  for n in 1..d.installments loop
    v_int := round(v_bal * v_rate, 2);
    if n = d.installments then
      v_prin := round(v_bal, 2);
    elsif d.system = 'sac' then
      v_prin := round(d.principal / d.installments, 2);
    else
      v_prin := round(v_pmt - v_int, 2);
    end if;
    v_bal := v_bal - v_prin;
    insert into financial_entries (org_id, unit_id, kind, description, counterparty, supplier_id, category_id, amount,
      due_date, competence_date, installment_number, installment_total, debt_id, principal_portion, interest_portion)
    values (v_org, d.unit_id, 'pagar', d.creditor || coalesce(' · ' || d.description, '') || ' (' || n || '/' || d.installments || ')',
      d.creditor, d.supplier_id, v_cat, v_prin + v_int,
      (d.first_due_date + make_interval(months => n - 1))::date, (d.first_due_date + make_interval(months => n - 1))::date,
      n, d.installments, d.id, v_prin, v_int);
  end loop;

  -- Entrada do dinheiro do empréstimo (não é receita: captação)
  if coalesce((p ->> 'register_inflow')::boolean, false) then
    select id into v_cat_in from financial_categories where org_id = v_org and name = 'Empréstimos recebidos' and kind = 'receber';
    insert into financial_entries (org_id, unit_id, kind, description, counterparty, category_id, account_id, amount,
      due_date, competence_date, status, paid_at, debt_id)
    values (v_org, d.unit_id, 'receber', 'Captação ' || d.creditor, d.creditor, v_cat_in, nullif(p ->> 'account_id', '')::uuid,
      d.principal, d.start_date, d.start_date, 'pago', d.start_date, d.id);
  end if;
  return d.id;
end $$;

-- Quitação automática da dívida quando todas as parcelas forem pagas
create or replace function public.tg_debt_settled()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.debt_id is not null and new.kind = 'pagar' and new.status is distinct from old.status then
    update debts set status = case
      when not exists (select 1 from financial_entries where debt_id = new.debt_id and kind = 'pagar' and status in ('pendente','parcial'))
      then 'quitada' else 'ativa' end
     where id = new.debt_id and status in ('ativa','quitada');
  end if;
  return new;
end $$;
create trigger financial_entries_debt_settled after update on public.financial_entries
  for each row execute function public.tg_debt_settled();

-- ---------------------------------------------------------------------
-- Venda v2: taxas por operadora/bandeira/parcelas
-- ---------------------------------------------------------------------
create or replace function public.card_fee_for(p_org uuid, p_acquirer uuid, p_brand text, p_type text, p_installments int)
returns numeric language sql stable security definer set search_path = public as $$
  select coalesce(
    (select r.fee_pct from card_fee_rules r
      where r.org_id = p_org and r.acquirer_id = p_acquirer and r.payment_type = p_type
        and p_installments between r.installments_from and r.installments_to
        and r.card_brand in (coalesce(lower(p_brand), 'todas'), 'todas')
      order by (r.card_brand = 'todas'), (r.installments_to - r.installments_from) limit 1),
    (select case when p_type = 'debito' then card_fee_debit_pct else card_fee_credit_pct end from organizations where id = p_org));
$$;

create or replace function public.register_sale(p jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_org        uuid := (p ->> 'org_id')::uuid;
  v_unit       uuid := (p ->> 'unit_id')::uuid;
  v_org_row    organizations;
  v_acq        card_acquirers;
  v_acq_id     uuid := nullif(p ->> 'acquirer_id', '')::uuid;
  v_brand      text := nullif(lower(trim(p ->> 'card_brand')), '');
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
  v_parcel_fee numeric(14,2);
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
  if v_method in ('dinheiro','pix','cartao_debito','transferencia') then v_inst := 1; end if;
  if v_acq_id is not null then
    select * into v_acq from card_acquirers where id = v_acq_id and org_id = v_org;
    if not found then raise exception 'Operadora inválida.' using errcode = '22023'; end if;
  end if;

  select * into v_org_row from organizations where id = v_org;
  v_local_date := (v_sold_at at time zone v_org_row.timezone)::date;

  if v_customer is null and coalesce(trim(p ->> 'customer_name'), '') <> '' then
    if has_perm(v_org, 'crm', 'create') then
      insert into customers (org_id, unit_id, name, phone, source_channel_id)
      values (v_org, v_unit, trim(p ->> 'customer_name'), nullif(trim(p ->> 'customer_phone'), ''), nullif(p ->> 'channel_id', '')::uuid)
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
  if v_discount < 0 or v_discount > v_subtotal then raise exception 'Desconto inválido.' using errcode = '22023'; end if;
  v_total := v_subtotal - v_discount;

  insert into sales (org_id, unit_id, sold_at, channel_id, customer_id, seller_id, payment_method, installments,
                     subtotal, discount, notes, acquirer_id, card_brand)
  values (v_org, v_unit, v_sold_at, nullif(p ->> 'channel_id', '')::uuid, v_customer,
          coalesce(nullif(p ->> 'seller_id', '')::uuid, auth.uid()), v_method, v_inst, v_subtotal, v_discount,
          nullif(trim(p ->> 'notes'), ''),
          case when v_method in ('cartao_debito','cartao_credito') then v_acq_id end,
          case when v_method in ('cartao_debito','cartao_credito') then v_brand end)
  returning id into v_sale;

  for v_item in select * from jsonb_array_elements(p -> 'items') loop
    insert into sale_items (sale_id, org_id, product_id, brand_id, description, size, quantity, unit_price, unit_cost)
    values (v_sale, v_org, nullif(v_item ->> 'product_id', '')::uuid, nullif(v_item ->> 'brand_id', '')::uuid,
            coalesce(nullif(trim(v_item ->> 'description'), ''), 'Item'), nullif(trim(v_item ->> 'size'), ''),
            (v_item ->> 'quantity')::int, (v_item ->> 'unit_price')::numeric, nullif(v_item ->> 'unit_cost', '')::numeric);
  end loop;

  if v_total = 0 then return v_sale; end if;
  select id into v_cat from financial_categories where org_id = v_org and kind = 'receber' and name = 'Vendas';

  if v_method in ('dinheiro','pix','transferencia') then
    insert into financial_entries (org_id, unit_id, kind, description, category_id, amount, due_date, competence_date,
                                   status, paid_at, payment_method, sale_id)
    values (v_org, v_unit, 'receber', 'Venda ' || left(v_sale::text, 8), v_cat, v_total, v_local_date, v_local_date,
            'pago', v_local_date, v_method, v_sale);
    return v_sale;
  end if;

  if v_method = 'cartao_debito' then
    v_fee_pct := case when v_acq_id is not null then card_fee_for(v_org, v_acq_id, v_brand, 'debito', 1) else v_org_row.card_fee_debit_pct end;
    v_days := case when v_acq_id is not null then v_acq.debit_days else v_org_row.card_debit_days end;
  elsif v_method = 'cartao_credito' then
    v_fee_pct := case when v_acq_id is not null then card_fee_for(v_org, v_acq_id, v_brand, 'credito', v_inst) else v_org_row.card_fee_credit_pct end;
    v_days := case when v_acq_id is not null then v_acq.credit_days else v_org_row.card_credit_days end;
  else
    v_fee_pct := 0; v_days := 30;
  end if;

  for n in 1..v_inst loop
    v_gross := case when n < v_inst then round(v_total / v_inst, 2) else v_total - round(v_total / v_inst, 2) * (v_inst - 1) end;
    v_parcel_fee := round(v_gross * v_fee_pct / 100, 2);
    insert into financial_entries (org_id, unit_id, kind, description, category_id, amount, fee_amount, due_date,
      competence_date, status, payment_method, installment_number, installment_total, sale_id, acquirer_id, card_brand, account_id)
    values (v_org, v_unit, 'receber',
            'Venda ' || left(v_sale::text, 8) || case when v_inst > 1 then ' (' || n || '/' || v_inst || ')' else '' end,
            v_cat, v_gross - v_parcel_fee, v_parcel_fee,
            case when v_method in ('cartao_debito','cartao_credito') then v_local_date + v_days * n else v_local_date + 30 * n end,
            v_local_date, 'pendente', v_method, n, v_inst, v_sale,
            case when v_method in ('cartao_debito','cartao_credito') then v_acq_id end,
            case when v_method in ('cartao_debito','cartao_credito') then v_brand end,
            case when v_method in ('cartao_debito','cartao_credito') then v_acq.account_id end);
  end loop;
  return v_sale;
end $$;

-- Cancelar venda: também cancela parcelas "parcial"? Não: parciais exigem estorno manual.
create or replace function public.cancel_sale(p_sale uuid, p_reason text default null)
returns void language plpgsql security definer set search_path = public as $$
declare v_s sales;
begin
  select * into v_s from sales where id = p_sale;
  if not found or not has_perm(v_s.org_id, 'comercial', 'edit') or not can_access_unit(v_s.org_id, v_s.unit_id) then
    raise exception 'Sem permissão para cancelar esta venda.' using errcode = '42501';
  end if;
  update sales set status = 'cancelada',
         notes = concat_ws(E'\n', notes, 'Cancelada: ' || coalesce(p_reason, 'sem motivo informado')) where id = p_sale;
  update financial_entries set status = 'cancelado', paid_at = null
   where sale_id = p_sale and status = 'pendente' and coalesce(paid_amount, 0) = 0;
end $$;

-- ---------------------------------------------------------------------
-- Transferência entre contas
-- ---------------------------------------------------------------------
create or replace function public.transfer_between_accounts(p_org uuid, p_from uuid, p_to uuid, p_amount numeric, p_date date, p_notes text default null)
returns uuid language plpgsql security invoker set search_path = public as $$
declare v_id uuid;
begin
  if (select count(*) from financial_accounts where id in (p_from, p_to) and org_id = p_org) <> 2 then
    raise exception 'Contas inválidas.' using errcode = '22023';
  end if;
  insert into account_transfers (org_id, from_account_id, to_account_id, amount, transfer_date, notes)
  values (p_org, p_from, p_to, p_amount, p_date, p_notes) returning id into v_id;
  return v_id;
end $$;

-- ---------------------------------------------------------------------
-- Conciliação: sugestões e confirmação
-- ---------------------------------------------------------------------
create or replace function public.reconciliation_suggestions(p_org uuid, p_account uuid)
returns table (line_id uuid, match_type text, payment_id uuid, entry_id uuid, description text, amount numeric, ref_date date, score int)
language sql stable security invoker set search_path = public as $$
  -- 1) pagamentos já registrados (mesmo valor, ±3 dias, ainda não conciliados)
  select l.id, 'pagamento', p.id, p.entry_id, e.description, p.total_paid, p.paid_at,
         100 - abs(l.line_date - p.paid_at) * 10
    from bank_statement_lines l
    join financial_payments p on p.org_id = l.org_id
    join financial_entries e on e.id = p.entry_id
   where l.org_id = p_org and l.account_id = p_account and l.status = 'pendente'
     and (p.account_id = l.account_id or p.account_id is null)
     and abs(abs(l.amount) - p.total_paid) < 0.01
     and sign(l.amount) = case when e.kind = 'receber' then 1 else -1 end
     and abs(l.line_date - p.paid_at) <= 3
     and not exists (select 1 from bank_statement_lines x where x.payment_id = p.id)
  union all
  -- 2) títulos em aberto com o mesmo valor (±5 dias do vencimento)
  select l.id, 'titulo', null, e.id, e.description, e.amount - coalesce(e.paid_amount, 0), e.due_date,
         80 - abs(l.line_date - e.due_date) * 5
    from bank_statement_lines l
    join financial_entries e on e.org_id = l.org_id
   where l.org_id = p_org and l.account_id = p_account and l.status = 'pendente'
     and e.status in ('pendente','parcial')
     and abs(abs(l.amount) - (e.amount - coalesce(e.paid_amount, 0))) < 0.01
     and sign(l.amount) = case when e.kind = 'receber' then 1 else -1 end
     and abs(l.line_date - e.due_date) <= 5
  order by 1, 8 desc;
$$;

create or replace function public.reconcile_line(p_line uuid, p_payment uuid default null, p_entry uuid default null)
returns void language plpgsql security invoker set search_path = public as $$
declare l bank_statement_lines; v_pay uuid := p_payment;
begin
  select * into l from bank_statement_lines where id = p_line and status = 'pendente';
  if not found then raise exception 'Linha não encontrada ou já conciliada.' using errcode = 'P0002'; end if;
  if v_pay is null and p_entry is not null then
    v_pay := register_payment(p_entry, l.line_date, abs(l.amount), 0, 0, 0, l.account_id, null, 'Conciliado com extrato');
  end if;
  if v_pay is null then raise exception 'Informe o pagamento ou o título.' using errcode = '22023'; end if;
  update bank_statement_lines set status = 'conciliado', payment_id = v_pay where id = p_line;
end $$;

grant execute on function
  public.create_financial_entries(jsonb), public.register_payment(uuid, date, numeric, numeric, numeric, numeric, uuid, public.payment_method, text, boolean),
  public.cancel_entry(uuid, text), public.renegotiate_entries(jsonb), public.create_debt(jsonb),
  public.transfer_between_accounts(uuid, uuid, uuid, numeric, date, text), public.reconciliation_suggestions(uuid, uuid),
  public.reconcile_line(uuid, uuid, uuid), public.card_fee_for(uuid, uuid, text, text, int)
to authenticated;
revoke execute on function public.recalc_entry(uuid), public.seed_finance_defaults(uuid), public.seed_finance_permissions(uuid) from public;
