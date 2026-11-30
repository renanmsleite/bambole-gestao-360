-- =====================================================================
-- 0015: Bambolê Marketing Studio
-- Planejamento, campanhas com estágios e aprovação, peças criativas,
-- calendário editorial, influenciadoras, Grupo VIP, tráfego pago,
-- concorrência, identidade visual e radar semanal.
-- Nada é publicado ou enviado automaticamente: publicar/enviar exige
-- aprovação prévia e é sempre uma marcação manual.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Permissões e parâmetros
-- ---------------------------------------------------------------------
insert into public.permission_catalog (key, module, label, description, sort_order) values
  ('marketing.aprovacao', 'marketing', 'Aprovação de marketing', 'Aprovar campanhas, peças, posts e mensagens do Grupo VIP (edição)', 41)
on conflict (key) do nothing;

create or replace function public.seed_marketing_permissions(p_org uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  insert into role_permissions (org_id, role, permission_key, can_view, can_create, can_edit, can_delete, can_export) values
    (p_org, 'administrador', 'marketing.aprovacao', true, true, true, true, true),
    (p_org, 'marketing',     'marketing.aprovacao', true, true, false, false, true),
    (p_org, 'financeiro',    'marketing.aprovacao', true, false, false, false, true)
  on conflict (org_id, role, permission_key) do nothing;
end $$;
do $$ declare o uuid; begin
  for o in select id from public.organizations loop perform public.seed_marketing_permissions(o); end loop;
end $$;
create or replace function public.tg_org_marketing_seed()
returns trigger language plpgsql security definer set search_path = public as $$
begin perform seed_marketing_permissions(new.id); return new; end $$;
create trigger organizations_marketing_seed after insert on public.organizations
  for each row execute function public.tg_org_marketing_seed();

alter table public.organizations
  add column store_anniversary date,
  add column marketing_min_margin_pct numeric(5,2) not null default 35 check (marketing_min_margin_pct between 0 and 90),
  add column stale_stock_days integer not null default 60 check (stale_stock_days between 15 and 365);

-- ---------------------------------------------------------------------
-- Planejamento estratégico
-- ---------------------------------------------------------------------
create table public.marketing_plans (
  id            uuid primary key default gen_random_uuid(),
  org_id        uuid not null references public.organizations(id) on delete cascade,
  period_type   text not null check (period_type in ('mes','trimestre','ano')),
  period_start  date not null,
  title         text not null check (char_length(title) between 2 and 120),
  objectives    text,
  strategy      text,
  budget        numeric(14,2) check (budget is null or budget >= 0),
  revenue_goal  numeric(14,2) check (revenue_goal is null or revenue_goal >= 0),
  status        text not null default 'rascunho' check (status in ('rascunho','aprovado','em_execucao','concluido')),
  notes         text,
  created_by    uuid default auth.uid() references auth.users(id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  check (period_type <> 'mes' or extract(day from period_start) = 1),
  check (period_type <> 'trimestre' or (extract(day from period_start) = 1 and extract(month from period_start) in (1,4,7,10))),
  check (period_type <> 'ano' or (extract(month from period_start) = 1 and extract(day from period_start) = 1))
);
create or replace function public.plan_period_end(p_type text, p_start date)
returns date language sql immutable as $$
  select case p_type when 'mes' then (p_start + interval '1 month - 1 day')::date
                     when 'trimestre' then (p_start + interval '3 months - 1 day')::date
                     else (p_start + interval '1 year - 1 day')::date end
$$;

-- ---------------------------------------------------------------------
-- Campanhas: estágios, aprovação, briefing e resultados
-- ---------------------------------------------------------------------
alter table public.campaigns
  add column stage             text,
  add column objective         text,
  add column audience          text,
  add column commercial_conditions text,
  add column max_discount_pct  numeric(5,2) check (max_discount_pct is null or max_discount_pct between 0 and 100),
  add column revenue_goal      numeric(14,2) check (revenue_goal is null or revenue_goal >= 0),
  add column owners            uuid[] not null default '{}',
  add column owner_names       text,
  add column plan_id           uuid references public.marketing_plans(id) on delete set null,
  add column approval_status   text not null default 'pendente' check (approval_status in ('pendente','aprovada','reprovada')),
  add column approval_notes    text,
  add column approved_by       uuid references auth.users(id) on delete set null,
  add column approved_at       timestamptz,
  add column results_notes     text,
  add column analyzed_at       timestamptz;
update public.campaigns set stage = case status when 'planejada' then 'planejamento' when 'ativa' then 'em_andamento'
                                                 when 'encerrada' then 'finalizada' else 'cancelada' end,
                            approval_status = case when status in ('ativa','encerrada') then 'aprovada' else 'pendente' end;
alter table public.campaigns alter column stage set default 'ideia';
alter table public.campaigns alter column stage set not null;
alter table public.campaigns add constraint campaigns_stage_check
  check (stage in ('ideia','planejamento','producao','aprovacao','agendada','em_andamento','finalizada','analisada','cancelada'));

create or replace function public.tg_campaign_stage()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  -- Aprovar/reprovar exige permissão específica
  if new.approval_status <> coalesce(case when tg_op = 'UPDATE' then old.approval_status end, 'pendente') then
    if new.approval_status in ('aprovada','reprovada') and not has_perm(new.org_id, 'marketing.aprovacao', 'edit') then
      raise exception 'Somente quem tem a permissão de aprovação pode aprovar ou reprovar campanhas.' using errcode = '42501';
    end if;
    new.approved_by := case when new.approval_status = 'pendente' then null else auth.uid() end;
    new.approved_at := case when new.approval_status = 'pendente' then null else now() end;
  end if;
  -- Nada vai ao ar sem aprovação
  if new.stage in ('agendada','em_andamento') and new.approval_status <> 'aprovada' then
    raise exception 'A campanha precisa estar aprovada antes de ser agendada ou iniciada.' using errcode = '22023';
  end if;
  if new.stage = 'analisada' and new.analyzed_at is null then new.analyzed_at := now(); end if;
  new.status := case new.stage when 'em_andamento' then 'ativa'::campaign_status
                               when 'finalizada' then 'encerrada'::campaign_status when 'analisada' then 'encerrada'::campaign_status
                               when 'cancelada' then 'cancelada'::campaign_status else 'planejada'::campaign_status end;
  return new;
end $$;
create trigger campaigns_stage before insert or update on public.campaigns
  for each row execute function public.tg_campaign_stage();

create table public.campaign_brands (
  campaign_id uuid not null references public.campaigns(id) on delete cascade,
  brand_id    uuid not null references public.brands(id) on delete cascade,
  org_id      uuid not null references public.organizations(id) on delete cascade,
  primary key (campaign_id, brand_id)
);
create table public.campaign_products (
  campaign_id  uuid not null references public.campaigns(id) on delete cascade,
  product_id   uuid not null references public.products(id) on delete cascade,
  org_id       uuid not null references public.organizations(id) on delete cascade,
  promo_price  numeric(12,2) check (promo_price is null or promo_price >= 0),
  primary key (campaign_id, product_id)
);
create table public.campaign_tasks (
  id             uuid primary key default gen_random_uuid(),
  org_id         uuid not null references public.organizations(id) on delete cascade,
  campaign_id    uuid not null references public.campaigns(id) on delete cascade,
  kind           text not null default 'etapa' check (kind in ('etapa','material')),
  title          text not null check (char_length(title) between 2 and 160),
  format         text check (format in ('feed','stories','reels','carrossel','ecommerce','headline_png','a4','video','whatsapp','outro')),
  due_date       date,
  assignee_name  text,
  status         text not null default 'pendente' check (status in ('pendente','em_andamento','concluida')),
  notes          text,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index campaign_tasks_campaign_idx on public.campaign_tasks(campaign_id);

-- ---------------------------------------------------------------------
-- Peças criativas (copys, roteiros, storyboards, headlines, briefings...)
-- ---------------------------------------------------------------------
create table public.creative_pieces (
  id             uuid primary key default gen_random_uuid(),
  org_id         uuid not null references public.organizations(id) on delete cascade,
  kind           text not null check (kind in ('copy_instagram','copy_trafego','whatsapp','grupo_vip','roteiro_influenciadora',
                   'roteiro_institucional','roteiro_reels','storyboard','headline','briefing_arte','carrossel','descricao_produto','campanha_completa')),
  title          text not null check (char_length(title) between 2 and 160),
  content        text not null,
  structured     jsonb,
  params         jsonb not null default '{}'::jsonb,
  campaign_id    uuid references public.campaigns(id) on delete set null,
  product_id     uuid references public.products(id) on delete set null,
  brand_id       uuid references public.brands(id) on delete set null,
  format         text,
  source         text not null default 'manual' check (source in ('ia','manual')),
  status         text not null default 'rascunho' check (status in ('rascunho','em_aprovacao','aprovado','reprovado','arquivado')),
  approval_notes text,
  approved_by    uuid references auth.users(id) on delete set null,
  approved_at    timestamptz,
  favorite       boolean not null default false,
  created_by     uuid default auth.uid() references auth.users(id) on delete set null,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index creative_pieces_org_idx on public.creative_pieces(org_id, kind, created_at desc);
create index creative_pieces_campaign_idx on public.creative_pieces(campaign_id);

-- Aprovação genérica: peças, posts e mensagens VIP
create or replace function public.tg_marketing_approval()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_old text := case when tg_op = 'UPDATE' then old.status end;
begin
  if new.status is distinct from v_old then
    if new.status in ('aprovado','reprovado') and not has_perm(new.org_id, 'marketing.aprovacao', 'edit') then
      raise exception 'Somente quem tem a permissão de aprovação pode aprovar ou reprovar.' using errcode = '42501';
    end if;
    if new.status in ('publicado','enviado') and (v_old is distinct from 'aprovado') then
      raise exception 'Só é possível marcar como publicado/enviado o que foi aprovado antes.' using errcode = '22023';
    end if;
    if new.status in ('aprovado','reprovado') then new.approved_by := auth.uid(); new.approved_at := now();
    elsif new.status in ('rascunho','em_aprovacao','ideia','producao','aprovacao') then new.approved_by := null; new.approved_at := null;
    end if;
  end if;
  return new;
end $$;
create trigger creative_pieces_approval before insert or update on public.creative_pieces
  for each row execute function public.tg_marketing_approval();

-- ---------------------------------------------------------------------
-- Calendário editorial
-- ---------------------------------------------------------------------
create table public.editorial_posts (
  id                uuid primary key default gen_random_uuid(),
  org_id            uuid not null references public.organizations(id) on delete cascade,
  campaign_id       uuid references public.campaigns(id) on delete set null,
  piece_id          uuid references public.creative_pieces(id) on delete set null,
  scheduled_at      timestamptz not null,
  channel           text not null check (channel in ('instagram','tiktok','facebook','youtube','whatsapp','grupo_vip','email','site','outro')),
  format            text not null check (format in ('feed','stories','reels','carrossel','video','texto','live','outro')),
  title             text not null check (char_length(title) between 2 and 160),
  caption           text,
  status            text not null default 'ideia' check (status in ('ideia','producao','aprovacao','aprovado','reprovado','publicado','cancelado')),
  responsible_name  text,
  published_url     text,
  published_at      timestamptz,
  approved_by       uuid references auth.users(id) on delete set null,
  approved_at       timestamptz,
  notes             text,
  created_by        uuid default auth.uid() references auth.users(id) on delete set null,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
create index editorial_posts_org_idx on public.editorial_posts(org_id, scheduled_at);
create trigger editorial_posts_approval before insert or update on public.editorial_posts
  for each row execute function public.tg_marketing_approval();

-- ---------------------------------------------------------------------
-- Influenciadoras
-- ---------------------------------------------------------------------
create table public.influencers (
  id              uuid primary key default gen_random_uuid(),
  org_id          uuid not null references public.organizations(id) on delete cascade,
  name            text not null check (char_length(name) between 2 and 120),
  instagram       text,
  phone           text,
  email           text,
  city            text,
  followers       integer check (followers is null or followers >= 0),
  avg_reach       integer check (avg_reach is null or avg_reach >= 0),
  audience        text,
  niche           text,
  fee_reference   numeric(12,2) check (fee_reference is null or fee_reference >= 0),
  fee_notes       text,
  accepts_barter  boolean not null default true,
  notes           text,
  active          boolean not null default true,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create table public.influencer_partnerships (
  id                  uuid primary key default gen_random_uuid(),
  org_id              uuid not null references public.organizations(id) on delete cascade,
  influencer_id       uuid not null references public.influencers(id) on delete cascade,
  campaign_id         uuid references public.campaigns(id) on delete set null,
  kind                text not null default 'permuta' check (kind in ('paga','permuta','mista')),
  status              text not null default 'negociacao' check (status in ('negociacao','fechada','em_entrega','concluida','cancelada')),
  start_date          date,
  end_date            date,
  fee                 numeric(12,2) not null default 0 check (fee >= 0),
  barter_description  text,
  barter_value        numeric(12,2) not null default 0 check (barter_value >= 0),
  coupon_code         text,
  contract_signed     boolean not null default false,
  reach               integer, impressions integer, engagements integer, link_clicks integer, coupon_orders integer,
  attributed_revenue  numeric(12,2),
  results_notes       text,
  notes               text,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);
create table public.influencer_deliverables (
  id              uuid primary key default gen_random_uuid(),
  org_id          uuid not null references public.organizations(id) on delete cascade,
  partnership_id  uuid not null references public.influencer_partnerships(id) on delete cascade,
  description     text not null check (char_length(description) between 2 and 200),
  format          text,
  due_date        date,
  delivered_at    date,
  url             text,
  status          text not null default 'pendente' check (status in ('pendente','entregue','cancelada')),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Grupo VIP
-- ---------------------------------------------------------------------
create table public.vip_messages (
  id                uuid primary key default gen_random_uuid(),
  org_id            uuid not null references public.organizations(id) on delete cascade,
  planned_at        timestamptz not null,
  kind              text not null check (kind in ('oferta','lancamento','relacionamento','conteudo','aquecimento','aquisicao','enquete','outro')),
  title             text not null check (char_length(title) between 2 and 160),
  content           text not null,
  campaign_id       uuid references public.campaigns(id) on delete set null,
  piece_id          uuid references public.creative_pieces(id) on delete set null,
  offer_valid_until date,
  status            text not null default 'rascunho' check (status in ('rascunho','em_aprovacao','aprovado','reprovado','enviado','cancelado')),
  sent_at           timestamptz,
  members_at_send   integer, clicks integer, replies integer, orders integer,
  revenue           numeric(12,2),
  approved_by       uuid references auth.users(id) on delete set null,
  approved_at       timestamptz,
  notes             text,
  created_by        uuid default auth.uid() references auth.users(id) on delete set null,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
create index vip_messages_org_idx on public.vip_messages(org_id, planned_at);
create trigger vip_messages_approval before insert or update on public.vip_messages
  for each row execute function public.tg_marketing_approval();

create table public.vip_group_snapshots (
  id        uuid primary key default gen_random_uuid(),
  org_id    uuid not null references public.organizations(id) on delete cascade,
  day       date not null,
  members   integer not null check (members >= 0),
  joins     integer check (joins is null or joins >= 0),
  leaves    integer check (leaves is null or leaves >= 0),
  notes     text,
  created_at timestamptz not null default now(),
  unique (org_id, day)
);

-- ---------------------------------------------------------------------
-- Tráfego pago
-- ---------------------------------------------------------------------
create table public.ad_campaigns (
  id            uuid primary key default gen_random_uuid(),
  org_id        uuid not null references public.organizations(id) on delete cascade,
  campaign_id   uuid references public.campaigns(id) on delete set null,
  name          text not null check (char_length(name) between 2 and 160),
  platform      text not null check (platform in ('meta','google','tiktok','pinterest','outro')),
  objective     text not null default 'vendas' check (objective in ('vendas','trafego','alcance','engajamento','leads','mensagens')),
  audience      text,
  creative      text,
  piece_id      uuid references public.creative_pieces(id) on delete set null,
  start_date    date,
  end_date      date,
  status        text not null default 'planejada' check (status in ('planejada','ativa','pausada','encerrada')),
  daily_budget  numeric(12,2) check (daily_budget is null or daily_budget >= 0),
  notes         text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create table public.ad_results (
  id              uuid primary key default gen_random_uuid(),
  org_id          uuid not null references public.organizations(id) on delete cascade,
  ad_campaign_id  uuid not null references public.ad_campaigns(id) on delete cascade,
  period_start    date not null,
  period_end      date not null,
  spend           numeric(12,2) not null default 0 check (spend >= 0),
  reach           integer, impressions integer, clicks integer, leads integer, conversions integer,
  revenue         numeric(12,2),
  notes           text,
  created_at      timestamptz not null default now(),
  check (period_end >= period_start),
  unique (ad_campaign_id, period_start, period_end)
);

-- ---------------------------------------------------------------------
-- Concorrência
-- ---------------------------------------------------------------------
create table public.competitors (
  id                uuid primary key default gen_random_uuid(),
  org_id            uuid not null references public.organizations(id) on delete cascade,
  name              text not null check (char_length(name) between 2 and 120),
  instagram         text,
  website           text,
  city              text,
  price_positioning text check (price_positioning in ('popular','intermediario','premium')),
  strengths         text,
  weaknesses        text,
  notes             text,
  active            boolean not null default true,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
create table public.competitor_observations (
  id             uuid primary key default gen_random_uuid(),
  org_id         uuid not null references public.organizations(id) on delete cascade,
  competitor_id  uuid not null references public.competitors(id) on delete cascade,
  observed_on    date not null,
  kind           text not null check (kind in ('promocao','lancamento','conteudo','preco','evento','outro')),
  description    text not null,
  url            text,
  valid_until    date,
  created_at     timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Identidade visual (arquivos ficam em attachments, entity_type = 'brand_asset')
-- ---------------------------------------------------------------------
create table public.brand_guidelines (
  org_id          uuid primary key references public.organizations(id) on delete cascade,
  tagline         text,
  positioning     text,
  tone_of_voice   text,
  audience        text,
  words_use       text,
  words_avoid     text,
  colors          jsonb not null default '[]'::jsonb,
  fonts           jsonb not null default '[]'::jsonb,
  hashtags        text,
  legal_notes     text,
  updated_at      timestamptz not null default now()
);

-- Sugestões semanais salvas (regras ou IA)
create table public.marketing_suggestions (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references public.organizations(id) on delete cascade,
  week_start  date not null,
  source      text not null check (source in ('regras','ia')),
  content     text not null,
  created_by  uuid default auth.uid() references auth.users(id) on delete set null,
  created_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- updated_at, RLS, auditoria
-- ---------------------------------------------------------------------
do $$ declare t text; begin
  foreach t in array array['marketing_plans','campaign_tasks','creative_pieces','editorial_posts','influencers','influencer_partnerships',
                           'influencer_deliverables','vip_messages','ad_campaigns','competitors','brand_guidelines'] loop
    execute format('create trigger %I_updated_at before update on public.%I for each row execute function public.tg_set_updated_at()', t, t);
  end loop;
  foreach t in array array['marketing_plans','campaign_brands','campaign_products','campaign_tasks','creative_pieces','editorial_posts',
                           'influencers','influencer_partnerships','influencer_deliverables','vip_messages','vip_group_snapshots',
                           'ad_campaigns','ad_results','competitors','competitor_observations','brand_guidelines','marketing_suggestions'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy %I_select on public.%I for select to authenticated using (public.has_perm(org_id, ''marketing'', ''view''))', t, t);
    execute format('create policy %I_insert on public.%I for insert to authenticated with check (public.has_perm(org_id, ''marketing'', ''create''))', t, t);
    execute format('create policy %I_update on public.%I for update to authenticated using (public.has_perm(org_id, ''marketing'', ''edit'')) with check (public.has_perm(org_id, ''marketing'', ''edit''))', t, t);
    execute format('create policy %I_delete on public.%I for delete to authenticated using (public.has_perm(org_id, ''marketing'', ''delete''))', t, t);
    execute format('create trigger %I_audit after insert or update or delete on public.%I for each row execute function public.tg_audit()', t, t);
  end loop;
end $$;
-- Quem só pode aprovar também precisa conseguir gravar a decisão
create policy creative_pieces_update_approver on public.creative_pieces for update to authenticated
  using (public.has_perm(org_id, 'marketing.aprovacao', 'edit')) with check (public.has_perm(org_id, 'marketing.aprovacao', 'edit'));
create policy editorial_posts_update_approver on public.editorial_posts for update to authenticated
  using (public.has_perm(org_id, 'marketing.aprovacao', 'edit')) with check (public.has_perm(org_id, 'marketing.aprovacao', 'edit'));
create policy vip_messages_update_approver on public.vip_messages for update to authenticated
  using (public.has_perm(org_id, 'marketing.aprovacao', 'edit')) with check (public.has_perm(org_id, 'marketing.aprovacao', 'edit'));
create policy campaigns_update_approver on public.campaigns for update to authenticated
  using (public.has_perm(org_id, 'marketing.aprovacao', 'edit')) with check (public.has_perm(org_id, 'marketing.aprovacao', 'edit'));
-- Comercial enxerga campanhas para vincular vendas (já existente) — financeiro também
create policy campaigns_select_fin on public.campaigns for select to authenticated using (public.has_perm(org_id, 'financeiro', 'view'));

-- ---------------------------------------------------------------------
-- Resultados de uma campanha: vendas atribuídas, margem e investimento
-- ---------------------------------------------------------------------
create or replace function public.get_campaign_results(p_campaign uuid)
returns jsonb language plpgsql stable security invoker set search_path = public as $$
declare
  c campaigns; v_tz text; r record; v_fees numeric := 0; v_ret numeric := 0; v_ads numeric; v_inf numeric; v_mc numeric; v_invest numeric;
  can_sales boolean; can_fin boolean;
begin
  select * into c from campaigns where id = p_campaign;
  if not found or not has_perm(c.org_id, 'marketing', 'view') then raise exception 'Sem permissão.' using errcode = '42501'; end if;
  can_sales := has_perm(c.org_id, 'comercial', 'view'); can_fin := has_perm(c.org_id, 'financeiro', 'view');
  select timezone into v_tz from organizations where id = c.org_id;
  select coalesce(sum(s.total), 0) gross, count(*) n,
         coalesce(sum((select sum(si.quantity) from sale_items si where si.sale_id = s.id)), 0) pieces,
         coalesce(sum((select sum(si.quantity * si.unit_cost) filter (where si.unit_cost is not null) from sale_items si where si.sale_id = s.id)), 0) cmv,
         round(100.0 * coalesce(sum((select sum(si.total) filter (where si.unit_cost is not null) from sale_items si where si.sale_id = s.id)), 0)
               / nullif(sum((select sum(si.total) from sale_items si where si.sale_id = s.id)), 0), 1) cov
    into r from sales s where s.campaign_id = c.id and s.status = 'concluida';
  select coalesce(sum(sr.value), 0) into v_ret from sale_returns sr join sales s on s.id = sr.sale_id where s.campaign_id = c.id;
  if can_fin then
    select coalesce(sum(e.fee_amount), 0) into v_fees from financial_entries e join sales s on s.id = e.sale_id
     where s.campaign_id = c.id and s.status = 'concluida' and e.status <> 'cancelado';
  end if;
  select coalesce(sum(ar.spend), 0) into v_ads from ad_results ar join ad_campaigns ac on ac.id = ar.ad_campaign_id where ac.campaign_id = c.id;
  select coalesce(sum(p.fee + p.barter_value), 0) into v_inf from influencer_partnerships p where p.campaign_id = c.id and p.status <> 'cancelada';
  v_invest := greatest(coalesce(c.budget, 0), v_ads + v_inf);
  if r.gross > 0 and coalesce(r.cov, 0) >= 80 and can_fin then v_mc := r.gross - v_ret - r.cmv - v_fees; end if;
  return jsonb_build_object(
    'vendas', case when can_sales then r.n end, 'faturamento', case when can_sales then round(r.gross - v_ret, 2) end,
    'devolucoes', case when can_sales then round(v_ret, 2) end, 'pecas', case when can_sales then r.pieces end,
    'ticket', case when can_sales and r.n > 0 then round(r.gross / r.n, 2) end,
    'cobertura_custo', r.cov, 'margem_contribuicao', round(v_mc, 2),
    'investimento_planejado', c.budget, 'gasto_trafego', round(v_ads, 2), 'custo_influenciadoras', round(v_inf, 2),
    'investimento_considerado', round(v_invest, 2),
    'roas', case when can_sales and v_invest > 0 then round((r.gross - v_ret) / v_invest, 2) end,
    'resultado_apos_marketing', case when v_mc is not null then round(v_mc - v_invest, 2) end,
    'meta_faturamento', c.revenue_goal,
    'indisponivel', jsonb_strip_nulls(jsonb_build_object(
      'vendas', case when not can_sales then 'Sem permissão para ver vendas' when r.n = 0 then 'Nenhuma venda marcada com esta campanha' end,
      'margem', case when v_mc is null then case when r.gross = 0 then 'Sem vendas atribuídas'
                     when coalesce(r.cov, 0) < 80 then 'Custo informado em só ' || coalesce(r.cov, 0) || '% das vendas'
                     else 'Sem permissão no Financeiro' end end))
  );
end $$;

-- ---------------------------------------------------------------------
-- Visão geral do marketing
-- ---------------------------------------------------------------------
create or replace function public.get_marketing_overview(p_org uuid)
returns jsonb language plpgsql stable security invoker set search_path = public as $$
declare v_tz text; t date; m date; me date; w date; can_sales boolean := has_perm(p_org, 'comercial', 'view');
begin
  if not has_perm(p_org, 'marketing', 'view') then raise exception 'Sem permissão.' using errcode = '42501'; end if;
  select timezone into v_tz from organizations where id = p_org;
  t := (now() at time zone v_tz)::date; m := date_trunc('month', t)::date; me := (m + interval '1 month - 1 day')::date; w := date_trunc('week', t)::date;
  return jsonb_build_object(
    'today', t, 'month_start', m,
    'campanhas_por_estagio', coalesce((select jsonb_object_agg(stage, n) from (select stage, count(*) n from campaigns where org_id = p_org group by stage) x), '{}'::jsonb),
    'campanhas_ativas', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'starts_on', starts_on, 'ends_on', ends_on, 'stage', stage, 'revenue_goal', revenue_goal) order by starts_on)
        from campaigns where org_id = p_org and stage in ('agendada','em_andamento') and (ends_on is null or ends_on >= t)), '[]'::jsonb),
    'aprovacoes_pendentes', jsonb_build_object(
        'campanhas', (select count(*) from campaigns where org_id = p_org and stage = 'aprovacao' and approval_status = 'pendente'),
        'pecas', (select count(*) from creative_pieces where org_id = p_org and status = 'em_aprovacao'),
        'posts', (select count(*) from editorial_posts where org_id = p_org and status = 'aprovacao'),
        'vip', (select count(*) from vip_messages where org_id = p_org and status = 'em_aprovacao')),
    'posts_semana', jsonb_build_object(
        'planejados', (select count(*) from editorial_posts where org_id = p_org and status not in ('cancelado','reprovado') and (scheduled_at at time zone v_tz)::date between w and w + 6),
        'publicados', (select count(*) from editorial_posts where org_id = p_org and status = 'publicado' and (scheduled_at at time zone v_tz)::date between w and w + 6),
        'sem_aprovacao', (select count(*) from editorial_posts where org_id = p_org and status in ('ideia','producao','aprovacao') and (scheduled_at at time zone v_tz)::date between t and t + 7)),
    'investimento_mes', jsonb_build_object(
        'trafego', coalesce((select sum(spend) from ad_results where org_id = p_org and period_start between m and me), 0),
        'influenciadoras', coalesce((select sum(fee + barter_value) from influencer_partnerships where org_id = p_org and status <> 'cancelada'
                                     and coalesce(start_date, created_at::date) between m and me), 0),
        'verba_campanhas', coalesce((select sum(budget) from campaigns where org_id = p_org and stage not in ('ideia','cancelada') and starts_on <= me and coalesce(ends_on, starts_on) >= m), 0)),
    'receita_atribuida_mes', case when can_sales then coalesce((select sum(total) from sales where org_id = p_org and status = 'concluida' and campaign_id is not null
        and (sold_at at time zone v_tz)::date between m and t), 0) end,
    'faturamento_mes', case when can_sales then coalesce((select sum(total) from sales where org_id = p_org and status = 'concluida' and (sold_at at time zone v_tz)::date between m and t), 0) end,
    'trafego_mes', (select jsonb_build_object('gasto', coalesce(sum(spend), 0), 'receita', sum(revenue), 'conversoes', sum(conversions), 'cliques', sum(clicks), 'impressoes', sum(impressions))
        from ad_results where org_id = p_org and period_start between m and me),
    'vip', jsonb_build_object(
        'membros', (select members from vip_group_snapshots where org_id = p_org order by day desc limit 1),
        'membros_data', (select day from vip_group_snapshots where org_id = p_org order by day desc limit 1),
        'membros_30d_antes', (select members from vip_group_snapshots where org_id = p_org and day <= t - 30 order by day desc limit 1),
        'ultimo_envio', (select max(sent_at) from vip_messages where org_id = p_org and status = 'enviado'),
        'enviadas_30d', (select count(*) from vip_messages where org_id = p_org and status = 'enviado' and sent_at >= now() - interval '30 days'),
        'receita_30d', (select sum(revenue) from vip_messages where org_id = p_org and status = 'enviado' and sent_at >= now() - interval '30 days')),
    'influenciadoras', jsonb_build_object(
        'parcerias_ativas', (select count(*) from influencer_partnerships where org_id = p_org and status in ('fechada','em_entrega')),
        'entregas_atrasadas', (select count(*) from influencer_deliverables where org_id = p_org and status = 'pendente' and due_date < t),
        'entregas_semana', (select count(*) from influencer_deliverables where org_id = p_org and status = 'pendente' and due_date between t and t + 7)),
    'proximos_posts', coalesce((select jsonb_agg(row_to_json(p)::jsonb order by p.scheduled_at) from (
        select id, title, channel, format, status, scheduled_at from editorial_posts where org_id = p_org and status not in ('publicado','cancelado','reprovado')
           and scheduled_at >= now() - interval '1 day' order by scheduled_at limit 8) p), '[]'::jsonb),
    'pecas_mes', (select count(*) from creative_pieces where org_id = p_org and created_at >= m)
  );
end $$;

-- ---------------------------------------------------------------------
-- Radar semanal: dados para decidir promoções (estoque, margem, meta, caixa, público)
-- ---------------------------------------------------------------------
create or replace function public.get_marketing_radar(p_org uuid)
returns jsonb language plpgsql stable security invoker set search_path = public as $$
declare
  o organizations; t date; m date; me date; v_has_stock boolean; v_goal numeric; v_month jsonb; v_cash numeric; v_cf jsonb;
  can_stock boolean := has_perm(p_org, 'estoque', 'view') or has_perm(p_org, 'compras', 'view');
  can_sales boolean := has_perm(p_org, 'comercial', 'view');
  can_crm boolean := has_perm(p_org, 'crm', 'view');
  can_fin boolean := has_perm(p_org, 'financeiro', 'view');
  v_plan record; v_committed numeric;
begin
  if not has_perm(p_org, 'marketing', 'view') then raise exception 'Sem permissão.' using errcode = '42501'; end if;
  select * into o from organizations where id = p_org;
  t := (now() at time zone o.timezone)::date; m := date_trunc('month', t)::date; me := (m + interval '1 month - 1 day')::date;
  select exists (select 1 from stock_levels where org_id = p_org and quantity > 0) into v_has_stock;

  if can_sales then
    select amount into v_goal from commercial_goals where org_id = p_org and period_type = 'mes' and period_start = m and dimension = 'geral' and unit_id is null;
    v_month := sales_window(p_org, null, m, t);
  end if;
  if can_fin then
    v_cf := get_cash_flow(p_org, null, t, t, t);
    select (x ->> 'saldo')::numeric into v_cash from jsonb_array_elements(v_cf -> 'projecoes') x where (x ->> 'days')::int >= 30 order by (x ->> 'days')::int limit 1;
  end if;
  select * into v_plan from marketing_plans where org_id = p_org and status in ('aprovado','em_execucao') and period_start <= t and plan_period_end(period_type, period_start) >= t
   order by case period_type when 'mes' then 1 when 'trimestre' then 2 else 3 end limit 1;
  if v_plan.id is not null then
    select coalesce(sum(budget), 0) into v_committed from campaigns where org_id = p_org and stage not in ('ideia','cancelada')
       and starts_on <= plan_period_end(v_plan.period_type, v_plan.period_start) and coalesce(ends_on, starts_on) >= v_plan.period_start;
  end if;

  return jsonb_build_object(
    'today', t, 'min_margin_pct', o.marketing_min_margin_pct, 'stale_days', o.stale_stock_days, 'store_anniversary', o.store_anniversary,
    'estoque_disponivel', case when can_stock then v_has_stock end,
    'estoque_parado', case when can_stock and v_has_stock then coalesce((select jsonb_agg(x order by x.valor_custo desc nulls last) from (
        select p.id, p.name as nome, p.sku, b.name as marca, p.category as categoria, sum(sl.quantity)::int as qtd, p.cost_price as custo, p.sale_price as preco,
               round(sum(sl.quantity) * p.cost_price, 2) as valor_custo,
               (select max((s.sold_at at time zone o.timezone)::date) from sale_items si join sales s on s.id = si.sale_id where si.product_id = p.id and s.status = 'concluida') as ultima_venda,
               case when p.cost_price is not null and p.sale_price > 0 then round(100 * (p.sale_price - p.cost_price) / p.sale_price, 1) end as margem_pct,
               case when p.cost_price is not null and p.sale_price > 0
                    then greatest(0, round(100 * (1 - p.cost_price / (p.sale_price * (1 - o.marketing_min_margin_pct / 100))), 1)) end as desconto_maximo_pct,
               (select count(distinct s.customer_id) from sale_items si join sales s on s.id = si.sale_id
                 where s.org_id = p_org and s.status = 'concluida' and s.customer_id is not null and si.brand_id = p.brand_id
                   and s.sold_at >= now() - interval '365 days') as clientes_da_marca
          from products p join stock_levels sl on sl.product_id = p.id and sl.quantity > 0 left join brands b on b.id = p.brand_id
         where p.org_id = p_org and p.active
         group by p.id, b.name
        having coalesce((select max((s.sold_at at time zone o.timezone)::date) from sale_items si join sales s on s.id = si.sale_id
                          where si.product_id = p.id and s.status = 'concluida'), p.created_at::date) < t - o.stale_stock_days
         limit 40) x), '[]'::jsonb) end,
    'marcas_paradas', case when can_stock and v_has_stock then coalesce((select jsonb_agg(x order by x.valor_custo desc) from (
        select b.name as marca, count(distinct p.id) produtos, sum(sl.quantity)::int qtd, round(sum(sl.quantity * p.cost_price), 2) valor_custo
          from products p join stock_levels sl on sl.product_id = p.id and sl.quantity > 0 join brands b on b.id = p.brand_id
         where p.org_id = p_org and not exists (select 1 from sale_items si join sales s on s.id = si.sale_id
                 where si.product_id = p.id and s.status = 'concluida' and s.sold_at >= now() - make_interval(days => o.stale_stock_days))
         group by b.name having sum(sl.quantity * p.cost_price) > 0 order by 4 desc limit 10) x), '[]'::jsonb) end,
    'meta', case when can_sales then jsonb_build_object('meta', v_goal, 'realizado', v_month -> 'faturamento', 'margem_pct', v_month -> 'margem_contribuicao_pct',
        'desconto_medio_pct', v_month -> 'desconto_medio_pct',
        'dias_restantes', (select count(*) from open_days(p_org, null, t, me)), 'dias_mes', (select count(*) from open_days(p_org, null, m, me))) end,
    'caixa_30d', v_cash,
    'plano', case when v_plan.id is not null then jsonb_build_object('id', v_plan.id, 'title', v_plan.title, 'budget', v_plan.budget, 'comprometido', v_committed,
        'inicio', v_plan.period_start, 'fim', plan_period_end(v_plan.period_type, v_plan.period_start)) end,
    'publico', case when can_crm then jsonb_build_object(
        'clientes', (select count(*) from customers where org_id = p_org and anonymized_at is null),
        'com_consentimento', (select count(*) from customers where org_id = p_org and anonymized_at is null and marketing_consent),
        'inativos_90d', (select count(*) from customers c where c.org_id = p_org and c.anonymized_at is null
            and exists (select 1 from sales s where s.customer_id = c.id and s.status = 'concluida')
            and not exists (select 1 from sales s where s.customer_id = c.id and s.status = 'concluida' and s.sold_at >= now() - interval '90 days'))) end,
    'campanhas_vigentes', coalesce((select jsonb_agg(jsonb_build_object('name', name, 'starts_on', starts_on, 'ends_on', ends_on, 'conditions', commercial_conditions, 'max_discount_pct', max_discount_pct))
        from campaigns where org_id = p_org and stage in ('agendada','em_andamento') and starts_on <= t + 30 and (ends_on is null or ends_on >= t)), '[]'::jsonb),
    'colecoes', case when has_perm(p_org, 'compras', 'view') then coalesce((select jsonb_agg(jsonb_build_object('name', name, 'launch_date', launch_date) order by launch_date)
        from collections where org_id = p_org and launch_date between t and t + 60 and status <> 'cancelada'), '[]'::jsonb) end,
    'vip', jsonb_build_object('ultimo_envio', (select max(sent_at) from vip_messages where org_id = p_org and status = 'enviado'),
        'proximos', (select count(*) from vip_messages where org_id = p_org and status in ('rascunho','em_aprovacao','aprovado') and planned_at between now() and now() + interval '7 days')),
    'posts_7d', (select count(*) from editorial_posts where org_id = p_org and status not in ('cancelado','reprovado') and scheduled_at between now() and now() + interval '7 days'),
    'entregas_atrasadas', (select count(*) from influencer_deliverables where org_id = p_org and status = 'pendente' and due_date < t),
    'campanhas_sem_analise', (select count(*) from campaigns where org_id = p_org and stage = 'finalizada' and coalesce(ends_on, starts_on) < t - 7),
    'trafego_abaixo_equilibrio', coalesce((select jsonb_agg(jsonb_build_object('name', ac.name, 'gasto', x.spend, 'receita', x.revenue)) from ad_campaigns ac
        join (select ad_campaign_id, sum(spend) spend, sum(revenue) revenue from ad_results where org_id = p_org and period_end >= t - 30 group by 1) x on x.ad_campaign_id = ac.id
        where ac.org_id = p_org and ac.status in ('ativa','pausada')), '[]'::jsonb)
  );
end $$;

revoke execute on function public.seed_marketing_permissions(uuid) from public;
do $$ begin if exists (select 1 from pg_roles where rolname = 'anon') then
  execute 'revoke execute on function public.seed_marketing_permissions(uuid) from anon, authenticated';
  execute 'revoke execute on function public.get_campaign_results(uuid), public.get_marketing_overview(uuid), public.get_marketing_radar(uuid) from anon';
end if; end $$;
