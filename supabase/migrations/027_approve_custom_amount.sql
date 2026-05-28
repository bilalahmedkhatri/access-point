-- ============================================================
-- Migration 027: Add custom amount override to admin_approve_deposit
-- Also drops the old 2-param overload and creates a 3-param version
-- ============================================================

-- Drop old overloads to avoid ambiguity
drop function if exists public.admin_approve_deposit(integer);
drop function if exists public.admin_approve_deposit(integer, text);
drop function if exists public.admin_approve_deposit(integer, text, numeric);
drop function if exists public.admin_reject_deposit(integer);
drop function if exists public.admin_reject_deposit(integer, text);

create or replace function public.admin_approve_deposit(
  p_deposit_id integer,
  p_admin_notes text default null,
  p_custom_amount numeric default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  deposit_record record;
  plan_type investment_plan;
  plan_duration int;
  user_deposit_count int;
  rate numeric;
  admin_id integer;
  effective_amount numeric;
begin
  if not public.is_admin() and not exists (
    select 1 from public.staff_permissions sp
    join public.users u on u.id = sp.staff_id
    where u.auth_id = auth.uid() and sp.page_key = 'deposits' and sp.access_level = 'edit'
  ) then
    raise exception 'Forbidden';
  end if;

  select id into admin_id from public.users where auth_id = auth.uid();

  select * into deposit_record from public.deposits where id = p_deposit_id;
  if not found then raise exception 'Deposit not found'; end if;
  if deposit_record.status != 'pending' then raise exception 'Deposit is not pending'; end if;

  -- Use custom amount if provided, otherwise use original amount
  effective_amount := coalesce(p_custom_amount, deposit_record.amount);

  if effective_amount <= 0 then raise exception 'Amount must be greater than 0'; end if;

  select deposit_count into user_deposit_count from public.users where id = deposit_record.user_id;

  if user_deposit_count >= 5 then
    plan_type := 'monthly'; rate := 40;
  elsif user_deposit_count >= 2 then
    plan_type := 'monthly'; rate := 25;
  else
    plan_type := 'weekly'; rate := 8;
  end if;

  plan_duration := case plan_type
    when 'weekly' then 7 when 'fifteen_days' then 15 when 'monthly' then 30
  end;

  update public.users
  set balance = balance + effective_amount + deposit_record.bonus_amount,
      total_deposits = total_deposits + effective_amount,
      deposit_count = deposit_count + 1,
      last_deposit_method = deposit_record.method::text,
      updated_at = now()
  where id = deposit_record.user_id;

  update public.deposits
  set status = 'approved', approved_by = admin_id,
      amount = effective_amount,
      admin_notes = p_admin_notes,
      updated_at = now()
  where id = p_deposit_id;

  insert into public.investments (user_id, deposit_id, amount, plan, percentage, start_date, end_date, status, deposit_count)
  values (
    deposit_record.user_id, p_deposit_id, effective_amount + deposit_record.bonus_amount,
    plan_type, rate, now(), now() + (plan_duration || ' days')::interval,
    'active', user_deposit_count + 1
  );

  if deposit_record.method::text in ('Easypaisa', 'JazzCash') then
    insert into public.user_payment_methods (user_id, type, account_number, account_name, is_default, is_active)
    values (deposit_record.user_id, deposit_record.method::text, deposit_record.sender_number, deposit_record.sender_name, true, true)
    on conflict (user_id, type) do update set
      account_number = excluded.account_number,
      account_name = excluded.account_name,
      is_default = true, is_active = true;
  end if;

  -- Mark related notifications as read
  update public.notifications
  set is_read = true
  where reference_type = 'deposit' and reference_id = p_deposit_id;

  perform public.log_audit(admin_id, 'deposit_approved', 'deposit', p_deposit_id,
    jsonb_build_object('user_id', deposit_record.user_id, 'amount', effective_amount, 'original_amount', deposit_record.amount, 'bonus', deposit_record.bonus_amount, 'rate', rate, 'plan', plan_type));

  return jsonb_build_object('success', true, 'message', 'Deposit approved and investment created');
end;
$$;

revoke all on function public.admin_approve_deposit(integer, text, numeric) from public;
grant execute on function public.admin_approve_deposit(integer, text, numeric) to authenticated;

-- ============================================================
-- Also update admin_reject_deposit to allow staff with edit permission
-- ============================================================
create or replace function public.admin_reject_deposit(
  p_deposit_id integer,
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
    where u.auth_id = auth.uid() and sp.page_key = 'deposits' and sp.access_level = 'edit'
  ) then
    raise exception 'Forbidden';
  end if;

  select id into admin_id from public.users where auth_id = auth.uid();

  if not exists (select 1 from public.deposits where id = p_deposit_id and status = 'pending') then
    raise exception 'Deposit not found or already processed';
  end if;

  update public.deposits
  set status = 'rejected', approved_by = admin_id,
      admin_notes = p_admin_notes,
      updated_at = now()
  where id = p_deposit_id;

  update public.notifications
  set is_read = true
  where reference_type = 'deposit' and reference_id = p_deposit_id;

  perform public.log_audit(admin_id, 'deposit_rejected', 'deposit', p_deposit_id);
  return jsonb_build_object('success', true);
end;
$$;

revoke all on function public.admin_reject_deposit(integer, text) from public;
grant execute on function public.admin_reject_deposit(integer, text) to authenticated;
