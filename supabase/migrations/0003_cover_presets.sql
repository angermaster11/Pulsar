-- Built-in covers. Run after 0002 in the Supabase SQL editor. Safe to run more
-- than once. Changes no existing note.

-- Name of a built-in cover. A note has this or an uploaded cover, not both.
alter table public.notes
  add column if not exists cover_preset text check (char_length(cover_preset) <= 40);

create or replace function public.notes_before_update() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.content is distinct from old.content then
    new.content_version := old.content_version + 1;
  end if;
  if (new.title, new.icon, new.content, new.cover_file_id, new.cover_preset)
     is distinct from (old.title, old.icon, old.content, old.cover_file_id, old.cover_preset) then
    new.updated_at := now();
  end if;
  return new;
end $$;
