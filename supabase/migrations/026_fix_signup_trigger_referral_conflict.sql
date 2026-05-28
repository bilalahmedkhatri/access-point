-- ============================================================
-- Migration 026: Fix signup trigger — handle referral site_id
-- and email conflict on auth deletion (ON CONFLICT DO UPDATE)
-- ============================================================

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
declare
  ref_code text;
  ref_by_id integer;
  new_user_id integer;
  user_site_id integer;
begin
  ref_code := public.generate_referral_code();
  ref_by_id := null;
  user_site_id := coalesce((new.raw_user_meta_data ->> 'site_id')::integer, 1);

  -- 1. Check if referred by someone
  if new.raw_user_meta_data ->> 'ref' is not null then
    select id into ref_by_id from public.users
    where referral_code = new.raw_user_meta_data ->> 'ref';
  end if;

  -- 2. Insert user or link existing user if they already exist (e.g. if auth was deleted but public record remained)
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
    user_site_id
  )
  on conflict (email, site_id) do update set
    auth_id = excluded.auth_id,
    name = excluded.name,
    phone = coalesce(excluded.phone, public.users.phone),
    city = coalesce(excluded.city, public.users.city),
    country = coalesce(excluded.country, public.users.country),
    timezone = coalesce(excluded.timezone, public.users.timezone),
    role = excluded.role,
    referred_by_id = coalesce(excluded.referred_by_id, public.users.referred_by_id),
    updated_at = now()
  returning id into new_user_id;

  -- 3. Insert referral record if referred (supplying site_id to satisfy NOT NULL constraint)
  if ref_by_id is not null then
    insert into public.referrals (referrer_id, referred_id, referred_email, referred_name, site_id)
    values (ref_by_id, new_user_id, new.email,
      coalesce(new.raw_user_meta_data ->> 'name', split_part(new.email, '@', 1)),
      user_site_id);
  end if;

  return new;
exception when others then
  raise warning 'handle_new_user failed for email %: %', new.email, SQLERRM;
  return new;
end;
$$;

-- Re-ensure the trigger exists
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();
