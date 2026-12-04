-- =====================================================================
-- v0.18.0 — Importação do histórico financeiro (o que já foi pago e recebido)
-- Uma chamada grava o lote inteiro: cada linha vira um título (já liquidado
-- quando tem data de pagamento) pelo mesmo caminho do lançamento manual.
-- Linhas já importadas (mesmo import_hash) são ignoradas, não duplicadas.
-- =====================================================================
create or replace function public.import_financial_titles(p_org uuid, p_rows jsonb)
returns jsonb language plpgsql security invoker set search_path = public as $$
declare r jsonb; v_ins int := 0; v_skip int := 0; v_err text := null;
begin
  if not has_perm(p_org, 'financeiro.importacao', 'create') then
    raise exception 'Sem permissão para importar.' using errcode = '42501';
  end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 2000 then
    raise exception 'Envie até 2.000 linhas por importação.' using errcode = '22023';
  end if;
  for r in select * from jsonb_array_elements(p_rows) loop
    begin
      perform create_financial_entries(r || jsonb_build_object('org_id', p_org));
      v_ins := v_ins + 1;
    exception when unique_violation then
      v_skip := v_skip + 1;   -- já importada antes
    end;
  end loop;
  return jsonb_build_object('inserted', v_ins, 'skipped', v_skip);
end $$;
revoke execute on function public.import_financial_titles(uuid, jsonb) from public, anon;
grant execute on function public.import_financial_titles(uuid, jsonb) to authenticated, service_role;
