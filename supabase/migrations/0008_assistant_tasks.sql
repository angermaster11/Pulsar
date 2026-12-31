-- Work that Pulsar's voice agent hands to an assistant such as Muse, and what
-- the assistant sends back. Run after 0007 in the Supabase SQL editor. Safe to
-- run more than once.
--
-- Nobody can call Muse from outside. So a task waits here until the assistant
-- looks, which it does with its AI key, and the answer waits here until Pulsar
-- tells you.

create table if not exists public.assistant_tasks (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users on delete cascade,
  -- What the assistant should do. Empty when it wrote to you on its own.
  request     text not null default '' check (char_length(request) <= 4000),
  language    text not null default 'english' check (language in ('hindi', 'english')),
  status      text not null default 'waiting' check (status in ('waiting', 'taken', 'done', 'failed', 'question')),
  answer      text not null default '' check (char_length(answer) <= 4000),
  -- What it made for you.
  file_id     uuid references public.files on delete set null,
  note_id     uuid references public.notes on delete set null,
  created_at  timestamptz not null default now(),
  taken_at    timestamptz,
  finished_at timestamptz,
  -- When Pulsar told you the answer.
  told_at     timestamptz,
  check (request <> '' or answer <> '')
);
create index if not exists assistant_tasks_user_idx on public.assistant_tasks (user_id, created_at desc);
create index if not exists assistant_tasks_file_idx on public.assistant_tasks (file_id);
create index if not exists assistant_tasks_note_idx on public.assistant_tasks (note_id);

alter table public.assistant_tasks enable row level security;
drop policy if exists "own rows" on public.assistant_tasks;
create policy "own rows" on public.assistant_tasks for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists "ai key" on public.assistant_tasks;
create policy "ai key" on public.assistant_tasks for all to anon
  using (user_id = (select public.ai_key_user())) with check (user_id = (select public.ai_key_user()));

-- An assistant can answer and write to you. It cannot change what you asked,
-- give itself work, or delete anything.
revoke all on public.assistant_tasks from anon, authenticated;
grant select, insert, update, delete on public.assistant_tasks to authenticated;
grant select on public.assistant_tasks to anon;
grant update (status, answer, file_id, note_id, taken_at, finished_at) on public.assistant_tasks to anon;
grant insert (user_id, status, answer, file_id, note_id, finished_at) on public.assistant_tasks to anon;

-- Tasks an assistant should do now. One that was taken but not finished comes
-- back after a while, and after a week nobody waits for it any more.
create or replace function public.open_tasks() returns setof public.assistant_tasks
language sql stable set search_path = '' as $$
  select * from public.assistant_tasks
  where (status = 'waiting' or (status = 'taken' and taken_at < now() - interval '20 minutes'))
    and created_at > now() - interval '7 days'
  order by created_at
$$;

-- Hands them to the assistant that asks. Two that ask at once never get the same.
create or replace function public.take_tasks()
returns table (id uuid, request text, language text, created_at timestamptz)
language sql set search_path = '' as $$
  with mine as (
    select t.id from public.assistant_tasks t
    where t.id in (select o.id from public.open_tasks() o)
    for update skip locked
  ), taken as (
    update public.assistant_tasks t set status = 'taken', taken_at = now()
    from mine where t.id = mine.id
    returning t.id, t.request, t.language, t.created_at
  )
  select * from taken order by created_at
$$;

-- Checks the key and counts, in one step because an assistant asks every minute.
-- No row means that the key is not valid.
create or replace function public.count_open_tasks() returns table (waiting integer)
language sql set search_path = '' as $$
  select (select count(*)::integer from public.open_tasks()) from public.use_ai_key()
$$;

revoke execute on function public.open_tasks(), public.take_tasks(), public.count_open_tasks() from public;
grant execute on function public.open_tasks(), public.take_tasks(), public.count_open_tasks() to anon, authenticated;
