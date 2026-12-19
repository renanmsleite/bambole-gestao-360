-- =====================================================================
-- v0.22.0 — Chaves de API para IAs e automações (Claude, ChatGPT, Muse, n8n…)
--
-- Cada chave é um "usuário de integração" próprio: um usuário do Supabase Auth
-- com vínculo (memberships.is_api) e exceções de permissão (member_permissions)
-- iguais às marcadas na chave. Assim TODA leitura e escrita feita pela IA passa
-- pelo mesmo RLS, pelas mesmas funções e pela mesma auditoria de uma pessoa
-- com essas permissões. A chave em si nunca é guardada: só o hash SHA-256.
-- =====================================================================

alter table public.memberships add column if not exists is_api boolean not null default false;

create table public.api_keys (
  id              uuid primary key default gen_random_uuid(),
  org_id          uuid not null references public.organizations(id) on delete cascade,
  name            text not null check (char_length(name) between 2 and 60),
  client          text not null default 'outra' check (client in ('claude', 'chatgpt', 'muse', 'n8n', 'outra')),
  key_prefix      text not null check (key_prefix ~ '^bmb_[A-Za-z0-9]{6}$'),
  key_hash        text not null unique check (key_hash ~ '^[0-9a-f]{64}$'),
  bot_user_id     uuid not null unique references auth.users(id) on delete cascade,
  membership_id   uuid references public.memberships(id) on delete set null,
  created_by      uuid references auth.users(id) on delete set null,
  created_at      timestamptz not null default now(),
  expires_at      timestamptz,
  last_used_at    timestamptz,
  request_count   bigint not null default 0,
  revoked_at      timestamptz,
  revoked_by      uuid references auth.users(id) on delete set null
);
create index api_keys_org_idx on public.api_keys(org_id, created_at desc);

-- Senha do usuário de integração e sessão em cache (cifradas pelo servidor). Sem políticas: só o service role lê.
create table public.api_key_secrets (
  key_id              uuid primary key references public.api_keys(id) on delete cascade,
  password_enc        text not null check (password_enc like 'enc:v1:%'),
  session_enc         text check (session_enc is null or session_enc like 'enc:v1:%'),
  session_expires_at  timestamptz,
  updated_at          timestamptz not null default now()
);

-- Registro de uso (o que cada IA chamou, quando e com que resultado).
create table public.api_key_requests (
  id          bigint generated always as identity primary key,
  org_id      uuid not null references public.organizations(id) on delete cascade,
  key_id      uuid not null references public.api_keys(id) on delete cascade,
  at          timestamptz not null default now(),
  channel     text not null check (channel in ('rest', 'mcp')),
  method      text not null,
  target      text not null,
  status      integer not null,
  duration_ms integer
);
create index api_key_requests_key_idx on public.api_key_requests(key_id, at desc);
create index api_key_requests_org_idx on public.api_key_requests(org_id, at desc);

alter table public.api_keys enable row level security;
alter table public.api_key_secrets enable row level security;
alter table public.api_key_requests enable row level security;

create policy api_keys_select on public.api_keys for select to authenticated using (has_perm(org_id, 'integracoes', 'view'));
create policy api_key_requests_select on public.api_key_requests for select to authenticated using (has_perm(org_id, 'integracoes', 'view'));
-- Escrita somente pelas funções abaixo (security definer) e pelo servidor (service role).

