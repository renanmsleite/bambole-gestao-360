-- =====================================================================
-- Bambolê - Gestão 360° — 0024: Central de integrações
-- =====================================================================
-- Estado das conexões (nunca "conectada" sem verificação real feita pelo
-- servidor), segredos cifrados fora do alcance dos usuários, histórico de
-- execuções, caixa de entrada de webhooks com idempotência, mapa de
-- registros externos (anti-duplicidade), mapeamentos de importação,
-- liquidações de cartão (conciliação) e dados sincronizados de Instagram,
-- Meta Ads e Canva.
-- =====================================================================

insert into public.permission_catalog (key, module, label, description, sort_order) values
  ('integracoes', 'configuracoes', 'Central de integrações', 'Conectar, configurar, sincronizar e importar dados de sistemas externos', 175)
on conflict (key) do nothing;

create or replace function public.seed_integration_permissions(p_org uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  insert into role_permissions (org_id, role, permission_key, can_view, can_create, can_edit, can_delete, can_export) values
    (p_org, 'administrador', 'integracoes', true, true, true, true, true)
  on conflict (org_id, role, permission_key) do nothing;
end $$;
do $$ declare o uuid; begin for o in select id from public.organizations loop perform public.seed_integration_permissions(o); end loop; end $$;
create or replace function public.tg_org_integration_seed() returns trigger language plpgsql security definer set search_path = public as $$
begin perform seed_integration_permissions(new.id); return new; end $$;
create trigger organizations_integration_seed after insert on public.organizations for each row execute function public.tg_org_integration_seed();

-- ---------------------------------------------------------------------
-- Conexões
-- ---------------------------------------------------------------------
create table public.integration_connections (
  org_id                uuid not null references public.organizations(id) on delete cascade,
  provider              text not null check (provider in ('erp','ecommerce','whatsapp','instagram','meta_ads','google_drive','google_calendar','canva','bancos','adquirentes','claude','imagens','n8n')),
  status                text not null default 'nao_configurada' check (status in ('nao_configurada','aguardando_autorizacao','conectada','erro','desativada')),
  account_label         text check (account_label is null or char_length(account_label) <= 160),
  config                jsonb not null default '{}',
  cursor                jsonb not null default '{}',
  auto_sync             boolean not null default false,
  last_sync_at          timestamptz,
  last_success_at       timestamptz,
  last_error            text check (last_error is null or char_length(last_error) <= 500),
  last_error_at         timestamptz,
  consecutive_failures  integer not null default 0,
  next_retry_at         timestamptz,
  connected_at          timestamptz,
  connected_by          uuid references auth.users(id) on delete set null,
  updated_at            timestamptz not null default now(),
  primary key (org_id, provider),
  check (jsonb_typeof(config) = 'object' and jsonb_typeof(cursor) = 'object')
);

-- Pessoas só ajustam configurações, sincronização automática e podem desativar/desconectar.
-- "conectada", "erro", cursores e carimbos de sincronização só o servidor grava, depois de verificar de verdade.
create or replace function public.tg_integration_guard() returns trigger language plpgsql as $$
begin
  if auth.uid() is null then new.updated_at := now(); return new; end if;
  if tg_op = 'INSERT' then
    if new.status <> 'nao_configurada' or new.cursor <> '{}'::jsonb or new.last_sync_at is not null or new.last_success_at is not null or new.connected_at is not null then
      raise exception 'Uma integração só fica conectada depois da verificação feita pelo servidor.';
    end if;
  else
    if new.status is distinct from old.status and new.status not in ('desativada','nao_configurada') then
      raise exception 'Uma integração só fica conectada depois da verificação feita pelo servidor.';
    end if;
    if new.status = 'nao_configurada' and old.status <> 'nao_configurada' then
      new.connected_at := null; new.account_label := null; new.cursor := '{}'; new.consecutive_failures := 0; new.next_retry_at := null;
    elsif (new.cursor, new.last_sync_at, new.last_success_at, new.last_error, new.last_error_at, new.consecutive_failures, new.next_retry_at, new.connected_at, new.connected_by, new.account_label)
          is distinct from (old.cursor, old.last_sync_at, old.last_success_at, old.last_error, old.last_error_at, old.consecutive_failures, old.next_retry_at, old.connected_at, old.connected_by, old.account_label) then
      raise exception 'Estes campos são atualizados apenas pelas sincronizações.';
    end if;
  end if;
  new.updated_at := now();
  return new;
end $$;
create trigger integration_connections_guard before insert or update on public.integration_connections for each row execute function public.tg_integration_guard();
create trigger integration_connections_audit after insert or update or delete on public.integration_connections for each row execute function public.tg_audit();

-- Segredos cifrados (AES-256-GCM no servidor). Sem políticas: nenhum usuário lê ou grava direto.
create table public.integration_secrets (
  org_id      uuid not null references public.organizations(id) on delete cascade,
  provider    text not null,
  name        text not null check (name ~ '^[a-z_]{2,40}$'),
  ciphertext  text not null check (ciphertext like 'enc:v1:%'),
  hint        text check (hint is null or char_length(hint) <= 12),
  expires_at  timestamptz,
  updated_by  uuid references auth.users(id) on delete set null,
  updated_at  timestamptz not null default now(),
  primary key (org_id, provider, name)
);

-- ---------------------------------------------------------------------
-- Execuções, webhooks, anti-duplicidade e mapeamentos
-- ---------------------------------------------------------------------
create table public.integration_runs (
  id            uuid primary key default gen_random_uuid(),
  org_id        uuid not null references public.organizations(id) on delete cascade,
  provider      text not null,
  kind          text not null check (kind in ('sincronizacao','importacao','exportacao','webhook','teste','autorizacao','conciliacao')),
  trigger_type  text not null default 'manual' check (trigger_type in ('manual','agendada','webhook','retentativa')),
  status        text not null default 'executando' check (status in ('executando','sucesso','parcial','erro','ignorado')),
  attempt       smallint not null default 1,
  stats         jsonb not null default '{}',
  message       text check (message is null or char_length(message) <= 500),
  error         text check (error is null or char_length(error) <= 1000),
  file_name     text,
  started_at    timestamptz not null default now(),
  finished_at   timestamptz,
  created_by    uuid references auth.users(id) on delete set null
);
create index integration_runs_org on public.integration_runs(org_id, provider, started_at desc);

create table public.integration_events (
  id               uuid primary key default gen_random_uuid(),
  org_id           uuid not null references public.organizations(id) on delete cascade,
  provider         text not null,
  idempotency_key  text not null check (char_length(idempotency_key) between 1 and 200),
  event_type       text not null check (char_length(event_type) between 1 and 80),
  payload          jsonb not null default '{}',
  status           text not null default 'recebido' check (status in ('recebido','processado','ignorado','erro')),
  attempts         integer not null default 0,
  error            text check (error is null or char_length(error) <= 1000),
  result           jsonb,
  received_at      timestamptz not null default now(),
  processed_at     timestamptz,
  unique (org_id, provider, idempotency_key)
);
create index integration_events_pending on public.integration_events(org_id, status, received_at);

create table public.integration_record_map (
  org_id        uuid not null references public.organizations(id) on delete cascade,
  provider      text not null,
  entity        text not null,
  external_id   text not null check (char_length(external_id) between 1 and 200),
  internal_id   uuid,
  content_hash  text,
  first_seen_at timestamptz not null default now(),
  last_seen_at  timestamptz not null default now(),
  primary key (org_id, provider, entity, external_id)
);

create table public.integration_import_mappings (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references public.organizations(id) on delete cascade,
  provider    text not null,
  target      text not null check (target in ('vendas','produtos','clientes','extrato','liquidacoes_cartao','lancamentos')),
  name        text not null check (char_length(name) between 2 and 80),
  mapping     jsonb not null check (jsonb_typeof(mapping) = 'object'),
  created_by  uuid default auth.uid() references auth.users(id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (org_id, provider, target, name)
);

-- ---------------------------------------------------------------------
-- Operadoras de cartão: liquidações importadas e conciliação com os recebíveis
-- ---------------------------------------------------------------------
create table public.card_settlements (
  id                uuid primary key default gen_random_uuid(),
  org_id            uuid not null references public.organizations(id) on delete cascade,
  acquirer          text not null check (char_length(acquirer) between 2 and 60),
  external_key      text not null check (char_length(external_key) between 4 and 200),
  sale_date         date,
  payment_date      date not null,
  gross             numeric(14,2),
  fee               numeric(14,2),
  net               numeric(14,2) not null,
  nsu               text,
  authorization_code text,
  brand             text,
  installment       smallint,
  installments      smallint,
  kind              text not null default 'outro' check (kind in ('credito','debito','pix','outro')),
  match_status      text not null default 'pendente' check (match_status in ('pendente','conciliado','divergente','sem_correspondencia','baixado')),
  matched_entry_id  uuid references public.financial_entries(id) on delete set null,
  difference        numeric(14,2),
  run_id            uuid references public.integration_runs(id) on delete set null,
  created_at        timestamptz not null default now(),
  unique (org_id, acquirer, external_key)
);
create index card_settlements_org on public.card_settlements(org_id, payment_date);

-- Concilia liquidações pendentes com recebíveis em aberto: mesma data de pagamento (±2 dias), mesma operadora quando
-- o título tem operadora e valor (líquido, bruto ou bruto − taxa) dentro de R$ 0,05. Cada título casa com uma única liquidação.
create or replace function public.card_settlements_match(p_org uuid)
returns jsonb language plpgsql security invoker set search_path = public as $$
declare s record; e record; v_ok int := 0; v_div int := 0; v_none int := 0;
begin
  if not has_perm(p_org, 'financeiro', 'edit') then raise exception 'Sem permissão.' using errcode = '42501'; end if;
  for s in select * from card_settlements where org_id = p_org and match_status in ('pendente','sem_correspondencia') order by payment_date, net desc loop
    select fe.id, fe.amount - coalesce(fe.paid_amount, 0) as open_amount into e
      from financial_entries fe left join card_acquirers ca on ca.id = fe.acquirer_id
     where fe.org_id = p_org and fe.kind = 'receber' and fe.status in ('pendente','parcial')
       and fe.payment_method in ('cartao_credito','cartao_debito','pix')
       and fe.due_date between s.payment_date - 2 and s.payment_date + 2
       and (fe.acquirer_id is null or lower(ca.name) = lower(s.acquirer))
       and not exists (select 1 from card_settlements x where x.matched_entry_id = fe.id and x.id <> s.id and x.match_status in ('conciliado','divergente','baixado'))
       and (abs(fe.amount - coalesce(fe.paid_amount, 0) - s.net) <= 0.05 or abs(fe.amount - coalesce(fe.paid_amount, 0) - coalesce(s.gross, -1)) <= 0.05
            or abs(fe.amount - coalesce(fe.paid_amount, 0) - (coalesce(s.gross, 0) - coalesce(s.fee, 0))) <= 0.05)
     order by abs(fe.due_date - s.payment_date), abs(fe.amount - coalesce(fe.paid_amount, 0) - s.net)
     limit 1;
    if e.id is null then
      update card_settlements set match_status = 'sem_correspondencia', matched_entry_id = null, difference = null where id = s.id; v_none := v_none + 1;
    elsif abs(e.open_amount - s.net) <= 0.05 then
      update card_settlements set match_status = 'conciliado', matched_entry_id = e.id, difference = 0 where id = s.id; v_ok := v_ok + 1;
    else
      update card_settlements set match_status = 'divergente', matched_entry_id = e.id, difference = round(s.net - e.open_amount, 2) where id = s.id; v_div := v_div + 1;
    end if;
  end loop;
  return jsonb_build_object('conciliados', v_ok, 'divergentes', v_div, 'sem_correspondencia', v_none);
end $$;

-- ---------------------------------------------------------------------
-- Dados sincronizados
-- ---------------------------------------------------------------------
create table public.instagram_media (
  org_id          uuid not null references public.organizations(id) on delete cascade,
  media_id        text not null,
  media_type      text,
  media_product   text,
  caption         text check (caption is null or char_length(caption) <= 2200),
  permalink       text,
  posted_at       timestamptz,
  like_count      integer,
  comments_count  integer,
  insights        jsonb not null default '{}',
  synced_at       timestamptz not null default now(),
  primary key (org_id, media_id)
);
create index instagram_media_posted on public.instagram_media(org_id, posted_at desc);
create table public.instagram_account_daily (
  org_id   uuid not null references public.organizations(id) on delete cascade,
  day      date not null,
  metrics  jsonb not null default '{}',
  primary key (org_id, day)
);
create table public.canva_designs (
  org_id       uuid not null references public.organizations(id) on delete cascade,
  design_id    text not null,
  title        text,
  thumbnail_url text,
  edit_url     text,
  view_url     text,
  page_count   integer,
  remote_updated_at timestamptz,
  synced_at    timestamptz not null default now(),
  primary key (org_id, design_id)
);
alter table public.ad_campaigns add column external_id text;
create unique index ad_campaigns_external on public.ad_campaigns(org_id, platform, external_id) where external_id is not null;
create unique index calendar_events_google on public.calendar_events(org_id, google_event_id) where google_event_id is not null;

-- ---------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------
alter table public.integration_connections enable row level security;
create policy integration_connections_select on public.integration_connections for select to authenticated using (has_perm(org_id, 'integracoes', 'view'));
create policy integration_connections_insert on public.integration_connections for insert to authenticated with check (has_perm(org_id, 'integracoes', 'edit'));
create policy integration_connections_update on public.integration_connections for update to authenticated using (has_perm(org_id, 'integracoes', 'edit')) with check (has_perm(org_id, 'integracoes', 'edit'));

alter table public.integration_secrets enable row level security;  -- sem políticas: só o servidor (service role)

alter table public.integration_runs enable row level security;
create policy integration_runs_select on public.integration_runs for select to authenticated using (has_perm(org_id, 'integracoes', 'view'));
alter table public.integration_events enable row level security;
create policy integration_events_select on public.integration_events for select to authenticated using (has_perm(org_id, 'integracoes', 'view'));
alter table public.integration_record_map enable row level security;
create policy integration_record_map_select on public.integration_record_map for select to authenticated using (has_perm(org_id, 'integracoes', 'view'));

alter table public.integration_import_mappings enable row level security;
create policy integration_mappings_select on public.integration_import_mappings for select to authenticated using (is_member(org_id));
create policy integration_mappings_insert on public.integration_import_mappings for insert to authenticated with check (is_member(org_id));
create policy integration_mappings_update on public.integration_import_mappings for update to authenticated using (is_member(org_id) and (created_by = auth.uid() or has_perm(org_id, 'integracoes', 'edit')));
create policy integration_mappings_delete on public.integration_import_mappings for delete to authenticated using (is_member(org_id) and (created_by = auth.uid() or has_perm(org_id, 'integracoes', 'delete')));

alter table public.card_settlements enable row level security;
create policy card_settlements_select on public.card_settlements for select to authenticated using (has_perm(org_id, 'financeiro', 'view'));
create policy card_settlements_insert on public.card_settlements for insert to authenticated with check (has_perm(org_id, 'financeiro', 'create'));
create policy card_settlements_update on public.card_settlements for update to authenticated using (has_perm(org_id, 'financeiro', 'edit')) with check (has_perm(org_id, 'financeiro', 'edit'));
create policy card_settlements_delete on public.card_settlements for delete to authenticated using (has_perm(org_id, 'financeiro', 'delete') and match_status <> 'baixado');

alter table public.instagram_media enable row level security;
create policy instagram_media_select on public.instagram_media for select to authenticated using (has_perm(org_id, 'marketing', 'view'));
alter table public.instagram_account_daily enable row level security;
create policy instagram_daily_select on public.instagram_account_daily for select to authenticated using (has_perm(org_id, 'marketing', 'view'));
alter table public.canva_designs enable row level security;
create policy canva_designs_select on public.canva_designs for select to authenticated using (has_perm(org_id, 'marketing', 'view'));

create trigger integration_import_mappings_updated_at before update on public.integration_import_mappings for each row execute function public.tg_set_updated_at();
revoke execute on function public.seed_integration_permissions(uuid) from public;

-- ---------------------------------------------------------------------
-- Ingestão de eventos assinados (ERP, n8n): executa com as permissões de quem
-- autorizou a integração. Se essa pessoa perdeu acesso, o evento é recusado.
-- Só o servidor (service role) chama; nunca usuários.
-- ---------------------------------------------------------------------
create or replace function public.integration_ingest(p_org uuid, p_provider text, p_type text, p_data jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_user uuid; v_unit uuid; r jsonb; v_id uuid;
begin
  if auth.uid() is not null then raise exception 'Uso restrito ao servidor.' using errcode = '42501'; end if;
  if p_provider not in ('erp','n8n') then raise exception 'Origem não aceita eventos.'; end if;
  select connected_by into v_user from integration_connections where org_id = p_org and provider = p_provider and status in ('conectada','aguardando_autorizacao');
  if v_user is null then raise exception 'Integração não configurada.'; end if;
  if not exists (select 1 from memberships where org_id = p_org and user_id = v_user and active) then
    raise exception 'Quem autorizou a integração não faz mais parte da empresa. Gere uma nova chave.';
  end if;
  perform set_config('request.jwt.claim.sub', v_user::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_user, 'role', 'authenticated')::text, true);
  v_unit := coalesce(nullif(p_data ->> 'unit_id', '')::uuid, (select id from units where org_id = p_org order by created_at limit 1));
  if p_type = 'vendas.importar' then
    if jsonb_typeof(p_data -> 'vendas') <> 'array' then raise exception 'Envie "vendas" como lista.'; end if;
    r := import_sales(p_org, v_unit, p_data -> 'vendas', coalesce(p_data -> 'opcoes', '{}'::jsonb) || jsonb_build_object('source', 'api', 'provider', p_provider));
  elsif p_type = 'produtos.importar' then
    if jsonb_typeof(p_data -> 'produtos') <> 'array' then raise exception 'Envie "produtos" como lista.'; end if;
    r := import_products(p_org, v_unit, p_data -> 'produtos', coalesce(p_data ->> 'modo', 'criar_atualizar'), coalesce(p_data ->> 'estoque', 'ignorar'), 'erp', null);
  elsif p_type = 'clientes.importar' then
    if jsonb_typeof(p_data -> 'clientes') <> 'array' then raise exception 'Envie "clientes" como lista.'; end if;
    r := import_customers(p_org, p_data -> 'clientes', 'mesclar', null);
  elsif p_type = 'tarefa.criar' then
    if not has_perm(p_org, 'agenda', 'create') then raise exception 'Quem autorizou a integração não pode criar tarefas.' using errcode = '42501'; end if;
    if char_length(coalesce(p_data ->> 'titulo', '')) < 3 then raise exception 'Informe o título da tarefa.'; end if;
    insert into tasks (org_id, title, description, due_date, priority, source, module, created_by)
    values (p_org, left(p_data ->> 'titulo', 200), left(p_data ->> 'descricao', 4000), nullif(p_data ->> 'prazo', '')::date,
            coalesce(nullif(p_data ->> 'prioridade', ''), 'media')::task_priority, 'modulo', p_provider, v_user)
    returning id into v_id;
    r := jsonb_build_object('tarefa_id', v_id);
  else
    raise exception 'Evento não suportado: %', p_type;
  end if;
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', '', true);
  return r;
end $$;
revoke execute on function public.integration_ingest(uuid, text, text, jsonb) from public, anon, authenticated;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    execute 'grant execute on function public.integration_ingest(uuid, text, text, jsonb) to service_role';
  end if;
end $$;
