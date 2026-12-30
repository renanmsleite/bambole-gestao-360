-- Posição do fornecedor no menu, escolhida pela loja. Sem posição, vai depois dos que têm, em ordem alfabética.
alter table public.suppliers add column menu_order integer check (menu_order between 1 and 999);
