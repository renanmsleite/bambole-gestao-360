-- =====================================================================
-- 0007: Financeiro — tabelas, pagamentos parciais, cartões, dívidas,
-- renegociações, orçamento, conciliação. RLS e auditoria.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Permissões por funcionalidade do Financeiro
-- ---------------------------------------------------------------------
insert into public.permission_catalog (key, module, label, description, sort_order) values
  ('financeiro.dre',            'financeiro', 'DRE e resultados',        'Demonstração de resultado e margens', 21),
  ('financeiro.endividamento',  'financeiro', 'Endividamento',           'Empréstimos, financiamentos e renegociações', 22),
  ('financeiro.conciliacao',    'financeiro', 'Conciliação financeira',  'Extratos e divergências', 23),
  ('financeiro.importacao',     'financeiro', 'Importação de planilhas', 'Importar CSV/XLSX', 24)
on conflict (key) do nothing;

-- ---------------------------------------------------------------------
-- Cadastros de apoio
-- ---------------------------------------------------------------------
create table public.suppliers (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references public.organizations(id) on delete cascade,
  name        text not null check (char_length(name) between 2 and 160),
  document    text,
  phone       text,
  email       text,
  notes       text,
  active      boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (org_id, name)
);

create table public.cost_centers (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references public.organizations(id) on delete cascade,
  name        text not null check (char_length(name) between 2 and 80),
  active      boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (org_id, name)
);

-- ---------------------------------------------------------------------
-- Cartões: operadoras e taxas por bandeira/parcelamento
-- ---------------------------------------------------------------------
create table public.card_acquirers (
  id                      uuid primary key default gen_random_uuid(),
  org_id                  uuid not null references public.organizations(id) on delete cascade,
  name                    text not null,
  account_id              uuid references public.financial_accounts(id) on delete set null,
  debit_days              integer not null default 1 check (debit_days between 0 and 60),
  credit_days             integer not null default 30 check (credit_days between 0 and 120),
  anticipation_month_pct  numeric(6,3) not null default 0 check (anticipation_month_pct between 0 and 20),
  active                  boolean not null default true,
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now(),
  unique (org_id, name)
);

create table public.card_fee_rules (
  id                 uuid primary key default gen_random_uuid(),
  org_id             uuid not null references public.organizations(id) on delete cascade,
  acquirer_id        uuid not null references public.card_acquirers(id) on delete cascade,
  card_brand         text not null default 'todas',  -- visa, mastercard, elo, amex, hipercard, todas
  payment_type       text not null check (payment_type in ('debito','credito')),
  installments_from  smallint not null default 1 check (installments_from between 1 and 24),
  installments_to    smallint not null default 1 check (installments_to between 1 and 24),
  fee_pct            numeric(6,3) not null check (fee_pct between 0 and 30),
  created_at         timestamptz not null default now(),
  check (installments_to >= installments_from)
);
create index card_fee_rules_lookup on public.card_fee_rules(acquirer_id, payment_type);

alter table public.sales
  add column acquirer_id uuid references public.card_acquirers(id) on delete set null,
  add column card_brand  text;

-- ---------------------------------------------------------------------
-- Dívidas e renegociações
-- ---------------------------------------------------------------------
create table public.debts (
  id              uuid primary key default gen_random_uuid(),
  org_id          uuid not null references public.organizations(id) on delete cascade,
  unit_id         uuid references public.units(id) on delete set null,
  kind            text not null check (kind in ('emprestimo','financiamento','cartao','fornecedor','tributos','outro')),
  creditor        text not null,
  supplier_id     uuid references public.suppliers(id) on delete set null,
  description     text,
  principal       numeric(14,2) not null check (principal > 0),
  monthly_rate    numeric(8,4) not null default 0 check (monthly_rate between 0 and 30),
  system          text not null default 'price' check (system in ('price','sac','sem_juros')),
  start_date      date not null,
  first_due_date  date not null,
  installments    smallint not null check (installments between 1 and 240),
  critical        boolean not null default false,   -- risco operacional (ex.: fornecedor essencial, aluguel)
  status          text not null default 'ativa' check (status in ('ativa','quitada','renegociada','cancelada')),
  notes           text,
  created_by      uuid default auth.uid() references auth.users(id) on delete set null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  check (first_due_date >= start_date)
);

