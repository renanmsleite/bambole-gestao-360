-- =====================================================================
-- 0010: Alterar o valor de um título recalcula o status (ex.: pago -> parcial)
-- =====================================================================
create or replace function public.tg_entries_amount_changed()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.amount is distinct from old.amount and new.status not in ('cancelado','renegociado') then
    if new.amount < coalesce(new.paid_amount, 0) - 0.005 then
      raise exception 'O valor não pode ser menor que o já pago (R$ %).', new.paid_amount using errcode = '22023';
    end if;
    perform recalc_entry(new.id);
  end if;
  return new;
end $$;
create trigger financial_entries_amount_changed after update of amount on public.financial_entries
  for each row execute function public.tg_entries_amount_changed();
