-- =====================================================================
-- 0003: Auditoria e Row Level Security
-- =====================================================================

-- ---------------------------------------------------------------------
-- Auditoria: toda inserção/alteração/exclusão nas tabelas sensíveis
-- ---------------------------------------------------------------------
create table public.audit_logs (
  id          bigint generated always as identity primary key,
  org_id      uuid,
  table_name  text not null,
  record_id   text,
  action      text not null check (action in ('INSERT','UPDATE','DELETE')),
  actor_id    uuid,
  old_data    jsonb,
  new_data    jsonb,
  changed     text[],
  created_at  timestamptz not null default now()
);
create index audit_logs_org_idx on public.audit_logs(org_id, created_at desc);
create index audit_logs_record_idx on public.audit_logs(table_name, record_id);

create or replace function public.tg_audit()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_old jsonb := case when tg_op in ('UPDATE','DELETE') then to_jsonb(old) end;
  v_new jsonb := case when tg_op in ('INSERT','UPDATE') then to_jsonb(new) end;
  v_row jsonb := coalesce(v_new, v_old);
  v_org uuid;
  v_changed text[];
begin
  v_org := coalesce((v_row ->> 'org_id')::uuid,
                    case when tg_table_name = 'organizations' then (v_row ->> 'id')::uuid end);
  if tg_op = 'UPDATE' then
    select array_agg(k) into v_changed
      from jsonb_object_keys(v_new) k
     where k not in ('updated_at') and (v_new -> k) is distinct from (v_old -> k);
    if v_changed is null then
      return new; -- nada mudou de fato
    end if;
  end if;

  insert into public.audit_logs (org_id, table_name, record_id, action, actor_id, old_data, new_data, changed)
  values (v_org, tg_table_name,
          coalesce(v_row ->> 'id', v_row ->> 'membership_id', v_row ->> 'product_id'),
          tg_op, auth.uid(), v_old, v_new, v_changed);
  return coalesce(new, old);
end $$;

do $$
declare t text;
begin
  foreach t in array array[
    'organizations','units','memberships','role_permissions','member_permissions',
    'sales_channels','brands','customers','products','stock_levels','sales','sale_items',
    'financial_accounts','financial_categories','financial_entries','campaigns','tasks','sales_goals','attachments'
  ] loop
    execute format('create trigger %I_audit after insert or update or delete on public.%I for each row execute function public.tg_audit()', t, t);
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- RLS: habilitar em TODAS as tabelas públicas
-- ---------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array[
    'organizations','units','profiles','memberships','permission_catalog','role_permissions','member_permissions',
    'sales_channels','brands','customers','products','stock_levels','sales','sale_items',
    'financial_accounts','financial_categories','financial_entries','campaigns','tasks','sales_goals',
    'notifications','attachments','audit_logs'
  ] loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

-- Catálogo de permissões: leitura para autenticados
create policy catalog_read on public.permission_catalog for select to authenticated using (true);

-- Empresas
create policy org_select on public.organizations for select to authenticated
  using (public.is_member(id));
create policy org_update on public.organizations for update to authenticated
  using (public.has_perm(id, 'configuracoes', 'edit'))
  with check (public.has_perm(id, 'configuracoes', 'edit'));
-- INSERT apenas via função create_organization (security definer). DELETE: não exposto.

-- Unidades
create policy units_select on public.units for select to authenticated
  using (public.is_member(org_id));
create policy units_insert on public.units for insert to authenticated
  with check (public.has_perm(org_id, 'configuracoes', 'create'));
create policy units_update on public.units for update to authenticated
  using (public.has_perm(org_id, 'configuracoes', 'edit'))
  with check (public.has_perm(org_id, 'configuracoes', 'edit'));

-- Perfis
create policy profiles_select on public.profiles for select to authenticated
  using (id = auth.uid() or public.shares_org_with(id));
create policy profiles_update on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

-- Vínculos: membros enxergam a equipe; gestão exige permissão de usuários
create policy memberships_select on public.memberships for select to authenticated
  using (user_id = auth.uid() or public.is_member(org_id));
