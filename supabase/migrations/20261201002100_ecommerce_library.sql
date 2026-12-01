-- =====================================================================
-- Bambolê - Gestão 360° — 0021: E-commerce (Tray) e Biblioteca Bambolê
-- =====================================================================
-- E-COMMERCE: conexão com a Tray (tokens só no servidor), conteúdo dos
-- anúncios (títulos, descrições, SEO, características), fotos no padrão
-- 1000x1000, categorias, pedidos, pagamentos, envios, cupons, carrinhos,
-- tráfego para conversão, sincronização de estoque e pedidos, indicadores.
-- BIBLIOTECA: pastas com permissão herdada, arquivos com metadados,
-- versões, histórico de alterações, busca e armazenamento privado com
-- política de leitura aplicada arquivo a arquivo.
-- =====================================================================

insert into public.permission_catalog (key, module, label, description, sort_order) values
  ('ecommerce.integracoes', 'ecommerce',  'Integração com a loja virtual', 'Conectar a Tray, sincronizar pedidos, catálogo e enviar estoque', 91),
  ('biblioteca.gestao',     'biblioteca', 'Gestão da Biblioteca',          'Ver todas as pastas, criar pastas restritas e definir permissões', 121)
on conflict (key) do nothing;

create or replace function public.seed_ecom_library_permissions(p_org uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  insert into role_permissions (org_id, role, permission_key, can_view, can_create, can_edit, can_delete, can_export) values
    (p_org, 'administrador', 'ecommerce.integracoes', true, true, true, true, true),
    (p_org, 'administrador', 'biblioteca.gestao',     true, true, true, true, true)
  on conflict (org_id, role, permission_key) do nothing;
end $$;
do $$ declare o uuid; begin for o in select id from public.organizations loop perform public.seed_ecom_library_permissions(o); end loop; end $$;
create or replace function public.tg_org_ecom_library_seed() returns trigger language plpgsql security definer set search_path = public as $$
begin perform seed_ecom_library_permissions(new.id); return new; end $$;
create trigger organizations_ecom_library_seed after insert on public.organizations for each row execute function public.tg_org_ecom_library_seed();

-- =====================================================================
-- E-COMMERCE
-- =====================================================================
create table public.ecommerce_settings (
  org_id             uuid primary key references public.organizations(id) on delete cascade,
  platform           text not null default 'tray' check (platform in ('tray')),
  store_url          text check (store_url is null or store_url ~ '^https://'),
  stock_unit_id      uuid references public.units(id) on delete set null,
  stock_reserve      integer not null default 0 check (stock_reserve between 0 and 100),
  paid_statuses      text[] not null default '{A ENVIAR,ENVIADO,FINALIZADO,ENTREGUE,PEDIDO PAGO}',
  shipped_statuses   text[] not null default '{ENVIADO,FINALIZADO,ENTREGUE}',
  canceled_statuses  text[] not null default '{CANCELADO,PEDIDO CANCELADO}',
  payment_fees       jsonb not null default '{}'::jsonb,
  cart_abandon_hours integer not null default 24 check (cart_abandon_hours between 1 and 168),
  auto_stock_push    boolean not null default false,
  updated_at         timestamptz not null default now(),
  check (jsonb_typeof(payment_fees) = 'object')
);

-- Estado da conexão (visível a quem tem e-commerce). Tokens ficam em ecommerce_credentials.
create table public.ecommerce_connections (
  org_id              uuid primary key references public.organizations(id) on delete cascade,
  platform            text not null default 'tray',
  status              text not null default 'desconectado' check (status in ('desconectado','conectado','erro','expirado')),
  store_id            text,
  store_host          text,
  api_address         text check (api_address is null or api_address ~ '^https://'),
  token_expires_at    timestamptz,
  refresh_expires_at  timestamptz,
  connected_by        uuid references auth.users(id) on delete set null,
  connected_at        timestamptz,
  last_error          text,
  last_order_sync_at  timestamptz,
  last_stock_push_at  timestamptz,
  updated_at          timestamptz not null default now()
);
-- Somente service role (RLS ligado, sem políticas): nunca chega ao navegador.
create table public.ecommerce_credentials (
  org_id         uuid primary key references public.organizations(id) on delete cascade,
  access_token   text not null,
  refresh_token  text,
  updated_at     timestamptz not null default now()
);
create table public.ecommerce_oauth_states (
  state_hash  text primary key,
  org_id      uuid not null references public.organizations(id) on delete cascade,
  user_id     uuid not null references auth.users(id) on delete cascade,
  expires_at  timestamptz not null default now() + interval '15 minutes'
);

create table public.ecommerce_categories (
  id                uuid primary key default gen_random_uuid(),
  org_id            uuid not null references public.organizations(id) on delete cascade,
  parent_id         uuid references public.ecommerce_categories(id) on delete set null,
  name              text not null check (char_length(name) between 2 and 80),
  slug              text not null check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  description       text,
  seo_title         text check (seo_title is null or char_length(seo_title) <= 70),
  meta_description  text check (meta_description is null or char_length(meta_description) <= 160),
  position          integer not null default 0,
  tray_category_id  text,
  active            boolean not null default true,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  unique (org_id, slug),
  check (parent_id is null or parent_id <> id)
);
create unique index ecommerce_categories_tray on public.ecommerce_categories(org_id, tray_category_id) where tray_category_id is not null;

create table public.ecommerce_products (
  id                 uuid primary key default gen_random_uuid(),
  org_id             uuid not null references public.organizations(id) on delete cascade,
  group_key          text not null,
  title              text not null check (char_length(title) between 3 and 150),
  slug               text check (slug is null or slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  short_description  text check (short_description is null or char_length(short_description) <= 300),
  description        text check (description is null or char_length(description) <= 8000),
  features           jsonb not null default '[]'::jsonb,
  seo_title          text check (seo_title is null or char_length(seo_title) <= 70),
  meta_description   text check (meta_description is null or char_length(meta_description) <= 160),
  keywords           text[] not null default '{}',
  category_id        uuid references public.ecommerce_categories(id) on delete set null,
  related_ids        uuid[] not null default '{}',
  status             text not null default 'rascunho' check (status in ('rascunho','revisao','pronto','publicado','pausado')),
  tray_product_id    text,
  last_published_at  timestamptz,
  created_by         uuid default auth.uid() references auth.users(id) on delete set null,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  unique (org_id, group_key),
  check (jsonb_typeof(features) = 'array')
);
create unique index ecommerce_products_tray on public.ecommerce_products(org_id, tray_product_id) where tray_product_id is not null;

create table public.ecommerce_product_variants (
  product_id            uuid primary key references public.products(id) on delete cascade,
  ecommerce_product_id  uuid not null references public.ecommerce_products(id) on delete cascade,
  org_id                uuid not null references public.organizations(id) on delete cascade,
  tray_variant_id       text,
  last_pushed_stock     integer,
  last_pushed_at        timestamptz
);
create unique index ecommerce_variants_tray on public.ecommerce_product_variants(org_id, tray_variant_id) where tray_variant_id is not null;

create table public.ecommerce_photos (
  id                    uuid primary key default gen_random_uuid(),
  org_id                uuid not null references public.organizations(id) on delete cascade,
  ecommerce_product_id  uuid not null references public.ecommerce_products(id) on delete cascade,
  storage_path          text not null unique,
  file_name             text not null,
  width                 integer not null,
  height                integer not null,
  size_bytes            integer,
  position              integer not null default 0,
  alt_text              text check (alt_text is null or char_length(alt_text) <= 160),
  is_cover              boolean not null default false,
  standard_ok           boolean generated always as (width = 1000 and height = 1000) stored,
  created_by            uuid default auth.uid() references auth.users(id) on delete set null,
  created_at            timestamptz not null default now()
);
create unique index ecommerce_photos_cover on public.ecommerce_photos(ecommerce_product_id) where is_cover;

create table public.ecommerce_ai_suggestions (
  id                    uuid primary key default gen_random_uuid(),
  org_id                uuid not null references public.organizations(id) on delete cascade,
  ecommerce_product_id  uuid not null references public.ecommerce_products(id) on delete cascade,
  content               jsonb not null,
  facts                 jsonb not null,
  warnings              text[] not null default '{}',
  source                text not null check (source in ('ia','regras')),
  status                text not null default 'pendente' check (status in ('pendente','aplicada','descartada')),
  created_by            uuid default auth.uid() references auth.users(id) on delete set null,
  created_at            timestamptz not null default now()
);

create table public.ecommerce_orders (
  id                uuid primary key default gen_random_uuid(),
  org_id            uuid not null references public.organizations(id) on delete cascade,
  platform          text not null default 'tray',
  external_id       text not null,
  session_id        text,
  status            text not null,
  status_group      text not null default 'outro' check (status_group in ('aguardando','pago','enviado','cancelado','outro')),
  ordered_at        timestamptz not null,
  customer_name     text,
  customer_email    text,
  customer_city     text,
  customer_state    text check (customer_state is null or customer_state ~ '^[A-Z]{2}$'),
  subtotal          numeric(12,2) not null default 0,
  discount          numeric(12,2) not null default 0,
  shipping_charged  numeric(12,2) not null default 0,
  total             numeric(12,2) not null default 0,
  payment_method    text,
  installments      smallint,
  coupon_code       text,
  shipment_method   text,
  tracking_code     text,
  tracking_url      text check (tracking_url is null or tracking_url ~ '^https?://'),
  shipped_at        date,
  shipping_cost     numeric(12,2) check (shipping_cost is null or shipping_cost >= 0),
  payment_fee       numeric(12,2),
  tracking_pushed_at timestamptz,
  stock_applied     boolean not null default false,
  stock_applied_at  timestamptz,
  synced_at         timestamptz not null default now(),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  unique (org_id, platform, external_id)
);
create index ecommerce_orders_date on public.ecommerce_orders(org_id, ordered_at);

create table public.ecommerce_order_items (
  id                   uuid primary key default gen_random_uuid(),
  org_id               uuid not null references public.organizations(id) on delete cascade,
  order_id             uuid not null references public.ecommerce_orders(id) on delete cascade,
  external_product_id  text,
  external_variant_id  text,
  product_id           uuid references public.products(id) on delete set null,
  name                 text not null,
  sku                  text,
  quantity             integer not null check (quantity > 0),
  price                numeric(12,2) not null default 0,
  cost_price           numeric(12,2)
);
create index ecommerce_order_items_order on public.ecommerce_order_items(order_id);

create table public.ecommerce_carts (
  id                  uuid primary key default gen_random_uuid(),
  org_id              uuid not null references public.organizations(id) on delete cascade,
  session_id          text not null,
  customer_name       text,
  customer_email      text,
  items_count         integer,
  value               numeric(12,2),
  first_seen_at       timestamptz not null default now(),
  last_seen_at        timestamptz not null default now(),
  converted_order_id  uuid references public.ecommerce_orders(id) on delete set null,
  contacted_at        timestamptz,
  contacted_by        uuid references auth.users(id) on delete set null,
  unique (org_id, session_id)
);

create table public.ecommerce_coupons (
  id               uuid primary key default gen_random_uuid(),
  org_id           uuid not null references public.organizations(id) on delete cascade,
  code             text not null check (code ~ '^[A-Z0-9_-]{3,30}$'),
  description      text,
  kind             text not null check (kind in ('percentual','valor','frete_gratis')),
  value            numeric(12,2) not null default 0 check (value >= 0),
  min_order_value  numeric(12,2) check (min_order_value is null or min_order_value >= 0),
  starts_on        date,
  ends_on          date,
  usage_limit      integer check (usage_limit is null or usage_limit > 0),
  active           boolean not null default true,
  campaign_id      uuid references public.campaigns(id) on delete set null,
  tray_coupon_id   text,
  created_by       uuid default auth.uid() references auth.users(id) on delete set null,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (org_id, code),
  check (ends_on is null or starts_on is null or ends_on >= starts_on),
  check (kind <> 'percentual' or value <= 100)
);

create table public.ecommerce_traffic (
  org_id    uuid not null references public.organizations(id) on delete cascade,
  day       date not null,
  sessions  integer not null check (sessions >= 0),
  source    text not null default 'manual' check (source in ('manual','google_analytics','tray')),
  primary key (org_id, day)
);

create table public.ecommerce_sync_runs (
  id            uuid primary key default gen_random_uuid(),
  org_id        uuid not null references public.organizations(id) on delete cascade,
  kind          text not null check (kind in ('pedidos','estoque','catalogo','categorias','cupons','carrinhos','webhook','conexao')),
  status        text not null default 'em_andamento' check (status in ('em_andamento','ok','parcial','erro')),
  started_at    timestamptz not null default now(),
  finished_at   timestamptz,
  stats         jsonb not null default '{}'::jsonb,
  error         text,
  triggered_by  uuid references auth.users(id) on delete set null
);
create index ecommerce_sync_runs_org on public.ecommerce_sync_runs(org_id, started_at desc);

create table public.ecommerce_webhook_events (
  id            uuid primary key default gen_random_uuid(),
  org_id        uuid not null references public.organizations(id) on delete cascade,
  scope_name    text not null,
  scope_id      text not null,
  act           text not null,
  received_at   timestamptz not null default now(),
  processed_at  timestamptz,
  error         text
);

-- ------------------------------------------------------------- grupos de status
create or replace function public.ecommerce_status_group(p_org uuid, p_status text)
returns text language sql stable security definer set search_path = public as $$
  select case
    when upper(p_status) = any(coalesce(s.canceled_statuses, '{CANCELADO,PEDIDO CANCELADO}')) then 'cancelado'
    when upper(p_status) = any(coalesce(s.shipped_statuses, '{ENVIADO,FINALIZADO,ENTREGUE}')) then 'enviado'
    when upper(p_status) = any(coalesce(s.paid_statuses, '{A ENVIAR,ENVIADO,FINALIZADO,ENTREGUE,PEDIDO PAGO}')) then 'pago'
    when upper(p_status) like '%AGUARDANDO%' then 'aguardando'
    else 'outro' end
  from (select 1) x left join ecommerce_settings s on s.org_id = p_org;
$$;

create or replace function public.tg_ecommerce_order() returns trigger language plpgsql security definer set search_path = public as $$
declare v_fee numeric;
begin
  new.status_group := ecommerce_status_group(new.org_id, new.status);
  select (payment_fees ->> new.payment_method)::numeric into v_fee from ecommerce_settings where org_id = new.org_id;
  new.payment_fee := case when v_fee is not null then round(new.total * v_fee / 100, 2) end;
  return new;
end $$;
create trigger ecommerce_orders_status before insert or update on public.ecommerce_orders for each row execute function public.tg_ecommerce_order();

-- Baixa/estorno de estoque do pedido online pelo núcleo apply_stock (idempotente).
create or replace function public.ecommerce_reconcile_order_stock(p_order uuid)
returns text language plpgsql security definer set search_path = public as $$
declare o ecommerce_orders; v_unit uuid; i record;
begin
  select * into o from ecommerce_orders where id = p_order for update;
  if not found then raise exception 'Pedido não encontrado.'; end if;
  select stock_unit_id into v_unit from ecommerce_settings where org_id = o.org_id;
  if v_unit is null then return 'sem_unidade'; end if;
  if o.status_group in ('pago','enviado') and not o.stock_applied then
    for i in select product_id, sum(quantity)::int q from ecommerce_order_items where order_id = o.id and product_id is not null group by product_id loop
      perform apply_stock(o.org_id, v_unit, i.product_id, -i.q, 'venda', 'ecommerce_order', o.id, null::numeric, 'Pedido online ' || o.external_id);
    end loop;
    update ecommerce_orders set stock_applied = true, stock_applied_at = now() where id = o.id;
    return 'baixado';
  elsif o.status_group = 'cancelado' and o.stock_applied then
    for i in select product_id, sum(quantity)::int q from ecommerce_order_items where order_id = o.id and product_id is not null group by product_id loop
      perform apply_stock(o.org_id, v_unit, i.product_id, i.q, 'cancelamento_venda', 'ecommerce_order', o.id, null::numeric, 'Cancelamento do pedido online ' || o.external_id);
    end loop;
    update ecommerce_orders set stock_applied = false, stock_applied_at = null where id = o.id;
    return 'estornado';
  end if;
  return 'sem_alteracao';
end $$;

-- Upsert de pedido já normalizado (o servidor converte o JSON da Tray). Só service role.
-- Vincula itens a produtos locais pela variação/produto da Tray ou pelo SKU, marca carrinho convertido e reconcilia o estoque.
create or replace function public.ecommerce_upsert_order(p_org uuid, p_order jsonb, p_items jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_unmapped int := 0; it jsonb; v_prod uuid; v_stock text;
begin
  insert into ecommerce_orders (org_id, external_id, session_id, status, ordered_at, customer_name, customer_email, customer_city, customer_state, subtotal, discount,
                                shipping_charged, total, payment_method, installments, coupon_code, shipment_method, tracking_code, tracking_url, shipped_at, synced_at)
  values (p_org, p_order ->> 'external_id', nullif(p_order ->> 'session_id', ''), coalesce(p_order ->> 'status', 'DESCONHECIDO'), (p_order ->> 'ordered_at')::timestamptz,
          p_order ->> 'customer_name', lower(p_order ->> 'customer_email'), p_order ->> 'customer_city', nullif(upper(p_order ->> 'customer_state'), ''),
          coalesce((p_order ->> 'subtotal')::numeric, 0), coalesce((p_order ->> 'discount')::numeric, 0), coalesce((p_order ->> 'shipping_charged')::numeric, 0),
          coalesce((p_order ->> 'total')::numeric, 0), p_order ->> 'payment_method', (p_order ->> 'installments')::smallint, nullif(upper(p_order ->> 'coupon_code'), ''),
          p_order ->> 'shipment_method', nullif(p_order ->> 'tracking_code', ''), nullif(p_order ->> 'tracking_url', ''), (p_order ->> 'shipped_at')::date, now())
  on conflict (org_id, platform, external_id) do update set
    session_id = excluded.session_id, status = excluded.status, customer_name = excluded.customer_name, customer_email = excluded.customer_email,
    customer_city = excluded.customer_city, customer_state = excluded.customer_state, subtotal = excluded.subtotal, discount = excluded.discount,
    shipping_charged = excluded.shipping_charged, total = excluded.total, payment_method = excluded.payment_method, installments = excluded.installments,
    coupon_code = excluded.coupon_code, shipment_method = excluded.shipment_method,
    tracking_code = coalesce(excluded.tracking_code, ecommerce_orders.tracking_code), tracking_url = coalesce(excluded.tracking_url, ecommerce_orders.tracking_url),
    shipped_at = coalesce(excluded.shipped_at, ecommerce_orders.shipped_at), synced_at = now(), updated_at = now()
  returning id into v_id;
  -- Itens: só substitui enquanto o estoque não foi baixado (depois disso, a baixa já registrada é a referência)
  if not (select stock_applied from ecommerce_orders where id = v_id) then
    delete from ecommerce_order_items where order_id = v_id;
    for it in select * from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) loop
      v_prod := null;
      select product_id into v_prod from product_external_refs where org_id = p_org and source = 'tray' and external_id = 'v:' || (it ->> 'external_variant_id') limit 1;
      if v_prod is null then select product_id into v_prod from ecommerce_product_variants where org_id = p_org and tray_variant_id = it ->> 'external_variant_id' limit 1; end if;
      if v_prod is null then select product_id into v_prod from product_external_refs where org_id = p_org and source = 'tray' and external_id = 'p:' || (it ->> 'external_product_id') limit 1; end if;
      if v_prod is null and nullif(it ->> 'sku', '') is not null then select id into v_prod from products where org_id = p_org and (sku = it ->> 'sku' or barcode = it ->> 'sku') limit 1; end if;
      if v_prod is null then v_unmapped := v_unmapped + 1; end if;
      insert into ecommerce_order_items (org_id, order_id, external_product_id, external_variant_id, product_id, name, sku, quantity, price, cost_price)
      values (p_org, v_id, it ->> 'external_product_id', nullif(it ->> 'external_variant_id', ''), v_prod, coalesce(it ->> 'name', 'Item'), nullif(it ->> 'sku', ''),
              greatest(coalesce((it ->> 'quantity')::int, 1), 1), coalesce((it ->> 'price')::numeric, 0),
              coalesce(nullif((it ->> 'cost_price')::numeric, 0), (select cost_price from products where id = v_prod)));
    end loop;
  end if;
  update ecommerce_carts set converted_order_id = v_id where org_id = p_org and session_id = (select session_id from ecommerce_orders where id = v_id) and converted_order_id is null;
  v_stock := ecommerce_reconcile_order_stock(v_id);
  return jsonb_build_object('id', v_id, 'itens_sem_vinculo', v_unmapped, 'estoque', v_stock);
end $$;

-- Estoque a publicar: saldo da unidade configurada menos a reserva, só onde mudou.
create or replace function public.ecommerce_stock_to_push(p_org uuid)
returns table (product_id uuid, tray_variant_id text, tray_product_id text, stock integer)
language sql stable security definer set search_path = public as $$
  select v.product_id, v.tray_variant_id, ep.tray_product_id,
         greatest(coalesce(sl.quantity, 0) - s.stock_reserve, 0)
    from ecommerce_product_variants v
    join ecommerce_products ep on ep.id = v.ecommerce_product_id
    join ecommerce_settings s on s.org_id = v.org_id
    left join stock_levels sl on sl.product_id = v.product_id and sl.unit_id = s.stock_unit_id
   where v.org_id = p_org and s.stock_unit_id is not null and (v.tray_variant_id is not null or ep.tray_product_id is not null)
     and v.last_pushed_stock is distinct from greatest(coalesce(sl.quantity, 0) - s.stock_reserve, 0);
$$;

create or replace function public.ecommerce_cart_status(c ecommerce_carts)
returns text language sql stable security definer set search_path = public as $$
  select case when c.converted_order_id is not null then 'convertido'
              when c.last_seen_at < now() - make_interval(hours => coalesce((select cart_abandon_hours from ecommerce_settings where org_id = c.org_id), 24)) then 'abandonado'
              else 'aberto' end;
$$;

-- Indicadores do período (a partir dos pedidos sincronizados)
create or replace function public.get_ecommerce_dashboard(p_org uuid, p_from date, p_to date)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_tz text; v_out jsonb;
begin
  if not has_perm(p_org, 'ecommerce', 'view') then raise exception 'Sem permissão.'; end if;
  select timezone into v_tz from organizations where id = p_org;
  with o as (select * from ecommerce_orders where org_id = p_org and (ordered_at at time zone v_tz)::date between p_from and p_to),
  paid as (select * from o where status_group in ('pago','enviado')),
  items as (select i.* from ecommerce_order_items i join paid on paid.id = i.order_id),
  tr as (select coalesce(sum(sessions), 0) s, count(*) d from ecommerce_traffic where org_id = p_org and day between p_from and p_to),
  paid_on_traffic_days as (select count(*) n from paid where (ordered_at at time zone v_tz)::date in (select day from ecommerce_traffic where org_id = p_org and day between p_from and p_to)),
  carts as (select ecommerce_cart_status(c) st from ecommerce_carts c where org_id = p_org and (first_seen_at at time zone v_tz)::date between p_from and p_to),
  agg as (select coalesce(sum(total), 0) fat, count(*) n, coalesce(sum(shipping_charged), 0) frete_cobrado, coalesce(sum(shipping_cost), 0) frete_custo,
                 count(*) filter (where shipping_cost is null) sem_custo_frete, coalesce(sum(payment_fee), 0) taxas, count(*) filter (where payment_fee is null) sem_taxa,
                 coalesce(sum(discount), 0) descontos from paid),
  cmv as (select coalesce(sum(quantity * cost_price), 0) v, count(*) filter (where cost_price is null) sem_custo, count(*) total from items)
  select jsonb_build_object(
    'faturamento', round(a.fat, 2), 'pedidos', a.n, 'pedidos_total', (select count(*) from o), 'cancelados', (select count(*) from o where status_group = 'cancelado'),
    'aguardando', (select count(*) from o where status_group = 'aguardando'),
    'ticket_medio', case when a.n > 0 then round(a.fat / a.n, 2) end,
    'sessoes', tr.s, 'dias_com_trafego', tr.d,
    'conversao', case when tr.s > 0 then round(100.0 * (select n from paid_on_traffic_days) / tr.s, 2) end,
    'carrinhos_abandonados', (select count(*) from carts where st = 'abandonado'), 'carrinhos_convertidos', (select count(*) from carts where st = 'convertido'),
    'abandono', case when (select count(*) from carts where st in ('abandonado','convertido')) > 0
                     then round(100.0 * (select count(*) from carts where st = 'abandonado') / (select count(*) from carts where st in ('abandonado','convertido')), 1) end,
    'frete_cobrado', round(a.frete_cobrado, 2), 'frete_custo', round(a.frete_custo, 2), 'pedidos_sem_custo_frete', a.sem_custo_frete,
    'taxas_pagamento', round(a.taxas, 2), 'pedidos_sem_taxa', a.sem_taxa, 'descontos', round(a.descontos, 2),
    'cmv', round(c.v, 2), 'itens_sem_custo', c.sem_custo,
    'lucro_bruto', round(a.fat - c.v - a.frete_custo - a.taxas, 2),
    'margem', case when a.fat > 0 then round(100 * (a.fat - c.v - a.frete_custo - a.taxas) / a.fat, 1) end,
    'rentabilidade_completa', (c.sem_custo = 0 and a.sem_custo_frete = 0 and a.sem_taxa = 0 and a.n > 0),
    'mais_vendidos', coalesce((select jsonb_agg(x order by x.qtd desc, x.receita desc) from (
        select coalesce(i.product_id::text, i.sku, i.name) chave, max(i.name) nome, i.product_id, sum(i.quantity) qtd, round(sum(i.quantity * i.price), 2) receita
          from items i group by 1, i.product_id order by 4 desc, 5 desc limit 10) x), '[]'::jsonb),
    'por_dia', coalesce((select jsonb_agg(jsonb_build_object('dia', d, 'faturamento', f, 'pedidos', n) order by d) from (
        select (ordered_at at time zone v_tz)::date d, round(sum(total), 2) f, count(*) n from paid group by 1) z), '[]'::jsonb),
    'por_pagamento', coalesce((select jsonb_agg(jsonb_build_object('metodo', coalesce(payment_method, 'Não informado'), 'pedidos', n, 'valor', v, 'taxas', t)) from (
        select payment_method, count(*) n, round(sum(total), 2) v, round(sum(payment_fee), 2) t from paid group by 1 order by 3 desc) y), '[]'::jsonb)
  ) into v_out from agg a, cmv c, tr;
  return v_out;
end $$;

-- =====================================================================
-- BIBLIOTECA
-- =====================================================================
create table public.library_folders (
  id                      uuid primary key default gen_random_uuid(),
  org_id                  uuid not null references public.organizations(id) on delete cascade,
  parent_id               uuid references public.library_folders(id) on delete restrict,
  name                    text not null check (char_length(name) between 1 and 80),
  department              text check (department is null or department in ('diretoria','financeiro','comercial','compras','estoque','marketing','crm','ecommerce','equipe','administrativo','geral')),
  restricted              boolean not null default false,
  allowed_roles           public.app_role[] not null default '{}',
  allowed_users           uuid[] not null default '{}',
  owner_id                uuid default auth.uid() references auth.users(id) on delete set null,
  google_drive_folder_id  text,
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now(),
  check (parent_id is null or parent_id <> id)
);
create unique index library_folders_name on public.library_folders(org_id, coalesce(parent_id, '00000000-0000-0000-0000-000000000000'::uuid), lower(name));

create table public.library_files (
  id                    uuid primary key default gen_random_uuid(),
  org_id                uuid not null references public.organizations(id) on delete cascade,
  folder_id             uuid not null references public.library_folders(id) on delete restrict,
  title                 text not null check (char_length(title) between 1 and 160),
  description           text check (description is null or char_length(description) <= 2000),
  category              text not null check (category in ('logo','identidade_visual','foto_loja','foto_produto','arte','video','roteiro','copy','catalogo','contrato','documento','nota_fiscal','embalagem','etiqueta','manual','treinamento','outro')),
  department            text check (department is null or department in ('diretoria','financeiro','comercial','compras','estoque','marketing','crm','ecommerce','equipe','administrativo','geral')),
  brand_id              uuid references public.brands(id) on delete set null,
  campaign_id           uuid references public.campaigns(id) on delete set null,
  doc_date              date,
  tags                  text[] not null default '{}',
  owner_id              uuid default auth.uid() references auth.users(id) on delete set null,
  private               boolean not null default false,
  allowed_users         uuid[] not null default '{}',
  status                text not null default 'ativo' check (status in ('ativo','arquivado')),
  current_version_id    uuid,
  file_name             text,
  mime_type             text,
  size_bytes            bigint,
  search_norm           text,
  google_drive_file_id  text,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now()
);
create index library_files_folder on public.library_files(folder_id);
create index library_files_org on public.library_files(org_id, status);

create table public.library_file_versions (
  id            uuid primary key default gen_random_uuid(),
  org_id        uuid not null references public.organizations(id) on delete cascade,
  file_id       uuid not null references public.library_files(id) on delete cascade,
  version_no    integer not null,
  storage_path  text not null unique,
  file_name     text not null,
  mime_type     text,
  size_bytes    bigint not null check (size_bytes > 0),
  note          text check (note is null or char_length(note) <= 300),
  uploaded_by   uuid default auth.uid() references auth.users(id) on delete set null,
  created_at    timestamptz not null default now(),
  unique (file_id, version_no)
);
alter table public.library_files add constraint library_files_current_version_fk foreign key (current_version_id) references public.library_file_versions(id) on delete set null;

create table public.library_activity (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null references public.organizations(id) on delete cascade,
  file_id    uuid references public.library_files(id) on delete set null,
  folder_id  uuid references public.library_folders(id) on delete set null,
  action     text not null check (action in ('criado','editado','nova_versao','versao_restaurada','movido','arquivado','reativado','excluido','baixado','visualizado','permissao','pasta_criada','pasta_editada','pasta_excluida')),
  actor_id   uuid default auth.uid() references auth.users(id) on delete set null,
  details    jsonb not null default '{}'::jsonb,
  title      text,
  at         timestamptz not null default now()
);
create index library_activity_file on public.library_activity(file_id, at desc);
create index library_activity_org on public.library_activity(org_id, at desc);

-- Acesso efetivo a uma pasta: toda pasta restrita no caminho até a raiz precisa liberar a pessoa.
create or replace function public.library_folder_access(p_folder uuid, p_user uuid default auth.uid())
returns boolean language plpgsql stable security definer set search_path = public as $$
declare v_org uuid; v_role app_role;
begin
  select org_id into v_org from library_folders where id = p_folder;
  if v_org is null then return false; end if;
  select role into v_role from memberships where org_id = v_org and user_id = p_user and active;
  if v_role is null or not perm_of(v_org, p_user, 'biblioteca', 'view') then return false; end if;
  if v_role = 'proprietario' or perm_of(v_org, p_user, 'biblioteca.gestao', 'view') then return true; end if;
  return not exists (
    with recursive chain as (
      select id, parent_id, restricted, allowed_roles, allowed_users, owner_id, 1 depth from library_folders where id = p_folder
      union all
      select f.id, f.parent_id, f.restricted, f.allowed_roles, f.allowed_users, f.owner_id, c.depth + 1 from library_folders f join chain c on f.id = c.parent_id where c.depth < 30)
    select 1 from chain where restricted and not (v_role = any(allowed_roles) or p_user = any(allowed_users) or owner_id = p_user));
end $$;

create or replace function public.library_file_readable(p_file uuid, p_user uuid default auth.uid())
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from library_files f where f.id = p_file and library_folder_access(f.folder_id, p_user)
    and (not f.private or f.owner_id = p_user or p_user = any(f.allowed_users)
         or exists (select 1 from memberships m where m.org_id = f.org_id and m.user_id = p_user and m.role = 'proprietario')
         or perm_of(f.org_id, p_user, 'biblioteca.gestao', 'view')));
$$;
create or replace function public.library_file_editable(p_file uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from library_files f where f.id = p_file and library_file_readable(f.id)
    and (f.owner_id = auth.uid() or has_perm(f.org_id, 'biblioteca', 'edit')));
$$;
create or replace function public.library_path_readable(p_path text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from library_file_versions v where v.storage_path = p_path and library_file_readable(v.file_id));
$$;

-- Normalização para busca sem acento
create or replace function public.library_norm(t text) returns text language sql immutable as $$
  select lower(translate(coalesce(t, ''), 'ÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇáàâãäéèêëíìîïóòôõöúùûüç', 'AAAAAEEEEIIIIOOOOOUUUUCaaaaaeeeeiiiiooooouuuuc'));
$$;

create or replace function public.tg_library_folder() returns trigger language plpgsql security definer set search_path = public as $$
declare v_parent_org uuid; v_loop boolean;
begin
  if new.parent_id is not null then
    select org_id into v_parent_org from library_folders where id = new.parent_id;
    if v_parent_org is distinct from new.org_id then raise exception 'Pasta-mãe inválida.'; end if;
    if tg_op = 'UPDATE' then
      with recursive up as (select id, parent_id, 1 d from library_folders where id = new.parent_id
                            union all select f.id, f.parent_id, up.d + 1 from library_folders f join up on f.id = up.parent_id where up.d < 30)
      select exists (select 1 from up where id = new.id) into v_loop;
      if v_loop then raise exception 'Uma pasta não pode ficar dentro dela mesma.'; end if;
    end if;
  end if;
  -- Restringir e liberar acesso é com quem tem gestão da Biblioteca (ou o dono da pasta, para pastas que ele criou).
  if (tg_op = 'INSERT' and (new.restricted or cardinality(new.allowed_roles) > 0 or cardinality(new.allowed_users) > 0))
     or (tg_op = 'UPDATE' and (new.restricted, new.allowed_roles, new.allowed_users) is distinct from (old.restricted, old.allowed_roles, old.allowed_users)) then
    if not (has_perm(new.org_id, 'biblioteca.gestao', 'edit') or (tg_op = 'UPDATE' and old.owner_id = auth.uid()) or (tg_op = 'INSERT' and auth.uid() is not null)) then
      raise exception 'Somente a gestão da Biblioteca altera as permissões de pastas.';
    end if;
  end if;
  if tg_op = 'UPDATE' and new.owner_id is distinct from old.owner_id and not has_perm(new.org_id, 'biblioteca.gestao', 'edit') then
    raise exception 'Somente a gestão da Biblioteca troca o dono da pasta.';
  end if;
  return new;
end $$;
create trigger library_folders_guard before insert or update on public.library_folders for each row execute function public.tg_library_folder();

create or replace function public.tg_library_file() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if (select org_id from library_folders where id = new.folder_id) is distinct from new.org_id then raise exception 'Pasta inválida.'; end if;
  if not library_folder_access(new.folder_id) then raise exception 'Você não tem acesso a esta pasta.'; end if;
  if new.brand_id is not null and not exists (select 1 from brands where id = new.brand_id and org_id = new.org_id) then raise exception 'Marca inválida.'; end if;
  if new.campaign_id is not null and not exists (select 1 from campaigns where id = new.campaign_id and org_id = new.org_id) then raise exception 'Campanha inválida.'; end if;
  if new.current_version_id is not null and not exists (select 1 from library_file_versions where id = new.current_version_id and file_id = new.id) then raise exception 'Versão inválida.'; end if;
  if tg_op = 'UPDATE' and (new.private, new.allowed_users, new.owner_id) is distinct from (old.private, old.allowed_users, old.owner_id)
     and not (old.owner_id = auth.uid() or has_perm(new.org_id, 'biblioteca.gestao', 'edit')) then
    raise exception 'Somente o responsável pelo arquivo ou a gestão da Biblioteca altera a privacidade.';
  end if;
  new.tags := (select coalesce(array_agg(distinct lower(trim(t))), '{}') from unnest(new.tags) t where trim(t) <> '');
  new.search_norm := library_norm(concat_ws(' ', new.title, new.description, array_to_string(new.tags, ' '), new.file_name, new.category));
  return new;
end $$;
create trigger library_files_guard before insert or update on public.library_files for each row execute function public.tg_library_file();

create or replace function public.tg_library_version() returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.org_id := (select org_id from library_files where id = new.file_id);
  if new.storage_path not like new.org_id || '/' || new.file_id || '/%' then raise exception 'Caminho de arquivo inválido.'; end if;
  new.version_no := coalesce((select max(version_no) from library_file_versions where file_id = new.file_id), 0) + 1;
  new.uploaded_by := auth.uid();
  return new;
end $$;
create trigger library_versions_guard before insert on public.library_file_versions for each row execute function public.tg_library_version();

create or replace function public.tg_library_version_after() returns trigger language plpgsql security definer set search_path = public as $$
begin
  update library_files set current_version_id = new.id, file_name = new.file_name, mime_type = new.mime_type, size_bytes = new.size_bytes where id = new.file_id;
  insert into library_activity (org_id, file_id, action, details, title)
  values (new.org_id, new.file_id, case when new.version_no = 1 then 'criado' else 'nova_versao' end,
          jsonb_build_object('versao', new.version_no, 'arquivo', new.file_name, 'tamanho', new.size_bytes, 'nota', new.note), (select title from library_files where id = new.file_id));
  return new;
end $$;
create trigger library_versions_after after insert on public.library_file_versions for each row execute function public.tg_library_version_after();

-- Histórico automático de alterações nos metadados
create or replace function public.tg_library_file_activity() returns trigger language plpgsql security definer set search_path = public as $$
declare v_changed text[]; v_action text;
begin
  if tg_op = 'DELETE' then
    insert into library_activity (org_id, file_id, folder_id, action, title, details) values (old.org_id, null, old.folder_id, 'excluido', old.title, jsonb_build_object('arquivo', old.file_name));
    return old;
  end if;
  select array_agg(k) into v_changed from jsonb_object_keys(to_jsonb(new)) k
   where k not in ('updated_at','search_norm','current_version_id','file_name','mime_type','size_bytes') and (to_jsonb(new) -> k) is distinct from (to_jsonb(old) -> k);
  if v_changed is null then return new; end if;
  v_action := case when 'folder_id' = any(v_changed) then 'movido'
                   when 'status' = any(v_changed) then case when new.status = 'arquivado' then 'arquivado' else 'reativado' end
                   when v_changed && array['private','allowed_users','owner_id'] then 'permissao'
                   else 'editado' end;
  insert into library_activity (org_id, file_id, folder_id, action, title, details)
  values (new.org_id, new.id, new.folder_id, v_action, new.title, jsonb_build_object('campos', v_changed));
  return new;
end $$;
create trigger library_files_activity after update or delete on public.library_files for each row execute function public.tg_library_file_activity();

create or replace function public.tg_library_folder_activity() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into library_activity (org_id, folder_id, action, title, details)
  values (coalesce(new.org_id, old.org_id), case when tg_op = 'DELETE' then null else new.id end,
          case tg_op when 'INSERT' then 'pasta_criada' when 'DELETE' then 'pasta_excluida'
                     else case when (new.restricted, new.allowed_roles, new.allowed_users) is distinct from (old.restricted, old.allowed_roles, old.allowed_users) then 'permissao' else 'pasta_editada' end end,
          coalesce(new.name, old.name), case when tg_op = 'UPDATE' then jsonb_build_object('restrita', new.restricted) else '{}'::jsonb end);
  return coalesce(new, old);
end $$;
create trigger library_folders_activity after insert or update or delete on public.library_folders for each row execute function public.tg_library_folder_activity();

create or replace function public.library_restore_version(p_version uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v library_file_versions;
begin
  select * into v from library_file_versions where id = p_version;
  if not found or not library_file_editable(v.file_id) then raise exception 'Sem permissão.'; end if;
  update library_files set current_version_id = v.id, file_name = v.file_name, mime_type = v.mime_type, size_bytes = v.size_bytes where id = v.file_id;
  insert into library_activity (org_id, file_id, action, title, details)
  values (v.org_id, v.file_id, 'versao_restaurada', (select title from library_files where id = v.file_id), jsonb_build_object('versao', v.version_no));
end $$;

create or replace function public.library_log(p_file uuid, p_action text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_action not in ('baixado','visualizado') or not library_file_readable(p_file) then raise exception 'Sem acesso.'; end if;
  insert into library_activity (org_id, file_id, action, title)
  select org_id, id, p_action, title from library_files where id = p_file;
end $$;

-- Armazenamento privado: leitura conferida por versão/arquivo; escrita só em arquivo que a pessoa pode editar.
insert into storage.buckets (id, name, public, file_size_limit) values ('library', 'library', false, 104857600) on conflict (id) do nothing;
insert into storage.buckets (id, name, public, file_size_limit) values ('ecommerce-photos', 'ecommerce-photos', false, 5242880) on conflict (id) do nothing;
create policy "library_read" on storage.objects for select to authenticated using (bucket_id = 'library' and public.library_path_readable(name));
create policy "library_insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'library' and public.library_file_editable(((storage.foldername(name))[2])::uuid)
              and ((storage.foldername(name))[1])::uuid = (select org_id from public.library_files where id = ((storage.foldername(name))[2])::uuid));
create policy "library_delete" on storage.objects for delete to authenticated
  using (bucket_id = 'library' and public.library_file_editable(((storage.foldername(name))[2])::uuid) and public.has_perm(((storage.foldername(name))[1])::uuid, 'biblioteca', 'delete'));
create policy "ecom_photos_read" on storage.objects for select to authenticated
  using (bucket_id = 'ecommerce-photos' and public.has_perm(((storage.foldername(name))[1])::uuid, 'ecommerce', 'view'));
create policy "ecom_photos_insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'ecommerce-photos' and public.has_perm(((storage.foldername(name))[1])::uuid, 'ecommerce', 'edit'));
create policy "ecom_photos_delete" on storage.objects for delete to authenticated
  using (bucket_id = 'ecommerce-photos' and public.has_perm(((storage.foldername(name))[1])::uuid, 'ecommerce', 'edit'));

-- =====================================================================
-- RLS
-- =====================================================================
alter table public.ecommerce_settings enable row level security;
create policy ecommerce_settings_select on public.ecommerce_settings for select to authenticated using (has_perm(org_id, 'ecommerce', 'view'));
create policy ecommerce_settings_write on public.ecommerce_settings for all to authenticated
  using (has_perm(org_id, 'ecommerce.integracoes', 'edit')) with check (has_perm(org_id, 'ecommerce.integracoes', 'edit'));

alter table public.ecommerce_connections enable row level security;
create policy ecommerce_connections_select on public.ecommerce_connections for select to authenticated using (has_perm(org_id, 'ecommerce', 'view'));
-- escrita só pelo servidor (service role)

alter table public.ecommerce_credentials enable row level security;
alter table public.ecommerce_oauth_states enable row level security;
-- sem políticas: inacessíveis a anon/authenticated

do $$ declare t text; begin
  foreach t in array array['ecommerce_categories','ecommerce_products','ecommerce_coupons'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy %I_select on public.%I for select to authenticated using (has_perm(org_id, ''ecommerce'', ''view''))', t, t);
    execute format('create policy %I_insert on public.%I for insert to authenticated with check (has_perm(org_id, ''ecommerce'', ''edit''))', t, t);
    execute format('create policy %I_update on public.%I for update to authenticated using (has_perm(org_id, ''ecommerce'', ''edit'')) with check (has_perm(org_id, ''ecommerce'', ''edit''))', t, t);
    execute format('create policy %I_delete on public.%I for delete to authenticated using (has_perm(org_id, ''ecommerce'', ''delete''))', t, t);
  end loop;
  foreach t in array array['ecommerce_product_variants','ecommerce_photos','ecommerce_ai_suggestions'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy %I_select on public.%I for select to authenticated using (has_perm(org_id, ''ecommerce'', ''view''))', t, t);
    execute format('create policy %I_write on public.%I for all to authenticated using (has_perm(org_id, ''ecommerce'', ''edit'')) with check (has_perm(org_id, ''ecommerce'', ''edit''))', t, t);
  end loop;
end $$;

alter table public.ecommerce_orders enable row level security;
create policy ecommerce_orders_select on public.ecommerce_orders for select to authenticated using (has_perm(org_id, 'ecommerce', 'view'));
-- Edição manual limitada a dados de envio (custo real e rastreio); o restante vem da Tray.
create policy ecommerce_orders_update on public.ecommerce_orders for update to authenticated using (has_perm(org_id, 'ecommerce', 'edit')) with check (has_perm(org_id, 'ecommerce', 'edit'));
create or replace function public.tg_ecommerce_order_manual() returns trigger language plpgsql as $$
begin
  if auth.uid() is not null and (to_jsonb(new) - 'shipping_cost' - 'tracking_code' - 'tracking_url' - 'shipped_at' - 'updated_at' - 'status_group' - 'payment_fee')
     is distinct from (to_jsonb(old) - 'shipping_cost' - 'tracking_code' - 'tracking_url' - 'shipped_at' - 'updated_at' - 'status_group' - 'payment_fee') then
    raise exception 'Os dados do pedido vêm da loja virtual. Aqui só se registram custo real do frete e rastreio.';
  end if;
  return new;
end $$;
create trigger ecommerce_orders_manual before update on public.ecommerce_orders for each row execute function public.tg_ecommerce_order_manual();

alter table public.ecommerce_order_items enable row level security;
create policy ecommerce_order_items_select on public.ecommerce_order_items for select to authenticated using (has_perm(org_id, 'ecommerce', 'view'));

alter table public.ecommerce_carts enable row level security;
create policy ecommerce_carts_select on public.ecommerce_carts for select to authenticated using (has_perm(org_id, 'ecommerce', 'view'));
create policy ecommerce_carts_update on public.ecommerce_carts for update to authenticated using (has_perm(org_id, 'ecommerce', 'edit')) with check (has_perm(org_id, 'ecommerce', 'edit'));

alter table public.ecommerce_traffic enable row level security;
create policy ecommerce_traffic_select on public.ecommerce_traffic for select to authenticated using (has_perm(org_id, 'ecommerce', 'view'));
create policy ecommerce_traffic_write on public.ecommerce_traffic for all to authenticated using (has_perm(org_id, 'ecommerce', 'edit')) with check (has_perm(org_id, 'ecommerce', 'edit'));

alter table public.ecommerce_sync_runs enable row level security;
create policy ecommerce_sync_runs_select on public.ecommerce_sync_runs for select to authenticated using (has_perm(org_id, 'ecommerce', 'view'));
alter table public.ecommerce_webhook_events enable row level security;
create policy ecommerce_webhook_events_select on public.ecommerce_webhook_events for select to authenticated using (has_perm(org_id, 'ecommerce.integracoes', 'view'));

alter table public.library_folders enable row level security;
create policy library_folders_select on public.library_folders for select to authenticated
  using (is_member(org_id) and (has_perm(org_id, 'biblioteca.gestao', 'view') or (has_perm(org_id, 'biblioteca', 'view') and (owner_id = auth.uid() or library_folder_access(id)))));
create policy library_folders_insert on public.library_folders for insert to authenticated
  with check (has_perm(org_id, 'biblioteca', 'create') and (parent_id is null or library_folder_access(parent_id)));
create policy library_folders_update on public.library_folders for update to authenticated
  using (library_folder_access(id) and (has_perm(org_id, 'biblioteca', 'edit') or owner_id = auth.uid()))
  with check (has_perm(org_id, 'biblioteca', 'edit') or owner_id = auth.uid());
create policy library_folders_delete on public.library_folders for delete to authenticated
  using (library_folder_access(id) and has_perm(org_id, 'biblioteca', 'delete'));

alter table public.library_files enable row level security;
create policy library_files_select on public.library_files for select to authenticated
  using (is_member(org_id) and (owner_id = auth.uid() or library_file_readable(id)));
create policy library_files_insert on public.library_files for insert to authenticated with check (has_perm(org_id, 'biblioteca', 'create'));
create policy library_files_update on public.library_files for update to authenticated
  using (library_file_editable(id)) with check (has_perm(org_id, 'biblioteca', 'edit') or owner_id = auth.uid());
create policy library_files_delete on public.library_files for delete to authenticated
  using (library_file_readable(id) and has_perm(org_id, 'biblioteca', 'delete'));

alter table public.library_file_versions enable row level security;
create policy library_versions_select on public.library_file_versions for select to authenticated using (library_file_readable(file_id));
create policy library_versions_insert on public.library_file_versions for insert to authenticated with check (library_file_editable(file_id));
-- versões não são editadas nem apagadas individualmente (somem com o arquivo)

alter table public.library_activity enable row level security;
create policy library_activity_select on public.library_activity for select to authenticated
  using (has_perm(org_id, 'biblioteca.gestao', 'view') or (file_id is not null and library_file_readable(file_id)) or (file_id is null and folder_id is not null and library_folder_access(folder_id)));
-- inserção só pelos gatilhos e funções

-- updated_at e auditoria
do $$ declare t text; begin
  foreach t in array array['ecommerce_settings','ecommerce_connections','ecommerce_categories','ecommerce_products','ecommerce_orders','ecommerce_coupons','library_folders','library_files'] loop
    execute format('create trigger %I_updated_at before update on public.%I for each row execute function public.tg_set_updated_at()', t, t);
  end loop;
  foreach t in array array['ecommerce_settings','ecommerce_categories','ecommerce_products','ecommerce_coupons','library_folders','library_files'] loop
    execute format('create trigger %I_audit after insert or update or delete on public.%I for each row execute function public.tg_audit()', t, t);
  end loop;
end $$;

revoke execute on function public.ecommerce_upsert_order(uuid, jsonb, jsonb), public.ecommerce_stock_to_push(uuid), public.ecommerce_reconcile_order_stock(uuid) from public;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke execute on function public.ecommerce_upsert_order(uuid, jsonb, jsonb), public.ecommerce_stock_to_push(uuid), public.ecommerce_reconcile_order_stock(uuid) from anon, authenticated';
  end if;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    execute 'grant execute on function public.ecommerce_upsert_order(uuid, jsonb, jsonb), public.ecommerce_stock_to_push(uuid), public.ecommerce_reconcile_order_stock(uuid) to service_role';
  end if;
end $$;
