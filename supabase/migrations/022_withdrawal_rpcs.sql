-- ============================================================
-- Migration 022: Withdrawal admin RPCs
-- admin_get_withdrawal_history, admin_revert_withdrawal,
-- admin_get_user_withdrawals
-- ============================================================

-- ============================================================
-- 1. admin_get_withdrawal_history
-- Returns approved/rejected withdrawals
-- ============================================================
create or replace function public.admin_get_withdrawal_history(p_site_id integer default null)
returns table (
  id integer,
  user_id integer,
  user_name text,
  phone varchar,
  amount numeric,
  method text,
  account_number text,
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
  if not public.is_admin() then raise exception 'Forbidden'; end if;

  return query
  select
    w.id::integer,
    w.user_id::integer,
    u.name::text,
    w.phone::varchar,
    w.amount::numeric,
    w.method::text,
    w.account_number::text,
    w.status::text,
    w.admin_notes::text,
    a.name::text as approved_by_name,
    w.created_at::timestamptz,
    w.updated_at::timestamptz
  from public.withdrawals w
  join public.users u on u.id = w.user_id
  left join public.users a on a.id = w.approved_by
  where w.status in ('approved', 'rejected')
    and (p_site_id is null or w.site_id = p_site_id)
  order by w.updated_at desc;
end;
$$;

revoke all on function public.admin_get_withdrawal_history(integer) from public;
grant execute on function public.admin_get_withdrawal_history(integer) to authenticated;

-- ============================================================
-- 2. admin_revert_withdrawal
-- Reverts an approved/rejected withdrawal back to pending
-- ============================================================
create or replace function public.admin_revert_withdrawal(p_withdrawal_id integer)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  withdrawal_record record;
  admin_id integer;
begin
  if not public.is_admin() then raise exception 'Forbidden'; end if;

  select id into admin_id from public.users where auth_id = auth.uid();

  select * into withdrawal_record from public.withdrawals where id = p_withdrawal_id;
  if not found then raise exception 'Withdrawal not found'; end if;
  if withdrawal_record.status = 'pending' then raise exception 'Withdrawal is already pending'; end if;

  if withdrawal_record.status = 'approved' then
    -- Undo the balance deduction (add back)
    update public.users
    set balance = balance + withdrawal_record.amount,
        total_withdrawals = total_withdrawals - withdrawal_record.amount
    where id = withdrawal_record.user_id;
  end if;

  if withdrawal_record.status = 'rejected' then
    -- Undo the refund (deduct again)
    update public.users
    set balance = balance - withdrawal_record.amount,
        total_withdrawals = total_withdrawals + withdrawal_record.amount
    where id = withdrawal_record.user_id;
  end if;

  update public.withdrawals
  set status = 'pending', approved_by = null, admin_notes = null, updated_at = now()
  where id = p_withdrawal_id;

  perform public.log_audit(admin_id, 'withdrawal_reverted', 'withdrawal', p_withdrawal_id,
    jsonb_build_object('previous_status', withdrawal_record.status));
  return jsonb_build_object('success', true, 'message', 'Withdrawal reverted to pending');
end;
$$;

revoke all on function public.admin_revert_withdrawal(integer) from public;
grant execute on function public.admin_revert_withdrawal(integer) to authenticated;

-- ============================================================
-- 3. admin_get_user_withdrawals
-- Returns all withdrawal records for a specific user
-- ============================================================
create or replace function public.admin_get_user_withdrawals(p_user_id integer)
returns table (
  id integer,
  amount numeric,
  method text,
  account_number text,
  phone varchar,
  status text,
  created_at timestamptz,
  admin_notes text
)
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then raise exception 'Forbidden'; end if;

  return query
  select
    w.id::integer,
    w.amount::numeric,
    w.method::text,
    w.account_number::text,
    w.phone::varchar,
    w.status::text,
    w.created_at::timestamptz,
    w.admin_notes::text
  from public.withdrawals w
  where w.user_id = p_user_id
  order by w.created_at desc;
end;
$$;

revoke all on function public.admin_get_user_withdrawals(integer) from public;
grant execute on function public.admin_get_user_withdrawals(integer) to authenticated;