create policy memberships_insert on public.memberships for insert to authenticated
  with check (public.has_perm(org_id, 'configuracoes.usuarios', 'create'));
create policy memberships_update on public.memberships for update to authenticated
  using (public.has_perm(org_id, 'configuracoes.usuarios', 'edit'))
  with check (public.has_perm(org_id, 'configuracoes.usuarios', 'edit'));
create policy memberships_delete on public.memberships for delete to authenticated
  using (public.has_perm(org_id, 'configuracoes.usuarios', 'delete'));

-- Matriz de permissões
create policy role_perms_select on public.role_permissions for select to authenticated
  using (public.is_member(org_id));
create policy role_perms_write on public.role_permissions for all to authenticated
  using (public.has_perm(org_id, 'configuracoes.usuarios', 'edit'))
  with check (public.has_perm(org_id, 'configuracoes.usuarios', 'edit'));

create policy member_perms_select on public.member_permissions for select to authenticated
  using (exists (select 1 from public.memberships m where m.id = membership_id
                 and (m.user_id = auth.uid() or public.has_perm(m.org_id, 'configuracoes.usuarios', 'view'))));
create policy member_perms_write on public.member_permissions for all to authenticated
  using (exists (select 1 from public.memberships m where m.id = membership_id
                 and public.has_perm(m.org_id, 'configuracoes.usuarios', 'edit') and m.user_id <> auth.uid()))
  with check (exists (select 1 from public.memberships m where m.id = membership_id
                 and public.has_perm(m.org_id, 'configuracoes.usuarios', 'edit') and m.user_id <> auth.uid()));

-- Cadastros de referência: todos os membros leem; configurações edita
do $$
declare t text;
begin
  foreach t in array array['sales_channels','brands'] loop
    execute format('create policy %I_select on public.%I for select to authenticated using (public.is_member(org_id))', t, t);
    execute format('create policy %I_insert on public.%I for insert to authenticated with check (public.has_perm(org_id, ''configuracoes'', ''create''))', t, t);
    execute format('create policy %I_update on public.%I for update to authenticated using (public.has_perm(org_id, ''configuracoes'', ''edit'')) with check (public.has_perm(org_id, ''configuracoes'', ''edit''))', t, t);
    execute format('create policy %I_delete on public.%I for delete to authenticated using (public.has_perm(org_id, ''configuracoes'', ''delete''))', t, t);
  end loop;
end $$;

-- Tabelas de módulo com unidade: permissão do módulo + acesso à unidade
do $$
declare
  r record;
begin
  for r in select * from (values
      ('customers',          'crm'),
      ('sales',              'comercial'),
      ('financial_accounts', 'financeiro'),
      ('financial_entries',  'financeiro'),
      ('campaigns',          'marketing'),
      ('stock_levels',       'estoque')
    ) as t(tbl, perm)
  loop
    execute format('create policy %I_select on public.%I for select to authenticated using (public.has_perm(org_id, %L, ''view'') and public.can_access_unit(org_id, unit_id))', r.tbl, r.tbl, r.perm);
    execute format('create policy %I_insert on public.%I for insert to authenticated with check (public.has_perm(org_id, %L, ''create'') and public.can_access_unit(org_id, unit_id))', r.tbl, r.tbl, r.perm);
    execute format('create policy %I_update on public.%I for update to authenticated using (public.has_perm(org_id, %L, ''edit'') and public.can_access_unit(org_id, unit_id)) with check (public.has_perm(org_id, %L, ''edit'') and public.can_access_unit(org_id, unit_id))', r.tbl, r.tbl, r.perm, r.perm);
    execute format('create policy %I_delete on public.%I for delete to authenticated using (public.has_perm(org_id, %L, ''delete'') and public.can_access_unit(org_id, unit_id))', r.tbl, r.tbl, r.perm);
  end loop;
end $$;

-- Tabelas de módulo sem unidade
do $$
declare
  r record;