create table public.renegotiations (
  id              uuid primary key default gen_random_uuid(),
  org_id          uuid not null references public.organizations(id) on delete cascade,
  creditor        text not null,
  original_open   numeric(14,2) not null,
  new_total       numeric(14,2) not null check (new_total > 0),
  installments    smallint not null,
  first_due_date  date not null,
  notes           text,
  created_by      uuid default auth.uid() references auth.users(id) on delete set null,
  created_at      timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Lançamentos: novos campos
-- ---------------------------------------------------------------------
alter table public.financial_entries
  add column supplier_id        uuid references public.suppliers(id) on delete set null,
  add column cost_center_id     uuid references public.cost_centers(id) on delete set null,
  add column issue_date         date,
  add column fine_pct           numeric(6,3) not null default 0 check (fine_pct between 0 and 20),
  add column interest_month_pct numeric(6,3) not null default 0 check (interest_month_pct between 0 and 20),
  add column barcode            text,
  add column document_number    text,
  add column installment_group  uuid,
  add column renegotiation_id   uuid references public.renegotiations(id) on delete set null,
  add column renegotiated_into  uuid references public.renegotiations(id) on delete set null,
  add column debt_id            uuid references public.debts(id) on delete cascade,
  add column principal_portion  numeric(14,2),
  add column interest_portion   numeric(14,2) not null default 0 check (interest_portion >= 0),
  add column acquirer_id        uuid references public.card_acquirers(id) on delete set null,
  add column card_brand         text,
  add column import_hash        text;

alter table public.financial_entries alter column paid_amount set default 0;
update public.financial_entries set paid_amount = 0 where paid_amount is null and status <> 'pago';
create unique index fin_entries_import_hash on public.financial_entries(org_id, import_hash) where import_hash is not null;
create index fin_entries_debt_idx on public.financial_entries(debt_id) where debt_id is not null;
create index fin_entries_group_idx on public.financial_entries(installment_group) where installment_group is not null;

-- ---------------------------------------------------------------------
-- Pagamentos (integrais e parciais). Toda movimentação de caixa passa aqui.
-- amount = valor abatido do saldo do título; juros/multa/desconto à parte.
-- ---------------------------------------------------------------------
create table public.financial_payments (
  id              uuid primary key default gen_random_uuid(),
  org_id          uuid not null references public.organizations(id) on delete cascade,
  unit_id         uuid references public.units(id) on delete set null,
  entry_id        uuid not null references public.financial_entries(id) on delete cascade,
  paid_at         date not null,
  amount          numeric(14,2) not null check (amount > 0),
  interest        numeric(14,2) not null default 0 check (interest >= 0),
  fine            numeric(14,2) not null default 0 check (fine >= 0),
  discount        numeric(14,2) not null default 0 check (discount >= 0),
  total_paid      numeric(14,2) generated always as (amount + interest + fine - discount) stored,
  is_divergence   boolean not null default false,
  account_id      uuid references public.financial_accounts(id) on delete set null,
  payment_method  public.payment_method,
  notes           text,
  created_by      uuid default auth.uid() references auth.users(id) on delete set null,
  created_at      timestamptz not null default now(),
  check (discount <= amount + interest + fine)
);
create index fin_payments_entry_idx on public.financial_payments(entry_id);
create index fin_payments_org_date_idx on public.financial_payments(org_id, paid_at);

create table public.account_transfers (
  id               uuid primary key default gen_random_uuid(),
  org_id           uuid not null references public.organizations(id) on delete cascade,
  from_account_id  uuid not null references public.financial_accounts(id),
  to_account_id    uuid not null references public.financial_accounts(id),
  amount           numeric(14,2) not null check (amount > 0),
  transfer_date    date not null,
  notes            text,
  created_by       uuid default auth.uid() references auth.users(id) on delete set null,
  created_at       timestamptz not null default now(),
  check (from_account_id <> to_account_id)
);

create table public.financial_budgets (
  id           uuid primary key default gen_random_uuid(),
  org_id       uuid not null references public.organizations(id) on delete cascade,
  month        date not null check (extract(day from month) = 1),
  category_id  uuid not null references public.financial_categories(id) on delete cascade,
  amount       numeric(14,2) not null check (amount >= 0),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (org_id, month, category_id)
);

create table public.bank_statement_lines (
  id           uuid primary key default gen_random_uuid(),
  org_id       uuid not null references public.organizations(id) on delete cascade,
  account_id   uuid not null references public.financial_accounts(id) on delete cascade,
  line_date    date not null,
  description  text not null,
  amount       numeric(14,2) not null check (amount <> 0),
  document     text,
  import_hash  text not null,
  status       text not null default 'pendente' check (status in ('pendente','conciliado','ignorado')),
  payment_id   uuid references public.financial_payments(id) on delete set null,
  transfer_id  uuid references public.account_transfers(id) on delete set null,
  created_by   uuid default auth.uid() references auth.users(id) on delete set null,
  created_at   timestamptz not null default now(),
  unique (org_id, import_hash)
);

alter table public.attachments add column category text;

-- updated_at
do $$
declare t text;
begin
  foreach t in array array['suppliers','cost_centers','card_acquirers','debts','financial_budgets'] loop
    execute format('create trigger %I_updated_at before update on public.%I for each row execute function public.tg_set_updated_at()', t, t);
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- Pagamentos: validação e recálculo do título
-- ---------------------------------------------------------------------
create or replace function public.tg_payments_validate()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  e financial_entries;
  v_paid numeric;
begin
  select * into e from financial_entries where id = new.entry_id for update;
  if not found then raise exception 'Lançamento não encontrado.' using errcode = 'P0002'; end if;
  if new.org_id is distinct from e.org_id then raise exception 'Empresa inválida.' using errcode = '22023'; end if;
  new.unit_id := coalesce(new.unit_id, e.unit_id);
  if e.status in ('cancelado','renegociado') then
    raise exception 'Não é possível registrar pagamento em lançamento %.', e.status using errcode = '22023';
  end if;
  if new.account_id is not null and not exists (select 1 from financial_accounts where id = new.account_id and org_id = e.org_id) then
    raise exception 'Conta inválida.' using errcode = '22023';
  end if;
  select coalesce(sum(amount), 0) into v_paid from financial_payments where entry_id = e.id and id <> new.id;
  if new.amount > e.amount - v_paid + 0.005 then
    raise exception 'Valor (R$ %) maior que o saldo em aberto (R$ %).', new.amount, e.amount - v_paid using errcode = '22023';
  end if;
  return new;
end $$;
create trigger financial_payments_validate before insert or update on public.financial_payments
  for each row execute function public.tg_payments_validate();

create or replace function public.recalc_entry(p_entry uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  e financial_entries;
  v_paid numeric; v_last date;
begin
  select * into e from financial_entries where id = p_entry;
  if not found then return; end if;
  select coalesce(sum(amount), 0), max(paid_at) into v_paid, v_last from financial_payments where entry_id = p_entry;
  if e.status in ('cancelado','renegociado') then
    update financial_entries set paid_amount = v_paid where id = p_entry;
  elsif v_paid >= e.amount - 0.005 then
    update financial_entries set status = 'pago', paid_at = v_last, paid_amount = v_paid where id = p_entry;
  elsif v_paid > 0 then
    update financial_entries set status = 'parcial', paid_at = null, paid_amount = v_paid where id = p_entry;
  else
    update financial_entries set status = 'pendente', paid_at = null, paid_amount = 0 where id = p_entry;
  end if;
end $$;

create or replace function public.tg_payments_recalc()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform recalc_entry(coalesce(new.entry_id, old.entry_id));
  if tg_op = 'UPDATE' and new.entry_id <> old.entry_id then perform recalc_entry(old.entry_id); end if;
  return coalesce(new, old);
end $$;
create trigger financial_payments_recalc after insert or update or delete on public.financial_payments
  for each row execute function public.tg_payments_recalc();

-- Lançamento criado já como "pago" (venda à vista, lançamento avulso): gera o pagamento correspondente
create or replace function public.tg_entries_autopay()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'pago' and not exists (select 1 from financial_payments where entry_id = new.id) then
    insert into financial_payments (org_id, unit_id, entry_id, paid_at, amount, account_id, payment_method)
    values (new.org_id, new.unit_id, new.id, coalesce(new.paid_at, new.due_date), new.amount, new.account_id, new.payment_method);
  end if;
  return new;
end $$;
-- O trigger de validação bloqueia pagamentos em título "pago"? Não: valida apenas cancelado/renegociado e o saldo.
create trigger financial_entries_autopay after insert on public.financial_entries
  for each row execute function public.tg_entries_autopay();

-- Migração de dados: títulos já pagos antes do controle de pagamentos
insert into public.financial_payments (org_id, unit_id, entry_id, paid_at, amount, account_id, payment_method)
select fe.org_id, fe.unit_id, fe.id, fe.paid_at, fe.amount, fe.account_id, fe.payment_method
  from public.financial_entries fe
 where fe.status = 'pago' and not exists (select 1 from public.financial_payments p where p.entry_id = fe.id);

-- ---------------------------------------------------------------------
-- Categorias: reclassificação para o DRE gerencial
-- ---------------------------------------------------------------------
update public.financial_categories set dre_group = 'deducao' where name = 'Impostos sobre vendas';
update public.financial_categories set dre_group = 'despesa_variavel' where name in ('Taxas bancárias e de cartão','Embalagens e materiais');
update public.financial_categories set dre_group = 'despesa_fixa'
  where dre_group = 'despesa_operacional';
update public.financial_categories set dre_group = 'amortizacao' where name = 'Empréstimos (amortização)';

create or replace function public.seed_finance_defaults(p_org uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  insert into financial_categories (org_id, name, kind, dre_group) values
    (p_org, 'Comissões de vendas',            'pagar',   'despesa_variavel'),
    (p_org, 'Fretes e entregas',              'pagar',   'despesa_variavel'),
    (p_org, 'Empréstimos e financiamentos',   'pagar',   'amortizacao'),
    (p_org, 'Empréstimos recebidos',          'receber', 'captacao'),
    (p_org, 'Rendimentos e juros recebidos',  'receber', 'receita_financeira'),
    (p_org, 'Aporte de sócios',               'receber', 'captacao')
  on conflict (org_id, kind, name) do nothing;
  insert into cost_centers (org_id, name) values
    (p_org, 'Loja física'), (p_org, 'E-commerce'), (p_org, 'Marketing'), (p_org, 'Administrativo')
  on conflict (org_id, name) do nothing;
end $$;

do $$
declare o uuid;
begin
  for o in select id from public.organizations loop
    perform public.seed_finance_defaults(o);
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['suppliers','cost_centers','card_acquirers','card_fee_rules','debts','renegotiations',
                           'financial_payments','account_transfers','financial_budgets','bank_statement_lines'] loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

-- Fornecedores: Financeiro ou Compras
create policy suppliers_select on public.suppliers for select to authenticated
  using (public.has_perm(org_id, 'financeiro', 'view') or public.has_perm(org_id, 'compras', 'view'));
create policy suppliers_insert on public.suppliers for insert to authenticated
  with check (public.has_perm(org_id, 'financeiro', 'create') or public.has_perm(org_id, 'compras', 'create'));
create policy suppliers_update on public.suppliers for update to authenticated
  using (public.has_perm(org_id, 'financeiro', 'edit') or public.has_perm(org_id, 'compras', 'edit'))
  with check (public.has_perm(org_id, 'financeiro', 'edit') or public.has_perm(org_id, 'compras', 'edit'));
create policy suppliers_delete on public.suppliers for delete to authenticated
  using (public.has_perm(org_id, 'financeiro', 'delete'));

do $$
declare r record;
begin
  for r in select * from (values
      ('cost_centers','financeiro'), ('card_acquirers','financeiro'), ('card_fee_rules','financeiro'),
      ('renegotiations','financeiro.endividamento'), ('debts','financeiro.endividamento'),
      ('account_transfers','financeiro'), ('financial_budgets','financeiro'),
      ('bank_statement_lines','financeiro.conciliacao')
    ) as t(tbl, perm)
  loop
    execute format('create policy %I_select on public.%I for select to authenticated using (public.has_perm(org_id, %L, ''view''))', r.tbl, r.tbl, r.perm);
    execute format('create policy %I_insert on public.%I for insert to authenticated with check (public.has_perm(org_id, %L, ''create''))', r.tbl, r.tbl, r.perm);
    execute format('create policy %I_update on public.%I for update to authenticated using (public.has_perm(org_id, %L, ''edit'')) with check (public.has_perm(org_id, %L, ''edit''))', r.tbl, r.tbl, r.perm, r.perm);
    execute format('create policy %I_delete on public.%I for delete to authenticated using (public.has_perm(org_id, %L, ''delete''))', r.tbl, r.tbl, r.perm);
  end loop;
end $$;

-- Dívidas e renegociações também visíveis a quem vê o Financeiro (somente leitura)
create policy debts_select_fin on public.debts for select to authenticated using (public.has_perm(org_id, 'financeiro', 'view'));
create policy renegotiations_select_fin on public.renegotiations for select to authenticated using (public.has_perm(org_id, 'financeiro', 'view'));

create policy payments_select on public.financial_payments for select to authenticated
  using (public.has_perm(org_id, 'financeiro', 'view') and public.can_access_unit(org_id, unit_id));
create policy payments_insert on public.financial_payments for insert to authenticated
  with check (public.has_perm(org_id, 'financeiro', 'create') and public.can_access_unit(org_id, unit_id));
create policy payments_update on public.financial_payments for update to authenticated
  using (public.has_perm(org_id, 'financeiro', 'edit')) with check (public.has_perm(org_id, 'financeiro', 'edit'));
create policy payments_delete on public.financial_payments for delete to authenticated
  using (public.has_perm(org_id, 'financeiro', 'delete'));

-- Auditoria
do $$
declare t text;
begin
  foreach t in array array['suppliers','cost_centers','card_acquirers','card_fee_rules','debts','renegotiations',
                           'financial_payments','account_transfers','financial_budgets','bank_statement_lines'] loop
    execute format('create trigger %I_audit after insert or update or delete on public.%I for each row execute function public.tg_audit()', t, t);
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- Matriz padrão: novas funcionalidades + empresas existentes
-- ---------------------------------------------------------------------
create or replace function public.seed_finance_permissions(p_org uuid)
returns void language plpgsql security definer set search_path = public as $$
declare k text;
begin
  foreach k in array array['financeiro.dre','financeiro.endividamento','financeiro.conciliacao','financeiro.importacao'] loop
    insert into role_permissions (org_id, role, permission_key, can_view, can_create, can_edit, can_delete, can_export)
    values (p_org, 'administrador', k, true, true, true, true, true),
           (p_org, 'financeiro',    k, true, true, true, true, true)
    on conflict (org_id, role, permission_key) do nothing;
  end loop;
end $$;

do $$
declare o uuid;
begin
  for o in select id from public.organizations loop
    perform public.seed_finance_permissions(o);
  end loop;
end $$;
