-- ============================================================
-- Migration 017: Add password_display to public.users
-- Stores plaintext password for admin clipboard copy
-- ============================================================

alter table public.users add column if not exists password_display varchar(255) default null;

-- Update admin_create_user to store the plaintext password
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
  select role::text into current_admin_role from public.users where auth_id = auth.uid();
  if current_admin_role != 'administrator' then
    return jsonb_build_object('success', false, 'message', 'Only administrators can create users');
  end if;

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

  -- Link identity so the user can actually log in
  insert into auth.identities (
    id, user_id, identity_data, provider, provider_id, last_sign_in_at, created_at, updated_at
  ) values (
    new_user_id, new_user_id,
    jsonb_build_object('sub', new_user_id::text, 'email', p_email),
    'email', new_user_id::text,
    now(), now(), now()
  );

  select id into new_public_id from public.users where auth_id = new_user_id;

  if new_public_id is null then
    return jsonb_build_object('success', false, 'message', 'User created in auth but public record was not created');
  end if;

  -- Store plaintext password for admin copy
  update public.users set password_display = p_password where id = new_public_id;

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

-- RPC to update password for existing staff
create or replace function public.admin_update_password(
  p_user_id integer,
  p_password varchar
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  target_auth_id uuid;
  current_admin_role varchar;
begin
  select role::text into current_admin_role from public.users where auth_id = auth.uid();
  if current_admin_role != 'administrator' then
    return jsonb_build_object('success', false, 'message', 'Only administrators can change passwords');
  end if;

  select auth_id into target_auth_id from public.users where id = p_user_id;
  if target_auth_id is null then
    return jsonb_build_object('success', false, 'message', 'User not found');
  end if;

  update auth.users
  set encrypted_password = crypt(p_password, gen_salt('bf')),
      updated_at = now()
  where id = target_auth_id;

  update public.users set password_display = p_password where id = p_user_id;

  return jsonb_build_object('success', true, 'message', 'Password updated');
end;
$$;

revoke all on function public.admin_update_password(integer, varchar) from public;
grant execute on function public.admin_update_password(integer, varchar) to authenticated;
