-- Keys that let an AI assistant use Pulsar. Run after 0003 in the Supabase SQL
-- editor. Safe to run more than once.
--
-- An assistant sends its key in the X-Pulsar-Key header and has no login, so it
-- arrives as the "anon" role. Without a valid key anon sees nothing. With one it
-- can read and write notes and folders. It has no right to delete anything.

create table if not exists public.ai_keys (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid() references auth.users on delete cascade,
  name         text not null check (char_length(name) between 1 and 60),
  -- SHA-256 of the key. The key itself is shown once and never stored.
  key_hash     text not null unique,
  -- Decides which day the assistant's edits belong to.
  timezone     text not null default 'UTC',
  created_at   timestamptz not null default now(),
  last_used_at timestamptz
);
alter table public.ai_keys enable row level security;
drop policy if exists "own rows" on public.ai_keys;
create policy "own rows" on public.ai_keys for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
revoke all on public.ai_keys from anon;
grant select, insert, delete on public.ai_keys to authenticated;

-- The user whose key came with this request, or null.
create or replace function public.ai_key_user() returns uuid
language sql stable security definer set search_path = '' as $$
  select user_id from public.ai_keys
  where key_hash = encode(sha256(convert_to(
    nullif(current_setting('request.headers', true), '')::json ->> 'x-pulsar-key', 'UTF8')), 'hex')
$$;

-- Checks the key at the start of a request and notes when it was used.
create or replace function public.use_ai_key() returns table (user_id uuid, timezone text)
language sql security definer set search_path = '' as $$
  update public.ai_keys k set last_used_at = now()
  where k.user_id = public.ai_key_user()
    and k.key_hash = encode(sha256(convert_to(
      nullif(current_setting('request.headers', true), '')::json ->> 'x-pulsar-key', 'UTF8')), 'hex')
  returning k.user_id, k.timezone
$$;

do $$
declare
  t text;
  verbs text;
begin
  for t, verbs in values
    ('folders', 'select, insert'),
    ('notes', 'select, insert, update'),
    -- Written by the triggers that record what happened today.
    ('daily_memory', 'select, insert'),
    ('daily_activity', 'select, insert, update')
  loop
    execute format('drop policy if exists "ai key" on public.%I', t);
    execute format('create policy "ai key" on public.%I for all to anon
      using (user_id = (select public.ai_key_user()))
      with check (user_id = (select public.ai_key_user()))', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant %s on public.%I to anon', verbs, t);
  end loop;
end $$;

-- Notes with the words in their title or text, newest edit first.
create or replace function public.search_notes(p_query text)
returns table (id uuid, title text, folder_id uuid, updated_at timestamptz)
language sql stable set search_path = '' as $$
  select n.id, n.title, n.folder_id, n.updated_at from public.notes n
  where position(lower(p_query) in lower(n.title)) > 0
     or exists (
       select 1 from jsonb_path_query(n.content, '$.**.text') as piece
       where position(lower(p_query) in lower(piece #>> '{}')) > 0)
  order by n.updated_at desc
  limit 30
$$;

revoke execute on function public.ai_key_user(), public.use_ai_key(), public.search_notes(text) from public;
grant execute on function public.ai_key_user(), public.use_ai_key(), public.search_notes(text) to anon, authenticated;
grant execute on function public.local_day(), public.today_memory_id(uuid) to anon;
