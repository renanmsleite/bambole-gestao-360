-- =====================================================================
-- 0014: vínculo memberships → profiles para o PostgREST
-- As telas consultam memberships com profiles embutido (nome do usuário).
-- Sem chave estrangeira direta para profiles, a consulta falhava em
-- produção e as listas de usuários/vendedores vinham vazias.
-- =====================================================================
insert into public.profiles (id, email, full_name)
select u.id, u.email, coalesce(u.raw_user_meta_data ->> 'full_name', u.email)
  from auth.users u
 where not exists (select 1 from public.profiles p where p.id = u.id)
   and exists (select 1 from public.memberships m where m.user_id = u.id);

alter table public.memberships
  add constraint memberships_user_profile_fk foreign key (user_id) references public.profiles(id) on delete cascade;

do $$ begin perform pg_notify('pgrst', 'reload schema'); exception when others then null; end $$;
