-- ============================================================
-- Migration 033: Allow staff with withdrawal edit permission to approve/reject
-- ============================================================

-- Drop old overloads to avoid ambiguity
drop function if exists public.admin_approve_withdrawal(integer);
drop function if exists public.admin_approve_withdrawal(integer, text);
drop function if exists public.admin_reject_withdrawal(integer);
drop function if exists public.admin_reject_withdrawal(integer, text);

create or replace function public.admin_approve_withdrawal(
  p_withdrawal_id integer,
  p_admin_notes text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  admin_id integer;
begin
  if not public.is_admin() and not exists (
    select 1 from public.staff_permissions sp
    join public.users u on u.id = sp.staff_id
    where u.auth_id = auth.uid() and sp.page_key = 'withdrawals' and sp.access_level = 'edit'
  ) then
    raise exception 'Forbidden';
  end if;

  select id into admin_id from public.users where auth_id = auth.uid();

  if not exists (select 1 from public.withdrawals where id = p_withdrawal_id and status = 'pending') then
    raise exception 'Withdrawal not found or already processed';
  end if;

  update public.withdrawals
  set status = 'approved', approved_by = admin_id,
      admin_notes = coalesce(p_admin_notes, admin_notes),
      updated_at = now()
  where id = p_withdrawal_id;

  -- Mark related notifications as read
  update public.notifications
  set is_read = true
  where reference_type = 'withdrawal' and reference_id = p_withdrawal_id;

  perform public.log_audit(admin_id, 'withdrawal_approved', 'withdrawal', p_withdrawal_id);
  return jsonb_build_object('success', true);
end;
$$;

revoke all on function public.admin_approve_withdrawal(integer, text) from public;
grant execute on function public.admin_approve_withdrawal(integer, text) to authenticated;

create or replace function public.admin_reject_withdrawal(
  p_withdrawal_id integer,
  p_admin_notes text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  admin_id integer;
  withdrawal_record record;
begin
  if not public.is_admin() and not exists (
    select 1 from public.staff_permissions sp
    join public.users u on u.id = sp.staff_id
    where u.auth_id = auth.uid() and sp.page_key = 'withdrawals' and sp.access_level = 'edit'
  ) then
    raise exception 'Forbidden';
  end if;

  select id into admin_id from public.users where auth_id = auth.uid();

  select * into withdrawal_record from public.withdrawals where id = p_withdrawal_id and status = 'pending';
  if not found then raise exception 'Withdrawal not found or already processed'; end if;

  update public.users
  set balance = balance + withdrawal_record.amount,
      total_withdrawals = total_withdrawals - withdrawal_record.amount
  where id = withdrawal_record.user_id;

  update public.withdrawals
  set status = 'rejected', approved_by = admin_id,
      admin_notes = coalesce(p_admin_notes, admin_notes),
      updated_at = now()
  where id = p_withdrawal_id;

  -- Mark related notifications as read
  update public.notifications
  set is_read = true
  where reference_type = 'withdrawal' and reference_id = p_withdrawal_id;

  perform public.log_audit(admin_id, 'withdrawal_rejected', 'withdrawal', p_withdrawal_id,
    jsonb_build_object('refund', withdrawal_record.amount, 'user_id', withdrawal_record.user_id));
  return jsonb_build_object('success', true);
end;
$$;

revoke all on function public.admin_reject_withdrawal(integer, text) from public;
grant execute on function public.admin_reject_withdrawal(integer, text) to authenticated;
