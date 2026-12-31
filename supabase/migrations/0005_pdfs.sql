-- PDFs in folders and notes, for you and for AI assistants. Run after 0004 in
-- the Supabase SQL editor. Safe to run more than once.
--
-- A PDF in a folder is "listed": it has its own place in the file tree. Images
-- and PDFs inside a note are not; they belong to the note in note_id.

alter table public.files
  add column if not exists listed boolean not null default false,
  add column if not exists folder_id uuid references public.folders on delete set null;
create index if not exists files_folder_id_idx on public.files (folder_id);

-- PDFs go with their folder. Unlisting them lets the app's clean-up remove
-- them from storage too, unless a note still links to them.
create or replace function public.unlist_folder_files() returns trigger
language plpgsql set search_path = '' as $$
begin
  update public.files set listed = false where folder_id = old.id;
  return old;
end $$;
drop trigger if exists unlist_folder_files on public.folders;
create trigger unlist_folder_files before delete on public.folders
  for each row execute function public.unlist_folder_files();

-- Files that have no place in the tree, whose note is gone, and that no other
-- note still shows.
create or replace function public.unused_files() returns table (id uuid)
language sql stable set search_path = '' as $$
  select f.id from public.files f
  where f.note_id is null
    and not f.listed
    and not exists (
      select 1 from public.notes n
      where n.user_id = f.user_id
        and (n.cover_file_id = f.id or n.content::text like '%' || f.id || '%'))
$$;

-- 50 MB is the most the free tier takes per file.
update storage.buckets
set file_size_limit = 52428800,
    allowed_mime_types = array['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/avif', 'application/pdf']
where id = 'files';

-- An assistant with a key can add and read files. It cannot change or delete them.
drop policy if exists "ai key" on public.files;
create policy "ai key" on public.files for all to anon
  using (user_id = (select public.ai_key_user()))
  with check (user_id = (select public.ai_key_user()));
revoke all on public.files from anon;
grant select, insert on public.files to anon;

drop policy if exists "ai key files read" on storage.objects;
create policy "ai key files read" on storage.objects for select to anon
  using (bucket_id = 'files' and (storage.foldername(name))[1] = (select public.ai_key_user())::text);
drop policy if exists "ai key files add" on storage.objects;
create policy "ai key files add" on storage.objects for insert to anon
  with check (bucket_id = 'files' and (storage.foldername(name))[1] = (select public.ai_key_user())::text);
