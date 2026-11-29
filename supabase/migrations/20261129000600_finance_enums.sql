-- =====================================================================
-- 0006: Novos valores de enum do Financeiro
-- (arquivo separado: valores novos de enum só podem ser usados após commit)
-- =====================================================================
alter type public.entry_status add value if not exists 'parcial';
alter type public.entry_status add value if not exists 'renegociado';

alter type public.dre_group add value if not exists 'deducao';
alter type public.dre_group add value if not exists 'despesa_variavel';
alter type public.dre_group add value if not exists 'despesa_fixa';
alter type public.dre_group add value if not exists 'receita_financeira';
alter type public.dre_group add value if not exists 'amortizacao';
alter type public.dre_group add value if not exists 'captacao';
