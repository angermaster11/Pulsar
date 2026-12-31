-- The voice agent: search over your notes and files, and what it remembers.
-- Run after 0006 in the Supabase SQL editor. Safe to run more than once.

create extension if not exists vector with schema extensions;

-- ------------------------------------------------------------ library search

-- One row per note, PDF or presentation that has been read for search.
create table if not exists public.library_sources (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users on delete cascade,
  note_id    uuid unique references public.notes on delete cascade,
  file_id    uuid unique references public.files on delete cascade,
  -- What was read. A note is read again when this no longer matches.
  version    text not null,
  -- Why there is nothing to search, such as a scanned PDF without text.
  problem    text,
  indexed_at timestamptz not null default now(),
  check (num_nonnulls(note_id, file_id) = 1)
);
create index if not exists library_sources_user_idx on public.library_sources (user_id);

-- Its text in pieces of about a paragraph or two.
create table if not exists public.library_parts (
  source_id uuid not null references public.library_sources on delete cascade,
  position  integer not null,
  user_id   uuid not null default auth.uid() references auth.users on delete cascade,
  -- "Page 3", "Slide 2", or the heading above it in a note.
  place     text not null default '',
  content   text not null,
  embedding extensions.vector(384) not null,
  words     tsvector generated always as (to_tsvector('english', place || ' ' || content)) stored,
  primary key (source_id, position)
);
create index if not exists library_parts_user_idx on public.library_parts (user_id);
create index if not exists library_parts_words_idx on public.library_parts using gin (words);

create or replace function public.note_version(n public.notes) returns text
language sql immutable set search_path = '' as $$
  select n.content_version || ':' || md5(n.title)
$$;

-- Notes and files that are new or have changed since they were last read.
create or replace function public.library_todo()
returns table (note_id uuid, file_id uuid, title text, mime text, version text)
language sql stable set search_path = '' as $$
  select n.id, null::uuid, n.title, null::text, public.note_version(n)
  from public.notes n
  left join public.library_sources s on s.note_id = n.id
  where s.version is distinct from public.note_version(n)
  union all
  select null, f.id, f.name, f.mime, '1'
  from public.files f
  left join public.library_sources s on s.file_id = f.id
  where s.version is distinct from '1'
    and f.mime in ('application/pdf', 'application/vnd.ms-powerpoint',
                   'application/vnd.openxmlformats-officedocument.presentationml.presentation')
$$;

-- Replaces everything stored for one note or file.
-- p_parts: [{"place": "Page 1", "content": "...", "embedding": "[0.1,...]"}]
create or replace function public.save_library_source(
  p_note uuid, p_file uuid, p_version text, p_problem text, p_parts jsonb) returns void
language plpgsql set search_path = '' as $$
declare v_id uuid;
begin
  if p_note is not null then
    insert into public.library_sources (note_id, version, problem) values (p_note, p_version, p_problem)
    on conflict (note_id) do update
      set version = excluded.version, problem = excluded.problem, indexed_at = now()
    returning id into v_id;
  else
    insert into public.library_sources (file_id, version, problem) values (p_file, p_version, p_problem)
    on conflict (file_id) do update
      set version = excluded.version, problem = excluded.problem, indexed_at = now()
    returning id into v_id;
  end if;
  delete from public.library_parts where source_id = v_id;
  insert into public.library_parts (source_id, position, place, content, embedding)
  select v_id, item.nr, item.part ->> 'place', item.part ->> 'content',
         (item.part ->> 'embedding')::extensions.vector(384)
  from jsonb_array_elements(p_parts) with ordinality as item(part, nr);
end $$;

-- Any of the words, not all of them.
create or replace function public.any_word(p_query text) returns tsquery
language sql stable set search_path = '' as $$
  select coalesce(string_agg(quote_literal(lexeme), ' | '), '')::tsquery
  from unnest(to_tsvector('english', p_query))
$$;

-- By meaning and by words. A part that both find comes first. Without an
-- embedding, only by words.
create or replace function public.search_library(p_embedding text, p_query text, p_limit integer default 5)
returns table (note_id uuid, file_id uuid, title text, place text, part integer, content text,
               similarity real, has_words boolean)
language sql stable set search_path = 'public', 'extensions' as $$
  with meaning as (
    select source_id, position, 1 - (embedding <=> p_embedding::vector(384)) as similarity,
           row_number() over (order by embedding <=> p_embedding::vector(384)) as place_nr
    from library_parts where p_embedding is not null
    order by embedding <=> p_embedding::vector(384) limit 30
  ), spoken as (
    select source_id, position,
           row_number() over (order by ts_rank_cd(words, any_word(p_query), 1) desc) as place_nr
    from library_parts where words @@ any_word(p_query)
    order by ts_rank_cd(words, any_word(p_query), 1) desc limit 30
  )
  select s.note_id, s.file_id, coalesce(n.title, f.name), p.place, p.position, p.content,
         coalesce(m.similarity, 0)::real, w.place_nr is not null
  from meaning m full join spoken w using (source_id, position)
  join library_parts p using (source_id, position)
  join library_sources s on s.id = p.source_id
  left join notes n on n.id = s.note_id
  left join files f on f.id = s.file_id
  order by coalesce(1.0 / (60 + m.place_nr), 0) + coalesce(1.0 / (60 + w.place_nr), 0) desc
  limit least(p_limit, 20)
$$;

-- -------------------------------------------------------------------- memory

