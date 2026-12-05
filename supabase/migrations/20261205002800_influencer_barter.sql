-- =====================================================================
-- v0.19.0 — Controle de permutas das influenciadoras
-- Pacote mensal = parceria (início, fim, valor da permuta) — já existia.
-- Divulgação do mês = entrega com data e descrição — já existia.
-- Novo: movimentos da permuta (retiradas de produtos e créditos extras) para
-- calcular o saldo de cada influenciadora: positivo = crédito dela com a loja;
-- negativo = ela retirou mais do que a permuta (está devendo à loja).
-- =====================================================================
create table public.influencer_barter_moves (
  id              uuid primary key default gen_random_uuid(),
  org_id          uuid not null references public.organizations(id) on delete cascade,
  influencer_id   uuid not null references public.influencers(id) on delete cascade,
  partnership_id  uuid references public.influencer_partnerships(id) on delete set null,
  move_date       date not null,
  kind            text not null check (kind in ('retirada','credito')),
  amount          numeric(12,2) not null check (amount > 0),
  description     text not null check (char_length(description) between 2 and 500),
  created_by      uuid references auth.users(id) default auth.uid(),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index influencer_barter_moves_inf_idx on public.influencer_barter_moves (influencer_id, move_date);

-- Influenciadora e pacote precisam ser da mesma empresa do movimento
create or replace function public.tg_barter_move_consistency() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from influencers where id = new.influencer_id and org_id = new.org_id) then
    raise exception 'Influenciadora inválida.' using errcode = '23514';
  end if;
  if new.partnership_id is not null and not exists (
       select 1 from influencer_partnerships where id = new.partnership_id and org_id = new.org_id and influencer_id = new.influencer_id) then
    raise exception 'O pacote informado não é desta influenciadora.' using errcode = '23514';
  end if;
  return new;
end $$;
create trigger influencer_barter_moves_consistency before insert or update on public.influencer_barter_moves
  for each row execute function public.tg_barter_move_consistency();
create trigger influencer_barter_moves_updated_at before update on public.influencer_barter_moves
  for each row execute function public.tg_set_updated_at();
create trigger influencer_barter_moves_audit after insert or update or delete on public.influencer_barter_moves
  for each row execute function public.tg_audit();

alter table public.influencer_barter_moves enable row level security;
create policy influencer_barter_moves_select on public.influencer_barter_moves for select to authenticated using (public.has_perm(org_id, 'marketing', 'view'));
create policy influencer_barter_moves_insert on public.influencer_barter_moves for insert to authenticated with check (public.has_perm(org_id, 'marketing', 'create'));
create policy influencer_barter_moves_update on public.influencer_barter_moves for update to authenticated
  using (public.has_perm(org_id, 'marketing', 'edit')) with check (public.has_perm(org_id, 'marketing', 'edit'));
create policy influencer_barter_moves_delete on public.influencer_barter_moves for delete to authenticated using (public.has_perm(org_id, 'marketing', 'delete'));