begin
  for r in select * from (values
      ('products',             'estoque'),
      ('financial_categories', 'financeiro')
    ) as t(tbl, perm)
  loop
    execute format('create policy %I_select on public.%I for select to authenticated using (public.has_perm(org_id, %L, ''view''))', r.tbl, r.tbl, r.perm);
    execute format('create policy %I_insert on public.%I for insert to authenticated with check (public.has_perm(org_id, %L, ''create''))', r.tbl, r.tbl, r.perm);
    execute format('create policy %I_update on public.%I for update to authenticated using (public.has_perm(org_id, %L, ''edit'')) with check (public.has_perm(org_id, %L, ''edit''))', r.tbl, r.tbl, r.perm, r.perm);
    execute format('create policy %I_delete on public.%I for delete to authenticated using (public.has_perm(org_id, %L, ''delete''))', r.tbl, r.tbl, r.perm);
  end loop;
end $$;

-- Itens de venda seguem a venda
create policy sale_items_select on public.sale_items for select to authenticated
  using (exists (select 1 from public.sales s where s.id = sale_id));
create policy sale_items_insert on public.sale_items for insert to authenticated
  with check (public.has_perm(org_id, 'comercial', 'create')
              and exists (select 1 from public.sales s where s.id = sale_id and s.org_id = sale_items.org_id));
create policy sale_items_update on public.sale_items for update to authenticated
  using (public.has_perm(org_id, 'comercial', 'edit')) with check (public.has_perm(org_id, 'comercial', 'edit'));
create policy sale_items_delete on public.sale_items for delete to authenticated
  using (public.has_perm(org_id, 'comercial', 'delete'));

-- Tarefas: quem tem Agenda vê todas; quem recebeu a tarefa sempre a vê
create policy tasks_select on public.tasks for select to authenticated
  using ((public.has_perm(org_id, 'agenda', 'view') and public.can_access_unit(org_id, unit_id))
         or (assigned_to = auth.uid() and public.is_member(org_id)));
create policy tasks_insert on public.tasks for insert to authenticated
  with check (public.has_perm(org_id, 'agenda', 'create') and public.can_access_unit(org_id, unit_id));
create policy tasks_update on public.tasks for update to authenticated
  using ((public.has_perm(org_id, 'agenda', 'edit') and public.can_access_unit(org_id, unit_id))
         or (assigned_to = auth.uid() and public.is_member(org_id)))
  with check (public.is_member(org_id));
create policy tasks_delete on public.tasks for delete to authenticated
  using (public.has_perm(org_id, 'agenda', 'delete'));

-- Metas: quem vê a Central vê a meta; edição exige permissão de metas
create policy goals_select on public.sales_goals for select to authenticated
  using (public.has_perm(org_id, 'central', 'view') or public.has_perm(org_id, 'configuracoes.metas', 'view'));
create policy goals_insert on public.sales_goals for insert to authenticated
  with check (public.has_perm(org_id, 'configuracoes.metas', 'create'));
create policy goals_update on public.sales_goals for update to authenticated
  using (public.has_perm(org_id, 'configuracoes.metas', 'edit'))
  with check (public.has_perm(org_id, 'configuracoes.metas', 'edit'));
create policy goals_delete on public.sales_goals for delete to authenticated
  using (public.has_perm(org_id, 'configuracoes.metas', 'delete'));

-- Notificações: cada um só vê e marca as suas
create policy notifications_select on public.notifications for select to authenticated
  using (user_id = auth.uid());
create policy notifications_update on public.notifications for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy notifications_delete on public.notifications for delete to authenticated
  using (user_id = auth.uid());

-- Anexos: membro da empresa; exclusão pelo autor ou administração
create policy attachments_select on public.attachments for select to authenticated
  using (public.is_member(org_id));
create policy attachments_insert on public.attachments for insert to authenticated
  with check (public.is_member(org_id) and created_by = auth.uid());
create policy attachments_delete on public.attachments for delete to authenticated
  using (created_by = auth.uid() or public.has_perm(org_id, 'configuracoes', 'delete'));

-- Auditoria: somente leitura e somente com permissão
create policy audit_select on public.audit_logs for select to authenticated
  using (public.has_perm(org_id, 'configuracoes.auditoria', 'view'));
