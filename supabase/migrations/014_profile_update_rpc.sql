-- ============================================================
-- Migration 014: Profile update RPC
-- Bypasses RLS so the client doesn't hang on Data API updates
-- ============================================================

create or replace function public.update_my_profile(
  p_name varchar default null,
  p_phone varchar default null,
  p_email varchar default null,
  p_role varchar default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  target_id integer;
  user_role varchar;
begin
  select id, role into target_id, user_role from public.users where auth_id = auth.uid();
  if not found then
    return jsonb_build_object('success', false, 'message', 'User not found');
  end if;

  update public.users set
    name = coalesce(p_name, name),
    phone = coalesce(p_phone, phone),
    email = case
      when p_email is not null and user_role = 'administrator' then p_email
      else email
    end,
    role = case
      when p_role is not null and p_role <> '' and user_role = 'administrator' then p_role::public.user_role
      else role
    end,
    updated_at = now()
  where id = target_id;

  return jsonb_build_object('success', true, 'message', 'Profile updated');
end;
$$;

revoke all on function public.update_my_profile(varchar, varchar, varchar, varchar) from public;
grant execute on function public.update_my_profile(varchar, varchar, varchar, varchar) to authenticated;
