-- =====================================================================
-- v0.20.0 — Importação do histórico de permutas das influencers
-- Uma planilha com linhas de pacote, divulgação, retirada e crédito.
-- Pacotes entram primeiro; divulgações e retiradas são ligadas ao pacote
-- da influencer que cobre a data. Reimportar não duplica (import_hash).
-- =====================================================================
alter table public.influencer_partnerships add column if not exists import_hash text;
alter table public.influencer_deliverables add column if not exists import_hash text;
alter table public.influencer_barter_moves add column if not exists import_hash text;
create unique index if not exists influencer_partnerships_import_key on public.influencer_partnerships (org_id, import_hash) where import_hash is not null;
create unique index if not exists influencer_deliverables_import_key on public.influencer_deliverables (org_id, import_hash) where import_hash is not null;
create unique index if not exists influencer_barter_moves_import_key on public.influencer_barter_moves (org_id, import_hash) where import_hash is not null;

create or replace function public.import_influencer_barter(p_org uuid, p_rows jsonb)
returns jsonb language plpgsql security invoker set search_path = public as $$
declare
  r jsonb; v_inf uuid; v_pkg uuid; v_date date; v_new_inf int := 0;
  n_pkg int := 0; n_post int := 0; n_move int := 0; n_skip int := 0; errs jsonb := '[]'::jsonb; v_id uuid;
begin
  if not has_perm(p_org, 'marketing', 'create') then raise exception 'Sem permissão para importar.' using errcode = '42501'; end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 3000 then
    raise exception 'Envie até 3.000 linhas por importação.' using errcode = '22023';
  end if;

  -- 1) influencers que ainda não existem
  for r in select distinct on (lower(trim(x ->> 'influencer'))) x from jsonb_array_elements(p_rows) x loop
    if not exists (select 1 from influencers where org_id = p_org and lower(name) = lower(trim(r ->> 'influencer'))) then
      insert into influencers (org_id, name, accepts_barter) values (p_org, trim(r ->> 'influencer'), true);
      v_new_inf := v_new_inf + 1;
    end if;
  end loop;

  -- 2) pacotes primeiro, depois o resto (em ordem de data)
  for r in select x from jsonb_array_elements(p_rows) x
            order by case when x ->> 'tipo' = 'pacote' then 0 else 1 end, x ->> 'data' loop
    select id into v_inf from influencers where org_id = p_org and lower(name) = lower(trim(r ->> 'influencer')) limit 1;
    v_date := (r ->> 'data')::date;
    if r ->> 'tipo' = 'pacote' then
      insert into influencer_partnerships (org_id, influencer_id, kind, status, start_date, end_date, barter_value, barter_description, import_hash)
      values (p_org, v_inf, 'permuta', 'fechada', v_date, nullif(r ->> 'fim', '')::date, coalesce((r ->> 'valor')::numeric, 0),
              nullif(trim(r ->> 'descricao'), ''), r ->> 'hash')
      on conflict (org_id, import_hash) where import_hash is not null do nothing returning id into v_id;
      if v_id is null then n_skip := n_skip + 1; else n_pkg := n_pkg + 1; end if;
      v_id := null;
      continue;
    end if;
    -- pacote da influencer que cobre a data (o mais recente, se houver sobreposição)
    select id into v_pkg from influencer_partnerships
     where org_id = p_org and influencer_id = v_inf and status <> 'cancelada'
       and (start_date is null or start_date <= v_date) and (end_date is null or end_date >= v_date)
     order by start_date desc nulls last limit 1;
    if r ->> 'tipo' = 'divulgacao' then
      if v_pkg is null then
        errs := errs || jsonb_build_object('linha', r -> 'linha', 'erro', 'Sem pacote dessa influencer cobrindo ' || to_char(v_date, 'DD/MM/YYYY') || '.');
        continue;
      end if;
      insert into influencer_deliverables (org_id, partnership_id, description, format, delivered_at, url, status, import_hash)
      values (p_org, v_pkg, left(trim(r ->> 'descricao'), 200), nullif(trim(r ->> 'formato'), ''), v_date, nullif(trim(r ->> 'link'), ''), 'entregue', r ->> 'hash')
      on conflict (org_id, import_hash) where import_hash is not null do nothing returning id into v_id;
      if v_id is null then n_skip := n_skip + 1; else n_post := n_post + 1; end if;
    else
      insert into influencer_barter_moves (org_id, influencer_id, partnership_id, move_date, kind, amount, description, import_hash)
      values (p_org, v_inf, v_pkg, v_date, r ->> 'tipo', (r ->> 'valor')::numeric, left(trim(r ->> 'descricao'), 500), r ->> 'hash')
      on conflict (org_id, import_hash) where import_hash is not null do nothing returning id into v_id;
      if v_id is null then n_skip := n_skip + 1; else n_move := n_move + 1; end if;
    end if;
    v_id := null;
  end loop;
  return jsonb_build_object('influencers_novas', v_new_inf, 'pacotes', n_pkg, 'divulgacoes', n_post, 'movimentos', n_move, 'ignoradas', n_skip, 'erros', errs);
end $$;
revoke execute on function public.import_influencer_barter(uuid, jsonb) from public, anon;
grant execute on function public.import_influencer_barter(uuid, jsonb) to authenticated, service_role;