-- Short-term memory is one conversation: its messages in daily_ai_memory and a
-- summary of the older ones. After a pause a new conversation starts.
create table if not exists public.agent_conversations (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users on delete cascade,
  summary    text not null default '',
  -- Messages up to here are in the summary and in long-term memory.
  learned_to timestamptz not null default '-infinity',
  closed     boolean not null default false,
  created_at timestamptz not null default now(),
  last_at    timestamptz not null default now()
);
create index if not exists agent_conversations_user_idx on public.agent_conversations (user_id, last_at desc);
create index if not exists daily_ai_memory_conversation_idx on public.daily_ai_memory (conversation_id, created_at);

-- Long-term memory.
--   entity    an exact value with a key: a name, a date, a place
--   semantic  a lasting fact about you: goals, likes, what you find hard
--   episodic  what you talked about on a day, one per conversation
create table if not exists public.agent_memories (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users on delete cascade,
  kind       text not null check (kind in ('entity', 'semantic', 'episodic')),
  key        text check (char_length(key) <= 100),
  content    text not null check (char_length(content) between 1 and 1500),
  importance smallint not null default 3 check (importance between 1 and 5),
  day        date not null default public.local_day(),
  embedding  extensions.vector(384) not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, key)
);
create index if not exists agent_memories_user_idx on public.agent_memories (user_id, kind);

create or replace function public.add_agent_message(p_conversation uuid, p_role text, p_content text) returns void
language plpgsql set search_path = '' as $$
begin
  insert into public.daily_ai_memory (daily_memory_id, conversation_id, role, content, created_at)
  values (public.today_memory_id((select auth.uid())), p_conversation, p_role, p_content, clock_timestamp());
  update public.agent_conversations set last_at = now() where id = p_conversation;
end $$;

-- Saves a memory. The same key, or a fact that says nearly the same, is
-- replaced instead of being stored twice.
create or replace function public.save_agent_memory(
  p_kind text, p_key text, p_content text, p_importance integer, p_embedding text) returns void
language plpgsql set search_path = 'public', 'extensions' as $$
declare v_id uuid;
begin
  if p_key is not null then
    select id into v_id from agent_memories where key = p_key;
  elsif p_kind = 'semantic' then
    select id into v_id from agent_memories
    where kind = 'semantic' and 1 - (embedding <=> p_embedding::vector(384)) > 0.96
    order by embedding <=> p_embedding::vector(384) limit 1;
  end if;
  if v_id is null then
    insert into agent_memories (kind, key, content, importance, embedding)
    values (p_kind, p_key, p_content, p_importance, p_embedding::vector(384));
  else
    update agent_memories
    set content = p_content, importance = p_importance, embedding = p_embedding::vector(384), updated_at = now()
    where id = v_id;
  end if;
end $$;

-- What is worth having in mind for this message, best first. Important facts
-- get a small lead, and a day that is long gone a small handicap. Without an
-- embedding, the most important come first.
create or replace function public.recall_memories(p_embedding text, p_limit integer default 8)
returns table (id uuid, kind text, key text, content text, day date, similarity real)
language sql stable set search_path = 'public', 'extensions' as $$
  select id, kind, key, content, day, coalesce(1 - (embedding <=> p_embedding::vector(384)), 0)::real
  from agent_memories
  order by coalesce(embedding <=> p_embedding::vector(384), 0) - importance * 0.012
    + case when kind = 'episodic' then least(current_date - day, 90) * 0.0004 else 0 end
  limit least(p_limit, 30)
$$;

-- What was created, edited and talked about between two days, with the first
-- lines of each note and file.
create or replace function public.study_days(p_from date, p_to date)
returns table (day date, kind text, title text, note_id uuid, file_id uuid, opening text)
language sql stable set search_path = '' as $$
  (select d.day, a.kind, coalesce(n.title, f.name), n.id, case when n.id is null then f.id end,
          (select left(string_agg(concat_ws(': ', nullif(p.place, ''), p.content), E'\n' order by p.position), 420)
           from public.library_parts p where p.source_id = s.id and p.position <= 4)
   from public.daily_memory d
   join public.daily_activity a on a.daily_memory_id = d.id
   left join public.files f on f.id = a.file_id
   left join public.notes n on n.id = a.note_id and a.kind <> 'file_added'
   left join public.library_sources s on s.note_id = n.id or s.file_id = f.id
   where d.day between p_from and p_to
     and (n.id is not null or (f.id is not null and f.mime not like 'image/%'))
   order by d.day desc, a.last_at desc
   limit 25)
  union all
  (select m.day, 'talked_about', null, null, null, left(m.content, 420)
   from public.agent_memories m
   where m.kind = 'episodic' and m.day between p_from and p_to
   order by m.day desc, m.updated_at desc
   limit 8)
$$;

-- -------------------------------------------------------------------- access

do $$
declare t text;
begin
  foreach t in array array['library_sources', 'library_parts', 'agent_conversations', 'agent_memories'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "own rows" on public.%I', t);
    execute format('create policy "own rows" on public.%I for all to authenticated
      using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
  for t in select oid::regprocedure::text from pg_proc
    where pronamespace = 'public'::regnamespace
      and proname in ('note_version', 'library_todo', 'save_library_source', 'any_word', 'search_library',
                      'study_days', 'add_agent_message', 'save_agent_memory', 'recall_memories')
  loop
    execute format('revoke execute on function %s from public, anon', t);
    execute format('grant execute on function %s to authenticated', t);
  end loop;
end $$;
