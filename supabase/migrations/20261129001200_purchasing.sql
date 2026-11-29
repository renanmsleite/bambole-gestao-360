-- =====================================================================
-- 0012: Compras e Fornecedores
-- Fornecedores completos, representantes, marcas, pedidos de compra,
-- coleções, entregas (integração com estoque), negociações, orçamento,
-- indicadores por fornecedor e Open to Buy.
-- Pedidos aprovados geram contas a pagar SEM duplicidade.
-- Nada é aprovado ou pago automaticamente.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Permissões
-- ---------------------------------------------------------------------
insert into public.permission_catalog (key, module, label, description, sort_order) values
  ('compras.aprovacao', 'compras', 'Aprovação de pedidos', 'Aprovar pedidos de compra (gera contas a pagar)', 81)
on conflict (key) do nothing;

create or replace function public.seed_purchasing_permissions(p_org uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  insert into role_permissions (org_id, role, permission_key, can_view, can_create, can_edit, can_delete, can_export) values
    (p_org, 'administrador', 'compras.aprovacao', true, true, true, true, true),
    (p_org, 'financeiro',    'compras.aprovacao', true, false, false, false, true)
  on conflict (org_id, role, permission_key) do nothing;
end $$;

do $$ declare o uuid; begin
  for o in select id from public.organizations loop perform public.seed_purchasing_permissions(o); end loop;
end $$;

-- Parâmetros do Open to Buy
alter table public.organizations
  add column otb_coverage_months numeric(4,1) not null default 2 check (otb_coverage_months between 0.5 and 12),
  add column otb_default_cmv_pct numeric(5,2) not null default 50 check (otb_default_cmv_pct between 5 and 95);

-- ---------------------------------------------------------------------
-- Fornecedores: ficha completa
-- ---------------------------------------------------------------------
alter table public.suppliers
  add column legal_name            text,
  add column whatsapp              text,
  add column website               text,
  add column city                  text,
  add column state                 text,
  add column commercial_conditions text,
  add column payment_terms         text,
  add column payment_days          smallint[] not null default '{30,60,90}',
  add column min_order             numeric(14,2) check (min_order is null or min_order >= 0),
  add column regional_exclusivity  boolean not null default false,
  add column exclusivity_notes     text;
alter table public.suppliers alter column notes set default null;

create table public.supplier_brands (
  supplier_id uuid not null references public.suppliers(id) on delete cascade,
  brand_id    uuid not null references public.brands(id) on delete cascade,
  org_id      uuid not null references public.organizations(id) on delete cascade,
  primary key (supplier_id, brand_id)
);
create index supplier_brands_brand_idx on public.supplier_brands(brand_id);

create table public.sales_reps (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references public.organizations(id) on delete cascade,
  name        text not null check (char_length(name) between 2 and 120),
  company     text,
  phone       text,
  whatsapp    text,
  email       text,
  region      text,
  notes       text,
  active      boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table public.supplier_reps (
  supplier_id uuid not null references public.suppliers(id) on delete cascade,
  rep_id      uuid not null references public.sales_reps(id) on delete cascade,
  org_id      uuid not null references public.organizations(id) on delete cascade,
  primary key (supplier_id, rep_id)
);

-- ---------------------------------------------------------------------
-- Coleções e orçamento
-- ---------------------------------------------------------------------
create table public.collections (
  id            uuid primary key default gen_random_uuid(),
  org_id        uuid not null references public.organizations(id) on delete cascade,
  name          text not null check (char_length(name) between 2 and 120),
  season        text check (season in ('verao','inverno','alto_verao','meia_estacao','festas','volta_as_aulas','outra')),
  year          smallint,
  buy_start     date,
  buy_end       date,
  launch_date   date,
  end_date      date,
  budget        numeric(14,2) check (budget is null or budget >= 0),
  status        text not null default 'planejada' check (status in ('planejada','comprando','lancada','encerrada','cancelada')),
  notes         text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (org_id, name)
);

create table public.collection_brand_budgets (
  collection_id uuid not null references public.collections(id) on delete cascade,
  brand_id      uuid not null references public.brands(id) on delete cascade,
  org_id        uuid not null references public.organizations(id) on delete cascade,
  amount        numeric(14,2) not null check (amount >= 0),
  primary key (collection_id, brand_id)
);

create table public.purchase_budgets (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null references public.organizations(id) on delete cascade,
  month      date not null check (extract(day from month) = 1),
  brand_id   uuid references public.brands(id) on delete cascade,
  amount     numeric(14,2) not null check (amount >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index purchase_budgets_unique on public.purchase_budgets
  (org_id, month, coalesce(brand_id, '00000000-0000-0000-0000-000000000000'::uuid));

-- ---------------------------------------------------------------------
-- Pedidos de compra
-- ---------------------------------------------------------------------
create table public.purchase_orders (
  id                     uuid primary key default gen_random_uuid(),
  org_id                 uuid not null references public.organizations(id) on delete cascade,
  unit_id                uuid references public.units(id) on delete set null,
  code                   text not null,
  supplier_id            uuid not null references public.suppliers(id),
  rep_id                 uuid references public.sales_reps(id) on delete set null,
  collection_id          uuid references public.collections(id) on delete set null,
  order_date             date not null,
  expected_delivery_date date,
  status                 text not null default 'rascunho'
                         check (status in ('rascunho','aguardando_aprovacao','aprovado','parcialmente_recebido','recebido','cancelado')),
  subtotal               numeric(14,2) not null default 0,
  discount_amount        numeric(14,2) not null default 0 check (discount_amount >= 0),
  freight                numeric(14,2) not null default 0 check (freight >= 0),
  total                  numeric(14,2) generated always as (subtotal - discount_amount + freight) stored,
  payment_days           smallint[] not null default '{30,60,90}',
  payment_base           text not null default 'entrega' check (payment_base in ('pedido','entrega')),
  payment_method         public.payment_method default 'boleto',
  notes                  text,
  approved_by            uuid references auth.users(id) on delete set null,
  approved_at            timestamptz,
  cancelled_reason       text,
  created_by             uuid default auth.uid() references auth.users(id) on delete set null,
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now(),
  unique (org_id, code),
  check (discount_amount <= subtotal)
);
create index purchase_orders_org_idx on public.purchase_orders(org_id, status, order_date desc);
create index purchase_orders_supplier_idx on public.purchase_orders(supplier_id);

create table public.purchase_order_items (
  id            uuid primary key default gen_random_uuid(),
  po_id         uuid not null references public.purchase_orders(id) on delete cascade,
  org_id        uuid not null references public.organizations(id) on delete cascade,
  product_id    uuid references public.products(id) on delete set null,
  brand_id      uuid references public.brands(id) on delete set null,
  sku           text,
  description   text not null check (char_length(description) between 1 and 200),
  color         text,
  size          text,
  quantity      integer not null check (quantity > 0),
  unit_cost     numeric(12,2) not null check (unit_cost >= 0),
  discount_pct  numeric(5,2) not null default 0 check (discount_pct between 0 and 100),
  retail_price  numeric(12,2) check (retail_price is null or retail_price >= 0),
  net_unit_cost numeric(12,4) generated always as (unit_cost * (1 - discount_pct / 100)) stored,
  total         numeric(14,2) generated always as (round(quantity * unit_cost * (1 - discount_pct / 100), 2)) stored,
  received_qty  integer not null default 0 check (received_qty >= 0),
  check (received_qty <= quantity)
);
create index po_items_po_idx on public.purchase_order_items(po_id);

-- Vínculo com o financeiro + trava de duplicidade
alter table public.financial_entries add column purchase_order_id uuid references public.purchase_orders(id) on delete set null;
create unique index fin_entries_po_installment on public.financial_entries(purchase_order_id, installment_number)
  where purchase_order_id is not null and status <> 'cancelado';

-- ---------------------------------------------------------------------
-- Entregas (preparadas para o estoque)
-- ---------------------------------------------------------------------
create table public.deliveries (
  id              uuid primary key default gen_random_uuid(),
  org_id          uuid not null references public.organizations(id) on delete cascade,
  po_id           uuid not null references public.purchase_orders(id) on delete cascade,
  delivery_date   date not null,
  invoice_number  text,
  invoice_amount  numeric(14,2),
  received_value  numeric(14,2) not null default 0,
  status          text not null default 'conferida' check (status in ('conferida','com_divergencia')),
  notes           text,
  created_by      uuid default auth.uid() references auth.users(id) on delete set null,
  created_at      timestamptz not null default now()
);
create table public.delivery_items (
  delivery_id  uuid not null references public.deliveries(id) on delete cascade,
  po_item_id   uuid not null references public.purchase_order_items(id) on delete cascade,
  org_id       uuid not null references public.organizations(id) on delete cascade,
  quantity     integer not null check (quantity > 0),
  damaged      integer not null default 0 check (damaged >= 0),
  primary key (delivery_id, po_item_id),
  check (damaged <= quantity)
);

-- ---------------------------------------------------------------------
-- Negociações
-- ---------------------------------------------------------------------
create table public.negotiations (
  id              uuid primary key default gen_random_uuid(),
  org_id          uuid not null references public.organizations(id) on delete cascade,
  supplier_id     uuid not null references public.suppliers(id) on delete cascade,
  po_id           uuid references public.purchase_orders(id) on delete set null,
  subject         text not null check (char_length(subject) between 2 and 200),
  kind            text not null default 'desconto'
                  check (kind in ('desconto','prazo','troca','bonificacao','devolucao','pedido_minimo','renegociacao_divida','exclusividade','outro')),
  status          text not null default 'aberta' check (status in ('aberta','em_andamento','fechada_com_acordo','fechada_sem_acordo')),
  savings         numeric(14,2),
  started_on      date not null default current_date,
  closed_on       date,
  next_step       text,
  next_step_date  date,
  notes           text,
  created_by      uuid default auth.uid() references auth.users(id) on delete set null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

-- updated_at
do $$ declare t text; begin
  foreach t in array array['sales_reps','collections','purchase_budgets','purchase_orders','negotiations'] loop
    execute format('create trigger %I_updated_at before update on public.%I for each row execute function public.tg_set_updated_at()', t, t);
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- RLS e auditoria
-- ---------------------------------------------------------------------
do $$ declare t text; begin
  foreach t in array array['supplier_brands','sales_reps','supplier_reps','collections','collection_brand_budgets','purchase_budgets',
                           'purchase_orders','purchase_order_items','deliveries','delivery_items','negotiations'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy %I_select on public.%I for select to authenticated using (public.has_perm(org_id, ''compras'', ''view''))', t, t);
    execute format('create policy %I_insert on public.%I for insert to authenticated with check (public.has_perm(org_id, ''compras'', ''create''))', t, t);
    execute format('create policy %I_update on public.%I for update to authenticated using (public.has_perm(org_id, ''compras'', ''edit'')) with check (public.has_perm(org_id, ''compras'', ''edit''))', t, t);
    execute format('create policy %I_delete on public.%I for delete to authenticated using (public.has_perm(org_id, ''compras'', ''delete''))', t, t);
    execute format('create trigger %I_audit after insert or update or delete on public.%I for each row execute function public.tg_audit()', t, t);
  end loop;
end $$;

-- Financeiro também enxerga pedidos (para obrigações e fluxo)
create policy purchase_orders_select_fin on public.purchase_orders for select to authenticated using (public.has_perm(org_id, 'financeiro', 'view'));

-- Compras também gerencia marcas e exclui fornecedores
create policy brands_insert_compras on public.brands for insert to authenticated with check (public.has_perm(org_id, 'compras', 'create'));
create policy brands_update_compras on public.brands for update to authenticated
  using (public.has_perm(org_id, 'compras', 'edit')) with check (public.has_perm(org_id, 'compras', 'edit'));
create policy suppliers_delete_compras on public.suppliers for delete to authenticated using (public.has_perm(org_id, 'compras', 'delete'));

-- Pedido aprovado não pode ter itens/valores alterados diretamente
create or replace function public.tg_po_guard()
returns trigger language plpgsql as $$
begin
  if current_setting('app.po_system', true) = 'on' then return coalesce(new, old); end if;
  if tg_table_name = 'purchase_orders' then
    if tg_op = 'UPDATE' and old.status not in ('rascunho','aguardando_aprovacao')
       and (new.subtotal, new.discount_amount, new.freight, new.payment_days, new.payment_base, new.supplier_id, new.status)
           is distinct from (old.subtotal, old.discount_amount, old.freight, old.payment_days, old.payment_base, old.supplier_id, old.status) then
      raise exception 'Pedido aprovado não pode ser alterado. Cancele e refaça, ou registre uma negociação.' using errcode = '22023';
    end if;
    if tg_op = 'DELETE' and old.status not in ('rascunho','cancelado') then
      raise exception 'Somente rascunhos ou pedidos cancelados podem ser excluídos.' using errcode = '22023';
    end if;
  else
    if exists (select 1 from purchase_orders where id = coalesce(new.po_id, old.po_id) and status not in ('rascunho','aguardando_aprovacao')) then
      raise exception 'Itens de pedido aprovado não podem ser alterados.' using errcode = '22023';
    end if;
  end if;
  return coalesce(new, old);
end $$;
create trigger purchase_orders_guard before update or delete on public.purchase_orders for each row execute function public.tg_po_guard();
create trigger po_items_guard before insert or update or delete on public.purchase_order_items for each row execute function public.tg_po_guard();

-- ---------------------------------------------------------------------
-- RPC: salvar pedido (rascunho/aguardando aprovação) com itens
-- p: {org_id, id?, supplier_id, rep_id, collection_id, unit_id, order_date, expected_delivery_date, discount_amount,
--     freight, payment_days[], payment_base, payment_method, notes, submit (bool), items:[{product_id, brand_id, sku,
--     description, color, size, quantity, unit_cost, discount_pct, retail_price}]}
-- ---------------------------------------------------------------------
create or replace function public.save_purchase_order(p jsonb)
returns uuid language plpgsql security invoker set search_path = public as $$
declare
  v_org uuid := (p ->> 'org_id')::uuid;
  v_id uuid := nullif(p ->> 'id', '')::uuid;
  v_code text; v_item jsonb; v_sub numeric := 0; v_n int;
  v_days smallint[] := coalesce(array(select jsonb_array_elements_text(p -> 'payment_days')::smallint), '{}');
begin
  if not has_perm(v_org, 'compras', case when v_id is null then 'create' else 'edit' end::perm_action) then
    raise exception 'Sem permissão para salvar pedidos.' using errcode = '42501';
  end if;
  if nullif(p ->> 'supplier_id', '') is null then raise exception 'Informe o fornecedor.' using errcode = '22023'; end if;
  if jsonb_typeof(p -> 'items') <> 'array' or jsonb_array_length(p -> 'items') = 0 then
    raise exception 'Inclua ao menos um item.' using errcode = '22023';
  end if;
  if exists (select 1 from unnest(v_days) d where d < 0 or d > 365) then raise exception 'Prazos inválidos.' using errcode = '22023'; end if;

  for v_item in select * from jsonb_array_elements(p -> 'items') loop
    if coalesce((v_item ->> 'quantity')::int, 0) <= 0 or coalesce((v_item ->> 'unit_cost')::numeric, -1) < 0 then
      raise exception 'Item com quantidade ou custo inválido.' using errcode = '22023';
    end if;
    v_sub := v_sub + round((v_item ->> 'quantity')::int * (v_item ->> 'unit_cost')::numeric * (1 - coalesce((v_item ->> 'discount_pct')::numeric, 0) / 100), 2);
  end loop;
  if coalesce((p ->> 'discount_amount')::numeric, 0) > v_sub then raise exception 'Desconto maior que o subtotal.' using errcode = '22023'; end if;

  if v_id is null then
    perform 1 from organizations where id = v_org for update;   -- numeração sequencial sem colisão
    select 'PC-' || lpad((count(*) + 1)::text, 4, '0') into v_code from purchase_orders where org_id = v_org;
    insert into purchase_orders (org_id, unit_id, code, supplier_id, rep_id, collection_id, order_date, expected_delivery_date,
      subtotal, discount_amount, freight, payment_days, payment_base, payment_method, notes, status)
    values (v_org, nullif(p ->> 'unit_id', '')::uuid, v_code, (p ->> 'supplier_id')::uuid, nullif(p ->> 'rep_id', '')::uuid,
      nullif(p ->> 'collection_id', '')::uuid, coalesce(nullif(p ->> 'order_date', '')::date, current_date),
      nullif(p ->> 'expected_delivery_date', '')::date, v_sub, coalesce((p ->> 'discount_amount')::numeric, 0),
      coalesce((p ->> 'freight')::numeric, 0), v_days, coalesce(nullif(p ->> 'payment_base', ''), 'entrega'),
      coalesce(nullif(p ->> 'payment_method', ''), 'boleto')::payment_method, nullif(trim(p ->> 'notes'), ''),
      case when coalesce((p ->> 'submit')::boolean, false) then 'aguardando_aprovacao' else 'rascunho' end)
    returning id into v_id;
  else
    if not exists (select 1 from purchase_orders where id = v_id and org_id = v_org and status in ('rascunho','aguardando_aprovacao')) then
      raise exception 'Pedido não encontrado ou já aprovado.' using errcode = '22023';
    end if;
    delete from purchase_order_items where po_id = v_id;
    update purchase_orders set supplier_id = (p ->> 'supplier_id')::uuid, rep_id = nullif(p ->> 'rep_id', '')::uuid,
      collection_id = nullif(p ->> 'collection_id', '')::uuid, unit_id = nullif(p ->> 'unit_id', '')::uuid,
      order_date = coalesce(nullif(p ->> 'order_date', '')::date, order_date), expected_delivery_date = nullif(p ->> 'expected_delivery_date', '')::date,
      subtotal = v_sub, discount_amount = coalesce((p ->> 'discount_amount')::numeric, 0), freight = coalesce((p ->> 'freight')::numeric, 0),
      payment_days = v_days, payment_base = coalesce(nullif(p ->> 'payment_base', ''), 'entrega'),
      payment_method = coalesce(nullif(p ->> 'payment_method', ''), 'boleto')::payment_method, notes = nullif(trim(p ->> 'notes'), ''),
      status = case when coalesce((p ->> 'submit')::boolean, false) then 'aguardando_aprovacao' else status end
     where id = v_id and org_id = v_org and status in ('rascunho','aguardando_aprovacao');
    get diagnostics v_n = row_count;
    if v_n = 0 then raise exception 'Pedido não encontrado ou já aprovado.' using errcode = '22023'; end if;
  end if;

  for v_item in select * from jsonb_array_elements(p -> 'items') loop
    insert into purchase_order_items (po_id, org_id, product_id, brand_id, sku, description, color, size, quantity, unit_cost, discount_pct, retail_price)
    values (v_id, v_org, nullif(v_item ->> 'product_id', '')::uuid, nullif(v_item ->> 'brand_id', '')::uuid, nullif(trim(v_item ->> 'sku'), ''),
      trim(v_item ->> 'description'), nullif(trim(v_item ->> 'color'), ''), nullif(trim(v_item ->> 'size'), ''),
      (v_item ->> 'quantity')::int, (v_item ->> 'unit_cost')::numeric, coalesce((v_item ->> 'discount_pct')::numeric, 0),
      nullif(v_item ->> 'retail_price', '')::numeric);
  end loop;
  return v_id;
end $$;

-- ---------------------------------------------------------------------
-- RPC: aprovar pedido -> contas a pagar (uma vez só)
-- ---------------------------------------------------------------------
create or replace function public.approve_purchase_order(p_po uuid, p_notes text default null)
returns int language plpgsql security definer set search_path = public as $$
declare
  po purchase_orders; v_sup suppliers; v_base date; v_n int; v_amt numeric(14,2); v_cat uuid; v_group uuid := gen_random_uuid(); i int;
begin
  select * into po from purchase_orders where id = p_po for update;
  if not found then raise exception 'Pedido não encontrado.' using errcode = 'P0002'; end if;
  if not has_perm(po.org_id, 'compras.aprovacao', 'edit') then
    raise exception 'Sem permissão para aprovar pedidos.' using errcode = '42501';
  end if;
  if po.status not in ('rascunho','aguardando_aprovacao') then
    raise exception 'Pedido já está %.', po.status using errcode = '22023';
  end if;
  if po.total <= 0 or not exists (select 1 from purchase_order_items where po_id = po.id) then
    raise exception 'Pedido sem itens ou com valor zero.' using errcode = '22023';
  end if;
  if exists (select 1 from financial_entries where purchase_order_id = po.id and status <> 'cancelado') then
    raise exception 'Este pedido já possui lançamentos financeiros.' using errcode = '23505';
  end if;

  select * into v_sup from suppliers where id = po.supplier_id;
  select id into v_cat from financial_categories where org_id = po.org_id and kind = 'pagar' and dre_group = 'custo_mercadoria' order by name limit 1;
  v_base := case when po.payment_base = 'pedido' then po.order_date else coalesce(po.expected_delivery_date, po.order_date) end;
  v_n := greatest(coalesce(array_length(po.payment_days, 1), 0), 1);

  perform set_config('app.po_system', 'on', true);
  for i in 1..v_n loop
    v_amt := case when i < v_n then round(po.total / v_n, 2) else po.total - round(po.total / v_n, 2) * (v_n - 1) end;
    insert into financial_entries (org_id, unit_id, kind, description, counterparty, supplier_id, category_id, amount, issue_date,
      due_date, competence_date, payment_method, installment_number, installment_total, installment_group, purchase_order_id, notes, created_by)
    values (po.org_id, po.unit_id, 'pagar', 'Pedido ' || po.code || ' · ' || v_sup.name || case when v_n > 1 then ' (' || i || '/' || v_n || ')' else '' end,
      v_sup.name, po.supplier_id, v_cat, v_amt, po.order_date,
      v_base + coalesce(po.payment_days[i], 0), coalesce(po.expected_delivery_date, po.order_date), po.payment_method,
      i, v_n, v_group, po.id, 'Gerado pela aprovação do pedido ' || po.code, auth.uid());
  end loop;
  update purchase_orders set status = 'aprovado', approved_by = auth.uid(), approved_at = now(),
         notes = case when p_notes is null then notes else concat_ws(E'\n', notes, 'Aprovação: ' || p_notes) end
   where id = po.id;
  perform set_config('app.po_system', 'off', true);
  return v_n;
end $$;

-- Enviar para aprovação
create or replace function public.submit_purchase_order(p_po uuid)
returns void language plpgsql security invoker set search_path = public as $$
begin
  update purchase_orders set status = 'aguardando_aprovacao' where id = p_po and status = 'rascunho';
  if not found then raise exception 'Somente rascunhos podem ser enviados para aprovação.' using errcode = '22023'; end if;
end $$;

-- ---------------------------------------------------------------------
-- RPC: cancelar pedido (cancela contas a pagar sem pagamento)
-- ---------------------------------------------------------------------
create or replace function public.cancel_purchase_order(p_po uuid, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
declare po purchase_orders;
begin
  select * into po from purchase_orders where id = p_po for update;
  if not found then raise exception 'Pedido não encontrado.' using errcode = 'P0002'; end if;
  if not has_perm(po.org_id, case when po.status in ('rascunho','aguardando_aprovacao') then 'compras' else 'compras.aprovacao' end, 'edit') then
    raise exception 'Sem permissão para cancelar este pedido.' using errcode = '42501';
  end if;
  if coalesce(trim(p_reason), '') = '' then raise exception 'Informe o motivo.' using errcode = '22023'; end if;
  if po.status in ('cancelado','recebido') then raise exception 'Pedido % não pode ser cancelado.', po.status using errcode = '22023'; end if;
  if exists (select 1 from deliveries where po_id = po.id) then
    raise exception 'Pedido com entregas registradas não pode ser cancelado. Registre uma negociação de devolução.' using errcode = '22023';
  end if;
  if exists (select 1 from financial_entries e join financial_payments p on p.entry_id = e.id where e.purchase_order_id = po.id) then
    raise exception 'Há pagamentos vinculados a este pedido. Estorne-os no Financeiro antes de cancelar.' using errcode = '22023';
  end if;
  update financial_entries set status = 'cancelado', paid_at = null,
         notes = concat_ws(E'\n', notes, 'Cancelado com o pedido: ' || p_reason)
   where purchase_order_id = po.id and status in ('pendente','parcial');
  perform set_config('app.po_system', 'on', true);
  update purchase_orders set status = 'cancelado', cancelled_reason = p_reason where id = po.id;
  perform set_config('app.po_system', 'off', true);
end $$;

-- ---------------------------------------------------------------------
-- RPC: registrar entrega (atualiza recebido, estoque e vencimentos)
-- p: {po_id, delivery_date, invoice_number, invoice_amount, notes, items:[{po_item_id, quantity, damaged}]}
-- ---------------------------------------------------------------------
create or replace function public.register_delivery(p jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  po purchase_orders; v_del uuid; v_item jsonb; it purchase_order_items; v_val numeric := 0; v_first boolean; v_unit uuid; i int;
  v_qty int; v_dmg int;
begin
  select * into po from purchase_orders where id = (p ->> 'po_id')::uuid for update;
  if not found then raise exception 'Pedido não encontrado.' using errcode = 'P0002'; end if;
  if not has_perm(po.org_id, 'compras', 'create') or not can_access_unit(po.org_id, po.unit_id) then
    raise exception 'Sem permissão para registrar entregas.' using errcode = '42501';
  end if;
  if po.status not in ('aprovado','parcialmente_recebido') then
    raise exception 'Só é possível receber pedidos aprovados.' using errcode = '22023';
  end if;
  v_first := not exists (select 1 from deliveries where po_id = po.id);

  insert into deliveries (org_id, po_id, delivery_date, invoice_number, invoice_amount, notes)
  values (po.org_id, po.id, coalesce(nullif(p ->> 'delivery_date', '')::date, current_date), nullif(trim(p ->> 'invoice_number'), ''),
          nullif(p ->> 'invoice_amount', '')::numeric, nullif(trim(p ->> 'notes'), ''))
  returning id into v_del;

  perform set_config('app.po_system', 'on', true);
  for v_item in select * from jsonb_array_elements(p -> 'items') loop
    v_qty := coalesce((v_item ->> 'quantity')::int, 0);
    v_dmg := coalesce((v_item ->> 'damaged')::int, 0);
    continue when v_qty <= 0;
    select * into it from purchase_order_items where id = (v_item ->> 'po_item_id')::uuid and po_id = po.id;
    if not found then raise exception 'Item inválido.' using errcode = '22023'; end if;
    if v_qty > it.quantity - it.received_qty then
      raise exception 'Quantidade recebida maior que a pendente para "%".', it.description using errcode = '22023';
    end if;
    insert into delivery_items (delivery_id, po_item_id, org_id, quantity, damaged) values (v_del, it.id, po.org_id, v_qty, v_dmg);
    update purchase_order_items set received_qty = received_qty + v_qty where id = it.id;
    v_val := v_val + round(v_qty * it.net_unit_cost, 2);
    -- Integração com estoque: itens vinculados a produto entram na unidade do pedido
    if it.product_id is not null then
      v_unit := coalesce(po.unit_id, (select id from units where org_id = po.org_id and active order by created_at limit 1));
      insert into stock_levels (product_id, unit_id, org_id, quantity) values (it.product_id, v_unit, po.org_id, v_qty - v_dmg)
      on conflict (product_id, unit_id) do update set quantity = stock_levels.quantity + excluded.quantity, updated_at = now();
    end if;
  end loop;
  if v_val = 0 then raise exception 'Informe ao menos um item recebido.' using errcode = '22023'; end if;

  update deliveries set received_value = v_val,
         status = case when invoice_amount is not null and abs(invoice_amount - v_val) > greatest(1, v_val * 0.01) then 'com_divergencia' else 'conferida' end
   where id = v_del;
  update purchase_orders set status = case when exists (select 1 from purchase_order_items where po_id = po.id and received_qty < quantity)
                                           then 'parcialmente_recebido' else 'recebido' end
   where id = po.id;

  -- Prazo contado da entrega: na primeira entrega, os vencimentos ainda sem pagamento passam a contar da data real
  if v_first and po.payment_base = 'entrega' then
    for i in 1..greatest(coalesce(array_length(po.payment_days, 1), 0), 1) loop
      update financial_entries e set due_date = coalesce(nullif(p ->> 'delivery_date', '')::date, current_date) + coalesce(po.payment_days[i], 0)
       where e.purchase_order_id = po.id and e.installment_number = i and e.status = 'pendente'
         and not exists (select 1 from financial_payments fp where fp.entry_id = e.id);
    end loop;
  end if;
  perform set_config('app.po_system', 'off', true);
  return v_del;
end $$;

-- Parâmetros do OTB (quem gere compras pode ajustar)
create or replace function public.set_otb_params(p_org uuid, p_coverage numeric, p_cmv_pct numeric)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not has_perm(p_org, 'compras', 'edit') then raise exception 'Sem permissão.' using errcode = '42501'; end if;
  update organizations set otb_coverage_months = p_coverage, otb_default_cmv_pct = p_cmv_pct where id = p_org;
end $$;

-- ---------------------------------------------------------------------
-- Indicadores por fornecedor (com sinalização de indisponibilidade)
-- ---------------------------------------------------------------------
create or replace function public.get_supplier_metrics(p_org uuid, p_from date, p_to date, p_supplier uuid default null)
returns jsonb language plpgsql stable security invoker set search_path = public as $$
declare
  v_tz text; v_total_rev numeric; v_taxes numeric; v_days int := greatest(p_to - p_from + 1, 1); v_out jsonb := '[]'::jsonb;
  s record; v_brands uuid[]; m record; v_stock numeric; v_has_stock boolean; v_comprado numeric; v_on_order numeric;
  v_open numeric; v_overdue numeric; v_paid numeric; v_pmp numeric; v_mc numeric; v_cov numeric; can_sales boolean := has_perm(p_org, 'comercial', 'view');
  can_fin boolean := has_perm(p_org, 'financeiro', 'view');
begin
  if not has_perm(p_org, 'compras', 'view') then raise exception 'Sem permissão.' using errcode = '42501'; end if;
  select timezone into v_tz from organizations where id = p_org;
  select coalesce(sum(total), 0) into v_total_rev from sales
   where org_id = p_org and status = 'concluida' and (sold_at at time zone v_tz)::date between p_from and p_to;
  select coalesce(sum(e.amount), 0) into v_taxes from financial_entries e join financial_categories c on c.id = e.category_id
   where e.org_id = p_org and e.status <> 'cancelado' and c.dre_group = 'deducao' and e.competence_date between p_from and p_to;

  for s in select id, name from suppliers where org_id = p_org and (p_supplier is null or id = p_supplier) and (active or p_supplier is not null) order by name loop
    v_brands := array(select brand_id from supplier_brands where supplier_id = s.id);

    select coalesce(sum(total), 0) into v_comprado from purchase_orders
     where supplier_id = s.id and status in ('aprovado','parcialmente_recebido','recebido') and order_date between p_from and p_to;
    select coalesce(sum((i.quantity - i.received_qty) * i.net_unit_cost), 0) into v_on_order
      from purchase_order_items i join purchase_orders po on po.id = i.po_id
     where po.supplier_id = s.id and po.status in ('aprovado','parcialmente_recebido');

    -- Vendas das marcas do fornecedor (desconto rateado), custo e taxas de cartão rateadas
    select coalesce(sum(case when sa.subtotal > 0 then si.total * sa.total / sa.subtotal else 0 end), 0) as rev,
           coalesce(sum(si.quantity * si.unit_cost) filter (where si.unit_cost is not null), 0) as cmv,
           round(100.0 * coalesce(sum(si.total) filter (where si.unit_cost is not null), 0) / nullif(sum(si.total), 0), 1) as cov,
           coalesce(sum(case when sa.subtotal > 0 then si.total / sa.subtotal *
             coalesce((select sum(fe.fee_amount) from financial_entries fe where fe.sale_id = sa.id and fe.status <> 'cancelado'), 0) else 0 end), 0) as fees,
           coalesce(sum(si.quantity), 0) as qty
      into m
      from sale_items si join sales sa on sa.id = si.sale_id
     where sa.org_id = p_org and sa.status = 'concluida' and si.brand_id = any(v_brands)
       and (sa.sold_at at time zone v_tz)::date between p_from and p_to;
    v_cov := m.cov;

    select coalesce(sum(sl.quantity * pr.cost_price), 0), count(*) > 0 into v_stock, v_has_stock
      from stock_levels sl join products pr on pr.id = sl.product_id
     where sl.org_id = p_org and sl.quantity > 0 and pr.brand_id = any(v_brands) and pr.cost_price is not null;

    if can_fin then
      select coalesce(sum(e.amount - e.paid_amount) filter (where e.status in ('pendente','parcial')), 0),
             coalesce(sum(e.amount - e.paid_amount) filter (where e.status in ('pendente','parcial') and e.due_date < (now() at time zone v_tz)::date), 0),
             round(sum((e.due_date - coalesce(e.issue_date, e.created_at::date)) * e.amount) / nullif(sum(e.amount), 0), 0)
        into v_open, v_overdue, v_pmp
        from financial_entries e where e.supplier_id = s.id and e.kind = 'pagar' and e.status <> 'cancelado';
      select coalesce(sum(p.total_paid), 0) into v_paid from financial_payments p join financial_entries e on e.id = p.entry_id
       where e.supplier_id = s.id and e.kind = 'pagar' and p.paid_at between p_from and p_to;
    end if;

    v_mc := case when m.rev > 0 and coalesce(v_cov, 0) >= 80
                 then m.rev - m.cmv - m.fees - case when v_total_rev > 0 then v_taxes * m.rev / v_total_rev else 0 end end;

    v_out := v_out || jsonb_build_array(jsonb_build_object(
      'supplier_id', s.id, 'name', s.name, 'brands', coalesce(array_length(v_brands, 1), 0),
      'total_comprado', round(v_comprado, 2), 'pedidos_pendentes', round(v_on_order, 2),
      'total_vendido', case when can_sales and coalesce(array_length(v_brands, 1), 0) > 0 then round(m.rev, 2) end,
      'pecas_vendidas', m.qty,
      'cmv', case when coalesce(v_cov, 0) >= 80 then round(m.cmv, 2) end, 'cobertura_custo', v_cov,
      'margem_contribuicao', round(v_mc, 2),
      'margem_contribuicao_pct', case when v_mc is not null and m.rev > 0 then round(100 * v_mc / m.rev, 1) end,
      'participacao_faturamento', case when can_sales and v_total_rev > 0 and coalesce(array_length(v_brands, 1), 0) > 0 then round(100 * m.rev / v_total_rev, 2) end,
      'estoque_custo', case when v_has_stock then round(v_stock, 2) end,
      'capital_investido', case when v_has_stock then round(v_stock, 2) end,
      'giro_estoque', case when v_has_stock and v_stock > 0 and coalesce(v_cov, 0) >= 80 then round(m.cmv / v_stock * 365.0 / v_days, 2) end,
      'cobertura_dias', case when v_has_stock and coalesce(v_cov, 0) >= 80 and m.cmv > 0 then round(v_stock / (m.cmv / v_days)) end,
      'rentabilidade_pct', case when v_has_stock and v_stock > 0 and v_mc is not null then round(100 * v_mc / v_stock * 365.0 / v_days, 1) end,
      'prazo_medio_pagamento', case when can_fin then v_pmp end,
      'valor_em_aberto', case when can_fin then round(v_open, 2) end,
      'valor_vencido', case when can_fin then round(v_overdue, 2) end,
      'valor_pago_periodo', case when can_fin then round(v_paid, 2) end,
      'indisponivel', jsonb_strip_nulls(jsonb_build_object(
        'vendas', case when not can_sales then 'Sem permissão para ver vendas'
                       when coalesce(array_length(v_brands, 1), 0) = 0 then 'Vincule as marcas deste fornecedor' end,
        'custo', case when m.rev > 0 and coalesce(v_cov, 0) < 80 then 'Custo informado em só ' || coalesce(v_cov, 0) || '% das vendas (mínimo 80%)' end,
        'estoque', case when not v_has_stock then 'Estoque das marcas ainda não cadastrado (módulo Estoque)' end,
        'financeiro', case when not can_fin then 'Sem permissão para ver o financeiro' end))
    ));
  end loop;
  return jsonb_build_object('from', p_from, 'to', p_to, 'faturamento_total', round(v_total_rev, 2), 'suppliers', v_out);
end $$;

-- ---------------------------------------------------------------------
-- Open to Buy
-- OTB mercadoria = vendas previstas a custo + estoque final desejado − estoque atual − pedidos pendentes
-- OTB final = menor entre OTB mercadoria e capacidade financeira (projeção − reserva mínima)
-- ---------------------------------------------------------------------
create or replace function public.get_open_to_buy(p_org uuid, p_month date default null, p_months int default 3)
returns jsonb language plpgsql stable security invoker set search_path = public as $$
declare
  o organizations; v_today date; v_start date; v_end date; v_hist_rev numeric; v_hist_cmv numeric; v_hist_cov numeric;
  v_cmv_ratio numeric; v_ratio_src text; v_avg_rev numeric; v_months jsonb := '[]'::jsonb; m date; v_goal numeric; v_plan_rev numeric := 0;
  v_plan_cost numeric; v_stock numeric; v_has_stock boolean; v_end_stock numeric; v_on_order numeric; v_otb numeric;
  v_cap numeric; v_reserve numeric; v_cf jsonb; v_budget numeric; v_committed numeric; v_src_count int := 0; i int;
begin
  if not has_perm(p_org, 'compras', 'view') then raise exception 'Sem permissão.' using errcode = '42501'; end if;
  select * into o from organizations where id = p_org;
  v_today := (now() at time zone o.timezone)::date;
  v_start := date_trunc('month', coalesce(p_month, v_today))::date;
  p_months := greatest(1, least(p_months, 6));
  v_end := (v_start + make_interval(months => p_months) - interval '1 day')::date;

  -- Histórico: últimos 3 meses fechados
  select coalesce(sum(case when sa.subtotal > 0 then si.total * sa.total / sa.subtotal else 0 end), 0),
         coalesce(sum(si.quantity * si.unit_cost) filter (where si.unit_cost is not null), 0),
         round(100.0 * coalesce(sum(si.total) filter (where si.unit_cost is not null), 0) / nullif(sum(si.total), 0), 1)
    into v_hist_rev, v_hist_cmv, v_hist_cov
    from sale_items si join sales sa on sa.id = si.sale_id
   where sa.org_id = p_org and sa.status = 'concluida'
     and (sa.sold_at at time zone o.timezone)::date >= (date_trunc('month', v_today) - interval '3 months')::date
     and (sa.sold_at at time zone o.timezone)::date < date_trunc('month', v_today)::date;
  v_avg_rev := v_hist_rev / 3;

  if v_hist_rev > 0 and coalesce(v_hist_cov, 0) >= 80 then
    v_cmv_ratio := v_hist_cmv / (v_hist_rev * coalesce(v_hist_cov, 100) / 100); v_ratio_src := 'historico';
  else
    v_cmv_ratio := o.otb_default_cmv_pct / 100; v_ratio_src := 'parametro';
  end if;

  for i in 0..p_months - 1 loop
    m := (v_start + make_interval(months => i))::date;
    select amount into v_goal from sales_goals where org_id = p_org and month = m and unit_id is null;
    v_months := v_months || jsonb_build_array(jsonb_build_object('month', m,
      'vendas_previstas', round(coalesce(v_goal, v_avg_rev), 2), 'fonte', case when v_goal is not null then 'meta' when v_avg_rev > 0 then 'media_3m' else 'sem_dados' end));
    v_plan_rev := v_plan_rev + coalesce(v_goal, v_avg_rev);
    if v_goal is not null or v_avg_rev > 0 then v_src_count := v_src_count + 1; end if;
  end loop;
  v_plan_cost := v_plan_rev * v_cmv_ratio;

  select coalesce(sum(sl.quantity * p.cost_price), 0), count(*) > 0 into v_stock, v_has_stock
    from stock_levels sl join products p on p.id = sl.product_id
   where sl.org_id = p_org and sl.quantity > 0 and p.cost_price is not null;
  v_end_stock := (v_plan_cost / p_months) * o.otb_coverage_months;

  select coalesce(sum((i2.quantity - i2.received_qty) * i2.net_unit_cost) - 0, 0) into v_on_order
    from purchase_order_items i2 join purchase_orders po on po.id = i2.po_id
   where po.org_id = p_org and po.status in ('aprovado','parcialmente_recebido')
     and (po.expected_delivery_date is null or po.expected_delivery_date <= v_end);

  v_otb := v_plan_cost + v_end_stock - v_stock - v_on_order;

  -- Capacidade financeira: projeção de caixa no horizonte − reserva de 1 mês de despesas fixas
  if has_perm(p_org, 'financeiro', 'view') then
    v_cf := get_cash_flow(p_org, null, v_today, v_today, v_today);
    select (x ->> 'saldo')::numeric into v_cap from jsonb_array_elements(v_cf -> 'projecoes') x
     where (x ->> 'days')::int >= least(p_months * 30, 180) order by (x ->> 'days')::int limit 1;
    if has_perm(p_org, 'financeiro.dre', 'view') then
      v_reserve := ((dre_period(p_org, null, (date_trunc('month', v_today) - interval '3 months')::date,
                                (date_trunc('month', v_today) - interval '1 day')::date, 'competencia')) ->> 'despesas_fixas')::numeric / 3;
    end if;
    v_cap := v_cap - coalesce(v_reserve, 0);
  end if;

  select coalesce(sum(amount), 0) into v_budget from purchase_budgets where org_id = p_org and brand_id is null and month between v_start and v_end;
  if v_budget = 0 then
    select coalesce(sum(amount), 0) into v_budget from purchase_budgets where org_id = p_org and month between v_start and v_end;
  end if;
  select coalesce(sum(total), 0) into v_committed from purchase_orders
   where org_id = p_org and status in ('aprovado','parcialmente_recebido','recebido') and order_date between v_start and v_end;

  return jsonb_build_object(
    'start', v_start, 'end', v_end, 'months', p_months, 'mensal', v_months,
    'vendas_previstas', round(v_plan_rev, 2), 'cmv_pct', round(v_cmv_ratio * 100, 1), 'cmv_fonte', v_ratio_src,
    'vendas_previstas_custo', round(v_plan_cost, 2),
    'estoque_atual_custo', case when v_has_stock then round(v_stock, 2) end,
    'cobertura_meses', o.otb_coverage_months, 'estoque_final_desejado', round(v_end_stock, 2),
    'pedidos_pendentes', round(v_on_order, 2),
    'otb_mercadoria', round(v_otb, 2),
    'capacidade_financeira', round(v_cap, 2), 'reserva_minima', round(v_reserve, 2),
    'otb_final', case when v_src_count = 0 then null
                      when v_cap is null then round(greatest(v_otb, 0), 2)
                      else round(greatest(least(v_otb, v_cap), 0), 2) end,
    'limitado_por', case when v_cap is not null and v_cap < v_otb then 'caixa' else 'mercadoria' end,
    'orcamento', round(v_budget, 2), 'comprometido', round(v_committed, 2),
    'avisos', to_jsonb(array_remove(array[
      case when v_src_count = 0 then 'Sem meta de faturamento e sem histórico de vendas: não há base para prever vendas.' end,
      case when not v_has_stock then 'Estoque não cadastrado: o OTB considera estoque zero e fica superestimado.' end,
      case when v_ratio_src = 'parametro' then 'CMV estimado pelo parâmetro (' || o.otb_default_cmv_pct || '%), pois o custo das vendas está incompleto.' end,
      case when v_cap is null then 'Sem acesso ao financeiro: capacidade de caixa não considerada.' end
    ], null))
  );
end $$;

-- ---------------------------------------------------------------------
-- View de títulos: inclui o pedido de compra
-- ---------------------------------------------------------------------
drop view if exists public.v_financial_entries;
create view public.v_financial_entries with (security_invoker = true) as
with base as (
  select fe.*, (now() at time zone o.timezone)::date as today, fe.amount - coalesce(fe.paid_amount, 0) as open_amount
    from financial_entries fe join organizations o on o.id = fe.org_id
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
       case when b.status = 'cancelado' then 'cancelada' when b.status = 'renegociado' then 'renegociada'
            when b.status = 'pago' then 'paga' when b.status = 'parcial' then 'parcialmente_paga'
            when b.due_date < b.today then 'vencida' when b.due_date = b.today then 'vence_hoje' else 'a_vencer' end as display_status,
       (b.status in ('pendente','parcial') and b.due_date < b.today) as is_overdue,
       greatest(b.today - b.due_date, 0) as days_late,
       case when b.status in ('pendente','parcial') and b.due_date < b.today then round(b.open_amount * b.fine_pct / 100, 2) else 0 end as est_fine,
       case when b.status in ('pendente','parcial') and b.due_date < b.today
            then round(b.open_amount * b.interest_month_pct / 100 * (b.today - b.due_date) / 30.0, 2) else 0 end as est_interest,
       b.open_amount + case when b.status in ('pendente','parcial') and b.due_date < b.today
            then round(b.open_amount * b.fine_pct / 100, 2) + round(b.open_amount * b.interest_month_pct / 100 * (b.today - b.due_date) / 30.0, 2) else 0 end as updated_amount,
       (select coalesce(sum(p.total_paid), 0) from financial_payments p where p.entry_id = b.id) as total_paid,
       (select count(*) from attachments at where at.entity_type = 'financial_entry' and at.entity_id = b.id) as attachments_count,
       b.purchase_order_id, po.code as purchase_order_code
  from base b
  left join suppliers s on s.id = b.supplier_id
  left join financial_categories c on c.id = b.category_id
  left join cost_centers cc on cc.id = b.cost_center_id
  left join financial_accounts a on a.id = b.account_id
  left join sales sa on sa.id = b.sale_id
  left join card_acquirers ca on ca.id = b.acquirer_id
  left join purchase_orders po on po.id = b.purchase_order_id;
grant select on public.v_financial_entries to authenticated;

-- Busca global: pedidos e representantes
create or replace function public.global_search(p_org uuid, p_query text, p_limit integer default 6)
returns table (kind text, id uuid, title text, subtitle text, href text)
language sql stable security invoker set search_path = public as $$
  with q as (select '%' || replace(replace(trim(p_query), '%', ''), '_', '') || '%' as pat)
  (select 'cliente', c.id, c.name, coalesce(c.phone, c.email, ''), '/clientes?id=' || c.id
     from customers c, q where c.org_id = p_org and c.anonymized_at is null and (c.name ilike q.pat or c.phone ilike q.pat or c.email ilike q.pat) limit p_limit)
  union all
  (select 'tarefa', t.id, t.title, t.status::text, '/agenda?id=' || t.id from tasks t, q where t.org_id = p_org and t.title ilike q.pat limit p_limit)
  union all
  (select 'financeiro', f.id, f.description, f.kind::text || ' · ' || to_char(f.due_date, 'DD/MM/YYYY'),
          case when f.kind = 'pagar' then '/financeiro/contas-a-pagar?q=' else '/financeiro/contas-a-receber?q=' end || f.description
     from financial_entries f, q where f.org_id = p_org and (f.description ilike q.pat or f.counterparty ilike q.pat or f.document_number ilike q.pat) limit p_limit)
  union all
  (select 'fornecedor', s.id, s.name, coalesce(s.legal_name, s.document, 'Fornecedor'), '/compras/fornecedores/' || s.id
     from suppliers s, q where s.org_id = p_org and (s.name ilike q.pat or s.legal_name ilike q.pat or s.document ilike q.pat) limit p_limit)
  union all
  (select 'pedido', po.id, po.code || ' · ' || s.name, po.status, '/compras/pedidos/' || po.id
     from purchase_orders po join suppliers s on s.id = po.supplier_id, q where po.org_id = p_org and (po.code ilike q.pat or s.name ilike q.pat) limit p_limit)
  union all
  (select 'representante', r.id, r.name, coalesce(r.company, r.region, 'Representante'), '/compras/representantes'
     from sales_reps r, q where r.org_id = p_org and (r.name ilike q.pat or r.company ilike q.pat) limit p_limit)
  union all
  (select 'campanha', m.id, m.name, m.status::text, '/marketing?id=' || m.id from campaigns m, q where m.org_id = p_org and m.name ilike q.pat limit p_limit)
  union all
  (select 'marca', b.id, b.name, 'Marca', '/compras/marcas' from brands b, q where b.org_id = p_org and b.name ilike q.pat limit p_limit);
$$;

-- Onboarding: novas empresas recebem as permissões de compras
create or replace function public.tg_org_purchasing_seed()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform seed_purchasing_permissions(new.id);
  return new;
end $$;
create trigger organizations_purchasing_seed after insert on public.organizations for each row execute function public.tg_org_purchasing_seed();

-- Execução
revoke execute on function public.save_purchase_order(jsonb), public.approve_purchase_order(uuid, text), public.submit_purchase_order(uuid),
  public.cancel_purchase_order(uuid, text), public.register_delivery(jsonb), public.set_otb_params(uuid, numeric, numeric),
  public.get_supplier_metrics(uuid, date, date, uuid), public.get_open_to_buy(uuid, date, int), public.seed_purchasing_permissions(uuid),
  public.global_search(uuid, text, integer) from public;
do $$ begin if exists (select 1 from pg_roles where rolname = 'anon') then
  execute 'revoke execute on function public.save_purchase_order(jsonb), public.approve_purchase_order(uuid, text), public.get_supplier_metrics(uuid, date, date, uuid), public.get_open_to_buy(uuid, date, int) from anon';
end if; end $$;
grant execute on function public.save_purchase_order(jsonb), public.approve_purchase_order(uuid, text), public.submit_purchase_order(uuid),
  public.cancel_purchase_order(uuid, text), public.register_delivery(jsonb), public.set_otb_params(uuid, numeric, numeric),
  public.get_supplier_metrics(uuid, date, date, uuid), public.get_open_to_buy(uuid, date, int), public.global_search(uuid, text, integer)
to authenticated;
