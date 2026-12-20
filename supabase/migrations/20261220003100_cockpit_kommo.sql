-- =====================================================================
-- v0.23.0 — Cockpit diário e integração com o Kommo
--
-- A Gestão 360° passa a ser apoio de marketing, CRM e tarefas; o operacional
-- (produto, pedido, financeiro) mora no ERP Tray 2.0. Aqui entram:
--  * espelho do Kommo (funis/etapas, leads e tarefas abertas), gravado só pelo servidor;
--  * conversas iniciadas por anúncio no Meta Ads (para custo por conversa).
-- =====================================================================

-- Conversas iniciadas (mensagens) atribuídas pelo Meta Ads.
alter table public.ad_results add column if not exists conversations integer check (conversations is null or conversations >= 0);

-- Etapas dos funis do Kommo.
create table public.kommo_stages (
  org_id        uuid not null references public.organizations(id) on delete cascade,
  status_id     bigint not null,
  pipeline_id   bigint not null,
  pipeline_name text not null,
  name          text not null,
  sort          integer not null default 0,
  kind          text not null default 'aberta' check (kind in ('entrada', 'aberta', 'ganha', 'perdida')),
  primary key (org_id, status_id)
);

-- Leads (negócios) do Kommo.
create table public.kommo_leads (
  org_id            uuid not null references public.organizations(id) on delete cascade,
  lead_id           bigint not null,
  name              text,
  price             numeric(14,2) not null default 0,
  pipeline_id       bigint,
  status_id         bigint,
  responsible_name  text,
  tags              text[] not null default '{}',
  created_at_k      timestamptz,
  updated_at_k      timestamptz,
  closed_at_k       timestamptz,
  synced_at         timestamptz not null default now(),
  primary key (org_id, lead_id)
);
create index kommo_leads_status_idx on public.kommo_leads(org_id, status_id);
create index kommo_leads_closed_idx on public.kommo_leads(org_id, closed_at_k desc);

-- Tarefas abertas do Kommo (follow-ups). Tarefas concluídas saem a cada sincronização.
create table public.kommo_tasks (
  org_id            uuid not null references public.organizations(id) on delete cascade,
  task_id           bigint not null,
  lead_id           bigint,
  text              text,
  task_type         text,
  complete_till     timestamptz,
  responsible_name  text,
  synced_at         timestamptz not null default now(),
  primary key (org_id, task_id)
);
create index kommo_tasks_due_idx on public.kommo_tasks(org_id, complete_till);

alter table public.kommo_stages enable row level security;
alter table public.kommo_leads enable row level security;
alter table public.kommo_tasks enable row level security;

-- Leitura: quem vê o atendimento (WhatsApp) ou o CRM. Escrita: só o servidor (sincronização).
create policy kommo_stages_select on public.kommo_stages for select to authenticated
  using (has_perm(org_id, 'whatsapp', 'view') or has_perm(org_id, 'crm', 'view') or has_perm(org_id, 'central', 'view'));
create policy kommo_leads_select on public.kommo_leads for select to authenticated
  using (has_perm(org_id, 'whatsapp', 'view') or has_perm(org_id, 'crm', 'view') or has_perm(org_id, 'central', 'view'));
create policy kommo_tasks_select on public.kommo_tasks for select to authenticated
  using (has_perm(org_id, 'whatsapp', 'view') or has_perm(org_id, 'crm', 'view') or has_perm(org_id, 'central', 'view'));

do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    execute 'grant select, insert, update, delete on public.kommo_stages, public.kommo_leads, public.kommo_tasks to service_role';
  end if;
end $$;

-- Kommo entra na Central de integrações.
alter table public.integration_connections drop constraint if exists integration_connections_provider_check;
alter table public.integration_connections add constraint integration_connections_provider_check
  check (provider in ('erp','ecommerce','whatsapp','instagram','meta_ads','google_drive','google_calendar','canva','bancos','adquirentes','claude','imagens','n8n','kommo'));
