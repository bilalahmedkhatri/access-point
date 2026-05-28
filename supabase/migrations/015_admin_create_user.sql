-- ============================================================
-- Migration 015: Admin create user RPC
-- Creates auth + public user records.
-- Also fixes the handle_new_user trigger's enum cast so it
-- works for all user creation paths.
-- ============================================================

create extension if not exists pgcrypto with schema extensions;

-- Fix the trigger: cast role text to public.user_role enum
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
end;
$$;

-- Create the admin_create_user RPC
create or replace function public.admin_create_user(
  p_email varchar,
  p_password varchar,
  p_name varchar default null,
  p_role varchar default 'staff'
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  new_user_id uuid;
  new_public_id integer;
  current_admin_role varchar;
begin
  -- Only administrators can call this
  select role::text into current_admin_role from public.users where auth_id = auth.uid();
  if current_admin_role != 'administrator' then
    return jsonb_build_object('success', false, 'message', 'Only administrators can create users');
  end if;

  -- Insert into auth.users — the (now fixed) trigger creates the public.users record
  new_user_id := gen_random_uuid();
  insert into auth.users (
    instance_id, id, aud, role,
    email, encrypted_password,
    email_confirmed_at, created_at, updated_at,
    raw_app_meta_data, raw_user_meta_data,
    confirmation_token, email_change, email_change_token_new, recovery_token
  ) values (
    '00000000-0000-0000-0000-000000000000',
    new_user_id,
    'authenticated',
    'authenticated',
    p_email,
    crypt(p_password, gen_salt('bf')),
    now(), now(), now(),
    '{"provider":"email","providers":["email"]}',
    jsonb_build_object('name', p_name, 'role', p_role),
    '', '', '', ''
  );

  -- Get the new public.users id created by the trigger
  select id into new_public_id from public.users where auth_id = new_user_id;

  if new_public_id is null then
    return jsonb_build_object('success', false, 'message', 'User created in auth but public record was not created');
  end if;

  return jsonb_build_object(
    'success', true,
    'message', 'User created',
    'user_id', new_public_id,
    'auth_id', new_user_id::text
  );
end;
$$;

revoke all on function public.admin_create_user(varchar, varchar, varchar, varchar) from public;
grant execute on function public.admin_create_user(varchar, varchar, varchar, varchar) to authenticated;
