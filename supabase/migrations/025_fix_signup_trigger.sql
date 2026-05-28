-- ============================================================
-- Migration 025: Fix signup trigger — ensure user_role type
-- exists, use it safely with exception handler
-- ============================================================

-- Ensure the enum type exists (safe to re-run)
do $$ begin
  create type public.user_role as enum ('client', 'staff', 'administrator');
exception
  when duplicate_object then null;
end $$;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
declare
  ref_code text;
  ref_by_id integer;
  new_user_id integer;
begin
  ref_code := public.generate_referral_code();
  ref_by_id := null;

  if new.raw_user_meta_data ->> 'ref' is not null then
    select id into ref_by_id from public.users
    where referral_code = new.raw_user_meta_data ->> 'ref';
  end if;

  insert into public.users (auth_id, email, name, phone, city, country, timezone, role, referral_code, referred_by_id, site_id)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data ->> 'name', split_part(new.email, '@', 1)),
    new.raw_user_meta_data ->> 'phone',
    new.raw_user_meta_data ->> 'city',
    new.raw_user_meta_data ->> 'country',
    new.raw_user_meta_data ->> 'timezone',
    coalesce(new.raw_user_meta_data ->> 'role', 'client')::public.user_role,
    ref_code,
    ref_by_id,
    coalesce((new.raw_user_meta_data ->> 'site_id')::integer, 1)
  )
  returning id into new_user_id;

  if ref_by_id is not null then
    insert into public.referrals (referrer_id, referred_id, referred_email, referred_name)
    values (ref_by_id, new_user_id, new.email,
      coalesce(new.raw_user_meta_data ->> 'name', split_part(new.email, '@', 1)));
  end if;

  return new;
exception when others then
  raise warning 'handle_new_user failed for email %: %', new.email, SQLERRM;
  return new;
end;
$$;

-- Re-ensure the trigger exists (safe to run multiple times)
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();
