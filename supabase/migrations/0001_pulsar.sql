-- Pulsar, phase 1. Run once in the Supabase SQL editor, then run 0002.

-- ---------------------------------------------------------------- file system

create table public.folders (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users on delete cascade,
  parent_id  uuid references public.folders on delete cascade,
  name       text not null check (char_length(name) between 1 and 200),
  created_at timestamptz not null default now()
);
create index on public.folders (user_id);
create index on public.folders (parent_id);

create table public.notes (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null default auth.uid() references auth.users on delete cascade,
  folder_id       uuid references public.folders on delete cascade,
  title           text not null default '' check (char_length(title) <= 500),
  icon            text check (char_length(icon) <= 32),
  content         jsonb not null default '{"type":"doc","content":[{"type":"paragraph"}]}',
  -- Goes up by one whenever content changes. Saves state the version they
  -- started from, so a stale tab cannot overwrite newer text.
  content_version integer not null default 1,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index on public.notes (user_id);
create index on public.notes (folder_id);

-- One row per image. The object lives in storage at "{user_id}/{id}".
create table public.files (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users on delete cascade,
  note_id    uuid references public.notes on delete set null,
  name       text not null check (char_length(name) between 1 and 300),
  mime       text not null,
  size       bigint not null,
  created_at timestamptz not null default now()
);
create index on public.files (user_id);
create index on public.files (note_id);

alter table public.notes
  add column cover_file_id uuid references public.files on delete set null;
create index on public.notes (cover_file_id);

-- --------------------------------------------------------------- daily memory

-- One record per day.
create table public.daily_memory (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users on delete cascade,
  day        date not null,
  created_at timestamptz not null default now(),
  unique (user_id, day)
);

-- a) Today's record: what happened that day. Filled by the triggers below.
create table public.daily_activity (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null default auth.uid() references auth.users on delete cascade,
  daily_memory_id uuid not null references public.daily_memory on delete cascade,
  kind            text not null check (kind in ('note_created', 'note_edited', 'file_added')),
  note_id         uuid references public.notes on delete set null,
  file_id         uuid references public.files on delete set null,
  -- Copy of the note title or file name, so the day still reads correctly
  -- after the note or file is deleted.
  title           text not null default '',
  first_at        timestamptz not null default now(),
  last_at         timestamptz not null default now()
);
create index on public.daily_activity (daily_memory_id);
create index on public.daily_activity (file_id);
create index on public.daily_activity (note_id);
create unique index daily_activity_one_per_note
  on public.daily_activity (daily_memory_id, note_id)
  where kind in ('note_created', 'note_edited');

-- b) AI memory: conversation messages of that day. Structure only; nothing in
--    phase 1 reads or writes it.
create table public.daily_ai_memory (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null default auth.uid() references auth.users on delete cascade,
  daily_memory_id uuid not null references public.daily_memory on delete cascade,
  conversation_id uuid not null,
  role            text not null check (role in ('user', 'assistant', 'summary')),
  content         text not null,
  created_at      timestamptz not null default now()
);
create index on public.daily_ai_memory (daily_memory_id, created_at);

-- ------------------------------------------------------------------- triggers

-- The user's current date. The app sends its time zone as an X-Timezone header.
create function public.local_day() returns date
language plpgsql stable set search_path = '' as $$
begin
  return (now() at time zone coalesce(
    nullif(current_setting('request.headers', true), '')::json ->> 'x-timezone', 'UTC'))::date;
exception when others then
  return (now() at time zone 'UTC')::date;
end $$;

-- Today's daily_memory id, creating the record if this is the first activity.
create function public.today_memory_id(p_user uuid) returns uuid
language plpgsql set search_path = '' as $$
declare
  v_day date := public.local_day();
  v_id  uuid;
begin
  insert into public.daily_memory (user_id, day) values (p_user, v_day)
    on conflict (user_id, day) do nothing;
  select id into v_id from public.daily_memory where user_id = p_user and day = v_day;
  return v_id;
end $$;

create function public.notes_before_update() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.content is distinct from old.content then
    new.content_version := old.content_version + 1;
  end if;
  if (new.title, new.icon, new.content, new.cover_file_id)
     is distinct from (old.title, old.icon, old.content, old.cover_file_id) then
    new.updated_at := now();
  end if;
  return new;
end $$;
create trigger notes_before_update before update on public.notes
  for each row execute function public.notes_before_update();

-- A note created today stays "created" when it is edited later the same day.
create function public.log_note_activity() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and new.updated_at is not distinct from old.updated_at then
    return null;
  end if;
  insert into public.daily_activity (user_id, daily_memory_id, kind, note_id, title)
  values (new.user_id, public.today_memory_id(new.user_id),
          case tg_op when 'INSERT' then 'note_created' else 'note_edited' end,
          new.id, new.title)
  on conflict (daily_memory_id, note_id) where kind in ('note_created', 'note_edited')
    do update set title = excluded.title, last_at = now();
  return null;
end $$;
-- Depth 0 skips updates made by foreign keys, such as a cover cleared on delete.
create trigger log_note_activity after insert or update on public.notes
  for each row when (pg_trigger_depth() = 0) execute function public.log_note_activity();

create function public.log_file_activity() returns trigger
language plpgsql set search_path = '' as $$
begin
  insert into public.daily_activity (user_id, daily_memory_id, kind, note_id, file_id, title)
  values (new.user_id, public.today_memory_id(new.user_id), 'file_added', new.note_id, new.id, new.name);
  return null;
end $$;
create trigger log_file_activity after insert on public.files
  for each row execute function public.log_file_activity();

-- Files whose note is gone and that no other note still shows.
create function public.unused_files() returns table (id uuid)
language sql stable set search_path = '' as $$
  select f.id from public.files f
  where f.note_id is null
    and not exists (
      select 1 from public.notes n
      where n.user_id = f.user_id
        and (n.cover_file_id = f.id or n.content::text like '%' || f.id || '%'))
$$;

-- --------------------------------------------------------------------- access

do $$
declare t text;
begin
  foreach t in array array['folders', 'notes', 'files', 'daily_memory', 'daily_activity', 'daily_ai_memory'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy "own rows" on public.%I for all to authenticated
      using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;

revoke execute on function public.local_day(), public.today_memory_id(uuid), public.unused_files() from public, anon;
grant execute on function public.local_day(), public.today_memory_id(uuid), public.unused_files() to authenticated;

-- -------------------------------------------------------------------- storage

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('files', 'files', false, 10485760,
        array['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/avif']);

create policy "own files read" on storage.objects for select to authenticated
  using (bucket_id = 'files' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "own files add" on storage.objects for insert to authenticated
  with check (bucket_id = 'files' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "own files delete" on storage.objects for delete to authenticated
  using (bucket_id = 'files' and (storage.foldername(name))[1] = (select auth.uid())::text);
  