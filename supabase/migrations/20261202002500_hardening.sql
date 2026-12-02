-- =====================================================================
-- v0.15.0 — Endurecimento após auditoria independente (docs/AUDITORIA.md)
--   S1  funções do schema public executáveis pelo papel anon (chave pública)
--   S2  avaliação de desempenho podia ser movida para colaborador de outra empresa
--   S6  qualquer membro podia gravar ai_usage e esgotar o orçamento da IA
--   S7  conciliação de cartão sem trilha de auditoria
--   F1  vendas à vista (dinheiro/PIX/transferência), estornos e reembolsos sem conta
--       financeira: o saldo por conta não refletia o dinheiro que entrou/saiu
-- =====================================================================

-- ---------------------------------------------------------------------
-- S2 — Avaliações: o colaborador avaliado é imutável e o WITH CHECK
-- passa a exigir as mesmas condições do USING (antes: true).
-- ---------------------------------------------------------------------
drop policy if exists performance_reviews_update on public.performance_reviews;
create policy performance_reviews_update on public.performance_reviews for update to authenticated
  using (has_perm(org_id, 'equipe.avaliacoes', 'edit') or (reviewer_id = auth.uid() and is_member(org_id))
         or (status = 'compartilhada' and employee_is_me(employee_id)))
  with check (has_perm(org_id, 'equipe.avaliacoes', 'edit') or (reviewer_id = auth.uid() and is_member(org_id))
         or (status = 'compartilhada' and employee_is_me(employee_id)));

create or replace function public.tg_review_immutable() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.employee_id is distinct from old.employee_id then
    raise exception 'Não é possível transferir a avaliação para outro colaborador.' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists performance_reviews_immutable on public.performance_reviews;
create trigger performance_reviews_immutable before update on public.performance_reviews
  for each row execute function public.tg_review_immutable();

-- ---------------------------------------------------------------------
-- S6 — Registro de uso da IA somente pelo servidor (service_role).
-- ---------------------------------------------------------------------
drop policy if exists ai_usage_insert on public.ai_usage;

-- ---------------------------------------------------------------------
-- S7 — Trilha de auditoria da conciliação de cartão.
-- ---------------------------------------------------------------------
drop trigger if exists card_settlements_audit on public.card_settlements;
create trigger card_settlements_audit after insert or update or delete on public.card_settlements
  for each row execute function public.tg_audit();

-- ---------------------------------------------------------------------
-- F1 — Conta financeira padrão para títulos de venda já liquidados.
-- Dinheiro → conta do tipo caixa (da unidade, se houver); PIX/transferência/
-- débito → conta banco/carteira digital. Estornos e reembolsos usam a conta
-- por onde o dinheiro da venda entrou. Títulos avulsos não são alterados.
-- ---------------------------------------------------------------------
create or replace function public.default_account_for(p_org uuid, p_unit uuid, p_method public.payment_method)
returns uuid language sql stable security definer set search_path = public as $$
  select a.id from financial_accounts a
   where a.org_id = p_org and a.active
     and case when p_method = 'dinheiro' then a.type = 'caixa'
              else a.type in ('banco', 'carteira_digital') end
   order by (a.unit_id is not distinct from p_unit) desc, (a.unit_id is null) desc, a.created_at
   limit 1
$$;
revoke execute on function public.default_account_for(uuid, uuid, public.payment_method) from public, anon;
grant execute on function public.default_account_for(uuid, uuid, public.payment_method) to authenticated, service_role;

create or replace function public.tg_entries_sale_account() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_sale uuid;
begin
  if new.account_id is not null or new.status <> 'pago' then return new; end if;
  v_sale := coalesce(new.sale_id, (select r.sale_id from sale_returns r where r.id = new.sale_return_id));
  if v_sale is null then return new; end if;
  if new.kind = 'pagar' then
    -- devolve pela mesma conta em que o dinheiro da venda entrou
    select p.account_id into new.account_id
      from financial_payments p join financial_entries e on e.id = p.entry_id
     where e.sale_id = v_sale and e.kind = 'receber' and p.account_id is not null
     order by p.paid_at desc limit 1;
  end if;
  if new.account_id is null and new.payment_method is not null and new.payment_method <> 'cartao_credito' then
    new.account_id := default_account_for(new.org_id, new.unit_id, new.payment_method);
  end if;
  return new;
end $$;
drop trigger if exists financial_entries_sale_account on public.financial_entries;
create trigger financial_entries_sale_account before insert on public.financial_entries
  for each row execute function public.tg_entries_sale_account();

-- ---------------------------------------------------------------------
-- S3 — Criação de novas empresas fechada por padrão.
-- A primeira empresa da instalação pode ser criada; depois disso só com
-- platform_settings.allow_org_creation = true (alterado pelo SQL editor /
-- service_role). Fecha o caminho "cadastro pela API pública + RPC direta".
-- ---------------------------------------------------------------------
create table if not exists public.platform_settings (
  id                  boolean primary key default true check (id),
  allow_org_creation  boolean not null default false,
  updated_at          timestamptz not null default now()
);
alter table public.platform_settings enable row level security;
insert into public.platform_settings (id) values (true) on conflict (id) do nothing;
revoke all on public.platform_settings from anon, authenticated;

create or replace function public.tg_org_creation_gate() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null
     and exists (select 1 from organizations)
     and not coalesce((select allow_org_creation from platform_settings where id), false) then
    raise exception 'A criação de novas empresas está desativada nesta instalação. Peça um convite ao administrador.'
      using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists organizations_creation_gate on public.organizations;
create trigger organizations_creation_gate before insert on public.organizations
  for each row execute function public.tg_org_creation_gate();

-- ---------------------------------------------------------------------
-- S1 — (por último, para cobrir também as funções criadas acima) Nenhuma função do schema public é executável sem login.
-- Preserva o que "authenticated" já podia executar (grant explícito) e
-- remove o acesso herdado de PUBLIC e o grant direto ao anon.
-- ---------------------------------------------------------------------
do $$
declare f record;
begin
  for f in
    select p.oid, p.oid::regprocedure::text as sig
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.prokind = 'f'
       and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
  loop
    if has_function_privilege('authenticated', f.oid, 'execute') then
      execute format('grant execute on function %s to authenticated', f.sig);
    end if;
    execute format('revoke execute on function %s from public, anon', f.sig);
    execute format('grant execute on function %s to service_role', f.sig);
  end loop;
end $$;

-- Funções criadas daqui em diante não nascem executáveis por PUBLIC/anon.
-- (o revoke de PUBLIC precisa ser global: "in schema" não remove o padrão do Postgres)
alter default privileges revoke execute on functions from public;
alter default privileges in schema public revoke execute on functions from anon;

-- Funções de semeadura rodam dentro de create_organization (security definer) ou pelo
-- service_role; um usuário logado não deve recriar permissões padrão removidas.
do $$
declare f record;
begin
  for f in
    select p.oid::regprocedure::text as sig
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.prokind = 'f' and p.proname like 'seed\_%'
  loop
    execute format('revoke execute on function %s from authenticated', f.sig);
  end loop;
end $$;
