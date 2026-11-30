-- =====================================================================
-- 0017: Estoque Inteligente (moda infantil)
-- Cadastro completo e grades, operações rastreáveis (entrada, saída,
-- transferência, devoluções, troca, ajuste, inventário), reservas,
-- disponibilidade por unidade, custo médio ponderado, indicadores,
-- curva ABC, idade do estoque, análise por marca, sugestões cruzadas com
-- financeiro/CRM/comercial/marketing e importação sem duplicidade.
-- =====================================================================

insert into public.permission_catalog (key, module, label, description, sort_order) values
  ('estoque.ajuste',     'estoque', 'Ajustes e inventários', 'Ajustar saldos e fechar inventários', 71),
  ('estoque.importacao', 'estoque', 'Importação de produtos', 'Importar produtos e saldos por planilha ou integração', 72),
  ('estoque.custos',     'estoque', 'Custos e margens', 'Ver custo, capital imobilizado e margens', 73)
on conflict (key) do nothing;

create or replace function public.seed_stock_permissions(p_org uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  insert into role_permissions (org_id, role, permission_key, can_view, can_create, can_edit, can_delete, can_export) values
    (p_org, 'administrador', 'estoque.ajuste', true, true, true, true, true),
    (p_org, 'administrador', 'estoque.importacao', true, true, true, true, true),
    (p_org, 'administrador', 'estoque.custos', true, false, false, false, true),
    (p_org, 'financeiro',    'estoque.custos', true, false, false, false, true),
    (p_org, 'marketing',     'estoque.custos', true, false, false, false, false)
  on conflict (org_id, role, permission_key) do nothing;
  -- Vendedor passa a registrar reservas e consultar disponibilidade
  insert into role_permissions (org_id, role, permission_key, can_view, can_create, can_edit, can_delete, can_export)
  values (p_org, 'vendedor', 'estoque', true, true, false, false, false)
  on conflict (org_id, role, permission_key) do update set can_create = true;
end $$;
do $$ declare o uuid; begin for o in select id from public.organizations loop perform public.seed_stock_permissions(o); end loop; end $$;
create or replace function public.tg_org_stock_seed() returns trigger language plpgsql security definer set search_path = public as $$
begin perform seed_stock_permissions(new.id); return new; end $$;
create trigger organizations_stock_seed after insert on public.organizations for each row execute function public.tg_org_stock_seed();

alter table public.organizations
  add column stock_target_coverage_days integer not null default 45 check (stock_target_coverage_days between 7 and 365),
  add column stock_lead_time_days       integer not null default 20 check (stock_lead_time_days between 0 and 180),
  add column stock_variable_cost_pct    numeric(5,2) check (stock_variable_cost_pct is null or stock_variable_cost_pct between 0 and 60);
comment on column public.organizations.stock_variable_cost_pct is 'Impostos sobre venda + taxas de cartão + comissões (% do preço). Vazio = usa o DRE dos últimos 90 dias.';

-- ---------------------------------------------------------------------
-- Cadastro de produtos
-- ---------------------------------------------------------------------
alter table public.products
  add column barcode         text check (barcode is null or barcode ~ '^[0-9A-Za-z-]{4,32}$'),
  add column supplier_id     uuid references public.suppliers(id) on delete set null,
  add column collection_id   uuid references public.collections(id) on delete set null,
  add column subcategory     text,
  add column model_code      text,
  add column promo_price     numeric(12,2) check (promo_price is null or promo_price >= 0),
  add column promo_until     date,
  add column description     text check (description is null or char_length(description) <= 4000),
  add column first_entry_on  date,
  add column import_batch_id uuid references public.import_batches(id) on delete set null;
create unique index products_barcode_uniq on public.products(org_id, barcode) where barcode is not null;
create index products_model_idx on public.products(org_id, model_code) where model_code is not null;
create index products_brand_idx on public.products(org_id, brand_id);
comment on column public.products.model_code is 'Agrupa as variações (tamanho/cor) de um mesmo modelo: a grade.';
comment on column public.products.cost_price is 'Custo médio ponderado, atualizado a cada entrada com custo.';

-- Identificadores externos (ERP, e-commerce): um produto, vários sistemas, nenhum duplicado
create table public.product_external_refs (
  id           uuid primary key default gen_random_uuid(),
  org_id       uuid not null references public.organizations(id) on delete cascade,
  product_id   uuid not null references public.products(id) on delete cascade,
  source       text not null check (source in ('erp','ecommerce','tray','planilha','outro')),
  external_id  text not null check (char_length(external_id) between 1 and 120),
  created_at   timestamptz not null default now(),
  unique (org_id, source, external_id)
);
create index product_external_refs_product on public.product_external_refs(product_id);

alter table public.stock_levels
  add column location text check (location is null or char_length(location) <= 60);

-- ---------------------------------------------------------------------
-- Livro de movimentações
-- ---------------------------------------------------------------------
alter table public.stock_movements drop constraint stock_movements_reason_check;
alter table public.stock_movements add constraint stock_movements_reason_check check (reason in (
  'venda','cancelamento_venda','devolucao','troca','recebimento_compra','ajuste','importacao',
  'entrada','saida','transferencia','devolucao_fornecedor','inventario'));
alter table public.stock_movements
  add column unit_cost     numeric(12,4),
  add column balance_after integer,
  add column notes         text;

-- Operações manuais: cabeçalho com quem, quando, por quê e documento
create table public.stock_operations (
  id           uuid primary key default gen_random_uuid(),
  org_id       uuid not null references public.organizations(id) on delete cascade,
  kind         text not null check (kind in ('entrada','saida','transferencia','devolucao_fornecedor','devolucao_cliente','troca','ajuste')),
  unit_id      uuid not null references public.units(id),
  to_unit_id   uuid references public.units(id),
  reason       text,
  document     text,
  supplier_id  uuid references public.suppliers(id) on delete set null,
  customer_id  uuid references public.customers(id) on delete set null,
  notes        text,
  items_count  integer not null default 0,
  created_by   uuid default auth.uid() references auth.users(id) on delete set null,
  created_at   timestamptz not null default now(),
  check (kind <> 'transferencia' or (to_unit_id is not null and to_unit_id <> unit_id))
);
create index stock_operations_org_idx on public.stock_operations(org_id, created_at desc);

-- Núcleo único de movimentação: grava o movimento, o saldo e o custo médio
create or replace function public.apply_stock(p_org uuid, p_unit uuid, p_product uuid, p_delta integer, p_reason text, p_ref_type text, p_ref_id uuid,
                                              p_unit_cost numeric, p_notes text default null)
returns void language plpgsql security definer set search_path = public as $$
declare v_total int; v_cost numeric; v_bal int; v_first date;
begin
  if p_delta = 0 or p_product is null then return; end if;
  select cost_price, first_entry_on into v_cost, v_first from products where id = p_product and org_id = p_org for update;
  if not found then raise exception 'Produto não encontrado.' using errcode = 'P0002'; end if;
  -- Custo médio ponderado nas entradas com custo
  if p_delta > 0 and p_unit_cost is not null and p_reason in ('entrada','recebimento_compra','importacao') then
    select greatest(coalesce(sum(quantity), 0), 0) into v_total from stock_levels where product_id = p_product;
    update products set cost_price = case when v_cost is null or v_total = 0 then round(p_unit_cost, 2)
                                          else round((v_total * v_cost + p_delta * p_unit_cost) / (v_total + p_delta), 2) end,
                        first_entry_on = coalesce(first_entry_on, (now() at time zone 'America/Sao_Paulo')::date)
     where id = p_product;
  elsif p_delta > 0 and v_first is null and p_reason in ('entrada','recebimento_compra','importacao') then
    update products set first_entry_on = (now() at time zone 'America/Sao_Paulo')::date where id = p_product;
  end if;
  perform set_config('app.stock_ledger', 'on', true);
  insert into stock_levels (product_id, unit_id, org_id, quantity) values (p_product, p_unit, p_org, p_delta)
  on conflict (product_id, unit_id) do update set quantity = stock_levels.quantity + excluded.quantity, updated_at = now()
  returning quantity into v_bal;
  perform set_config('app.stock_ledger', 'off', true);
  insert into stock_movements (org_id, unit_id, product_id, quantity, reason, ref_type, ref_id, unit_cost, balance_after, notes)
  values (p_org, p_unit, p_product, p_delta, p_reason, p_ref_type, p_ref_id, coalesce(p_unit_cost, v_cost), v_bal, p_notes);
end $$;

-- Assinatura anterior (vendas, devoluções, cancelamentos) continua funcionando e passa pelo mesmo núcleo
create or replace function public.apply_stock(p_org uuid, p_unit uuid, p_product uuid, p_delta integer, p_reason text, p_ref_type text, p_ref_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform apply_stock(p_org, p_unit, p_product, p_delta, p_reason, p_ref_type, p_ref_id, null::numeric, null::text);
end $$;

-- Alteração direta de saldo (fora do núcleo) nunca some: vira ajuste registrado
create or replace function public.tg_stock_levels_trace()
returns trigger language plpgsql security definer set search_path = public as $$
declare d int;
begin
  if coalesce(current_setting('app.stock_ledger', true), 'off') = 'on' then return new; end if;
  d := new.quantity - case when tg_op = 'INSERT' then 0 else old.quantity end;
  if d <> 0 then
    insert into stock_movements (org_id, unit_id, product_id, quantity, reason, ref_type, unit_cost, balance_after, notes)
    values (new.org_id, new.unit_id, new.product_id, d, 'ajuste', 'saldo_direto', (select cost_price from products where id = new.product_id), new.quantity, 'Alteração direta do saldo');
  end if;
  return new;
end $$;
create trigger stock_levels_trace after insert or update of quantity on public.stock_levels for each row execute function public.tg_stock_levels_trace();

-- Recebimento de compras passa pelo núcleo (custo líquido do pedido alimenta o custo médio)
-- (recriação de register_delivery do módulo Compras, alterando só a entrada em estoque)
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
      perform apply_stock(po.org_id, v_unit, it.product_id, v_qty - v_dmg, 'recebimento_compra', 'delivery', v_del, it.net_unit_cost, 'Pedido ' || po.code);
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

-- ---------------------------------------------------------------------
-- Reservas e disponibilidade
-- ---------------------------------------------------------------------
create table public.stock_reservations (
  id           uuid primary key default gen_random_uuid(),
  org_id       uuid not null references public.organizations(id) on delete cascade,
  unit_id      uuid not null references public.units(id),
  product_id   uuid not null references public.products(id) on delete cascade,
  quantity     integer not null check (quantity > 0),
  customer_id  uuid references public.customers(id) on delete set null,
  reason       text not null default 'cliente' check (reason in ('cliente','ecommerce','whatsapp','condicional','vitrine','outro')),
  notes        text,
  expires_on   date not null,
  status       text not null default 'ativa' check (status in ('ativa','convertida','cancelada')),
  closed_at    timestamptz,
  closed_by    uuid references auth.users(id) on delete set null,
  created_by   uuid default auth.uid() references auth.users(id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index stock_reservations_active on public.stock_reservations(product_id, unit_id) where status = 'ativa';

create or replace view public.v_stock_availability with (security_invoker = true) as
  select sl.org_id, sl.unit_id, sl.product_id, sl.quantity, sl.min_qty, sl.location,
         coalesce(r.q, 0)::int as reserved, (sl.quantity - coalesce(r.q, 0))::int as available
    from public.stock_levels sl
    left join lateral (select sum(quantity) q from public.stock_reservations sr
                        where sr.product_id = sl.product_id and sr.unit_id = sl.unit_id and sr.status = 'ativa'
                          and sr.expires_on >= (now() at time zone 'America/Sao_Paulo')::date) r on true;

create or replace function public.tg_reservation_guard()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_av int;
begin
  if new.status = 'ativa' and (tg_op = 'INSERT' or old.status <> 'ativa' or new.quantity > old.quantity) then
    select coalesce(available, 0) + case when tg_op = 'UPDATE' and old.status = 'ativa' then old.quantity else 0 end into v_av
      from v_stock_availability where product_id = new.product_id and unit_id = new.unit_id;
    if coalesce(v_av, 0) < new.quantity then
      raise exception 'Disponível: % peça(s). Não é possível reservar %.', coalesce(v_av, 0), new.quantity using errcode = '22023';
    end if;
  end if;
  if new.status <> 'ativa' and (tg_op = 'INSERT' or old.status = 'ativa') then new.closed_at := now(); new.closed_by := auth.uid(); end if;
  return new;
end $$;
create trigger stock_reservations_guard before insert or update on public.stock_reservations for each row execute function public.tg_reservation_guard();

-- ---------------------------------------------------------------------
-- Operação manual (entrada, saída, transferência, devoluções, troca, ajuste)
-- p: {org_id, kind, unit_id, to_unit_id, reason, document, supplier_id, customer_id, notes,
--     items: [{product_id, quantity, unit_cost, new_quantity, product_out_id}]}
-- ---------------------------------------------------------------------
create or replace function public.register_stock_operation(p jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_org uuid := (p ->> 'org_id')::uuid; v_unit uuid := (p ->> 'unit_id')::uuid; v_to uuid := nullif(p ->> 'to_unit_id', '')::uuid;
  v_kind text := p ->> 'kind'; v_reason text := nullif(trim(p ->> 'reason'), ''); v_op uuid; x jsonb; v_q int; v_cur int; v_av int; n int := 0;
  v_prod uuid; v_out uuid; v_label text;
begin
  if v_kind not in ('entrada','saida','transferencia','devolucao_fornecedor','devolucao_cliente','troca','ajuste') then raise exception 'Operação inválida.' using errcode = '22023'; end if;
  if not has_perm(v_org, case when v_kind = 'ajuste' then 'estoque.ajuste' else 'estoque' end, 'edit')
     or not can_access_unit(v_org, v_unit) or (v_to is not null and not can_access_unit(v_org, v_to)) then
    raise exception 'Sem permissão para esta movimentação.' using errcode = '42501';
  end if;
  if not exists (select 1 from units where id = v_unit and org_id = v_org) or (v_to is not null and not exists (select 1 from units where id = v_to and org_id = v_org and active)) then
    raise exception 'Unidade inválida.' using errcode = '22023';
  end if;
  if v_kind in ('saida','ajuste') and v_reason is null then raise exception 'Informe o motivo.' using errcode = '22023'; end if;
  if v_kind = 'transferencia' and (v_to is null or v_to = v_unit) then raise exception 'Escolha a unidade de destino.' using errcode = '22023'; end if;
  if jsonb_typeof(p -> 'items') <> 'array' or jsonb_array_length(p -> 'items') = 0 then raise exception 'Inclua ao menos um produto.' using errcode = '22023'; end if;

  insert into stock_operations (org_id, kind, unit_id, to_unit_id, reason, document, supplier_id, customer_id, notes)
  values (v_org, v_kind, v_unit, v_to, v_reason, nullif(trim(p ->> 'document'), ''), nullif(p ->> 'supplier_id', '')::uuid,
          nullif(p ->> 'customer_id', '')::uuid, nullif(trim(p ->> 'notes'), ''))
  returning id into v_op;
  v_label := coalesce(v_reason, '') || coalesce(' · ' || nullif(trim(p ->> 'document'), ''), '');

  for x in select * from jsonb_array_elements(p -> 'items') loop
    v_prod := (x ->> 'product_id')::uuid;
    if not exists (select 1 from products where id = v_prod and org_id = v_org) then raise exception 'Produto inválido.' using errcode = '22023'; end if;
    v_q := coalesce(nullif(x ->> 'quantity', '')::int, 0);
    select coalesce(quantity, 0) into v_cur from stock_levels where product_id = v_prod and unit_id = v_unit;
    v_cur := coalesce(v_cur, 0);
    select available into v_av from v_stock_availability where product_id = v_prod and unit_id = v_unit;
    v_av := coalesce(v_av, v_cur);
    if v_kind = 'ajuste' then
      if x ? 'new_quantity' and nullif(x ->> 'new_quantity', '') is not null then
        if (x ->> 'new_quantity')::int < 0 then raise exception 'Saldo não pode ser negativo.' using errcode = '22023'; end if;
        v_q := (x ->> 'new_quantity')::int - v_cur;
      end if;
      perform apply_stock(v_org, v_unit, v_prod, v_q, 'ajuste', 'stock_operation', v_op, null, v_label);
    else
      if v_q <= 0 then raise exception 'Quantidade deve ser maior que zero.' using errcode = '22023'; end if;
      if v_kind in ('saida','transferencia','devolucao_fornecedor') and v_q > v_av then
        raise exception 'Estoque disponível insuficiente (% peça(s), já descontadas as reservas).', v_av using errcode = '22023';
      end if;
      case v_kind
        when 'entrada' then perform apply_stock(v_org, v_unit, v_prod, v_q, 'entrada', 'stock_operation', v_op, nullif(x ->> 'unit_cost', '')::numeric, v_label);
        when 'saida' then perform apply_stock(v_org, v_unit, v_prod, -v_q, 'saida', 'stock_operation', v_op, null, v_label);
        when 'devolucao_fornecedor' then perform apply_stock(v_org, v_unit, v_prod, -v_q, 'devolucao_fornecedor', 'stock_operation', v_op, null, v_label);
        when 'devolucao_cliente' then perform apply_stock(v_org, v_unit, v_prod, v_q, 'devolucao', 'stock_operation', v_op, null, v_label);
        when 'transferencia' then
          perform apply_stock(v_org, v_unit, v_prod, -v_q, 'transferencia', 'stock_operation', v_op, null, 'Saída para outra unidade');
          perform apply_stock(v_org, v_to, v_prod, v_q, 'transferencia', 'stock_operation', v_op, null, 'Entrada vinda de outra unidade');
        when 'troca' then
          v_out := nullif(x ->> 'product_out_id', '')::uuid;
          if v_out is null or not exists (select 1 from products where id = v_out and org_id = v_org) then raise exception 'Informe a peça que o cliente leva na troca.' using errcode = '22023'; end if;
          select coalesce(available, quantity, 0) into v_av from v_stock_availability where product_id = v_out and unit_id = v_unit;
          if coalesce(v_av, 0) < v_q then raise exception 'Peça da troca sem estoque disponível.' using errcode = '22023'; end if;
          perform apply_stock(v_org, v_unit, v_prod, v_q, 'troca', 'stock_operation', v_op, null, 'Peça devolvida na troca');
          perform apply_stock(v_org, v_unit, v_out, -v_q, 'troca', 'stock_operation', v_op, null, 'Peça levada na troca');
      end case;
    end if;
    n := n + 1;
  end loop;
  update stock_operations set items_count = n where id = v_op;
  return v_op;
end $$;

-- ---------------------------------------------------------------------
-- Inventário (contagem) com fechamento que respeita vendas durante a contagem
-- ---------------------------------------------------------------------
create table public.stock_counts (
  id            uuid primary key default gen_random_uuid(),
  org_id        uuid not null references public.organizations(id) on delete cascade,
  unit_id       uuid not null references public.units(id),
  name          text not null,
  status        text not null default 'aberto' check (status in ('aberto','fechado','cancelado')),
  brand_id      uuid references public.brands(id) on delete set null,
  category      text,
  zero_missing  boolean not null default false,
  notes         text,
  result        jsonb,
  opened_by     uuid default auth.uid() references auth.users(id) on delete set null,
  opened_at     timestamptz not null default now(),
  closed_by     uuid references auth.users(id) on delete set null,
  closed_at     timestamptz
);
create table public.stock_count_items (
  count_id    uuid not null references public.stock_counts(id) on delete cascade,
  product_id  uuid not null references public.products(id) on delete cascade,
  org_id      uuid not null references public.organizations(id) on delete cascade,
  expected    integer not null,
  counted     integer check (counted is null or counted >= 0),
  counted_at  timestamptz,
  counted_by  uuid references auth.users(id) on delete set null,
  primary key (count_id, product_id)
);

create or replace function public.open_stock_count(p_org uuid, p_unit uuid, p_name text, p_brand uuid default null, p_category text default null, p_zero_missing boolean default false)
returns uuid language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
  if not has_perm(p_org, 'estoque.ajuste', 'create') or not can_access_unit(p_org, p_unit) then raise exception 'Sem permissão para inventário.' using errcode = '42501'; end if;
  if exists (select 1 from stock_counts where org_id = p_org and unit_id = p_unit and status = 'aberto') then
    raise exception 'Já existe um inventário aberto nesta unidade.' using errcode = '22023';
  end if;
  insert into stock_counts (org_id, unit_id, name, brand_id, category, zero_missing)
  values (p_org, p_unit, coalesce(nullif(trim(p_name), ''), 'Inventário'), p_brand, nullif(trim(p_category), ''), p_zero_missing) returning id into v;
  insert into stock_count_items (count_id, product_id, org_id, expected)
  select v, p.id, p_org, coalesce(sl.quantity, 0) from products p left join stock_levels sl on sl.product_id = p.id and sl.unit_id = p_unit
   where p.org_id = p_org and (p.active or coalesce(sl.quantity, 0) <> 0)
     and (p_brand is null or p.brand_id = p_brand) and (p_category is null or p.category = p_category);
  return v;
end $$;

-- Registra contagem por produto (ou por código de barras/SKU, somando bipagens)
create or replace function public.count_stock_item(p_count uuid, p_product uuid, p_counted int, p_add boolean default false)
returns int language plpgsql security definer set search_path = public as $$
declare c stock_counts; v int;
begin
  select * into c from stock_counts where id = p_count;
  if not found or c.status <> 'aberto' then raise exception 'Inventário não está aberto.' using errcode = '22023'; end if;
  if not has_perm(c.org_id, 'estoque', 'edit') then raise exception 'Sem permissão.' using errcode = '42501'; end if;
  if not exists (select 1 from products where id = p_product and org_id = c.org_id) then raise exception 'Produto inválido.' using errcode = '22023'; end if;
  insert into stock_count_items (count_id, product_id, org_id, expected, counted, counted_at, counted_by)
  values (p_count, p_product, c.org_id, coalesce((select quantity from stock_levels where product_id = p_product and unit_id = c.unit_id), 0), greatest(p_counted, 0), now(), auth.uid())
  on conflict (count_id, product_id) do update
     set counted = greatest(case when p_add then coalesce(stock_count_items.counted, 0) + p_counted else p_counted end, 0), counted_at = now(), counted_by = auth.uid()
  returning counted into v;
  return v;
end $$;

create or replace function public.close_stock_count(p_count uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare c stock_counts; i record; v_cur int; v_since int; v_delta int; v_up int := 0; v_down int := 0; v_items int := 0; v_val numeric := 0;
begin
  select * into c from stock_counts where id = p_count for update;
  if not found or c.status <> 'aberto' then raise exception 'Inventário não está aberto.' using errcode = '22023'; end if;
  if not has_perm(c.org_id, 'estoque.ajuste', 'edit') then raise exception 'Somente quem tem permissão de ajuste fecha inventários.' using errcode = '42501'; end if;
  for i in select * from stock_count_items where count_id = p_count and (counted is not null or c.zero_missing) loop
    select coalesce(quantity, 0) into v_cur from stock_levels where product_id = i.product_id and unit_id = c.unit_id;
    v_cur := coalesce(v_cur, 0);
    -- Movimentos ocorridos depois da contagem do item (vendas no meio do inventário) são preservados
    select coalesce(sum(quantity), 0) into v_since from stock_movements
     where product_id = i.product_id and unit_id = c.unit_id and created_at > coalesce(i.counted_at, c.opened_at);
    v_delta := coalesce(i.counted, 0) + v_since - v_cur;
    if v_delta <> 0 then
      perform apply_stock(c.org_id, c.unit_id, i.product_id, v_delta, 'inventario', 'stock_count', c.id, null, c.name);
      v_items := v_items + 1;
      if v_delta > 0 then v_up := v_up + v_delta; else v_down := v_down - v_delta; end if;
      v_val := v_val + v_delta * coalesce((select cost_price from products where id = i.product_id), 0);
    end if;
  end loop;
  update stock_counts set status = 'fechado', closed_at = now(), closed_by = auth.uid(),
         result = jsonb_build_object('itens_ajustados', v_items, 'sobras', v_up, 'faltas', v_down, 'valor_custo', round(v_val, 2),
                                     'contados', (select count(*) from stock_count_items where count_id = p_count and counted is not null))
   where id = p_count;
  return (select result from stock_counts where id = p_count);
end $$;

-- ---------------------------------------------------------------------
-- RLS e auditoria
-- ---------------------------------------------------------------------
do $$ declare t text; begin
  foreach t in array array['product_external_refs','stock_operations','stock_reservations','stock_counts','stock_count_items'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy %I_select on public.%I for select to authenticated using (public.has_perm(org_id, ''estoque'', ''view''))', t, t);
    execute format('create trigger %I_audit after insert or update or delete on public.%I for each row execute function public.tg_audit()', t, t);
  end loop;
end $$;
create trigger stock_reservations_updated_at before update on public.stock_reservations for each row execute function public.tg_set_updated_at();
create policy stock_reservations_insert on public.stock_reservations for insert to authenticated
  with check (public.has_perm(org_id, 'estoque', 'create') and public.can_access_unit(org_id, unit_id) and status = 'ativa');
create policy stock_reservations_update on public.stock_reservations for update to authenticated
  using (public.has_perm(org_id, 'estoque', 'create') and public.can_access_unit(org_id, unit_id))
  with check (public.has_perm(org_id, 'estoque', 'create') and public.can_access_unit(org_id, unit_id));
create policy product_external_refs_write on public.product_external_refs for insert to authenticated with check (public.has_perm(org_id, 'estoque', 'edit'));
create policy product_external_refs_delete on public.product_external_refs for delete to authenticated using (public.has_perm(org_id, 'estoque', 'edit'));
create policy stock_counts_update on public.stock_counts for update to authenticated
  using (public.has_perm(org_id, 'estoque.ajuste', 'edit')) with check (public.has_perm(org_id, 'estoque.ajuste', 'edit') and status in ('aberto','cancelado'));
-- Saldo só muda pelo núcleo ou por ajuste rastreado; produto com histórico não é apagado (inativar)
create or replace function public.tg_products_delete_guard()
returns trigger language plpgsql as $$
begin
  if exists (select 1 from stock_movements where product_id = old.id) or exists (select 1 from sale_items where product_id = old.id) then
    raise exception 'Produto com movimentações ou vendas não pode ser excluído: inative-o.' using errcode = '23503';
  end if;
  return old;
end $$;
create trigger products_delete_guard before delete on public.products for each row execute function public.tg_products_delete_guard();

-- ---------------------------------------------------------------------
-- Métricas por produto (base dos indicadores, marcas e sugestões)
-- Receita/CMV: itens de vendas concluídas, líquidos de devoluções.
-- Idade: dias desde a última entrada (compra, entrada, importação); sem entrada, data de cadastro.
-- ---------------------------------------------------------------------
create or replace function public.stock_size_rank(p text) returns int language sql immutable as $$ select public.crm_size_rank(p) $$;

create or replace function public.stock_product_metrics(p_org uuid, p_unit uuid default null)
returns table (
  product_id uuid, name text, sku text, barcode text, brand_id uuid, brand text, supplier_id uuid, collection_id uuid, category text, subcategory text,
  model_code text, size text, color text, active boolean, cost numeric, price numeric, promo_price numeric,
  qty int, reserved int, available int, min_qty int,
  sold_30 int, sold_90 int, sold_365 int, revenue_90 numeric, revenue_365 numeric, cmv_365 numeric, cost_known_365 numeric,
  last_sale date, last_inbound date, age_days int, coverage_days numeric, sell_through numeric, abc text
) language plpgsql stable security invoker set search_path = public as $$
#variable_conflict use_column
declare t date; tz text; can_cost boolean;
begin
  if not has_perm(p_org, 'estoque', 'view') then raise exception 'Sem permissão.' using errcode = '42501'; end if;
  select timezone into tz from organizations where id = p_org;
  t := (now() at time zone tz)::date;
  can_cost := has_perm(p_org, 'estoque.custos', 'view');
  return query
  with lv as (
    select a.product_id, sum(a.quantity)::int q, sum(a.reserved)::int r, sum(a.available)::int av, sum(a.min_qty)::int mn
      from v_stock_availability a where a.org_id = p_org and (p_unit is null or a.unit_id = p_unit) group by 1
  ), sv as (
    select si.product_id,
           sum(si.quantity - si.returned_qty) filter (where (sa.sold_at at time zone tz)::date > t - 30)::int s30,
           sum(si.quantity - si.returned_qty) filter (where (sa.sold_at at time zone tz)::date > t - 90)::int s90,
           sum(si.quantity - si.returned_qty)::int s365,
           sum((si.quantity - si.returned_qty) * si.unit_price) filter (where (sa.sold_at at time zone tz)::date > t - 90) r90,
           sum((si.quantity - si.returned_qty) * si.unit_price) r365,
           sum((si.quantity - si.returned_qty) * si.unit_cost) filter (where si.unit_cost is not null) c365,
           sum((si.quantity - si.returned_qty) * si.unit_price) filter (where si.unit_cost is not null) rk365,
           max((sa.sold_at at time zone tz)::date) ls
      from sale_items si join sales sa on sa.id = si.sale_id
     where sa.org_id = p_org and sa.status = 'concluida' and si.product_id is not null and sa.sold_at >= now() - interval '365 days'
       and (p_unit is null or sa.unit_id = p_unit)
     group by 1
  ), lastsale as (
    select si.product_id, max((sa.sold_at at time zone tz)::date) ls from sale_items si join sales sa on sa.id = si.sale_id
     where sa.org_id = p_org and sa.status = 'concluida' and si.product_id is not null and (p_unit is null or sa.unit_id = p_unit) group by 1
  ), inb as (
    select m.product_id, max((m.created_at at time zone tz)::date) d from stock_movements m
     where m.org_id = p_org and m.quantity > 0 and m.reason in ('entrada','recebimento_compra','importacao') and (p_unit is null or m.unit_id = p_unit) group by 1
  ), base as (
    select p.id, p.name, p.sku, p.barcode, p.brand_id, b.name bname, p.supplier_id, p.collection_id, p.category, p.subcategory, p.model_code, p.size, p.color, p.active,
           case when can_cost then p.cost_price end cost, p.sale_price, case when p.promo_until is null or p.promo_until >= t then p.promo_price end promo,
           coalesce(lv.q, 0) q, coalesce(lv.r, 0) r, coalesce(lv.av, 0) av, coalesce(lv.mn, 0) mn,
           coalesce(sv.s30, 0) s30, coalesce(sv.s90, 0) s90, coalesce(sv.s365, 0) s365, coalesce(sv.r90, 0) r90, coalesce(sv.r365, 0) r365,
           case when can_cost then coalesce(sv.c365, 0) end c365, case when can_cost then coalesce(sv.rk365, 0) end rk365,
           ls.ls, coalesce(inb.d, p.first_entry_on, (p.created_at at time zone tz)::date) li
      from products p left join brands b on b.id = p.brand_id left join lv on lv.product_id = p.id left join sv on sv.product_id = p.id
      left join lastsale ls on ls.product_id = p.id left join inb on inb.product_id = p.id
     where p.org_id = p_org and (p.active or coalesce(lv.q, 0) <> 0 or coalesce(sv.s365, 0) <> 0)
  ), ranked as (
    select base.*, sum(r365) over (order by r365 desc, id rows unbounded preceding) cum, sum(r365) over () tot from base
  )
  select r.id, r.name, r.sku, r.barcode, r.brand_id, r.bname, r.supplier_id, r.collection_id, r.category, r.subcategory, r.model_code, r.size, r.color, r.active,
         r.cost, r.sale_price, r.promo, r.q, r.r, r.av, r.mn, r.s30, r.s90, r.s365, round(r.r90, 2), round(r.r365, 2), round(r.c365, 2), round(r.rk365, 2),
         r.ls, r.li, case when r.q > 0 then t - r.li end,
         case when r.s90 > 0 then round(r.q / (r.s90 / 90.0), 0) end,
         case when r.s90 + greatest(r.q, 0) > 0 then round(r.s90::numeric / (r.s90 + greatest(r.q, 0)), 3) end,
         case when r.r365 <= 0 then 'C' when r.cum - r.r365 < r.tot * 0.8 then 'A' when r.cum - r.r365 < r.tot * 0.95 then 'B' else 'C' end
    from ranked r;
end $$;

-- Custos variáveis (% do preço) para análise de desconto: configuração explícita ou DRE dos últimos 90 dias
create or replace function public.stock_variable_cost_pct(p_org uuid)
returns jsonb language plpgsql stable security invoker set search_path = public as $$
declare v numeric; d jsonb; t date;
begin
  select stock_variable_cost_pct into v from organizations where id = p_org;
  if v is not null then return jsonb_build_object('pct', v, 'origem', 'configuracao'); end if;
  if has_perm(p_org, 'financeiro.dre', 'view') then
    t := (now() at time zone 'America/Sao_Paulo')::date;
    d := dre_period(p_org, null, t - 90, t - 1, 'competencia');
    if (d ->> 'receita_bruta')::numeric > 0 then
      return jsonb_build_object('pct', round(100 * ((d ->> 'impostos')::numeric + (d ->> 'despesas_variaveis')::numeric) / (d ->> 'receita_bruta')::numeric, 1), 'origem', 'dre_90d');
    end if;
  end if;
  return jsonb_build_object('pct', null, 'origem', 'indisponivel');
end $$;

-- ---------------------------------------------------------------------
-- Painel de indicadores
-- ---------------------------------------------------------------------
create or replace function public.get_stock_overview(p_org uuid, p_unit uuid default null)
returns jsonb language plpgsql stable security invoker set search_path = public as $$
declare can_cost boolean := has_perm(p_org, 'estoque.custos', 'view'); o organizations;
begin
  if not has_perm(p_org, 'estoque', 'view') then raise exception 'Sem permissão.' using errcode = '42501'; end if;
  select * into o from organizations where id = p_org;
  return (
  with m as (select * from stock_product_metrics(p_org, p_unit)),
       pos as (select * from m where qty > 0)
  select jsonb_build_object(
    'produtos', (select count(*) from m where active), 'com_estoque', (select count(*) from pos),
    'pecas', coalesce((select sum(qty) from pos), 0), 'reservadas', coalesce((select sum(reserved) from pos), 0),
    'negativos', (select count(*) from m where qty < 0),
    'sem_custo', (select count(*) from pos where cost is null), 'sem_preco', (select count(*) from pos where price is null),
    'custo_total', case when can_cost then round(coalesce((select sum(qty * cost) from pos), 0), 2) end,
    'cobertura_custo_pct', case when can_cost then (select round(100.0 * sum(qty) filter (where cost is not null) / nullif(sum(qty), 0), 1) from pos) end,
    'venda_total', round(coalesce((select sum(qty * price) from pos), 0), 2),
    'margem_potencial_pct', case when can_cost then (select round(100 * (1 - sum(qty * cost) / nullif(sum(qty * price), 0)), 1) from pos where cost is not null and price > 0) end,
    'capital_parado_90', case when can_cost then round(coalesce((select sum(qty * cost) from pos where age_days > 90), 0), 2) end,
    'cmv_365', case when can_cost then (select sum(cmv_365) from m) end,
    'cmv_cobertura_pct', case when can_cost then (select round(100 * sum(cost_known_365) / nullif(sum(revenue_365), 0), 1) from m) end,
    'giro_12m', case when can_cost and (select sum(cost_known_365) / nullif(sum(revenue_365), 0) from m) >= 0.8
                    then (select round(sum(cmv_365) / nullif((select sum(qty * cost) from pos), 0), 2) from m) end,
    'cobertura_dias', (select round(sum(qty) / nullif(sum(sold_90) / 90.0, 0), 0) from pos),
    'sell_through_90', (select round(100.0 * sum(sold_90) / nullif(sum(sold_90) + sum(greatest(qty, 0)), 0), 1) from m),
    'vendidas_90', coalesce((select sum(sold_90) from m), 0),
    'idade', coalesce((select jsonb_agg(jsonb_build_object('faixa', f, 'produtos', n, 'pecas', q, 'custo', c) order by o2) from (
        select case when age_days <= 30 then 'Até 30 dias' when age_days <= 60 then '31 a 60 dias' when age_days <= 90 then '61 a 90 dias'
                    when age_days <= 180 then '91 a 180 dias' else 'Mais de 180 dias' end f,
               case when age_days <= 30 then 1 when age_days <= 60 then 2 when age_days <= 90 then 3 when age_days <= 180 then 4 else 5 end o2,
               count(*) n, sum(qty) q, case when can_cost then round(sum(qty * cost), 2) end c from pos group by 1, 2) x), '[]'::jsonb),
    'abc', coalesce((select jsonb_agg(jsonb_build_object('classe', abc, 'produtos', n, 'receita', rv, 'pecas', q, 'custo', c) order by abc) from (
        select abc, count(*) n, round(sum(revenue_365), 2) rv, sum(greatest(qty, 0)) q, case when can_cost then round(sum(greatest(qty, 0) * cost), 2) end c from m group by 1) x), '[]'::jsonb),
    'mais_vendidos', coalesce((select jsonb_agg(x) from (select product_id, name, sku, brand, size, sold_90, revenue_90, qty, coverage_days from m where sold_90 > 0 order by sold_90 desc, revenue_90 desc limit 10) x), '[]'::jsonb),
    'menos_vendidos', coalesce((select jsonb_agg(x) from (select product_id, name, sku, brand, size, sold_90, qty, age_days, last_sale from pos where age_days > 30 order by sold_90 asc, age_days desc limit 10) x), '[]'::jsonb),
    'insuficientes', coalesce((select jsonb_agg(x) from (select product_id, name, sku, brand, size, qty, available, min_qty, coverage_days, sold_90, abc from m
        where active and ((min_qty > 0 and available <= min_qty) or (sold_90 > 0 and coalesce(coverage_days, 0) < o.stock_lead_time_days))
        order by abc, coverage_days nulls first limit 50) x), '[]'::jsonb),
    'grades_incompletas', coalesce((select jsonb_agg(x) from (
        select model_code, min(name) nome, min(brand) marca,
               array_agg(size order by stock_size_rank(size) nulls last) filter (where qty > 0) com_estoque,
               array_agg(size order by stock_size_rank(size) nulls last) filter (where qty <= 0) faltando,
               sum(sold_90) vendidas_90
          from m where model_code is not null and active and size is not null group by model_code
        having count(*) filter (where qty > 0) > 0 and count(*) filter (where qty <= 0) > 0
        order by sum(sold_90) desc limit 50) x), '[]'::jsonb),
    'unidades', coalesce((select jsonb_agg(jsonb_build_object('unit_id', u.id, 'nome', u.name, 'pecas', coalesce(s.q, 0), 'reservadas', coalesce(s.r, 0),
                   'custo', case when can_cost then s.c end) order by u.name) from units u
        left join (select a.unit_id, sum(a.quantity) q, sum(a.reserved) r, round(sum(a.quantity * p.cost_price) filter (where a.quantity > 0), 2) c
                     from v_stock_availability a join products p on p.id = a.product_id where a.org_id = p_org group by 1) s on s.unit_id = u.id
       where u.org_id = p_org and u.active and can_access_unit(p_org, u.id)), '[]'::jsonb)
  ));
end $$;

-- ---------------------------------------------------------------------
-- Análise por marca
-- ---------------------------------------------------------------------
create or replace function public.get_stock_brands(p_org uuid, p_unit uuid default null)
returns jsonb language plpgsql stable security invoker set search_path = public as $$
declare o organizations; can_cost boolean := has_perm(p_org, 'estoque.custos', 'view'); can_buy boolean := has_perm(p_org, 'compras', 'view'); can_crm boolean := has_perm(p_org, 'crm', 'view');
begin
  if not has_perm(p_org, 'estoque', 'view') then raise exception 'Sem permissão.' using errcode = '42501'; end if;
  select * into o from organizations where id = p_org;
  return coalesce((
  with m as (select * from stock_product_metrics(p_org, p_unit)),
  agg as (
    select b.id, b.name,
           coalesce(sum(greatest(m.qty, 0)), 0)::int pecas,
           round(sum(greatest(m.qty, 0) * m.cost), 2) estoque_custo,
           round(sum(greatest(m.qty, 0) * m.price), 2) estoque_venda,
           round(coalesce(sum(m.revenue_365), 0), 2) faturamento_12m,
           round(coalesce(sum(m.revenue_90), 0), 2) faturamento_90d,
           round(sum(m.cmv_365), 2) cmv_12m, sum(m.cost_known_365) rk, sum(m.revenue_365) rv,
           coalesce(sum(m.sold_90), 0)::int vendidas_90, coalesce(sum(m.sold_365), 0)::int vendidas_12m,
           round(sum(greatest(m.qty, 0) * m.cost) filter (where m.qty > 0 and (m.age_days > o.stale_stock_days and m.sold_90 = 0)), 2) parado_custo,
           coalesce(sum(m.qty) filter (where m.qty > 0 and m.age_days > o.stale_stock_days and m.sold_90 = 0), 0)::int parado_pecas,
           coalesce(sum(greatest(0, ceil(m.sold_90 / 90.0 * o.stock_target_coverage_days) - greatest(m.available, 0))) filter (where m.sold_90 > 0 and m.active), 0)::int repor_pecas,
           round(sum(greatest(0, ceil(m.sold_90 / 90.0 * o.stock_target_coverage_days) - greatest(m.available, 0)) * m.cost) filter (where m.sold_90 > 0 and m.active), 2) repor_custo,
           count(*) filter (where m.qty > 0) produtos_estoque
      from brands b left join m on m.brand_id = b.id
     where b.org_id = p_org and (b.active or m.qty > 0)
     group by b.id, b.name
  )
  select jsonb_agg(jsonb_build_object(
    'brand_id', a.id, 'marca', a.name, 'pecas', a.pecas, 'produtos_estoque', a.produtos_estoque,
    'estoque_custo', case when can_cost then a.estoque_custo end, 'estoque_venda', a.estoque_venda,
    'compras_12m', case when can_buy then (select round(sum(poi.received_qty * poi.net_unit_cost), 2) from purchase_order_items poi join purchase_orders po on po.id = poi.po_id
                                             where po.org_id = p_org and poi.brand_id = a.id and po.order_date >= current_date - 365 and po.status <> 'cancelado') end,
    'faturamento_12m', a.faturamento_12m, 'faturamento_90d', a.faturamento_90d,
    'lucro_bruto_12m', case when can_cost and a.rk >= a.rv * 0.8 and a.rv > 0 then round(a.rv - a.cmv_12m * a.rv / nullif(a.rk, 0), 2) end,
    'margem_pct', case when can_cost and a.rk > 0 and a.rk >= a.rv * 0.8 then round(100 * (1 - a.cmv_12m / a.rk), 1) end,
    'giro_12m', case when can_cost and a.estoque_custo > 0 and a.rk >= a.rv * 0.8 and a.rv > 0 then round(a.cmv_12m * a.rv / a.rk / a.estoque_custo, 2) end,
    'gmroi', case when can_cost and a.estoque_custo > 0 and a.rk >= a.rv * 0.8 and a.rv > 0 then round((a.rv - a.cmv_12m * a.rv / a.rk) / a.estoque_custo, 2) end,
    'sell_through_90', case when a.vendidas_90 + a.pecas > 0 then round(100.0 * a.vendidas_90 / (a.vendidas_90 + a.pecas), 1) end,
    'demanda_dia', round(a.vendidas_90 / 90.0, 2), 'vendidas_90', a.vendidas_90, 'vendidas_12m', a.vendidas_12m,
    'cobertura_dias', case when a.vendidas_90 > 0 then round(a.pecas / (a.vendidas_90 / 90.0)) end,
    'parado_custo', case when can_cost then coalesce(a.parado_custo, 0) end, 'parado_pecas', a.parado_pecas,
    'parado_pct', case when a.pecas > 0 then round(100.0 * a.parado_pecas / a.pecas, 1) end,
    'repor_pecas', a.repor_pecas, 'repor_custo', case when can_cost then a.repor_custo end,
    'clientes_interessados', case when can_crm then (select count(*) from customers c where c.org_id = p_org and c.anonymized_at is null and a.id = any(c.preferred_brand_ids)) end
  ) order by a.faturamento_12m desc, a.estoque_venda desc nulls last, a.name) from agg a), '[]'::jsonb);
end $$;

-- ---------------------------------------------------------------------
-- Inteligência: sugestões cruzadas com financeiro, CRM, comercial e marketing
-- Desconto máximo que preserva a margem de contribuição mínima:
--   d_max = 1 − custo ÷ (preço × (1 − custos_variáveis% − margem_mínima%))
-- ---------------------------------------------------------------------
create or replace function public.get_stock_intelligence(p_org uuid, p_unit uuid default null)
returns jsonb language plpgsql stable security invoker set search_path = public as $$
declare
  o organizations; t date; v jsonb; vp numeric; mm numeric; can_cost boolean := has_perm(p_org, 'estoque.custos', 'view');
  can_fin boolean := has_perm(p_org, 'financeiro', 'view'); can_crm boolean := has_perm(p_org, 'crm', 'view'); can_buy boolean := has_perm(p_org, 'compras', 'view');
  v_cash numeric; brands jsonb;
begin
  if not has_perm(p_org, 'estoque', 'view') then raise exception 'Sem permissão.' using errcode = '42501'; end if;
  select * into o from organizations where id = p_org;
  t := (now() at time zone o.timezone)::date;
  v := stock_variable_cost_pct(p_org); vp := (v ->> 'pct')::numeric / 100; mm := o.marketing_min_margin_pct / 100;
  if can_fin then select sum(saldo) into v_cash from account_balances(p_org) where active; end if;
  brands := get_stock_brands(p_org, p_unit);
  return (
  with m as (select * from stock_product_metrics(p_org, p_unit)),
  pending as (
    select poi.product_id, sum(poi.quantity - poi.received_qty)::int q from purchase_order_items poi join purchase_orders po on po.id = poi.po_id
     where po.org_id = p_org and po.status in ('aprovado','parcialmente_recebido') and poi.product_id is not null and can_buy group by 1
  ),
  in_campaign as (
    select distinct cp.product_id from campaign_products cp join campaigns c on c.id = cp.campaign_id
     where c.org_id = p_org and c.stage in ('agendada','em_andamento','aprovacao','producao') and (c.ends_on is null or c.ends_on >= t)
  ),
  interest as (
    select m.product_id, count(distinct c.id)::int n from m join customers c on c.org_id = p_org and c.anonymized_at is null and c.marketing_consent
       and (m.brand_id = any(c.preferred_brand_ids)) and (m.size is null or cardinality(c.usual_sizes) = 0 or m.size = any(c.usual_sizes))
     where can_crm and m.qty > 0 group by 1
  ),
  repo as (
    select m.*, coalesce(pd.q, 0) pedido, greatest(0, ceil(m.sold_90 / 90.0 * (o.stock_target_coverage_days + o.stock_lead_time_days)) - greatest(m.available, 0) - coalesce(pd.q, 0))::int sugerido
      from m left join pending pd on pd.product_id = m.product_id
     where m.active and m.sold_90 >= 2 and (coalesce(m.coverage_days, 0) < o.stock_lead_time_days + 15 or (m.min_qty > 0 and m.available <= m.min_qty))
  ),
  liq as (
    select m.*, case when m.cost is not null and m.price > 0 and vp is not null then round(100 * (1 - m.cost / (m.price * (1 - vp - mm))), 1) end dmax,
           case when m.price > 0 and m.cost is not null and vp is not null then round(100 * (m.price * (1 - vp) - m.cost) / m.price, 1) end mc_cheia
      from m where m.qty > 0 and m.active and (m.age_days > 90 or (m.age_days > o.stale_stock_days and m.sold_90 = 0))
  ),
  pairs as (
    select a.product_id pa, b.product_id pb, count(distinct a.sale_id)::int n
      from sale_items a join sale_items b on b.sale_id = a.sale_id and b.product_id <> a.product_id and b.product_id is not null
      join sales s on s.id = a.sale_id
     where s.org_id = p_org and s.status = 'concluida' and s.sold_at >= now() - interval '365 days' and a.product_id is not null and (p_unit is null or s.unit_id = p_unit)
     group by 1, 2 having count(distinct a.sale_id) >= 2
  )
  select jsonb_build_object(
    'hoje', t,
    'parametros', jsonb_build_object('cobertura_alvo', o.stock_target_coverage_days, 'prazo_reposicao', o.stock_lead_time_days, 'margem_minima', o.marketing_min_margin_pct,
                                     'custos_variaveis', v, 'dias_parado', o.stale_stock_days),
    'caixa', case when can_fin then round(v_cash, 2) end,
    'reposicao_custo_total', case when can_cost then (select round(sum(sugerido * cost), 2) from repo where sugerido > 0) end,
    'reposicao', coalesce((select jsonb_agg(x) from (
        select product_id, name, sku, brand, size, color, abc, qty, available, min_qty, sold_90, coverage_days, pedido, sugerido,
               case when can_cost then round(sugerido * cost, 2) end custo_estimado
          from repo where sugerido > 0 order by abc, coverage_days nulls first, sold_90 desc limit 60) x), '[]'::jsonb),
    'campanhas', coalesce((select jsonb_agg(x) from (
        select m.product_id, m.name, m.sku, m.brand, m.size, m.qty, m.age_days, m.coverage_days, m.sold_90, m.price,
               case when m.cost is not null and m.price > 0 and vp is not null then round(100 * (m.price * (1 - vp) - m.cost) / m.price, 1) end mc_pct,
               coalesce(it.n, 0) clientes_interessados
          from m left join interest it on it.product_id = m.product_id
         where m.active and m.qty >= 3 and m.product_id not in (select product_id from in_campaign)
           and m.age_days between 31 and 120 and (m.coverage_days is null or m.coverage_days > o.stock_target_coverage_days)
           and (m.cost is null or vp is null or (m.price * (1 - vp) - m.cost) / nullif(m.price, 0) >= mm)
         order by coalesce(it.n, 0) desc, m.qty desc limit 40) x), '[]'::jsonb),
    'liquidacao', coalesce((select jsonb_agg(x) from (
        select product_id, name, sku, brand, size, qty, age_days, sold_90, last_sale, price, mc_cheia, dmax as desconto_maximo_pct,
               case when dmax is null then null when dmax <= 0 then 0 else least(dmax, case when age_days > 180 then 40 else 25 end) end desconto_sugerido_pct,
               case when cost is null then 'Sem custo cadastrado: não é possível calcular desconto seguro.'
                    when vp is null then 'Custos variáveis desconhecidos: informe em Regras ou registre o DRE.'
                    when dmax <= 0 then 'A margem não comporta desconto: avaliar troca/devolução com fornecedor, kit ou brinde.'
                    else null end alerta,
               case when can_cost then round(qty * cost, 2) end capital
          from liq order by age_days desc, qty * coalesce(cost, 0) desc limit 60) x), '[]'::jsonb),
    'complementar', coalesce((select jsonb_agg(x) from (
        select pa.product_id a_id, pa.name a_nome, pb.product_id b_id, pb.name b_nome, pb.size b_tamanho, pb.qty b_estoque, pr.n vezes
          from pairs pr join m pa on pa.product_id = pr.pa join m pb on pb.product_id = pr.pb
         where pb.qty > 0
         order by pr.n desc limit 30) x), '[]'::jsonb),
    'marcas_investir', coalesce((select jsonb_agg(b) from jsonb_array_elements(brands) b
        where (b ->> 'faturamento_90d')::numeric > 0 and coalesce((b ->> 'sell_through_90')::numeric, 0) >= 35 and coalesce((b ->> 'parado_pct')::numeric, 0) < 20
          and (b ->> 'margem_pct' is null or (b ->> 'margem_pct')::numeric >= o.marketing_min_margin_pct)), '[]'::jsonb),
    'marcas_revisar', coalesce((select jsonb_agg(b || jsonb_build_object('motivos', to_jsonb(array_remove(array[
          case when coalesce((b ->> 'parado_pct')::numeric, 0) >= 35 then 'Mais de 35% das peças paradas' end,
          case when (b ->> 'margem_pct') is not null and (b ->> 'margem_pct')::numeric < o.marketing_min_margin_pct then 'Margem abaixo do mínimo' end,
          case when (b ->> 'giro_12m') is not null and (b ->> 'giro_12m')::numeric < 1.5 then 'Giro abaixo de 1,5 ao ano' end,
          case when (b ->> 'pecas')::int > 0 and (b ->> 'vendidas_90')::int = 0 then 'Sem vendas em 90 dias com estoque' end], null))))
        from jsonb_array_elements(brands) b
        where coalesce((b ->> 'parado_pct')::numeric, 0) >= 35 or ((b ->> 'margem_pct') is not null and (b ->> 'margem_pct')::numeric < o.marketing_min_margin_pct)
           or ((b ->> 'giro_12m') is not null and (b ->> 'giro_12m')::numeric < 1.5) or ((b ->> 'pecas')::int > 0 and (b ->> 'vendidas_90')::int = 0)), '[]'::jsonb)
  ));
end $$;

-- ---------------------------------------------------------------------
-- Importação de produtos e saldos (planilha, ERP, e-commerce) sem duplicidade
-- Ordem de identificação: id externo da origem → código de barras → SKU.
-- p_stock_mode: 'definir' (saldo = planilha, ajuste rastreado) | 'somar' (entrada com custo) | 'ignorar'
-- ---------------------------------------------------------------------
create or replace function public.import_products(p_org uuid, p_unit uuid, p_rows jsonb, p_mode text default 'criar_atualizar', p_stock_mode text default 'definir',
                                                  p_source text default 'planilha', p_file text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_batch uuid; x jsonb; i int := 0; v_id uuid; v_new boolean; v_brand uuid; v_sup uuid; v_col uuid; v_cur int; v_q int; v_cost numeric;
  v_created int := 0; v_updated int := 0; v_skipped int := 0; v_moved int := 0; v_errors jsonb := '[]'::jsonb; v_warn jsonb := '[]'::jsonb; v_sku text; v_bar text; v_ext text;
begin
  if not has_perm(p_org, 'estoque.importacao', 'create') or not can_access_unit(p_org, p_unit) then raise exception 'Sem permissão para importar produtos.' using errcode = '42501'; end if;
  if p_mode not in ('criar_atualizar','so_criar','so_atualizar') or p_stock_mode not in ('definir','somar','ignorar') then raise exception 'Modo inválido.' using errcode = '22023'; end if;
  if p_source not in ('erp','ecommerce','tray','planilha','outro') then raise exception 'Origem inválida.' using errcode = '22023'; end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 10000 then raise exception 'Envie até 10.000 linhas.' using errcode = '22023'; end if;
  insert into import_batches (org_id, module, source, provider, file_name, total_rows, options)
  values (p_org, 'estoque', case when p_source = 'planilha' then 'planilha' else 'api' end, p_source, coalesce(p_file, 'produtos'), jsonb_array_length(p_rows),
          jsonb_build_object('modo', p_mode, 'saldo', p_stock_mode, 'unidade', p_unit)) returning id into v_batch;

  for x in select * from jsonb_array_elements(p_rows) loop
    i := i + 1;
    begin
      v_sku := nullif(trim(x ->> 'sku'), ''); v_bar := nullif(regexp_replace(coalesce(x ->> 'barcode', ''), '\s', '', 'g'), ''); v_ext := nullif(trim(x ->> 'external_id'), '');
      if v_sku is null and v_bar is null and v_ext is null then raise exception 'Informe SKU, código de barras ou id externo.'; end if;
      v_id := null;
      if v_ext is not null then select product_id into v_id from product_external_refs where org_id = p_org and source = p_source and external_id = v_ext; end if;
      if v_id is null and v_bar is not null then select id into v_id from products where org_id = p_org and barcode = v_bar; end if;
      if v_id is null and v_sku is not null then select id into v_id from products where org_id = p_org and lower(sku) = lower(v_sku); end if;
      v_new := v_id is null;
      if v_new and p_mode = 'so_atualizar' then v_skipped := v_skipped + 1; continue; end if;
      if not v_new and p_mode = 'so_criar' then v_skipped := v_skipped + 1; continue; end if;
      if v_new and coalesce(trim(x ->> 'name'), '') = '' then raise exception 'Nome ausente para produto novo.'; end if;

      v_brand := null;
      if nullif(trim(x ->> 'brand'), '') is not null then
        select id into v_brand from brands where org_id = p_org and lower(name) = lower(trim(x ->> 'brand'));
        if v_brand is null then
          insert into brands (org_id, name) values (p_org, trim(x ->> 'brand')) returning id into v_brand;
          v_warn := v_warn || jsonb_build_array(jsonb_build_object('linha', i, 'aviso', 'Marca criada: ' || trim(x ->> 'brand')));
        end if;
      end if;
      v_sup := null;
      if nullif(trim(x ->> 'supplier'), '') is not null then
        select id into v_sup from suppliers where org_id = p_org and (lower(name) = lower(trim(x ->> 'supplier')) or lower(coalesce(legal_name, '')) = lower(trim(x ->> 'supplier'))) limit 1;
        if v_sup is null then v_warn := v_warn || jsonb_build_array(jsonb_build_object('linha', i, 'aviso', 'Fornecedor não cadastrado: ' || trim(x ->> 'supplier'))); end if;
      end if;
      v_col := null;
      if nullif(trim(x ->> 'collection'), '') is not null then select id into v_col from collections where org_id = p_org and lower(name) = lower(trim(x ->> 'collection')) limit 1; end if;
      v_cost := nullif(x ->> 'cost', '')::numeric;

      if v_new then
        insert into products (org_id, sku, barcode, name, brand_id, supplier_id, collection_id, category, subcategory, model_code, size, color,
                              cost_price, sale_price, promo_price, description, first_entry_on, import_batch_id)
        values (p_org, v_sku, v_bar, trim(x ->> 'name'), v_brand, v_sup, v_col, nullif(trim(x ->> 'category'), ''), nullif(trim(x ->> 'subcategory'), ''),
                nullif(trim(x ->> 'model_code'), ''), nullif(upper(trim(x ->> 'size')), ''), nullif(trim(x ->> 'color'), ''),
                case when p_stock_mode = 'somar' then null else v_cost end, nullif(x ->> 'price', '')::numeric, nullif(x ->> 'promo_price', '')::numeric,
                nullif(trim(x ->> 'description'), ''), nullif(x ->> 'entry_date', '')::date, v_batch)
        returning id into v_id;
        v_created := v_created + 1;
      else
        update products set
          sku = coalesce(sku, v_sku), barcode = coalesce(barcode, v_bar), name = coalesce(nullif(trim(x ->> 'name'), ''), name),
          brand_id = coalesce(v_brand, brand_id), supplier_id = coalesce(v_sup, supplier_id), collection_id = coalesce(v_col, collection_id),
          category = coalesce(nullif(trim(x ->> 'category'), ''), category), subcategory = coalesce(nullif(trim(x ->> 'subcategory'), ''), subcategory),
          model_code = coalesce(nullif(trim(x ->> 'model_code'), ''), model_code), size = coalesce(nullif(upper(trim(x ->> 'size')), ''), size),
          color = coalesce(nullif(trim(x ->> 'color'), ''), color),
          cost_price = case when p_stock_mode = 'somar' then cost_price else coalesce(v_cost, cost_price) end,
          sale_price = coalesce(nullif(x ->> 'price', '')::numeric, sale_price), promo_price = coalesce(nullif(x ->> 'promo_price', '')::numeric, promo_price),
          description = coalesce(nullif(trim(x ->> 'description'), ''), description), active = true
         where id = v_id;
        v_updated := v_updated + 1;
      end if;
      if v_ext is not null then
        insert into product_external_refs (org_id, product_id, source, external_id) values (p_org, v_id, p_source, v_ext) on conflict (org_id, source, external_id) do nothing;
      end if;
      if nullif(trim(x ->> 'location'), '') is not null or nullif(x ->> 'min_qty', '') is not null then
        perform set_config('app.stock_ledger', 'on', true);
        insert into stock_levels (product_id, unit_id, org_id, quantity, location, min_qty)
        values (v_id, p_unit, p_org, 0, nullif(trim(x ->> 'location'), ''), coalesce(nullif(x ->> 'min_qty', '')::int, 0))
        on conflict (product_id, unit_id) do update set location = coalesce(excluded.location, stock_levels.location),
               min_qty = case when nullif(x ->> 'min_qty', '') is null then stock_levels.min_qty else excluded.min_qty end;
        perform set_config('app.stock_ledger', 'off', true);
      end if;
      if p_stock_mode <> 'ignorar' and nullif(x ->> 'quantity', '') is not null then
        v_q := (x ->> 'quantity')::int;
        if p_stock_mode = 'definir' then
          if v_q < 0 then raise exception 'Quantidade negativa.'; end if;
          select coalesce(quantity, 0) into v_cur from stock_levels where product_id = v_id and unit_id = p_unit;
          if v_q - coalesce(v_cur, 0) <> 0 then
            perform apply_stock(p_org, p_unit, v_id, v_q - coalesce(v_cur, 0), 'importacao', 'import_batch', v_batch, case when v_new then v_cost end, 'Saldo definido pela importação');
            v_moved := v_moved + 1;
          end if;
        elsif v_q > 0 then
          perform apply_stock(p_org, p_unit, v_id, v_q, 'importacao', 'import_batch', v_batch, v_cost, 'Entrada pela importação');
          v_moved := v_moved + 1;
        end if;
      end if;
    exception when others then
      v_errors := v_errors || jsonb_build_array(jsonb_build_object('linha', i, 'erro', sqlerrm));
    end;
  end loop;
  update import_batches set created_count = v_created, skipped_count = v_skipped + v_updated, error_count = jsonb_array_length(v_errors), errors = v_errors where id = v_batch;
  return jsonb_build_object('criados', v_created, 'atualizados', v_updated, 'ignorados', v_skipped, 'movimentados', v_moved, 'erros', v_errors, 'avisos', v_warn, 'lote', v_batch);
end $$;

alter table public.import_batches drop constraint import_batches_module_check;
alter table public.import_batches add constraint import_batches_module_check check (module in ('comercial','financeiro','compras','crm','estoque'));

revoke execute on function public.seed_stock_permissions(uuid) from public;
revoke execute on function public.apply_stock(uuid, uuid, uuid, integer, text, text, uuid, numeric, text) from public;
do $$ begin if exists (select 1 from pg_roles where rolname = 'anon') then
  execute 'revoke execute on function public.seed_stock_permissions(uuid), public.apply_stock(uuid, uuid, uuid, integer, text, text, uuid, numeric, text) from anon, authenticated';
  execute 'revoke execute on function public.register_stock_operation(jsonb), public.open_stock_count(uuid, uuid, text, uuid, text, boolean), public.count_stock_item(uuid, uuid, int, boolean), public.close_stock_count(uuid), public.stock_product_metrics(uuid, uuid), public.get_stock_overview(uuid, uuid), public.get_stock_brands(uuid, uuid), public.get_stock_intelligence(uuid, uuid), public.import_products(uuid, uuid, jsonb, text, text, text, text), public.stock_variable_cost_pct(uuid) from anon';
end if; end $$;