-- ---------------------------------------------------------------------
-- Vínculos de integração: só mudam pelas funções de chave (ou pelo servidor).
-- A exceção é a cascata de uma unidade excluída (unit_id vira nulo).
-- ---------------------------------------------------------------------
create or replace function public.tg_api_membership_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or current_setting('app.api_keys', true) = 'on' then
    return coalesce(new, old);
  end if;
  if tg_op = 'DELETE' then
    if old.is_api and exists (select 1 from organizations where id = old.org_id) then
      raise exception 'Vínculos de IA são removidos revogando a chave em Configurações › IAs e API.' using errcode = '42501';
    end if;
    return old;
  end if;
  if tg_op = 'INSERT' then
    if new.is_api then raise exception 'Vínculos de IA são criados apenas pelas chaves de API.' using errcode = '42501'; end if;
    return new;
  end if;
  if new.is_api is distinct from old.is_api then
    raise exception 'Não é possível mudar o tipo do vínculo.' using errcode = '42501';
  end if;
  if old.is_api and (to_jsonb(new) - 'unit_id' - 'updated_at') is distinct from (to_jsonb(old) - 'unit_id' - 'updated_at') then
    raise exception 'As permissões de uma IA são alteradas em Configurações › IAs e API.' using errcode = '42501';
  end if;
  return new;
end $$;

create trigger memberships_api_guard before insert or update or delete on public.memberships
  for each row execute function public.tg_api_membership_guard();

create or replace function public.tg_api_member_permissions_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or current_setting('app.api_keys', true) = 'on' then
    return coalesce(new, old);
  end if;
  if exists (select 1 from memberships where id = coalesce(new.membership_id, old.membership_id) and is_api) then
    raise exception 'As permissões de uma IA são alteradas em Configurações › IAs e API.' using errcode = '42501';
  end if;
  return coalesce(new, old);
end $$;

create trigger member_permissions_api_guard before insert or update or delete on public.member_permissions
  for each row execute function public.tg_api_member_permissions_guard();

