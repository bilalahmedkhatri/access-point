-- ============================================================
-- Migration 021: Notification System
-- Round-robin staff notifications for deposits/withdrawals
-- ============================================================

-- ============================================================
-- 0. Convert notifications.type to text (avoids enum transaction
--    issues — all existing enum values become simple text)
-- ============================================================
alter table public.notifications alter column type type text;

-- ============================================================
-- 1. Add notification_corner to users
-- ============================================================
alter table public.users add column if not exists notification_corner text
  not null default 'top-right'
  check (notification_corner in ('top-left','top-right','bottom-left','bottom-right'));

-- ============================================================
-- 3. Round-robin sequence (shared across deposit/withdrawal)
-- ============================================================
create sequence if not exists public.notification_round_robin_seq;

-- ============================================================
-- 4. Helper: get eligible staff for a page permission
-- ============================================================
create or replace function public.get_staff_ids_with_permission(p_page_key text)
returns integer[]
language sql
security definer
set search_path = public
as $$
  select array_agg(u.id order by u.id)
  from public.users u
  where u.role = 'staff' and u.status = 'active'
    and exists (
      select 1 from public.staff_permissions sp
      where sp.staff_id = u.id
        and sp.page_key = p_page_key
        and sp.access_level in ('view', 'edit')
    );
$$;

revoke all on function public.get_staff_ids_with_permission(text) from public;
grant execute on function public.get_staff_ids_with_permission(text) to authenticated;

-- ============================================================
-- 5. Trigger function: notify on deposit insert
-- ============================================================
create or replace function public.notify_admins_on_deposit()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  admin_ids integer[];
  staff_ids integer[];
  staff_count integer;
  staff_idx integer;
  assigned_staff_id integer;
  user_name text;
begin
  -- Get the depositing user's name
  select name into user_name from public.users where id = new.user_id;
  if user_name is null then user_name := 'Unknown'; end if;

  -- All active admins get notified
  admin_ids := array(
    select id from public.users
    where role = 'administrator' and status = 'active'
  );

  for i in 1 .. array_length(admin_ids, 1) loop
    insert into public.notifications (user_id, type, title, message, reference_type, reference_id)
    values (
      admin_ids[i],
      'deposit_submitted',
      'New Deposit Request',
      format('Rs. %s — %s', new.amount::text, user_name),
      'deposit',
      new.id
    );
  end loop;

  -- Round-robin: pick one staff with deposits permission
  staff_ids := public.get_staff_ids_with_permission('deposits');
  staff_count := array_length(staff_ids, 1);

  if staff_count > 0 then
    staff_idx := (nextval('public.notification_round_robin_seq')::bigint % staff_count)::int;
    assigned_staff_id := staff_ids[staff_idx + 1];

    insert into public.notifications (user_id, type, title, message, reference_type, reference_id)
    values (
      assigned_staff_id,
      'deposit_submitted',
      'New Deposit Request',
      format('Rs. %s — %s', new.amount::text, user_name),
      'deposit',
      new.id
    );
  end if;

  return new;
end;
$$;

-- ============================================================
-- 6. AFTER INSERT trigger on deposits
-- ============================================================
drop trigger if exists trigger_notify_admins_on_deposit on public.deposits;
create trigger trigger_notify_admins_on_deposit
  after insert on public.deposits
  for each row execute function public.notify_admins_on_deposit();

-- ============================================================
-- 7. Trigger function: notify on withdrawal insert
-- ============================================================
create or replace function public.notify_admins_on_withdrawal()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  admin_ids integer[];
  staff_ids integer[];
  staff_count integer;
  staff_idx integer;
  assigned_staff_id integer;
  user_name text;
