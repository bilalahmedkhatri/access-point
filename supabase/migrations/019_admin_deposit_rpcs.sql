-- ============================================================
-- Migration 019: RPCs for deposit history and revert
-- ============================================================

create or replace function public.admin_get_deposit_history(p_site_id integer default null)
returns table (
  id integer,
  user_id integer,
  user_name text,
  phone varchar,
  amount numeric,
  method text,
  transaction_id text,
  status text,
  admin_notes text,
  approved_by_name text,
  created_at timestamptz,
  updated_at timestamptz
)
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() and not exists (
    select 1 from public.staff_permissions sp
    join public.users u on u.id = sp.staff_id
    where u.auth_id = auth.uid() and sp.page_key = 'deposits'
  ) then
    raise exception 'Forbidden';
  end if;

  return query
  select d.id::integer, d.user_id::integer, u.name::text, d.phone::varchar, d.amount::numeric,
         d.method::text, d.transaction_id::text, d.status::text,
         d.admin_notes::text, a.name::text, d.created_at::timestamptz, d.updated_at::timestamptz
  from public.deposits d
  join public.users u on u.id = d.user_id
  left join public.users a on a.id = d.approved_by
  where d.status != 'pending'
    and (p_site_id is null or d.site_id = p_site_id)
  order by d.updated_at desc;
end;
$$;

revoke all on function public.admin_get_deposit_history(integer) from public;
grant execute on function public.admin_get_deposit_history(integer) to authenticated;

create or replace function public.admin_revert_deposit(p_deposit_id integer)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  deposit_record record;
  admin_id integer;
begin
  if not public.is_admin() then
    return jsonb_build_object('success', false, 'message', 'Only administrators can revert deposits');
  end if;

  select id into admin_id from public.users where auth_id = auth.uid();

  select * into deposit_record from public.deposits where id = p_deposit_id;
  if not found then
    return jsonb_build_object('success', false, 'message', 'Deposit not found');
  end if;
  if deposit_record.status = 'pending' then
    return jsonb_build_object('success', false, 'message', 'Deposit is already pending');
  end if;

  if deposit_record.status = 'approved' then
    update public.users
    set balance = greatest(balance - deposit_record.amount - deposit_record.bonus_amount, 0),
        total_deposits = total_deposits - deposit_record.amount,
        deposit_count = deposit_count - 1,
        updated_at = now()
    where id = deposit_record.user_id;

    delete from public.investments where deposit_id = p_deposit_id;
  end if;

  update public.deposits
  set status = 'pending', approved_by = null, updated_at = now()
  where id = p_deposit_id;

  perform public.log_audit(admin_id, 'deposit_reverted', 'deposit', p_deposit_id,
    jsonb_build_object('previous_status', deposit_record.status));

  return jsonb_build_object('success', true, 'message', 'Deposit reverted to pending');
end;
$$;

revoke all on function public.admin_revert_deposit(integer) from public;
grant execute on function public.admin_revert_deposit(integer) to authenticated;

-- Drop old overloads to avoid ambiguity
drop function if exists public.admin_get_pending_deposits();
drop function if exists public.admin_get_pending_deposits(integer);

-- Update admin_get_pending_deposits to allow staff with deposits permission
create or replace function public.admin_get_pending_deposits(p_site_id integer default null)
returns table (
  id integer,
  uuid uuid,
  user_id integer,
  user_name text,
  phone varchar,
  amount numeric,
  method text,
  transaction_id text,
  sender_name text,
  sender_number text,
  admin_notes text,
  created_at timestamptz
)
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() and not exists (
    select 1 from public.staff_permissions sp
    join public.users u on u.id = sp.staff_id
    where u.auth_id = auth.uid() and sp.page_key = 'deposits'
  ) then
    raise exception 'Forbidden';
  end if;

  return query
  select d.id::integer, d.uuid::uuid, d.user_id::integer, u.name::text, d.phone::varchar, d.amount::numeric,
         d.method::text, d.transaction_id::text, d.sender_name::text, d.sender_number::text, d.admin_notes::text, d.created_at::timestamptz
  from public.deposits d
  join public.users u on u.id = d.user_id
  where d.status = 'pending'
    and (p_site_id is null or d.site_id = p_site_id)
  order by d.created_at asc;
end;
$$;

revoke all on function public.admin_get_pending_deposits(integer) from public;
grant execute on function public.admin_get_pending_deposits(integer) to authenticated;

-- RPC to get a user's deposits for the detail modal
create or replace function public.admin_get_user_deposits(p_user_id integer)
returns table (
  id integer,
  amount numeric,
  method text,
  transaction_id text,
  phone varchar,
  sender_number text,
  status text,
  created_at timestamptz,
  admin_notes text
)
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() and not exists (
    select 1 from public.staff_permissions sp
    join public.users u on u.id = sp.staff_id
    where u.auth_id = auth.uid() and sp.page_key = 'deposits'
  ) then
    raise exception 'Forbidden';
  end if;

  return query
  select d.id::integer, d.amount::numeric, d.method::text, d.transaction_id::text,
         d.phone::varchar, d.sender_number::text, d.status::text,
         d.created_at::timestamptz, d.admin_notes::text
  from public.deposits d
  where d.user_id = p_user_id
  order by d.created_at desc;
end;
$$;

revoke all on function public.admin_get_user_deposits(integer) from public;
grant execute on function public.admin_get_user_deposits(integer) to authenticated;
