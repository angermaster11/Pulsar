-- PowerPoint files, and smaller files. Run after 0005 in the Supabase SQL
-- editor. Safe to run more than once.

update storage.buckets
set allowed_mime_types = array[
  'image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/avif',
  'application/pdf',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation']
where id = 'files';

-- Right after an upload, the app replaces the file with a compressed copy. That
-- is possible only until the file is recorded in public.files. From then on
-- nobody can overwrite it, and an assistant's key still cannot delete anything.
drop policy if exists "own files compress" on storage.objects;
create policy "own files compress" on storage.objects for update to authenticated
  using (
    bucket_id = 'files'
    and (storage.foldername(objects.name))[1] = (select auth.uid())::text
    and not exists (select 1 from public.files f where f.user_id || '/' || f.id = objects.name))
  with check (bucket_id = 'files' and (storage.foldername(objects.name))[1] = (select auth.uid())::text);

drop policy if exists "ai key files compress" on storage.objects;
create policy "ai key files compress" on storage.objects for update to anon
  using (
    bucket_id = 'files'
    and (storage.foldername(objects.name))[1] = (select public.ai_key_user())::text
    and not exists (select 1 from public.files f where f.user_id || '/' || f.id = objects.name))
  with check (bucket_id = 'files' and (storage.foldername(objects.name))[1] = (select public.ai_key_user())::text);