-- ---------------------------------------------------------------------
-- Aplica as permissões pedidas a um vínculo de IA.
-- Regra: a IA nunca recebe mais do que quem configura a chave tem, e nunca
-- administra acessos (usuários e integrações), para não criar outras chaves
-- nem ampliar as próprias permissões.
-- p_perms: {"financeiro": {"view": true, "create": false, ...}, ...}
-- ---------------------------------------------------------------------
create or replace function public.api_key_apply_permissions(p_org uuid, p_membership uuid, p_perms jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  c record; f jsonb; v boolean; n_granted int := 0;
  acts text[] := array['view', 'create', 'edit', 'delete', 'export'];
  a text; flags jsonb;
begin
  if jsonb_typeof(coalesce(p_perms, '{}'::jsonb)) <> 'object' then
    raise exception 'Permissões inválidas.' using errcode = '22023';
  end if;
  perform set_config('app.api_keys', 'on', true);
  for c in select key from permission_catalog loop
    f := coalesce(p_perms -> c.key, '{}'::jsonb);
    flags := '{}'::jsonb;
    foreach a in array acts loop
      v := coalesce((f ->> a)::boolean, false)
           and c.key not in ('configuracoes.usuarios', 'integracoes')
           and has_perm(p_org, c.key, a::perm_action);
      flags := flags || jsonb_build_object(a, v);
    end loop;
    -- Qualquer ação exige "ver".
    if (flags ->> 'create')::boolean or (flags ->> 'edit')::boolean or (flags ->> 'delete')::boolean or (flags ->> 'export')::boolean then
      flags := flags || jsonb_build_object('view', has_perm(p_org, c.key, 'view') and c.key not in ('configuracoes.usuarios', 'integracoes'));
      if not (flags ->> 'view')::boolean then flags := jsonb_build_object('view', false, 'create', false, 'edit', false, 'delete', false, 'export', false); end if;
    end if;
    if (flags ->> 'view')::boolean then n_granted := n_granted + 1; end if;
    insert into member_permissions (membership_id, permission_key, can_view, can_create, can_edit, can_delete, can_export)
    values (p_membership, c.key, (flags ->> 'view')::boolean, (flags ->> 'create')::boolean, (flags ->> 'edit')::boolean,
            (flags ->> 'delete')::boolean, (flags ->> 'export')::boolean)
    on conflict (membership_id, permission_key) do update set
      can_view = excluded.can_view, can_create = excluded.can_create, can_edit = excluded.can_edit,
      can_delete = excluded.can_delete, can_export = excluded.can_export;
  end loop;
  perform set_config('app.api_keys', '', true);
  return jsonb_build_object('modulos_liberados', n_granted);
end $$;
revoke execute on function public.api_key_apply_permissions(uuid, uuid, jsonb) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- Registra uma chave nova. Chamada pelo servidor COM a sessão de quem cria
-- (auth.uid() = criador), depois de criar o usuário de integração no Auth.
-- ---------------------------------------------------------------------
create or replace function public.api_key_register(
  p_org uuid, p_bot uuid, p_name text, p_client text, p_prefix text, p_hash text, p_perms jsonb, p_expires timestamptz default null
) returns uuid language plpgsql security definer set search_path = public as $$
declare v_m uuid; v_id uuid; v_name text := trim(coalesce(p_name, ''));
begin
  if auth.uid() is null then raise exception 'Sessão obrigatória.' using errcode = '42501'; end if;
  if not has_perm(p_org, 'integracoes', 'edit') then
    raise exception 'Você não tem permissão para criar chaves de API.' using errcode = '42501';
  end if;
  if exists (select 1 from api_keys where bot_user_id = p_bot) or exists (select 1 from memberships where user_id = p_bot) then
    raise exception 'Usuário de integração inválido.' using errcode = '22023';
  end if;
  if not exists (select 1 from auth.users where id = p_bot and raw_user_meta_data ->> 'api_bot' = 'true') then
    raise exception 'Usuário de integração inválido.' using errcode = '22023';
  end if;
  if p_expires is not null and p_expires <= now() then
    raise exception 'A validade precisa ser uma data futura.' using errcode = '22023';
  end if;

  perform set_config('app.api_keys', 'on', true);
  insert into memberships (org_id, user_id, role, unit_id, job_title, active, is_api)
  values (p_org, p_bot, 'colaborador', null, left('IA · ' || v_name, 80), true, true)
  returning id into v_m;
  perform set_config('app.api_keys', '', true);

  insert into api_keys (org_id, name, client, key_prefix, key_hash, bot_user_id, membership_id, created_by, expires_at)
  values (p_org, v_name, coalesce(nullif(p_client, ''), 'outra'), p_prefix, p_hash, p_bot, v_m, auth.uid(), p_expires)
  returning id into v_id;

  perform api_key_apply_permissions(p_org, v_m, p_perms);
  return v_id;
end $$;
revoke execute on function public.api_key_register(uuid, uuid, text, text, text, text, jsonb, timestamptz) from public, anon;
grant execute on function public.api_key_register(uuid, uuid, text, text, text, text, jsonb, timestamptz) to authenticated;

-- Altera as permissões de uma chave ativa.
create or replace function public.api_key_set_permissions(p_key uuid, p_perms jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare k api_keys;
begin
  select * into k from api_keys where id = p_key;
  if not found or not has_perm(k.org_id, 'integracoes', 'edit') then
    raise exception 'Você não tem permissão para alterar esta chave.' using errcode = '42501';
  end if;
  if k.revoked_at is not null then raise exception 'Esta chave já foi revogada.' using errcode = '22023'; end if;
  return api_key_apply_permissions(k.org_id, k.membership_id, p_perms);
end $$;
revoke execute on function public.api_key_set_permissions(uuid, jsonb) from public, anon;
grant execute on function public.api_key_set_permissions(uuid, jsonb) to authenticated;

-- Revoga: a chave para de funcionar na hora e o vínculo da IA é desativado.
create or replace function public.api_key_revoke(p_key uuid)
returns void language plpgsql security definer set search_path = public as $$
declare k api_keys;
begin
  select * into k from api_keys where id = p_key;
  if not found or not has_perm(k.org_id, 'integracoes', 'edit') then
    raise exception 'Você não tem permissão para revogar esta chave.' using errcode = '42501';
  end if;
  if k.revoked_at is not null then return; end if;
  update api_keys set revoked_at = now(), revoked_by = auth.uid() where id = p_key;
  perform set_config('app.api_keys', 'on', true);
  update memberships set active = false where id = k.membership_id;
  perform set_config('app.api_keys', '', true);
  delete from api_key_secrets where key_id = p_key;
end $$;
revoke execute on function public.api_key_revoke(uuid) from public, anon;
grant execute on function public.api_key_revoke(uuid) to authenticated;

-- ---------------------------------------------------------------------
-- Mapa do banco para a IA: tabelas, colunas e funções que ela pode chamar.
-- Só para quem tem vínculo ativo; não revela dados, só a estrutura.
-- ---------------------------------------------------------------------
create or replace function public.api_schema(p_table text default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare r jsonb;
begin
  if not exists (select 1 from memberships where user_id = auth.uid() and active) then
    raise exception 'Sem acesso.' using errcode = '42501';
  end if;
  if p_table is not null then
    if p_table in ('api_key_secrets', 'integration_secrets', 'ecommerce_credentials', 'ecommerce_oauth_states', 'calendar_feed_tokens')
       or not exists (select 1 from information_schema.tables where table_schema = 'public' and table_name = p_table and table_type = 'BASE TABLE') then
      raise exception 'Tabela não encontrada: %', p_table using errcode = 'P0002';
    end if;
    select jsonb_build_object(
      'tabela', p_table,
      'descricao', obj_description(format('public.%I', p_table)::regclass, 'pg_class'),
      'colunas', coalesce(jsonb_agg(jsonb_build_object(
        'nome', c.column_name,
        'tipo', case when c.data_type = 'USER-DEFINED' then c.udt_name else c.data_type end,
        'obrigatoria', c.is_nullable = 'NO' and c.column_default is null,
        'padrao', c.column_default is not null,
        'valores', (select jsonb_agg(e.enumlabel order by e.enumsortorder) from pg_type t join pg_enum e on e.enumtypid = t.oid
                     where c.data_type = 'USER-DEFINED' and t.typname = c.udt_name)
      ) order by c.ordinal_position), '[]'::jsonb))
    into r
    from information_schema.columns c
    where c.table_schema = 'public' and c.table_name = p_table;
    return r;
  end if;

  select jsonb_build_object(
    'tabelas', (select coalesce(jsonb_agg(t.table_name order by t.table_name), '[]'::jsonb)
                  from information_schema.tables t
                 where t.table_schema = 'public' and t.table_type = 'BASE TABLE'
                   and t.table_name not in ('api_key_secrets', 'integration_secrets', 'ecommerce_credentials', 'ecommerce_oauth_states', 'calendar_feed_tokens')),
    'funcoes', (select coalesce(jsonb_agg(distinct jsonb_build_object('nome', p.proname, 'argumentos', pg_get_function_arguments(p.oid))), '[]'::jsonb)
                  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                 where n.nspname = 'public' and p.prokind = 'f'
                   and p.proname not like 'tg\_%' and p.proname not like 'api\_key\_%'
                   and has_function_privilege('authenticated', p.oid, 'execute')
                   and pg_get_function_result(p.oid) <> 'trigger'))
  into r;
  return r;
end $$;
revoke execute on function public.api_schema(text) from public, anon;
grant execute on function public.api_schema(text) to authenticated;

-- Contador de uso (servidor).
create or replace function public.api_key_touch(p_key uuid, p_channel text, p_method text, p_target text, p_status int, p_ms int)
returns void language sql security definer set search_path = public as $$
  update api_keys set last_used_at = now(), request_count = request_count + 1 where id = p_key;
  insert into api_key_requests (org_id, key_id, channel, method, target, status, duration_ms)
  select org_id, id, p_channel, left(p_method, 10), left(p_target, 300), p_status, p_ms from api_keys where id = p_key;
$$;
revoke execute on function public.api_key_touch(uuid, text, text, text, int, int) from public, anon, authenticated;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    execute 'grant execute on function public.api_key_touch(uuid, text, text, text, int, int) to service_role';
    execute 'grant select, insert, update, delete on public.api_keys, public.api_key_secrets, public.api_key_requests to service_role';
  end if;
end $$;