begin
  -- Get the withdrawing user's name
  select name into user_name from public.users where id = new.user_id;
  if user_name is null then user_name := 'Unknown'; end if;

  -- All active admins get notified
  admin_ids := array(
    select id from public.users
    where role = 'administrator' and status = 'active'
  );

  for i in 1 .. array_length(admin_ids, 1) loop
    insert into public.notifications (user_id, type, title, message, reference_type, reference_id)
    values (
      admin_ids[i],
      'withdrawal_requested',
      'New Withdrawal Request',
      format('Rs. %s — %s', new.amount::text, user_name),
      'withdrawal',
      new.id
    );
  end loop;

  -- Round-robin: pick one staff with withdrawals permission
  staff_ids := public.get_staff_ids_with_permission('withdrawals');
  staff_count := array_length(staff_ids, 1);

  if staff_count > 0 then
    staff_idx := (nextval('public.notification_round_robin_seq')::bigint % staff_count)::int;
    assigned_staff_id := staff_ids[staff_idx + 1];

    insert into public.notifications (user_id, type, title, message, reference_type, reference_id)
    values (
      assigned_staff_id,
      'withdrawal_requested',
      'New Withdrawal Request',
      format('Rs. %s — %s', new.amount::text, user_name),
      'withdrawal',
      new.id
    );
  end if;

  return new;
end;
$$;

-- ============================================================
-- 8. AFTER INSERT trigger on withdrawals
-- ============================================================
drop trigger if exists trigger_notify_admins_on_withdrawal on public.withdrawals;
create trigger trigger_notify_admins_on_withdrawal
  after insert on public.withdrawals
  for each row execute function public.notify_admins_on_withdrawal();

-- ============================================================
-- 9. Notification RPCs
-- ============================================================

-- 9a. Get unread deposit notifications (only for still-pending deposits)
create or replace function public.get_unread_deposit_notifications()
returns table (
  notification_id integer,
  deposit_id integer,
  amount numeric,
  user_name text,
  created_at timestamptz
)
language sql
security definer
set search_path = public
as $$
  select
    n.id::integer,
    n.reference_id::integer,
    d.amount::numeric,
    u.name::text,
    n.created_at::timestamptz
  from public.notifications n
  join public.deposits d on d.id = n.reference_id
  join public.users u on u.id = d.user_id
  where n.user_id = (select id from public.users where auth_id = auth.uid())
    and n.type = 'deposit_submitted'
    and n.is_read = false
    and d.status = 'pending'
  order by n.created_at desc;
$$;

revoke all on function public.get_unread_deposit_notifications() from public;
grant execute on function public.get_unread_deposit_notifications() to authenticated;

-- 9b. Get unread withdrawal notifications (only for still-pending withdrawals)
create or replace function public.get_unread_withdrawal_notifications()
returns table (
  notification_id integer,
  withdrawal_id integer,
  amount numeric,
  user_name text,
  created_at timestamptz
)
language sql
security definer
set search_path = public
as $$
  select
    n.id::integer,
    n.reference_id::integer,
    w.amount::numeric,
    u.name::text,
    n.created_at::timestamptz
  from public.notifications n
  join public.withdrawals w on w.id = n.reference_id
  join public.users u on u.id = w.user_id
  where n.user_id = (select id from public.users where auth_id = auth.uid())
    and n.type = 'withdrawal_requested'
    and n.is_read = false
    and w.status = 'pending'
  order by n.created_at desc;
$$;

revoke all on function public.get_unread_withdrawal_notifications() from public;
grant execute on function public.get_unread_withdrawal_notifications() to authenticated;

-- 9c. Get unread notification count
create or replace function public.get_unread_notification_count()
returns integer
language sql
security definer
set search_path = public
as $$
  select count(*)::integer
  from public.notifications
  where user_id = (select id from public.users where auth_id = auth.uid())
    and is_read = false;
$$;

revoke all on function public.get_unread_notification_count() from public;
grant execute on function public.get_unread_notification_count() to authenticated;

-- 9d. Mark single notification as read
create or replace function public.mark_notification_read(p_id integer)
returns void
language sql
security definer
set search_path = public
as $$
  update public.notifications
  set is_read = true
  where id = p_id
    and user_id = (select id from public.users where auth_id = auth.uid());
$$;

revoke all on function public.mark_notification_read(integer) from public;
grant execute on function public.mark_notification_read(integer) to authenticated;

-- 9e. Mark all notifications as read
create or replace function public.mark_all_notifications_read()
returns void
language sql
security definer
set search_path = public
as $$
  update public.notifications
  set is_read = true
  where user_id = (select id from public.users where auth_id = auth.uid())
    and is_read = false;
$$;

revoke all on function public.mark_all_notifications_read() from public;
grant execute on function public.mark_all_notifications_read() to authenticated;

-- 9f. Update notification corner preference
create or replace function public.update_notification_corner(p_corner text)
returns void
language sql
security definer
set search_path = public
as $$
  update public.users
  set notification_corner = p_corner,
      updated_at = now()
  where auth_id = auth.uid();
