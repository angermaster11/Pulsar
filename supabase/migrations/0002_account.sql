-- Your profile, and the one-account rule. Run after 0001 in the Supabase SQL
-- editor. Safe to run more than once.

create table if not exists public.profiles (
  user_id    uuid primary key default auth.uid() references auth.users on delete cascade,
  name       text not null check (char_length(name) between 1 and 100),
  birth_date date not null check (birth_date >= '1900-01-01'),
  studying   text not null default '' check (char_length(studying) <= 200),
  goal       text not null default '' check (char_length(goal) <= 500),
  created_at timestamptz not null default now()
);
alter table public.profiles enable row level security;
drop policy if exists "own rows" on public.profiles;
create policy "own rows" on public.profiles for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
revoke all on public.profiles from anon;
grant select, insert, update, delete on public.profiles to authenticated;

-- Pulsar has one user. The first sign-up works, later ones are refused. An
-- account whose email was never confirmed does not count, so a typo in the
-- address cannot lock you out.
create or replace function public.one_account() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from auth.users where email_confirmed_at is not null) then
    raise exception 'Pulsar already has an account';
  end if;
  return new;
end $$;
revoke execute on function public.one_account() from public, anon, authenticated;
drop trigger if exists one_account on auth.users;
create trigger one_account before insert on auth.users
  for each row execute function public.one_account();
