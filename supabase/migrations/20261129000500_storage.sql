-- =====================================================================
-- 0005: Supabase Storage — bucket privado de anexos
-- Caminho obrigatório: {org_id}/{entidade}/{arquivo}
-- =====================================================================
insert into storage.buckets (id, name, public, file_size_limit)
values ('attachments', 'attachments', false, 20971520)
on conflict (id) do nothing;

create policy "attachments_read_org" on storage.objects for select to authenticated
  using (bucket_id = 'attachments' and public.is_member(((storage.foldername(name))[1])::uuid));

create policy "attachments_insert_org" on storage.objects for insert to authenticated
  with check (bucket_id = 'attachments' and public.is_member(((storage.foldername(name))[1])::uuid));

create policy "attachments_delete_owner" on storage.objects for delete to authenticated
  using (bucket_id = 'attachments' and owner = auth.uid());