$$;

revoke all on function public.update_notification_corner(text) from public;
grant execute on function public.update_notification_corner(text) to authenticated;

-- ============================================================
-- 10. Update admin_approve_deposit to mark notifications as read
-- ============================================================
create or replace function public.admin_approve_deposit(
  p_deposit_id integer,
  p_admin_notes text default null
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
begin
  if not public.is_admin() then raise exception 'Forbidden'; end if;

  select id into admin_id from public.users where auth_id = auth.uid();

  select * into deposit_record from public.deposits where id = p_deposit_id;
  if not found then raise exception 'Deposit not found'; end if;
  if deposit_record.status != 'pending' then raise exception 'Deposit is not pending'; end if;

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
  set balance = balance + deposit_record.amount + deposit_record.bonus_amount,
      total_deposits = total_deposits + deposit_record.amount,
      deposit_count = deposit_count + 1,
      last_deposit_method = deposit_record.method::text,
      updated_at = now()
  where id = deposit_record.user_id;

  update public.deposits
  set status = 'approved', approved_by = admin_id,
      admin_notes = coalesce(p_admin_notes, admin_notes),
      updated_at = now()
  where id = p_deposit_id;

  insert into public.investments (user_id, deposit_id, amount, plan, percentage, start_date, end_date, status, deposit_count)
  values (
    deposit_record.user_id, p_deposit_id, deposit_record.amount + deposit_record.bonus_amount,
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
    jsonb_build_object('user_id', deposit_record.user_id, 'amount', deposit_record.amount, 'bonus', deposit_record.bonus_amount, 'rate', rate, 'plan', plan_type));

  return jsonb_build_object('success', true, 'message', 'Deposit approved and investment created');
end;
$$;

revoke all on function public.admin_approve_deposit(integer, text) from public;
grant execute on function public.admin_approve_deposit(integer, text) to authenticated;

-- ============================================================
-- 11. Update admin_reject_deposit to mark notifications as read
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
  if not public.is_admin() then raise exception 'Forbidden'; end if;

  select id into admin_id from public.users where auth_id = auth.uid();

  if not exists (select 1 from public.deposits where id = p_deposit_id and status = 'pending') then
    raise exception 'Deposit not found or already processed';
  end if;

  update public.deposits
  set status = 'rejected', approved_by = admin_id,
      admin_notes = coalesce(p_admin_notes, admin_notes),
      updated_at = now()
  where id = p_deposit_id;

  -- Mark related notifications as read
  update public.notifications
  set is_read = true
  where reference_type = 'deposit' and reference_id = p_deposit_id;

  perform public.log_audit(admin_id, 'deposit_rejected', 'deposit', p_deposit_id);
  return jsonb_build_object('success', true);
end;
$$;

revoke all on function public.admin_reject_deposit(integer, text) from public;
grant execute on function public.admin_reject_deposit(integer, text) to authenticated;

-- ============================================================
-- 12. Update admin_approve_withdrawal to mark notifications as read
-- ============================================================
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
  if not public.is_admin() then raise exception 'Forbidden'; end if;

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

-- ============================================================
-- 13. Update admin_reject_withdrawal to mark notifications as read
-- ============================================================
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
  if not public.is_admin() then raise exception 'Forbidden'; end if;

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

-- ============================================================
-- 14. Update update_my_profile to accept notification_corner
-- ============================================================
create or replace function public.update_my_profile(
  p_name varchar default null,
  p_phone varchar default null,
  p_email varchar default null,
  p_role varchar default null,
  p_notification_corner varchar default null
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
    notification_corner = coalesce(p_notification_corner, notification_corner),
    updated_at = now()
  where id = target_id;

  return jsonb_build_object('success', true, 'message', 'Profile updated');
end;
$$;

revoke all on function public.update_my_profile(varchar, varchar, varchar, varchar, varchar) from public;
grant execute on function public.update_my_profile(varchar, varchar, varchar, varchar, varchar) to authenticated;

-- ============================================================
-- 15. RLS policy on notifications
-- ============================================================
drop policy if exists "users_view_own_notifications" on public.notifications;
create policy "users_view_own_notifications" on public.notifications
  for all using (user_id = (select id from public.users where auth_id = auth.uid()));
