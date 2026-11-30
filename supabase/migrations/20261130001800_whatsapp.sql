-- =====================================================================
-- 0018: Central de atendimento e relacionamento por WhatsApp
-- Atendimentos com funil, mensagens (manuais ou pela API oficial), notas,
-- etiquetas, respostas rápidas, templates, distribuição, janela de 24h,
-- consentimento, campanhas de reativação (só consentidos), recuperação e
-- painel. Nenhum envio acontece sem pessoa autorizada e integração válida.
-- Segredos da API ficam só em variáveis de ambiente do servidor.
-- =====================================================================

insert into public.permission_catalog (key, module, label, description, sort_order) values
  ('whatsapp.todos',     'whatsapp', 'Ver todos os atendimentos', 'Sem esta permissão, a pessoa vê só os atendimentos dela e os não atribuídos', 61),
  ('whatsapp.campanhas', 'whatsapp', 'Campanhas de WhatsApp',     'Criar (create) e aprovar (edit) campanhas de reativação', 62),
  ('whatsapp.config',    'whatsapp', 'Configuração do WhatsApp',  'Templates aprovados, distribuição e dados da conta', 63)
on conflict (key) do nothing;

create or replace function public.seed_whatsapp_permissions(p_org uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  insert into role_permissions (org_id, role, permission_key, can_view, can_create, can_edit, can_delete, can_export) values
    (p_org, 'administrador', 'whatsapp.todos', true, true, true, true, true),
    (p_org, 'administrador', 'whatsapp.campanhas', true, true, true, true, true),
    (p_org, 'administrador', 'whatsapp.config', true, true, true, true, true),
    (p_org, 'marketing',     'whatsapp.todos', true, false, false, false, true),
    (p_org, 'marketing',     'whatsapp.campanhas', true, true, false, false, true),
    (p_org, 'vendedor',      'whatsapp.campanhas', true, false, false, false, false)
  on conflict (org_id, role, permission_key) do nothing;
  insert into role_permissions (org_id, role, permission_key, can_view, can_create, can_edit, can_delete, can_export)
  values (p_org, 'vendedor', 'whatsapp', true, true, true, false, false)
  on conflict (org_id, role, permission_key) do update set can_edit = true;
end $$;
do $$ declare o uuid; begin for o in select id from public.organizations loop perform public.seed_whatsapp_permissions(o); end loop; end $$;
create or replace function public.tg_org_whatsapp_seed() returns trigger language plpgsql security definer set search_path = public as $$
begin perform seed_whatsapp_permissions(new.id); return new; end $$;
create trigger organizations_whatsapp_seed after insert on public.organizations for each row execute function public.tg_org_whatsapp_seed();

alter table public.organizations
  add column wa_assignment_mode    text not null default 'manual' check (wa_assignment_mode in ('manual','menor_carga')),
  add column wa_recovery_days      integer not null default 2 check (wa_recovery_days between 1 and 30),
  add column wa_response_target_min integer not null default 15 check (wa_response_target_min between 1 and 1440);
alter table public.sellers add column wa_available boolean not null default true;

-- Dados NÃO secretos da conta (token, app secret e verify token ficam em variáveis de ambiente)
create table public.wa_settings (
  org_id             uuid primary key references public.organizations(id) on delete cascade,
  business_name      text,
  display_phone      text,
  phone_number_id    text,
  waba_id            text,
  webhook_verified_at timestamptz,
  last_webhook_at    timestamptz,
  notes              text,
  updated_at         timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Atendimentos (cada atendimento é uma oportunidade com funil)
-- ---------------------------------------------------------------------
create table public.wa_conversations (
  id                 uuid primary key default gen_random_uuid(),
  org_id             uuid not null references public.organizations(id) on delete cascade,
  unit_id            uuid references public.units(id) on delete set null,
  customer_id        uuid references public.customers(id) on delete set null,
  phone_digits       text check (phone_digits is null or phone_digits ~ '^[0-9]{10,15}$'),
  contact_name       text,
  origin             text not null default 'manual' check (origin in ('manual','api')),
  status             text not null default 'aberto' check (status in ('aberto','encerrado')),
  stage              text not null default 'novo_contato' check (stage in ('novo_contato','em_atendimento','identificacao','produtos_apresentados','aguardando_resposta','negociacao','venda_concluida','venda_perdida','pos_venda')),
  assigned_user_id   uuid references auth.users(id) on delete set null,
  interest           text,
  product_ids        uuid[] not null default '{}',
  estimated_value    numeric(12,2) check (estimated_value is null or estimated_value >= 0),
  next_contact_on    date,
  lost_reason        text check (lost_reason is null or lost_reason in ('preco','sem_tamanho','sem_estoque','sem_resposta','comprou_concorrente','frete_prazo','so_pesquisando','nao_gostou','pagamento','outro')),
  lost_notes         text,
  sale_id            uuid references public.sales(id) on delete set null,
  first_inbound_at   timestamptz,
  first_response_at  timestamptz,
  last_inbound_at    timestamptz,
  last_outbound_at   timestamptz,
  last_message_at    timestamptz,
  last_preview       text,
  unread             integer not null default 0,
  closed_at          timestamptz,
  created_by         uuid default auth.uid() references auth.users(id) on delete set null,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  check (stage <> 'venda_perdida' or lost_reason is not null)
);
create unique index wa_conversations_open_phone on public.wa_conversations(org_id, phone_digits) where status = 'aberto' and phone_digits is not null;
create index wa_conversations_list on public.wa_conversations(org_id, status, last_message_at desc nulls last);
create index wa_conversations_customer on public.wa_conversations(customer_id);
create index wa_conversations_assignee on public.wa_conversations(assigned_user_id) where status = 'aberto';

create table public.wa_stage_history (
  id               uuid primary key default gen_random_uuid(),
  org_id           uuid not null references public.organizations(id) on delete cascade,
  conversation_id  uuid not null references public.wa_conversations(id) on delete cascade,
  from_stage       text, to_stage text not null,
  changed_by       uuid default auth.uid() references auth.users(id) on delete set null,
  changed_at       timestamptz not null default now()
);
create index wa_stage_history_conv on public.wa_stage_history(conversation_id, changed_at);

create table public.wa_messages (
  id               uuid primary key default gen_random_uuid(),
  org_id           uuid not null references public.organizations(id) on delete cascade,
  conversation_id  uuid not null references public.wa_conversations(id) on delete cascade,
  direction        text not null check (direction in ('in','out')),
  source           text not null default 'manual' check (source in ('manual','api')),
  kind             text not null default 'text' check (kind in ('text','template','image','document','audio','video','sticker','location','contacts','interactive','reaction','unsupported')),
  body             text,
  template_id      uuid,
  media_id         text,
  wa_message_id    text,
  status           text not null default 'registrada' check (status in ('registrada','enviando','enviada','entregue','lida','falhou','recebida')),
  error            text,
  sent_at          timestamptz not null default now(),
  sent_by          uuid default auth.uid() references auth.users(id) on delete set null,
  created_at       timestamptz not null default now()
);
create unique index wa_messages_wamid on public.wa_messages(org_id, wa_message_id) where wa_message_id is not null;
create index wa_messages_conv on public.wa_messages(conversation_id, sent_at);

create table public.wa_notes (
  id               uuid primary key default gen_random_uuid(),
  org_id           uuid not null references public.organizations(id) on delete cascade,
  conversation_id  uuid not null references public.wa_conversations(id) on delete cascade,
  body             text not null check (char_length(body) between 1 and 4000),
  created_by       uuid default auth.uid() references auth.users(id) on delete set null,
  created_at       timestamptz not null default now()
);

create table public.wa_labels (
  id      uuid primary key default gen_random_uuid(),
  org_id  uuid not null references public.organizations(id) on delete cascade,
  name    text not null check (char_length(name) between 1 and 40),
  color   text not null default 'neutral' check (color in ('neutral','info','success','warning','danger','accent')),
  unique (org_id, name)
);
create table public.wa_conversation_labels (
  conversation_id uuid not null references public.wa_conversations(id) on delete cascade,
  label_id        uuid not null references public.wa_labels(id) on delete cascade,
  org_id          uuid not null references public.organizations(id) on delete cascade,
  primary key (conversation_id, label_id)
);

create table public.wa_quick_replies (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null references public.organizations(id) on delete cascade,
  shortcut   text not null check (shortcut ~ '^/[a-z0-9_-]{2,30}$'),
  title      text not null check (char_length(title) between 2 and 80),
  body       text not null check (char_length(body) between 2 and 1024),
  category   text,
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (org_id, shortcut)
);

-- Templates (modelos de mensagem). Só "aprovado" (na Meta) pode ser usado fora da janela de 24h.
create table public.wa_templates (
  id                uuid primary key default gen_random_uuid(),
  org_id            uuid not null references public.organizations(id) on delete cascade,
  name              text not null check (name ~ '^[a-z0-9_]+$' and char_length(name) <= 512),
  language          text not null default 'pt_BR',
  category          text not null check (category in ('marketing','utility','authentication')),
  header_text       text check (header_text is null or char_length(header_text) <= 60),
  body              text not null check (char_length(body) between 1 and 1024),
  footer_text       text check (footer_text is null or char_length(footer_text) <= 60),
  buttons           jsonb not null default '[]'::jsonb,
  example_values    text[] not null default '{}',
  status            text not null default 'rascunho' check (status in ('rascunho','em_analise','aprovado','rejeitado','pausado','desativado')),
  meta_template_id  text,
  rejection_reason  text,
  approved_by       uuid references auth.users(id) on delete set null,
  approved_at       timestamptz,
  created_by        uuid default auth.uid() references auth.users(id) on delete set null,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  unique (org_id, name, language)
);
alter table public.wa_messages add constraint wa_messages_template_fk foreign key (template_id) references public.wa_templates(id) on delete set null;

create or replace function public.wa_template_vars(p_body text) returns int language sql immutable as $$
  select coalesce(max((m[1])::int), 0) from regexp_matches(coalesce(p_body, ''), '[{][{]([0-9]+)[}][}]', 'g') as m
$$;

create or replace function public.tg_wa_template_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'aprovado' and (tg_op = 'INSERT' or old.status <> 'aprovado') then
    -- Pela sincronização com a Meta (service role) ou por quem configura, informando o id do template na Meta
    if auth.uid() is not null and not has_perm(new.org_id, 'whatsapp.config', 'edit') then
      raise exception 'Somente quem configura o WhatsApp marca templates como aprovados.' using errcode = '42501';
    end if;
    if coalesce(trim(new.meta_template_id), '') = '' then
      raise exception 'Informe o ID do template aprovado no Gerenciador do WhatsApp (Meta).' using errcode = '22023';
    end if;
    new.approved_by := auth.uid(); new.approved_at := now();
  end if;
  -- Template aprovado não muda de texto: alterar exige nova aprovação na Meta
  if tg_op = 'UPDATE' and old.status = 'aprovado' and (new.body, new.header_text, new.footer_text, new.category, new.buttons) is distinct from (old.body, old.header_text, old.footer_text, old.category, old.buttons) then
    raise exception 'Template aprovado não pode ser editado. Crie uma nova versão e envie para aprovação.' using errcode = '22023';
  end if;
  if cardinality(new.example_values) < wa_template_vars(new.body) and new.status in ('em_analise','aprovado') then
    raise exception 'Informe exemplos para as % variáveis do texto.', wa_template_vars(new.body) using errcode = '22023';
  end if;
  new.updated_at := now();
  return new;
end $$;
create trigger wa_templates_guard before insert or update on public.wa_templates for each row execute function public.tg_wa_template_guard();

-- ---------------------------------------------------------------------
-- Regras do atendimento
-- ---------------------------------------------------------------------
create or replace function public.wa_visible(p_conversation uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from wa_conversations c where c.id = p_conversation and has_perm(c.org_id, 'whatsapp', 'view')
                  and (has_perm(c.org_id, 'whatsapp.todos', 'view') or c.assigned_user_id is null or c.assigned_user_id = auth.uid()))
$$;

create or replace function public.tg_wa_conversation()
returns trigger language plpgsql security definer set search_path = public as $$
declare o organizations; v_user uuid;
begin
  if tg_op = 'INSERT' then
    -- Vincula o cliente pelo telefone
    if new.customer_id is null and new.phone_digits is not null then
      select id into new.customer_id from customers where org_id = new.org_id and anonymized_at is null
         and right(phone_digits, 11) = right(new.phone_digits, 11) limit 1;
    end if;
    if new.contact_name is null and new.customer_id is not null then select name into new.contact_name from customers where id = new.customer_id; end if;
    -- Distribuição automática por menor carga entre vendedores disponíveis com usuário
    select * into o from organizations where id = new.org_id;
    if new.assigned_user_id is null and o.wa_assignment_mode = 'menor_carga' then
      select s.user_id into v_user from sellers s
       where s.org_id = new.org_id and s.active and s.wa_available and s.user_id is not null
         and exists (select 1 from memberships m where m.org_id = s.org_id and m.user_id = s.user_id and m.active)
       order by (select count(*) from wa_conversations c where c.org_id = s.org_id and c.assigned_user_id = s.user_id and c.status = 'aberto'), s.name
       limit 1;
      new.assigned_user_id := v_user;
    end if;
  else
    if new.stage is distinct from old.stage then
      insert into wa_stage_history (org_id, conversation_id, from_stage, to_stage) values (new.org_id, new.id, old.stage, new.stage);
      if new.stage <> 'venda_perdida' then new.lost_reason := null; new.lost_notes := null; end if;
    end if;
    if new.status = 'encerrado' and old.status = 'aberto' then new.closed_at := now(); end if;
    if new.status = 'aberto' and old.status = 'encerrado' then new.closed_at := null; end if;
  end if;
  new.updated_at := now();
  return new;
end $$;
create trigger wa_conversations_biu before insert or update on public.wa_conversations for each row execute function public.tg_wa_conversation();

create or replace function public.tg_wa_conversation_first_stage()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into wa_stage_history (org_id, conversation_id, from_stage, to_stage, changed_by) values (new.org_id, new.id, null, new.stage, new.created_by);
  return null;
end $$;
create trigger wa_conversations_ai after insert on public.wa_conversations for each row execute function public.tg_wa_conversation_first_stage();

-- Mensagem atualiza o atendimento (janela de 24h, tempo de resposta, não lidas) e trata pedido de descadastro
create or replace function public.tg_wa_message()
returns trigger language plpgsql security definer set search_path = public as $$
declare c wa_conversations; v_kw text;
begin
  select * into c from wa_conversations where id = new.conversation_id for update;
  if new.org_id <> c.org_id then raise exception 'Organização inválida.' using errcode = '42501'; end if;
  if new.direction = 'in' then
    update wa_conversations set last_inbound_at = greatest(coalesce(last_inbound_at, new.sent_at), new.sent_at),
           first_inbound_at = coalesce(first_inbound_at, new.sent_at), unread = unread + 1,
           last_message_at = greatest(coalesce(last_message_at, new.sent_at), new.sent_at), last_preview = left(coalesce(new.body, '[' || new.kind || ']'), 140),
           status = 'aberto'
     where id = c.id;
    v_kw := upper(trim(regexp_replace(coalesce(new.body, ''), '[^[:alpha:]]', '', 'g')));
    if c.customer_id is not null and v_kw in ('SAIR','PARAR','STOP','CANCELAR','DESCADASTRAR','NAOQUEROMAIS') then
      insert into customer_consents (org_id, customer_id, channel, purpose, granted, source, evidence)
      values (c.org_id, c.customer_id, 'whatsapp', 'marketing', false, 'whatsapp', 'Pedido de descadastro por mensagem: "' || left(new.body, 60) || '"');
    end if;
  else
    update wa_conversations set last_outbound_at = greatest(coalesce(last_outbound_at, new.sent_at), new.sent_at), unread = 0,
           first_response_at = case when first_response_at is null and first_inbound_at is not null and new.sent_at >= first_inbound_at then new.sent_at else first_response_at end,
           last_message_at = greatest(coalesce(last_message_at, new.sent_at), new.sent_at), last_preview = left(coalesce(new.body, '[' || new.kind || ']'), 140),
           stage = case when stage = 'novo_contato' then 'em_atendimento' else stage end
     where id = c.id;
  end if;
  return new;
end $$;
create trigger wa_messages_ai after insert on public.wa_messages for each row execute function public.tg_wa_message();

-- Pode enviar pela API? Janela de 24h, template aprovado e consentimento para marketing
create or replace function public.wa_can_send(p_conversation uuid, p_template uuid default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare c wa_conversations; t wa_templates; v_window boolean; v_consent boolean; v_optout boolean;
begin
  select * into c from wa_conversations where id = p_conversation;
  if not found or not wa_visible(p_conversation) then return jsonb_build_object('ok', false, 'reason', 'Atendimento não encontrado.'); end if;
  if c.phone_digits is null then return jsonb_build_object('ok', false, 'reason', 'Atendimento sem telefone.'); end if;
  v_window := c.last_inbound_at is not null and c.last_inbound_at > now() - interval '24 hours';
  select granted into v_consent from customer_consents where customer_id = c.customer_id and channel = 'whatsapp' and purpose = 'marketing' order by recorded_at desc limit 1;
  v_optout := coalesce(v_consent, true) = false;
  if p_template is null then
    if not v_window then
      return jsonb_build_object('ok', false, 'window_open', false, 'needs_template', true,
        'reason', 'Fora da janela de 24 horas desde a última mensagem do cliente: só é possível enviar um template aprovado.');
    end if;
    return jsonb_build_object('ok', true, 'window_open', true, 'window_ends_at', c.last_inbound_at + interval '24 hours');
  end if;
  select * into t from wa_templates where id = p_template and org_id = c.org_id;
  if not found or t.status <> 'aprovado' then return jsonb_build_object('ok', false, 'reason', 'Template não aprovado na Meta.'); end if;
  if t.category = 'marketing' and (c.customer_id is null or v_consent is distinct from true) then
    return jsonb_build_object('ok', false, 'window_open', v_window, 'reason', case when v_optout then 'O cliente pediu para não receber ofertas.' else 'Template de marketing exige consentimento registrado do cliente para WhatsApp.' end);
  end if;
  return jsonb_build_object('ok', true, 'window_open', v_window, 'template', t.name, 'category', t.category);
end $$;

-- Registro do envio feito pela API (chamado pela rota do servidor depois da resposta da Meta)
create or replace function public.wa_record_outbound(p_conversation uuid, p_body text, p_template uuid, p_wamid text, p_status text, p_error text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare c wa_conversations; v uuid; chk jsonb;
begin
  select * into c from wa_conversations where id = p_conversation;
  if not found or not wa_visible(p_conversation) or not has_perm(c.org_id, 'whatsapp', 'create') then raise exception 'Sem permissão.' using errcode = '42501'; end if;
  chk := wa_can_send(p_conversation, p_template);
  if not (chk ->> 'ok')::boolean and p_status <> 'falhou' then raise exception '%', chk ->> 'reason' using errcode = '22023'; end if;
  insert into wa_messages (org_id, conversation_id, direction, source, kind, body, template_id, wa_message_id, status, error)
  values (c.org_id, p_conversation, 'out', 'api', case when p_template is null then 'text' else 'template' end, p_body, p_template, p_wamid, p_status, p_error)
  returning id into v;
  return v;
end $$;

-- ---------------------------------------------------------------------
-- Ingestão do webhook oficial (somente service role, após validar a assinatura no servidor)
-- payload: corpo do webhook da WhatsApp Cloud API
-- ---------------------------------------------------------------------
create or replace function public.wa_ingest_webhook(p_org uuid, p jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare e jsonb; ch jsonb; m jsonb; st jsonb; ct jsonb; v_conv uuid; v_phone text; v_name text; n_in int := 0; n_st int := 0; v_body text; v_kind text;
begin
  for e in select * from jsonb_array_elements(coalesce(p -> 'entry', '[]'::jsonb)) loop
    for ch in select * from jsonb_array_elements(coalesce(e -> 'changes', '[]'::jsonb)) loop
      continue when ch ->> 'field' <> 'messages';
      for m in select * from jsonb_array_elements(coalesce(ch -> 'value' -> 'messages', '[]'::jsonb)) loop
        continue when exists (select 1 from wa_messages where org_id = p_org and wa_message_id = m ->> 'id');
        v_phone := regexp_replace(m ->> 'from', '\D', '', 'g');
        select ctt -> 'profile' ->> 'name' into v_name from jsonb_array_elements(coalesce(ch -> 'value' -> 'contacts', '[]'::jsonb)) ctt where ctt ->> 'wa_id' = m ->> 'from' limit 1;
        select id into v_conv from wa_conversations where org_id = p_org and phone_digits = v_phone and status = 'aberto';
        if v_conv is null then
          insert into wa_conversations (org_id, phone_digits, contact_name, origin, created_by) values (p_org, v_phone, v_name, 'api', null) returning id into v_conv;
        end if;
        v_kind := coalesce(m ->> 'type', 'unsupported');
        if v_kind not in ('text','image','document','audio','video','sticker','location','contacts','interactive','reaction') then v_kind := 'unsupported'; end if;
        v_body := coalesce(m -> 'text' ->> 'body', m -> 'image' ->> 'caption', m -> 'document' ->> 'caption', m -> 'video' ->> 'caption',
                           m -> 'interactive' -> 'button_reply' ->> 'title', m -> 'interactive' -> 'list_reply' ->> 'title', m -> 'button' ->> 'text', m -> 'reaction' ->> 'emoji');
        insert into wa_messages (org_id, conversation_id, direction, source, kind, body, media_id, wa_message_id, status, sent_at, sent_by)
        values (p_org, v_conv, 'in', 'api', v_kind, v_body, coalesce(m -> 'image' ->> 'id', m -> 'document' ->> 'id', m -> 'audio' ->> 'id', m -> 'video' ->> 'id'),
                m ->> 'id', 'recebida', to_timestamp((m ->> 'timestamp')::bigint), null);
        n_in := n_in + 1;
      end loop;
      for st in select * from jsonb_array_elements(coalesce(ch -> 'value' -> 'statuses', '[]'::jsonb)) loop
        update wa_messages set status = case st ->> 'status' when 'sent' then 'enviada' when 'delivered' then 'entregue' when 'read' then 'lida' when 'failed' then 'falhou' else status end,
               error = coalesce(st -> 'errors' -> 0 ->> 'title', error)
         where org_id = p_org and wa_message_id = st ->> 'id'
           and not (status = 'lida' and st ->> 'status' in ('sent','delivered'));
        n_st := n_st + 1;
      end loop;
    end loop;
  end loop;
  insert into wa_settings (org_id, last_webhook_at) values (p_org, now()) on conflict (org_id) do update set last_webhook_at = now();
  return jsonb_build_object('mensagens', n_in, 'status', n_st);
end $$;

-- ---------------------------------------------------------------------
-- Campanhas de reativação / pós-venda / recuperação (somente consentidos)
-- ---------------------------------------------------------------------
create table public.wa_campaigns (
  id             uuid primary key default gen_random_uuid(),
  org_id         uuid not null references public.organizations(id) on delete cascade,
  name           text not null check (char_length(name) between 2 and 120),
  kind           text not null check (kind in ('reativacao','pos_venda','recuperacao','oferta','relacionamento')),
  audience       jsonb not null default '{}'::jsonb,
  template_id    uuid references public.wa_templates(id) on delete set null,
  message_text   text,
  campaign_id    uuid references public.campaigns(id) on delete set null,
  status         text not null default 'rascunho' check (status in ('rascunho','aguardando_aprovacao','aprovada','em_execucao','concluida','cancelada')),
  excluded_no_consent integer not null default 0,
  approved_by    uuid references auth.users(id) on delete set null,
  approved_at    timestamptz,
  created_by     uuid default auth.uid() references auth.users(id) on delete set null,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  check (template_id is not null or coalesce(trim(message_text), '') <> '')
);
create table public.wa_campaign_recipients (
  campaign_id   uuid not null references public.wa_campaigns(id) on delete cascade,
  customer_id   uuid not null references public.customers(id) on delete cascade,
  org_id        uuid not null references public.organizations(id) on delete cascade,
  status        text not null default 'pendente' check (status in ('pendente','enviado_manual','enviado_api','falhou','respondeu','removido')),
  sent_at       timestamptz,
  sent_by       uuid references auth.users(id) on delete set null,
  message_id    uuid references public.wa_messages(id) on delete set null,
  primary key (campaign_id, customer_id)
);

create or replace function public.tg_wa_campaign_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status in ('aprovada','em_execucao') and (tg_op = 'INSERT' or old.status not in ('aprovada','em_execucao')) then
    if not has_perm(new.org_id, 'whatsapp.campanhas', 'edit') then raise exception 'Somente quem aprova campanhas pode aprová-las.' using errcode = '42501'; end if;
    if new.template_id is not null and not exists (select 1 from wa_templates where id = new.template_id and status = 'aprovado') then
      raise exception 'O template escolhido não está aprovado na Meta.' using errcode = '22023';
    end if;
    new.approved_by := coalesce(new.approved_by, auth.uid()); new.approved_at := coalesce(new.approved_at, now());
  end if;
  if tg_op = 'UPDATE' and old.status in ('aprovada','em_execucao','concluida') and (new.message_text, new.template_id, new.audience) is distinct from (old.message_text, old.template_id, old.audience) then
    raise exception 'Campanha aprovada não pode ter texto, template ou público alterados.' using errcode = '22023';
  end if;
  new.updated_at := now();
  return new;
end $$;
create trigger wa_campaigns_guard before insert or update on public.wa_campaigns for each row execute function public.tg_wa_campaign_guard();

-- Define o público: só entram clientes com consentimento atual para WhatsApp (ofertas) e telefone válido
create or replace function public.wa_set_recipients(p_campaign uuid, p_customers uuid[])
returns jsonb language plpgsql security definer set search_path = public as $$
declare c wa_campaigns; v_ok int; v_total int := coalesce(cardinality(p_customers), 0);
begin
  select * into c from wa_campaigns where id = p_campaign for update;
  if not found or not has_perm(c.org_id, 'whatsapp.campanhas', 'create') then raise exception 'Sem permissão.' using errcode = '42501'; end if;
  if c.status not in ('rascunho','aguardando_aprovacao') then raise exception 'Público só pode ser alterado antes da aprovação.' using errcode = '22023'; end if;
  delete from wa_campaign_recipients where campaign_id = p_campaign;
  insert into wa_campaign_recipients (campaign_id, customer_id, org_id)
  select p_campaign, cu.id, c.org_id from customers cu
   where cu.id = any(p_customers) and cu.org_id = c.org_id and cu.anonymized_at is null
     and length(coalesce(cu.phone_digits, '')) between 10 and 13
     and (select granted from customer_consents cc where cc.customer_id = cu.id and cc.channel = 'whatsapp' and cc.purpose = 'marketing' order by recorded_at desc limit 1) is true;
  get diagnostics v_ok = row_count;
  update wa_campaigns set excluded_no_consent = v_total - v_ok where id = p_campaign;
  return jsonb_build_object('incluidos', v_ok, 'excluidos', v_total - v_ok);
end $$;

-- Marca envio manual (feito pela vendedora no próprio WhatsApp) de campanha aprovada
create or replace function public.wa_mark_recipient(p_campaign uuid, p_customer uuid, p_status text)
returns void language plpgsql security definer set search_path = public as $$
declare c wa_campaigns;
begin
  select * into c from wa_campaigns where id = p_campaign;
  if not found or not has_perm(c.org_id, 'whatsapp', 'create') then raise exception 'Sem permissão.' using errcode = '42501'; end if;
  if c.status not in ('aprovada','em_execucao') and p_status in ('enviado_manual','enviado_api') then raise exception 'Campanha ainda não aprovada.' using errcode = '22023'; end if;
  if p_status not in ('enviado_manual','respondeu','removido','pendente','falhou') then raise exception 'Situação inválida.' using errcode = '22023'; end if;
  update wa_campaign_recipients set status = p_status, sent_at = case when p_status = 'enviado_manual' then now() else sent_at end,
         sent_by = case when p_status = 'enviado_manual' then auth.uid() else sent_by end
   where campaign_id = p_campaign and customer_id = p_customer;
  if not found then raise exception 'Cliente fora do público da campanha.' using errcode = '22023'; end if;
  if p_status = 'enviado_manual' then
    update wa_campaigns set status = 'em_execucao' where id = p_campaign and status = 'aprovada';
    insert into customer_interactions (org_id, customer_id, channel, kind, summary)
    values (c.org_id, p_customer, 'whatsapp', 'oferta', 'Campanha "' || c.name || '" enviada manualmente');
  end if;
end $$;

-- ---------------------------------------------------------------------
-- Painel e recuperação
-- ---------------------------------------------------------------------
create or replace function public.get_wa_dashboard(p_org uuid, p_from date, p_to date)
returns jsonb language plpgsql stable security invoker set search_path = public as $$
declare tz text; v_from timestamptz; v_to timestamptz; can_sales boolean := has_perm(p_org, 'comercial', 'view') or has_perm(p_org, 'vendas', 'view');
begin
  if not has_perm(p_org, 'whatsapp', 'view') then raise exception 'Sem permissão.' using errcode = '42501'; end if;
  select timezone into tz from organizations where id = p_org;
  v_from := (p_from::timestamp at time zone tz); v_to := ((p_to + 1)::timestamp at time zone tz);
  return (
  with c as (select * from wa_conversations where org_id = p_org and created_at >= v_from and created_at < v_to),
  resp as (select c.*, extract(epoch from (first_response_at - first_inbound_at)) / 60 mins from c where first_response_at is not null and first_inbound_at is not null),
  wa_sales as (
    select s.id, s.total, s.salesperson_id from sales s left join sales_channels ch on ch.id = s.channel_id
     where s.org_id = p_org and s.status = 'concluida' and s.sold_at >= v_from and s.sold_at < v_to and can_sales
       and (ch.kind = 'whatsapp' or exists (select 1 from wa_conversations w where w.sale_id = s.id))
  )
  select jsonb_build_object(
    'atendimentos', (select count(*) from c),
    'por_origem', jsonb_build_object('api', (select count(*) from c where origin = 'api'), 'manual', (select count(*) from c where origin = 'manual')),
    'tempo_medio_resposta_min', (select round(avg(mins)::numeric, 1) from resp),
    'dentro_da_meta_pct', (select round(100.0 * count(*) filter (where mins <= (select wa_response_target_min from organizations where id = p_org)) / nullif(count(*), 0), 1) from resp),
    'medidos', (select count(*) from resp),
    'concluidas', (select count(*) from c where stage in ('venda_concluida','pos_venda')),
    'perdidas', (select count(*) from c where stage = 'venda_perdida'),
    'conversao_pct', (select round(100.0 * count(*) filter (where stage in ('venda_concluida','pos_venda')) / nullif(count(*) filter (where stage in ('venda_concluida','pos_venda','venda_perdida')), 0), 1) from c),
    'conversao_total_pct', (select round(100.0 * count(*) filter (where stage in ('venda_concluida','pos_venda')) / nullif(count(*), 0), 1) from c),
    'vendas_whatsapp', case when can_sales then (select jsonb_build_object('quantidade', count(*), 'valor', coalesce(round(sum(total), 2), 0)) from wa_sales) end,
    'valor_em_negociacao', (select coalesce(round(sum(estimated_value), 2), 0) from wa_conversations where org_id = p_org and status = 'aberto' and stage in ('produtos_apresentados','aguardando_resposta','negociacao')),
    'pendentes', (select count(*) from wa_conversations where org_id = p_org and status = 'aberto' and last_inbound_at is not null and (last_outbound_at is null or last_inbound_at > last_outbound_at)),
    'sem_responsavel', (select count(*) from wa_conversations where org_id = p_org and status = 'aberto' and assigned_user_id is null),
    'abertos', (select count(*) from wa_conversations where org_id = p_org and status = 'aberto'),
    'funil', (select jsonb_object_agg(stage, n) from (select stage, count(*) n from wa_conversations where org_id = p_org and (status = 'aberto' or created_at >= v_from) group by 1) x),
    'motivos_perda', coalesce((select jsonb_agg(jsonb_build_object('motivo', lost_reason, 'n', n) order by n desc) from (select lost_reason, count(*) n from c where stage = 'venda_perdida' group by 1) x), '[]'::jsonb),
    'por_vendedor', coalesce((select jsonb_agg(x order by x.atendimentos desc) from (
        select c.assigned_user_id user_id, coalesce((select name from sellers where org_id = p_org and user_id = c.assigned_user_id limit 1), (select coalesce(full_name, email) from profiles where id = c.assigned_user_id), 'Sem responsável') nome,
               count(*) atendimentos, count(*) filter (where stage in ('venda_concluida','pos_venda')) vendas, count(*) filter (where stage = 'venda_perdida') perdidas,
               round(100.0 * count(*) filter (where stage in ('venda_concluida','pos_venda')) / nullif(count(*) filter (where stage in ('venda_concluida','pos_venda','venda_perdida')), 0), 1) conversao_pct,
               round(avg(extract(epoch from (first_response_at - first_inbound_at)) / 60)::numeric, 1) resposta_min,
               case when can_sales then coalesce(round(sum((select total from sales where id = c.sale_id and status = 'concluida')), 2), 0) end valor_vendas
          from c group by c.assigned_user_id) x), '[]'::jsonb)
  ));
end $$;

create or replace function public.get_wa_recovery(p_org uuid)
returns jsonb language plpgsql stable security invoker set search_path = public as $$
declare d int;
begin
  if not has_perm(p_org, 'whatsapp', 'view') then raise exception 'Sem permissão.' using errcode = '42501'; end if;
  select wa_recovery_days into d from organizations where id = p_org;
  return coalesce((select jsonb_agg(x order by x.estimated_value desc nulls last, x.parado_dias desc) from (
    select c.id, c.contact_name, c.phone_digits, c.customer_id, c.stage, c.interest, c.estimated_value, c.assigned_user_id, c.last_inbound_at, c.next_contact_on,
           (extract(epoch from now() - coalesce(c.last_message_at, c.updated_at)) / 86400)::int parado_dias,
           c.last_inbound_at is not null and c.last_inbound_at > now() - interval '24 hours' janela_aberta,
           (select granted from customer_consents cc where cc.customer_id = c.customer_id and cc.channel = 'whatsapp' and cc.purpose = 'marketing' order by recorded_at desc limit 1) consentimento
      from wa_conversations c
     where c.org_id = p_org and c.status = 'aberto' and c.stage in ('identificacao','produtos_apresentados','aguardando_resposta','negociacao')
       and wa_visible(c.id)
       and (coalesce(c.last_message_at, c.updated_at) < now() - make_interval(days => d) or c.next_contact_on <= (now() at time zone 'America/Sao_Paulo')::date)
  ) x), '[]'::jsonb);
end $$;

-- ---------------------------------------------------------------------
-- LGPD: anonimizar também apaga conversas do cliente
-- ---------------------------------------------------------------------
create or replace function public.anonymize_customer(p_customer uuid)
returns void language plpgsql security invoker set search_path = public as $$
begin
  update customers
     set name = 'Cliente anonimizado', phone = null, email = null, instagram = null, city = null, notes = null, marketing_consent = false,
         preferred_brand_ids = '{}', usual_sizes = '{}', interest_categories = '{}', preferred_contact = null, anonymized_at = now()
   where id = p_customer;
  if not found then raise exception 'Cliente não encontrado ou sem permissão.' using errcode = 'P0002'; end if;
  delete from customer_children where customer_id = p_customer;
  update customer_interactions set summary = 'Registro anonimizado', outcome = null where customer_id = p_customer;
  perform wa_anonymize_customer(p_customer);
end $$;
create or replace function public.wa_anonymize_customer(p_customer uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from customers where id = p_customer and anonymized_at is not null) then return; end if;
  update wa_messages set body = case when body is null then null else '[anonimizado]' end, media_id = null
   where conversation_id in (select id from wa_conversations where customer_id = p_customer);
  update wa_notes set body = '[anonimizado]' where conversation_id in (select id from wa_conversations where customer_id = p_customer);
  update wa_conversations set contact_name = null, phone_digits = null, interest = null, lost_notes = null, last_preview = null, status = 'encerrado'
   where customer_id = p_customer;
end $$;

-- ---------------------------------------------------------------------
-- RLS e auditoria
-- ---------------------------------------------------------------------
alter table public.wa_conversations enable row level security;
create policy wa_conversations_select on public.wa_conversations for select to authenticated
  using (has_perm(org_id, 'whatsapp', 'view') and (has_perm(org_id, 'whatsapp.todos', 'view') or assigned_user_id is null or assigned_user_id = auth.uid()));
create policy wa_conversations_insert on public.wa_conversations for insert to authenticated
  with check (has_perm(org_id, 'whatsapp', 'create') and origin = 'manual');
create policy wa_conversations_update on public.wa_conversations for update to authenticated
  using (has_perm(org_id, 'whatsapp', 'edit') and (has_perm(org_id, 'whatsapp.todos', 'edit') or assigned_user_id is null or assigned_user_id = auth.uid()))
  with check (has_perm(org_id, 'whatsapp', 'edit') and (has_perm(org_id, 'whatsapp.todos', 'edit') or assigned_user_id is null or assigned_user_id = auth.uid()));

do $$ declare t text; begin
  foreach t in array array['wa_messages','wa_notes','wa_stage_history','wa_conversation_labels'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy %I_select on public.%I for select to authenticated using (public.wa_visible(conversation_id))', t, t);
  end loop;
end $$;
-- Mensagens: só registro manual pelo usuário (envio pela API passa por wa_record_outbound; recebidas pelo webhook)
create policy wa_messages_insert on public.wa_messages for insert to authenticated
  with check (public.wa_visible(conversation_id) and public.has_perm(org_id, 'whatsapp', 'create') and source = 'manual' and status = 'registrada' and wa_message_id is null);
create policy wa_notes_insert on public.wa_notes for insert to authenticated with check (public.wa_visible(conversation_id) and public.has_perm(org_id, 'whatsapp', 'create'));
create policy wa_notes_delete on public.wa_notes for delete to authenticated using (created_by = auth.uid());
create policy wa_conversation_labels_insert on public.wa_conversation_labels for insert to authenticated with check (public.wa_visible(conversation_id) and public.has_perm(org_id, 'whatsapp', 'edit'));
create policy wa_conversation_labels_delete on public.wa_conversation_labels for delete to authenticated using (public.wa_visible(conversation_id) and public.has_perm(org_id, 'whatsapp', 'edit'));

do $$ declare t text; begin
  foreach t in array array['wa_labels','wa_quick_replies'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy %I_select on public.%I for select to authenticated using (public.has_perm(org_id, ''whatsapp'', ''view''))', t, t);
    execute format('create policy %I_insert on public.%I for insert to authenticated with check (public.has_perm(org_id, ''whatsapp'', ''edit''))', t, t);
    execute format('create policy %I_update on public.%I for update to authenticated using (public.has_perm(org_id, ''whatsapp'', ''edit'')) with check (public.has_perm(org_id, ''whatsapp'', ''edit''))', t, t);
    execute format('create policy %I_delete on public.%I for delete to authenticated using (public.has_perm(org_id, ''whatsapp'', ''edit''))', t, t);
  end loop;
  foreach t in array array['wa_templates','wa_settings'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy %I_select on public.%I for select to authenticated using (public.has_perm(org_id, ''whatsapp'', ''view''))', t, t);
    execute format('create policy %I_insert on public.%I for insert to authenticated with check (public.has_perm(org_id, ''whatsapp.config'', ''create''))', t, t);
    execute format('create policy %I_update on public.%I for update to authenticated using (public.has_perm(org_id, ''whatsapp.config'', ''edit'')) with check (public.has_perm(org_id, ''whatsapp.config'', ''edit''))', t, t);
  end loop;
  foreach t in array array['wa_campaigns','wa_campaign_recipients'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy %I_select on public.%I for select to authenticated using (public.has_perm(org_id, ''whatsapp'', ''view''))', t, t);
  end loop;
  foreach t in array array['wa_conversations','wa_messages','wa_notes','wa_templates','wa_campaigns','wa_settings','wa_quick_replies','wa_labels'] loop
    execute format('create trigger %I_audit after insert or update or delete on public.%I for each row execute function public.tg_audit()', t, t);
  end loop;
end $$;
create policy wa_templates_delete on public.wa_templates for delete to authenticated using (public.has_perm(org_id, 'whatsapp.config', 'edit') and status in ('rascunho','rejeitado'));
create policy wa_campaigns_insert on public.wa_campaigns for insert to authenticated with check (public.has_perm(org_id, 'whatsapp.campanhas', 'create') and status in ('rascunho','aguardando_aprovacao'));
create policy wa_campaigns_update on public.wa_campaigns for update to authenticated
  using (public.has_perm(org_id, 'whatsapp.campanhas', 'create')) with check (public.has_perm(org_id, 'whatsapp.campanhas', 'create'));
create trigger wa_quick_replies_updated_at before update on public.wa_quick_replies for each row execute function public.tg_set_updated_at();

revoke execute on function public.seed_whatsapp_permissions(uuid), public.wa_ingest_webhook(uuid, jsonb) from public;
do $$ begin if exists (select 1 from pg_roles where rolname = 'anon') then
  execute 'revoke execute on function public.seed_whatsapp_permissions(uuid), public.wa_ingest_webhook(uuid, jsonb) from anon, authenticated';
  execute 'revoke execute on function public.wa_anonymize_customer(uuid) from anon';
  execute 'revoke execute on function public.wa_can_send(uuid, uuid), public.wa_record_outbound(uuid, text, uuid, text, text, text), public.wa_set_recipients(uuid, uuid[]), public.wa_mark_recipient(uuid, uuid, text), public.get_wa_dashboard(uuid, date, date), public.get_wa_recovery(uuid), public.wa_visible(uuid) from anon';
end if; end $$;
do $$ begin if exists (select 1 from pg_roles where rolname = 'service_role') then
  execute 'grant execute on function public.wa_ingest_webhook(uuid, jsonb) to service_role';
end if; end $$;
