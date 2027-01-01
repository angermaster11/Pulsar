-- Writing notes: pages that you write on with a pen, in the same folders as the
-- typed notes. Run after 0010 in the Supabase SQL editor. Safe to run more than
-- once. Changes no existing note.

alter table public.notes add column if not exists kind text not null default 'text';
alter table public.notes drop constraint if exists notes_kind_check;
alter table public.notes add constraint notes_kind_check check (
  kind = 'text'
  -- What is written is in ink_items. Text in here would never be shown.
  or (kind = 'ink' and content = '{"type":"doc","content":[{"type":"paragraph"}]}'::jsonb));

-- One row per pen stroke or shape, so that a save sends only what changed, no
-- matter how long the page is.
create table if not exists public.ink_items (
  id       uuid primary key,
  user_id  uuid not null default auth.uid() references auth.users on delete cascade,
  note_id  uuid not null references public.notes on delete cascade,
  -- Higher is drawn later, on top. The time at which it was drawn.
  position bigint not null,
  kind     text not null check (kind in ('stroke', 'rect', 'ellipse', 'line', 'arrow')),
  color    text not null check (color ~ '^#[0-9a-f]{6}$'),
  size     real not null check (size > 0 and size <= 200),
  -- The box around it. The page is 1200 wide and grows downwards. A line or an
  -- arrow goes from (x, y) to (x + w, y + h), so there w and h can be negative.
  x        real not null,
  y        real not null,
  w        real not null,
  h        real not null,
  -- Strokes only: where the pen went and how hard it pressed. See lib/ink/items.ts.
  points   text check (char_length(points) <= 400000),
  check ((kind = 'stroke') = (points is not null))
);
create index if not exists ink_items_note_idx on public.ink_items (note_id, position, id);
create index if not exists ink_items_user_idx on public.ink_items (user_id);

alter table public.ink_items enable row level security;
drop policy if exists "own rows" on public.ink_items;
create policy "own rows" on public.ink_items for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
revoke all on public.ink_items from anon, authenticated;
grant select, insert, update, delete on public.ink_items to authenticated;

-- What is on a page after the given item, up to about 2 MB. Null when there is
-- no such writing note. One value instead of rows, because Supabase limits rows.
create or replace function public.read_ink(p_note uuid, p_after_position bigint default null, p_after_id uuid default null)
returns jsonb language sql stable set search_path = '' as $$
  with sized as (
    select i.*, sum(coalesce(length(i.points), 0) + 200) over (order by i.position, i.id)
                - coalesce(length(i.points), 0) - 200 as before
    from public.ink_items i
    where i.note_id = p_note
      and (p_after_position is null or (i.position, i.id) > (p_after_position, p_after_id))
  )
  select jsonb_build_object(
    'content_version', n.content_version,
    'more', coalesce((select bool_or(s.before >= 2000000) from sized s), false),
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', s.id, 'position', s.position, 'kind', s.kind, 'color', s.color, 'size', s.size,
        'x', s.x, 'y', s.y, 'w', s.w, 'h', s.h, 'points', s.points) order by s.position, s.id)
      from sized s where s.before < 2000000), '[]'::jsonb))
  from public.notes n
  where n.id = p_note and n.kind = 'ink'
$$;

-- Adds or replaces items and removes others, in one step. Returns no row when
-- there is no such writing note. Sending the same thing twice does no harm.
create or replace function public.save_ink(p_note uuid, p_put jsonb, p_remove uuid[])
returns table (id uuid, content_version integer, updated_at timestamptz)
language plpgsql set search_path = '' as $$
#variable_conflict use_column
begin
  -- First, so that two devices that save at once wait for each other. It also
  -- records the day's work in daily memory, like an edit to a typed note.
  update public.notes n set content_version = n.content_version + 1, updated_at = now()
  where n.id = p_note and n.kind = 'ink';
  if not found then return; end if;

  delete from public.ink_items i where i.note_id = p_note and i.id = any(p_remove);
  insert into public.ink_items as i (id, note_id, position, kind, color, size, x, y, w, h, points)
  select r.id, p_note, r.position, r.kind, r.color, r.size, r.x, r.y, r.w, r.h, r.points
  from jsonb_to_recordset(p_put) as r(
    id uuid, position bigint, kind text, color text, size real, x real, y real, w real, h real, points text)
  on conflict (id) do update
    set position = excluded.position, kind = excluded.kind, color = excluded.color, size = excluded.size,
        x = excluded.x, y = excluded.y, w = excluded.w, h = excluded.h, points = excluded.points
    where i.note_id = excluded.note_id;

  return query select n.id, n.content_version, n.updated_at from public.notes n where n.id = p_note;
end $$;

revoke execute on function public.read_ink(uuid, bigint, uuid), public.save_ink(uuid, jsonb, uuid[]) from public, anon;
grant execute on function public.read_ink(uuid, bigint, uuid), public.save_ink(uuid, jsonb, uuid[]) to authenticated;
