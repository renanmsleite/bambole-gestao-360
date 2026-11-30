-- =====================================================================
-- 0019: Central de produtividade (Meu Dia, agenda integrada, tarefas,
-- projetos, rotinas recorrentes, calendário, anotações, lembretes e caixa
-- de entrada). Notificações reais dentro da plataforma; feed ICS por token
-- para assinar no Google Calendar.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Tarefas: status ampliados e novos campos
-- ---------------------------------------------------------------------
alter table public.tasks alter column status drop default;
alter table public.tasks alter column status type text using status::text;
alter table public.tasks alter column status set default 'a_fazer';
alter table public.tasks add constraint tasks_status_check check (status in ('caixa_entrada','a_fazer','em_andamento','aguardando','em_revisao','concluida','cancelada'));

create table public.projects (
  id           uuid primary key default gen_random_uuid(),
  org_id       uuid not null references public.organizations(id) on delete cascade,
  name         text not null check (char_length(name) between 2 and 120),
  description  text,
  department   text check (department is null or department in ('diretoria','financeiro','comercial','compras','estoque','marketing','crm','ecommerce','equipe','administrativo','geral')),
  owner_id     uuid references auth.users(id) on delete set null,
  status       text not null default 'planejado' check (status in ('planejado','em_andamento','pausado','concluido','cancelado')),
  start_on     date,
  due_on       date,
  color        text not null default 'primary' check (color in ('primary','info','success','warning','danger','accent')),
  template_key text,
  campaign_id  uuid references public.campaigns(id) on delete set null,
  created_by   uuid default auth.uid() references auth.users(id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  check (due_on is null or start_on is null or due_on >= start_on)
);

alter table public.tasks
  add column department  text check (department is null or department in ('diretoria','financeiro','comercial','compras','estoque','marketing','crm','ecommerce','equipe','administrativo','geral')),
  add column project_id  uuid references public.projects(id) on delete set null,
  add column parent_id   uuid references public.tasks(id) on delete cascade,
  add column due_time    time,
  add column recurrence  jsonb,
  add column series_id   uuid,
  add column source      text not null default 'manual' check (source in ('manual','caixa_entrada','recorrente','modelo','modulo')),
  add column tags        text[] not null default '{}',
  add column position    integer not null default 0,
  add constraint tasks_not_own_parent check (parent_id is null or parent_id <> id),
  add constraint tasks_recurrence_shape check (recurrence is null or (recurrence ? 'freq' and recurrence ->> 'freq' in ('daily','weekly','monthly','yearly')));
create index tasks_project_idx on public.tasks(project_id) where project_id is not null;
create index tasks_parent_idx on public.tasks(parent_id) where parent_id is not null;
create index tasks_assignee_due_idx on public.tasks(org_id, assigned_to, due_date);

create table public.task_checklist_items (
  id        uuid primary key default gen_random_uuid(),
  org_id    uuid not null references public.organizations(id) on delete cascade,
  task_id   uuid not null references public.tasks(id) on delete cascade,
  text      text not null check (char_length(text) between 1 and 300),
  done      boolean not null default false,
  position  integer not null default 0,
  done_at   timestamptz,
  done_by   uuid references auth.users(id) on delete set null
);
create index task_checklist_task on public.task_checklist_items(task_id, position);

create table public.task_comments (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references public.organizations(id) on delete cascade,
  task_id     uuid not null references public.tasks(id) on delete cascade,
  body        text not null check (char_length(body) between 1 and 4000),
  created_by  uuid default auth.uid() references auth.users(id) on delete set null,
  created_at  timestamptz not null default now()
);
create index task_comments_task on public.task_comments(task_id, created_at);

create table public.task_dependencies (
  task_id     uuid not null references public.tasks(id) on delete cascade,
  depends_on  uuid not null references public.tasks(id) on delete cascade,
  org_id      uuid not null references public.organizations(id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (task_id, depends_on),
  check (task_id <> depends_on)
);

-- Próxima ocorrência de uma regra de recorrência a partir de uma data (null = série encerrada)
-- regra: {"freq": "daily|weekly|monthly|yearly", "interval": n, "weekdays": [1..7], "monthday": 1..31, "until": "AAAA-MM-DD"}
create or replace function public.next_occurrence(p_rule jsonb, p_from date)
returns date language plpgsql immutable as $$
declare f text := p_rule ->> 'freq'; n int := greatest(coalesce((p_rule ->> 'interval')::int, 1), 1); d date; wd int[]; md int; i int; base date; m date;
begin
  if f = 'daily' then d := p_from + n;
  elsif f = 'weekly' then
    wd := coalesce((select array_agg(x::int) from jsonb_array_elements_text(coalesce(p_rule -> 'weekdays', '[]'::jsonb)) x), '{}');
    if cardinality(wd) = 0 then d := p_from + 7 * n;
    else
      base := p_from - (extract(isodow from p_from)::int - 1);
      d := null;
      for i in 1 .. 7 * n + 7 loop
        if extract(isodow from p_from + i)::int = any(wd) and (((p_from + i) - base) / 7) % n = 0 then d := p_from + i; exit; end if;
      end loop;
    end if;
  elsif f = 'monthly' then
    md := coalesce((p_rule ->> 'monthday')::int, extract(day from p_from)::int);
    m := (date_trunc('month', p_from) + make_interval(months => n))::date;
    d := least(m + (md - 1), (m + interval '1 month' - interval '1 day')::date);
  elsif f = 'yearly' then d := (p_from + make_interval(years => n))::date;
  else return null;
  end if;
  if p_rule ? 'until' and nullif(p_rule ->> 'until', '') is not null and d > (p_rule ->> 'until')::date then return null; end if;
  return d;
end $$;

-- Visibilidade da tarefa (mesma regra do RLS de tasks)
create or replace function public.task_visible(p_task uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from tasks t where t.id = p_task and (
    (has_perm(t.org_id, 'agenda', 'view') and can_access_unit(t.org_id, t.unit_id)) or (t.assigned_to = auth.uid() and is_member(t.org_id))))
$$;

-- Regras ao mudar status: dependências e subtarefas abertas bloqueiam; recorrência gera a próxima
create or replace function public.tg_tasks_guard()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_block text;
begin
  if new.status is distinct from old.status and new.status in ('em_andamento','em_revisao','concluida') then
    select string_agg(d.title, ', ') into v_block from task_dependencies td join tasks d on d.id = td.depends_on
     where td.task_id = new.id and d.status not in ('concluida','cancelada');
    if v_block is not null then raise exception 'Tarefa bloqueada por: %', v_block using errcode = '22023'; end if;
  end if;
  if new.status = 'concluida' and old.status <> 'concluida' and exists (select 1 from tasks s where s.parent_id = new.id and s.status not in ('concluida','cancelada')) then
    raise exception 'Conclua ou cancele as subtarefas antes.' using errcode = '22023';
  end if;
  if new.parent_id is not null and new.parent_id is distinct from old.parent_id and exists (select 1 from tasks p where p.id = new.parent_id and p.parent_id is not null) then
    raise exception 'Subtarefas têm um nível só.' using errcode = '22023';
  end if;
  return new;
end $$;
create trigger tasks_guard before update on public.tasks for each row execute function public.tg_tasks_guard();

create or replace function public.tg_tasks_after_update()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_next date; v_new uuid; v_series uuid;
begin
  -- Recorrência: concluir gera a próxima ocorrência (com checklist zerado), uma única vez
  if new.status = 'concluida' and old.status <> 'concluida' and new.recurrence is not null and new.parent_id is null then
    v_next := next_occurrence(new.recurrence, coalesce(new.due_date, (now() at time zone 'America/Sao_Paulo')::date));
    v_series := coalesce(new.series_id, new.id);
    if v_next is not null and not exists (select 1 from tasks where series_id = v_series and due_date = v_next and id <> new.id) then
      insert into tasks (org_id, unit_id, title, description, priority, status, due_date, due_time, assigned_to, module, department, project_id, recurrence, series_id, source, tags, created_by)
      values (new.org_id, new.unit_id, new.title, new.description, new.priority, 'a_fazer', v_next, new.due_time, new.assigned_to, new.module, new.department, new.project_id,
              new.recurrence, v_series, 'recorrente', new.tags, new.created_by)
      returning id into v_new;
      insert into task_checklist_items (org_id, task_id, text, position) select org_id, v_new, text, position from task_checklist_items where task_id = new.id;
      update tasks set series_id = v_series where id = new.id and series_id is null;
    end if;
  end if;
  -- Revisão: avisa quem criou
  if new.status = 'em_revisao' and old.status <> 'em_revisao' and new.created_by is not null and new.created_by is distinct from auth.uid() then
    insert into notifications (org_id, user_id, title, body, link) values (new.org_id, new.created_by, 'Tarefa aguardando sua revisão', new.title, '/agenda/tarefas/' || new.id);
  end if;
  -- Dependência liberada: avisa os responsáveis das tarefas que estavam bloqueadas
  if new.status = 'concluida' and old.status <> 'concluida' then
    insert into notifications (org_id, user_id, title, body, link)
    select t.org_id, t.assigned_to, 'Tarefa liberada', t.title || ' (dependia de: ' || new.title || ')', '/agenda/tarefas/' || t.id
      from task_dependencies td join tasks t on t.id = td.task_id
     where td.depends_on = new.id and t.assigned_to is not null and t.assigned_to is distinct from auth.uid() and t.status not in ('concluida','cancelada')
       and not exists (select 1 from task_dependencies td2 join tasks d2 on d2.id = td2.depends_on where td2.task_id = t.id and d2.id <> new.id and d2.status not in ('concluida','cancelada'));
  end if;
  return null;
end $$;
create trigger tasks_after_update after update on public.tasks for each row execute function public.tg_tasks_after_update();

-- Link da notificação de atribuição aponta para a tarefa
create or replace function public.tg_tasks_notify()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.assigned_to is not null and new.assigned_to is distinct from auth.uid()
     and (tg_op = 'INSERT' or old.assigned_to is distinct from new.assigned_to) then
    insert into public.notifications (org_id, user_id, title, body, link)
    values (new.org_id, new.assigned_to, 'Nova tarefa atribuída a você', new.title, '/agenda/tarefas/' || new.id);
  end if;
  return new;
end $$;

create or replace function public.tg_task_dependency_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if (select org_id from tasks where id = new.depends_on) <> new.org_id or (select org_id from tasks where id = new.task_id) <> new.org_id then
    raise exception 'Tarefas de organizações diferentes.' using errcode = '42501';
  end if;
  if exists (with recursive up(id) as (select new.depends_on union select td.depends_on from task_dependencies td join up on td.task_id = up.id) select 1 from up where id = new.task_id) then
    raise exception 'Dependência circular.' using errcode = '22023';
  end if;
  return new;
end $$;
create trigger task_dependencies_guard before insert on public.task_dependencies for each row execute function public.tg_task_dependency_guard();

create or replace function public.tg_task_comment_notify()
returns trigger language plpgsql security definer set search_path = public as $$
declare t tasks;
begin
  select * into t from tasks where id = new.task_id;
  insert into notifications (org_id, user_id, title, body, link)
  select distinct t.org_id, u, 'Novo comentário: ' || left(t.title, 80), left(new.body, 160), '/agenda/tarefas/' || t.id
    from unnest(array[t.assigned_to, t.created_by]) u where u is not null and u is distinct from new.created_by;
  return new;
end $$;
create trigger task_comments_notify after insert on public.task_comments for each row execute function public.tg_task_comment_notify();

create or replace function public.tg_checklist_done()
returns trigger language plpgsql as $$
begin
  if new.done and (tg_op = 'INSERT' or not old.done) then new.done_at := now(); new.done_by := auth.uid();
  elsif not new.done then new.done_at := null; new.done_by := null; end if;
  return new;
end $$;
create trigger task_checklist_done before insert or update on public.task_checklist_items for each row execute function public.tg_checklist_done();

-- ---------------------------------------------------------------------
-- Calendário empresarial, anotações, lembretes, caixa de entrada
-- ---------------------------------------------------------------------
create table public.calendar_events (
  id               uuid primary key default gen_random_uuid(),
  org_id           uuid not null references public.organizations(id) on delete cascade,
  unit_id          uuid references public.units(id) on delete set null,
  title            text not null check (char_length(title) between 2 and 200),
  kind             text not null default 'compromisso' check (kind in ('compromisso','reuniao_representante','reuniao_equipe','gravacao','entrega_mercadoria','lancamento','data_comemorativa','administrativo','outro')),
  starts_at        timestamptz not null,
  ends_at          timestamptz,
  all_day          boolean not null default false,
  location         text,
  description      text,
  attendees        uuid[] not null default '{}',
  visibility       text not null default 'equipe' check (visibility in ('equipe','privado')),
  recurrence       jsonb check (recurrence is null or recurrence ->> 'freq' in ('daily','weekly','monthly','yearly')),
  remind_minutes   integer check (remind_minutes is null or remind_minutes between 0 and 20160),
  project_id       uuid references public.projects(id) on delete set null,
  supplier_id      uuid references public.suppliers(id) on delete set null,
  google_event_id  text,
  created_by       uuid default auth.uid() references auth.users(id) on delete set null,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  check (ends_at is null or ends_at >= starts_at)
);
create index calendar_events_range on public.calendar_events(org_id, starts_at);

create table public.notes (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references public.organizations(id) on delete cascade,
  title       text not null check (char_length(title) between 1 and 200),
  content     text not null default '' check (char_length(content) <= 100000),
  shared      boolean not null default false,
  pinned      boolean not null default false,
  tags        text[] not null default '{}',
  project_id  uuid references public.projects(id) on delete set null,
  department  text,
  created_by  uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index notes_org_idx on public.notes(org_id, updated_at desc);

create table public.reminders (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references public.organizations(id) on delete cascade,
  user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title       text not null check (char_length(title) between 2 and 200),
  notes       text,
  remind_at   timestamptz not null,
  task_id     uuid references public.tasks(id) on delete cascade,
  event_id    uuid references public.calendar_events(id) on delete cascade,
  status      text not null default 'pendente' check (status in ('pendente','enviado','dispensado')),
  sent_at     timestamptz,
  created_at  timestamptz not null default now()
);
create index reminders_due on public.reminders(remind_at) where status = 'pendente';
create unique index reminders_event_user on public.reminders(event_id, user_id) where event_id is not null;

create table public.inbox_items (
  id               uuid primary key default gen_random_uuid(),
  org_id           uuid not null references public.organizations(id) on delete cascade,
  user_id          uuid not null default auth.uid() references auth.users(id) on delete cascade,
  text             text not null check (char_length(text) between 2 and 2000),
  status           text not null default 'novo' check (status in ('novo','processado','descartado')),
  ai_suggestion    jsonb,
  converted_kind   text check (converted_kind is null or converted_kind in ('tarefa','lembrete','anotacao','evento')),
  converted_id     uuid,
  created_at       timestamptz not null default now(),
  processed_at     timestamptz
);
create index inbox_items_user on public.inbox_items(user_id, status, created_at desc);

-- Feed ICS por pessoa (para assinar no Google Calendar); guardamos só o hash do token
create table public.calendar_feed_tokens (
  user_id     uuid not null references auth.users(id) on delete cascade,
  org_id      uuid not null references public.organizations(id) on delete cascade,
  token_hash  text not null unique,
  created_at  timestamptz not null default now(),
  primary key (user_id, org_id)
);

-- Lembrete automático para participantes de evento com aviso
create or replace function public.tg_event_reminders()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  delete from reminders where event_id = new.id and status = 'pendente';
  if new.remind_minutes is not null and new.starts_at - make_interval(mins => new.remind_minutes) > now() then
    insert into reminders (org_id, user_id, title, remind_at, event_id)
    select new.org_id, u, new.title, new.starts_at - make_interval(mins => new.remind_minutes), new.id
      from (select unnest(new.attendees || array[new.created_by]) u) x where u is not null and is_member_of(new.org_id, u)
    on conflict do nothing;
  end if;
  return new;
end $$;
create or replace function public.is_member_of(p_org uuid, p_user uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from memberships where org_id = p_org and user_id = p_user and active)
$$;
create trigger calendar_events_reminders after insert or update of starts_at, remind_minutes, attendees on public.calendar_events for each row execute function public.tg_event_reminders();

-- Notificações reais: lembretes vencidos viram notificação (chamado a cada navegação do usuário e pelo agendador diário)
create or replace function public.process_due_reminders()
returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  with due as (
    update reminders set status = 'enviado', sent_at = now()
     where status = 'pendente' and remind_at <= now() and (auth.uid() is null or user_id = auth.uid())
    returning *
  )
  insert into notifications (org_id, user_id, title, body, link)
  select org_id, user_id, 'Lembrete: ' || title, notes,
         case when task_id is not null then '/agenda/tarefas/' || task_id when event_id is not null then '/agenda/semana' else '/agenda/lembretes' end
    from due;
  get diagnostics n = row_count;
  return n;
end $$;

-- Resumo diário (agendador): tarefas que vencem hoje ou atrasadas, uma notificação por pessoa por dia
create or replace function public.daily_task_digest()
returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  insert into notifications (org_id, user_id, title, body, link)
  select t.org_id, t.assigned_to, 'Suas tarefas de hoje',
         count(*) filter (where t.due_date = (now() at time zone o.timezone)::date) || ' para hoje, ' || count(*) filter (where t.due_date < (now() at time zone o.timezone)::date) || ' atrasada(s)',
         '/agenda'
    from tasks t join organizations o on o.id = t.org_id
   where t.assigned_to is not null and t.status not in ('concluida','cancelada','caixa_entrada') and t.due_date <= (now() at time zone o.timezone)::date
     and is_member_of(t.org_id, t.assigned_to)
     and not exists (select 1 from notifications nn where nn.user_id = t.assigned_to and nn.org_id = t.org_id and nn.title = 'Suas tarefas de hoje'
                       and nn.created_at >= date_trunc('day', now() at time zone o.timezone) at time zone o.timezone)
   group by t.org_id, t.assigned_to;
  get diagnostics n = row_count;
  return n;
end $$;

-- ---------------------------------------------------------------------
-- Agenda integrada (eventos, tarefas, financeiro, campanhas, compras, publicações, lembretes)
-- ---------------------------------------------------------------------
create or replace function public.get_agenda(p_org uuid, p_from date, p_to date, p_only_mine boolean default false)
returns jsonb language plpgsql stable security invoker set search_path = public as $$
declare tz text; me uuid := auth.uid();
begin
  if not is_member(p_org) then raise exception 'Sem permissão.' using errcode = '42501'; end if;
  if p_to < p_from or p_to - p_from > 400 then raise exception 'Período inválido.' using errcode = '22023'; end if;
  select timezone into tz from organizations where id = p_org;
  return coalesce((select jsonb_agg(x order by x.dia, x.hora nulls first, x.titulo) from (
    -- Eventos (com recorrência expandida no período)
    select 'evento' origem, e.kind tipo, e.id, e.title titulo, (o.d)::date dia,
           case when e.all_day then null else to_char(e.starts_at at time zone tz, 'HH24:MI') end hora,
           e.location detalhe, '/agenda/calendario?evento=' || e.id link, e.visibility = 'privado' privado
      from calendar_events e
      cross join lateral (
        select g::date d from generate_series((e.starts_at at time zone tz)::date, p_to, interval '1 day') g
         where e.recurrence is not null and g::date >= p_from and (
           (e.recurrence ->> 'freq' = 'daily') or
           (e.recurrence ->> 'freq' = 'weekly' and (case when jsonb_array_length(coalesce(e.recurrence -> 'weekdays', '[]'::jsonb)) = 0 then extract(isodow from g) = extract(isodow from e.starts_at at time zone tz)
                                                       else extract(isodow from g)::text in (select jsonb_array_elements_text(e.recurrence -> 'weekdays')) end)) or
           (e.recurrence ->> 'freq' = 'monthly' and extract(day from g) = extract(day from e.starts_at at time zone tz)) or
           (e.recurrence ->> 'freq' = 'yearly' and to_char(g, 'MM-DD') = to_char(e.starts_at at time zone tz, 'MM-DD')))
           and (nullif(e.recurrence ->> 'until', '') is null or g::date <= (e.recurrence ->> 'until')::date)
        union all
        select (e.starts_at at time zone tz)::date where e.recurrence is null
      ) o
     where e.org_id = p_org and has_perm(p_org, 'agenda', 'view') and o.d between p_from and p_to
       and (e.visibility = 'equipe' or e.created_by = me or me = any(e.attendees))
       and (not p_only_mine or e.created_by = me or me = any(e.attendees) or cardinality(e.attendees) = 0)
    union all
    -- Tarefas com prazo
    select 'tarefa', coalesce(t.department, 'tarefa'), t.id, t.title, t.due_date, to_char(t.due_time, 'HH24:MI'),
           t.priority::text || ' · ' || t.status, '/agenda/tarefas/' || t.id, false
      from tasks t
     where t.org_id = p_org and t.due_date between p_from and p_to and t.status not in ('concluida','cancelada')
       and ((has_perm(p_org, 'agenda', 'view') and not p_only_mine) or t.assigned_to = me)
    union all
    -- Contas a pagar e a receber
    select 'financeiro', f.kind::text, f.id, case when f.kind = 'pagar' then 'Pagar: ' else 'Receber: ' end || f.description, f.due_date, null,
           to_char(f.amount - coalesce(f.paid_amount, 0), 'FM999G999G990D00'), '/financeiro/' || case when f.kind = 'pagar' then 'contas-a-pagar' else 'contas-a-receber' end, false
      from financial_entries f
     where f.org_id = p_org and f.due_date between p_from and p_to and f.status = 'pendente' and has_perm(p_org, 'financeiro', 'view')
    union all
    -- Campanhas: início e fim
    select 'campanha', 'lancamento', c.id, 'Início: ' || c.name, c.starts_on, null, c.stage, '/marketing/campanhas/' || c.id, false
      from campaigns c where c.org_id = p_org and c.starts_on between p_from and p_to and c.stage not in ('cancelada') and has_perm(p_org, 'marketing', 'view')
    union all
    select 'campanha', 'campanha_fim', c.id, 'Fim: ' || c.name, c.ends_on, null, c.stage, '/marketing/campanhas/' || c.id, false
      from campaigns c where c.org_id = p_org and c.ends_on between p_from and p_to and c.ends_on <> c.starts_on and c.stage not in ('cancelada') and has_perm(p_org, 'marketing', 'view')
    union all
    -- Entregas de mercadoria previstas
    select 'compras', 'entrega_mercadoria', po.id, 'Entrega prevista: ' || coalesce(s.name, 'fornecedor') || ' (' || po.code || ')', po.expected_delivery_date, null,
           po.status, '/compras/pedidos/' || po.id, false
      from purchase_orders po left join suppliers s on s.id = po.supplier_id
     where po.org_id = p_org and po.expected_delivery_date between p_from and p_to and po.status in ('aprovado','parcialmente_recebido') and has_perm(p_org, 'compras', 'view')
    union all
    -- Publicações e gravações do calendário editorial
    select 'marketing', 'publicacao', ep.id, 'Publicação: ' || ep.title, (ep.scheduled_at at time zone tz)::date, to_char(ep.scheduled_at at time zone tz, 'HH24:MI'),
           ep.status, '/marketing/editorial', false
      from editorial_posts ep where ep.org_id = p_org and (ep.scheduled_at at time zone tz)::date between p_from and p_to and ep.status not in ('cancelado','reprovado') and has_perm(p_org, 'marketing', 'view')
    union all
    -- Lembretes pessoais
    select 'lembrete', 'lembrete', r.id, r.title, (r.remind_at at time zone tz)::date, to_char(r.remind_at at time zone tz, 'HH24:MI'), r.status, '/agenda/lembretes', true
      from reminders r where r.user_id = me and r.org_id = p_org and r.event_id is null and (r.remind_at at time zone tz)::date between p_from and p_to and r.status <> 'dispensado'
  ) x), '[]'::jsonb);
end $$;

-- Feed ICS (rota pública com token; somente service role chama)
create or replace function public.agenda_feed(p_token_hash text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare f calendar_feed_tokens; tz text; v_from date; v_to date;
begin
  select * into f from calendar_feed_tokens where token_hash = p_token_hash;
  if not found or not is_member_of(f.org_id, f.user_id) then return null; end if;
  select timezone into tz from organizations where id = f.org_id;
  v_from := (now() at time zone tz)::date - 30; v_to := v_from + 150;
  return jsonb_build_object('timezone', tz, 'itens', coalesce((select jsonb_agg(x) from (
    select 'ev-' || e.id uid, e.title titulo, e.starts_at inicio, e.ends_at fim, e.all_day dia_inteiro, e.location local, e.description descricao, e.recurrence recorrencia, e.updated_at atualizado
      from calendar_events e
     where e.org_id = f.org_id and e.starts_at::date <= v_to and (e.recurrence is not null or e.starts_at::date >= v_from)
       and (e.visibility = 'equipe' or e.created_by = f.user_id or f.user_id = any(e.attendees))
       and exists (select 1 from memberships m join role_permissions rp on rp.org_id = m.org_id and rp.role = m.role and rp.permission_key = 'agenda' and rp.can_view
                    where m.org_id = f.org_id and m.user_id = f.user_id and m.active union select 1 from memberships m where m.org_id = f.org_id and m.user_id = f.user_id and m.role = 'proprietario')
    union all
    select 'task-' || t.id, 'Tarefa: ' || t.title, (t.due_date + coalesce(t.due_time, '09:00'::time)) at time zone tz, null, t.due_time is null, null, t.description, null, t.updated_at
      from tasks t where t.org_id = f.org_id and t.assigned_to = f.user_id and t.due_date between v_from and v_to and t.status not in ('concluida','cancelada')
  ) x), '[]'::jsonb));
end $$;

-- ---------------------------------------------------------------------
-- RLS, auditoria e permissões
-- ---------------------------------------------------------------------
alter table public.projects enable row level security;
create policy projects_select on public.projects for select to authenticated using (has_perm(org_id, 'agenda', 'view'));
create policy projects_insert on public.projects for insert to authenticated with check (has_perm(org_id, 'agenda', 'create'));
create policy projects_update on public.projects for update to authenticated using (has_perm(org_id, 'agenda', 'edit')) with check (has_perm(org_id, 'agenda', 'edit'));
create policy projects_delete on public.projects for delete to authenticated using (has_perm(org_id, 'agenda', 'delete'));

do $$ declare t text; begin
  foreach t in array array['task_checklist_items','task_comments','task_dependencies'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy %I_select on public.%I for select to authenticated using (public.task_visible(task_id))', t, t);
    execute format('create policy %I_insert on public.%I for insert to authenticated with check (public.task_visible(task_id))', t, t);
    execute format('create policy %I_delete on public.%I for delete to authenticated using (public.task_visible(task_id))', t, t);
  end loop;
end $$;
create policy task_checklist_items_update on public.task_checklist_items for update to authenticated using (public.task_visible(task_id)) with check (public.task_visible(task_id));
drop policy task_comments_delete on public.task_comments;
create policy task_comments_delete on public.task_comments for delete to authenticated using (created_by = auth.uid());

alter table public.calendar_events enable row level security;
create policy calendar_events_select on public.calendar_events for select to authenticated
  using (has_perm(org_id, 'agenda', 'view') and (visibility = 'equipe' or created_by = auth.uid() or auth.uid() = any(attendees)));
create policy calendar_events_insert on public.calendar_events for insert to authenticated with check (has_perm(org_id, 'agenda', 'create'));
create policy calendar_events_update on public.calendar_events for update to authenticated
  using (has_perm(org_id, 'agenda', 'edit') and (visibility = 'equipe' or created_by = auth.uid())) with check (has_perm(org_id, 'agenda', 'edit'));
create policy calendar_events_delete on public.calendar_events for delete to authenticated
  using (has_perm(org_id, 'agenda', 'delete') or created_by = auth.uid());

alter table public.notes enable row level security;
create policy notes_select on public.notes for select to authenticated using (is_member(org_id) and (created_by = auth.uid() or (shared and has_perm(org_id, 'agenda', 'view'))));
create policy notes_insert on public.notes for insert to authenticated with check (is_member(org_id) and created_by = auth.uid());
create policy notes_update on public.notes for update to authenticated
  using (created_by = auth.uid() or (shared and has_perm(org_id, 'agenda', 'edit'))) with check (is_member(org_id));
create policy notes_delete on public.notes for delete to authenticated using (created_by = auth.uid());

do $$ declare t text; begin
  foreach t in array array['reminders','inbox_items','calendar_feed_tokens'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy %I_own on public.%I for all to authenticated using (user_id = auth.uid() and public.is_member(org_id)) with check (user_id = auth.uid() and public.is_member(org_id))', t, t);
  end loop;
  foreach t in array array['projects','calendar_events','notes'] loop
    execute format('create trigger %I_updated_at before update on public.%I for each row execute function public.tg_set_updated_at()', t, t);
  end loop;
  foreach t in array array['projects','calendar_events','task_comments','task_dependencies'] loop
    execute format('create trigger %I_audit after insert or update or delete on public.%I for each row execute function public.tg_audit()', t, t);
  end loop;
end $$;

revoke execute on function public.daily_task_digest(), public.agenda_feed(text) from public;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke execute on function public.daily_task_digest(), public.agenda_feed(text) from anon, authenticated';
    execute 'revoke execute on function public.get_agenda(uuid, date, date, boolean), public.process_due_reminders(), public.task_visible(uuid), public.is_member_of(uuid, uuid) from anon';
  end if;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    execute 'grant execute on function public.daily_task_digest(), public.agenda_feed(text) to service_role';
  end if;
end $$;
