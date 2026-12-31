-- Closes a gap in the one-account rule of 0002. Run after 0008 in the Supabase
-- SQL editor. Safe to run more than once.
--
-- 0002 refuses new sign-ups once an account is confirmed. But somebody who
-- signed up before that could still open their confirmation link later, and
-- would then have a second account.

create or replace function public.one_confirmed_account() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from auth.users where email_confirmed_at is not null and id <> new.id) then
    raise exception 'Pulsar already has an account';
  end if;
  return new;
end $$;
revoke execute on function public.one_confirmed_account() from public, anon, authenticated;
drop trigger if exists one_confirmed_account on auth.users;
create trigger one_confirmed_account before update of email_confirmed_at on auth.users
  for each row when (old.email_confirmed_at is null and new.email_confirmed_at is not null)
  execute function public.one_confirmed_account();
