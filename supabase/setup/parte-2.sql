-- Bambolê - Gestão 360° · PARTE 2 de 2 (migrations 0007 a 0011). Rode SOMENTE depois da parte 1 terminar com sucesso.

-- ===== 20261129000700_finance_tables.sql =====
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

-- ===== 20261129000800_finance_functions.sql =====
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

-- ===== 20261129000900_finance_analytics.sql =====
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

-- ===== 20261129001000_finance_recalc_on_edit.sql =====
-- =====================================================================
-- 0010: Alterar o valor de um título recalcula o status (ex.: pago -> parcial)
-- =====================================================================
create or replace function public.tg_entries_amount_changed()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.amount is distinct from old.amount and new.status not in ('cancelado','renegociado') then
    if new.amount < coalesce(new.paid_amount, 0) - 0.005 then
      raise exception 'O valor não pode ser menor que o já pago (R$ %).', new.paid_amount using errcode = '22023';
    end if;
    perform recalc_entry(new.id);
  end if;
  return new;
end $$;
create trigger financial_entries_amount_changed after update of amount on public.financial_entries
  for each row execute function public.tg_entries_amount_changed();

-- ===== 20261129001100_account_balances.sql =====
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
