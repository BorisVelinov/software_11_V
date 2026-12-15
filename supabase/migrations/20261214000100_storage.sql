-- Снимки на профили и коли: публичен bucket, до 5 MB, само изображения.
-- Всеки потребител качва и трие само в папката си: photos/<user id>/...

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'photos',
  'photos',
  true,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/heic', 'image/heif', 'image/avif']
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Публичните адреси не минават през RLS. Тази политика е за изтриване и подмяна:
-- Postgres изисква редът да е видим за потребителя, за да го промени.
create policy photos_select_own on storage.objects
  for select to authenticated
  using (bucket_id = 'photos' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy photos_insert_own on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'photos' and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy photos_update_own on storage.objects
  for update to authenticated
  using (bucket_id = 'photos' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (
    bucket_id = 'photos' and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy photos_delete_own on storage.objects
  for delete to authenticated
  using (bucket_id = 'photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
