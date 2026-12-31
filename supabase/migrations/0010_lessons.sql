-- The history of teach mode: every lesson with its scenes, how far you came, and
-- the note that was saved from it. Run after 0009 in the Supabase SQL editor.
-- Safe to run more than once.

create table if not exists public.lessons (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users on delete cascade,
  topic      text not null check (char_length(topic) between 1 and 200),
  -- What you asked, in your words.
  ask        text not null check (char_length(ask) <= 1000),
  scenes     jsonb not null check (jsonb_typeof(scenes) = 'array'),
  total      integer not null generated always as (jsonb_array_length(scenes)) stored,
  -- The scene to go on with, from 0. The same as total when it is finished.
  position   integer not null default 0 check (position >= 0),
  note_id    uuid references public.notes on delete set null,
  created_at timestamptz not null default now(),
  seen_at    timestamptz not null default now()
);
create index if not exists lessons_user_idx on public.lessons (user_id, seen_at desc);
create index if not exists lessons_note_idx on public.lessons (note_id);

alter table public.lessons enable row level security;
drop policy if exists "own rows" on public.lessons;
create policy "own rows" on public.lessons for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
revoke all on public.lessons from anon, authenticated;
grant select, insert, update, delete on public.lessons to authenticated;
