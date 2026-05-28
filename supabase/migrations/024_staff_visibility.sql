-- ============================================================
-- Migration 023: Staff visibility filter + dashboard RPC
-- Staff can only see deposit/withdrawal items assigned to them
-- via round-robin notifications.
-- Run AFTER 022_withdrawal_rpcs.sql
-- ============================================================

-- ============================================================
-- Helper: get current user's role and id (reused in all RPCs)
-- ============================================================
create or replace function public.get_current_user_info()
returns table (user_id integer, role text)
language sql
security definer
set search_path = public
as $$
  select id::integer, role::text
  from public.users
  where auth_id = auth.uid();
$$;

revoke all on function public.get_current_user_info() from public;
grant execute on function public.get_current_user_info() to authenticated;

-- ============================================================
-- Helper: check if user is admin
-- ============================================================
create or replace function public.is_admin()
returns boolean
language sql
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.users
    where auth_id = auth.uid() and role = 'administrator'
  );
$$;

-- ============================================================
-- 1. Update admin_get_pending_deposits — staff filter
-- ============================================================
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
declare
  uid integer;
  urole text;
begin
  select info.user_id, info.role into uid, urole from public.get_current_user_info() info;
  if uid is null then raise exception 'Forbidden'; end if;

  -- Staff need deposits view/edit permission
  if urole = 'staff' then
    if not exists (
      select 1 from public.staff_permissions sp
      where sp.staff_id = uid and sp.page_key = 'deposits' and sp.access_level in ('view', 'edit')
    ) then
      raise exception 'Forbidden';
    end if;
  elsif urole <> 'administrator' then
    raise exception 'Forbidden';
  end if;

  return query
  select
    d.id::integer, d.uuid::uuid, d.user_id::integer,
    u.name::text, d.phone::varchar, d.amount::numeric,
    d.method::text, d.transaction_id::text, d.sender_name::text,
    d.sender_number::text, d.admin_notes::text, d.created_at::timestamptz
  from public.deposits d
  join public.users u on u.id = d.user_id
  where d.status = 'pending'
    and (p_site_id is null or d.site_id = p_site_id)
    and (urole = 'administrator' or exists (
      select 1 from public.notifications n
      where n.user_id = uid and n.reference_type = 'deposit' and n.reference_id = d.id
    ))
  order by d.created_at asc;
end;
$$;

revoke all on function public.admin_get_pending_deposits(integer) from public;
grant execute on function public.admin_get_pending_deposits(integer) to authenticated;

-- ============================================================
-- 2. Update admin_get_deposit_history — staff filter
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
declare
  uid integer;
  urole text;
begin
  select info.user_id, info.role into uid, urole from public.get_current_user_info() info;
  if uid is null then raise exception 'Forbidden'; end if;

  if urole = 'staff' then
    if not exists (
      select 1 from public.staff_permissions sp
      where sp.staff_id = uid and sp.page_key = 'deposits' and sp.access_level in ('view', 'edit')
    ) then
      raise exception 'Forbidden';
    end if;
  elsif urole <> 'administrator' then
    raise exception 'Forbidden';
  end if;

  return query
  select
    d.id::integer, d.user_id::integer, u.name::text,
    d.phone::varchar, d.amount::numeric, d.method::text,
    d.transaction_id::text, d.status::text, d.admin_notes::text,
    a.name::text as approved_by_name,
    d.created_at::timestamptz, d.updated_at::timestamptz
  from public.deposits d
  join public.users u on u.id = d.user_id
  left join public.users a on a.id = d.approved_by
  where d.status in ('approved', 'rejected')
    and (p_site_id is null or d.site_id = p_site_id)
    and (urole = 'administrator' or exists (
      select 1 from public.notifications n
      where n.user_id = uid and n.reference_type = 'deposit' and n.reference_id = d.id
    ))
  order by d.updated_at desc;
end;
$$;

revoke all on function public.admin_get_deposit_history(integer) from public;
grant execute on function public.admin_get_deposit_history(integer) to authenticated;

-- ============================================================
-- 3. Update admin_get_pending_withdrawals — staff filter
-- ============================================================
create or replace function public.admin_get_pending_withdrawals(p_site_id integer default null)
returns table (
  id integer,
  uuid uuid,
  user_id integer,
  user_name text,
  phone varchar,
  amount numeric,
  method text,
  account_number text,
  admin_notes text,
  created_at timestamptz
)
language plpgsql
security definer
set search_path = public
as $$
declare
  uid integer;
  urole text;
begin
  select info.user_id, info.role into uid, urole from public.get_current_user_info() info;
  if uid is null then raise exception 'Forbidden'; end if;

  if urole = 'staff' then
    if not exists (
      select 1 from public.staff_permissions sp
      where sp.staff_id = uid and sp.page_key = 'withdrawals' and sp.access_level in ('view', 'edit')
    ) then
      raise exception 'Forbidden';
    end if;
  elsif urole <> 'administrator' then
    raise exception 'Forbidden';
  end if;

  return query
  select
    w.id::integer, w.uuid::uuid, w.user_id::integer,
    u.name::text, w.phone::varchar, w.amount::numeric,
    w.method::text, w.account_number::text, w.admin_notes::text,
    w.created_at::timestamptz
  from public.withdrawals w
  join public.users u on u.id = w.user_id
  where w.status = 'pending'
    and (p_site_id is null or w.site_id = p_site_id)
    and (urole = 'administrator' or exists (
      select 1 from public.notifications n
      where n.user_id = uid and n.reference_type = 'withdrawal' and n.reference_id = w.id
    ))
  order by w.created_at asc;
end;
$$;

revoke all on function public.admin_get_pending_withdrawals(integer) from public;
grant execute on function public.admin_get_pending_withdrawals(integer) to authenticated;

-- ============================================================
-- 4. Update admin_get_withdrawal_history — staff filter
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
declare
  uid integer;
  urole text;
begin
  select info.user_id, info.role into uid, urole from public.get_current_user_info() info;
  if uid is null then raise exception 'Forbidden'; end if;

  if urole = 'staff' then
    if not exists (
      select 1 from public.staff_permissions sp
      where sp.staff_id = uid and sp.page_key = 'withdrawals' and sp.access_level in ('view', 'edit')
    ) then
      raise exception 'Forbidden';
    end if;
  elsif urole <> 'administrator' then
    raise exception 'Forbidden';
  end if;

  return query
  select
    w.id::integer, w.user_id::integer, u.name::text,
    w.phone::varchar, w.amount::numeric, w.method::text,
    w.account_number::text, w.status::text, w.admin_notes::text,
    a.name::text as approved_by_name,
    w.created_at::timestamptz, w.updated_at::timestamptz
  from public.withdrawals w
  join public.users u on u.id = w.user_id
  left join public.users a on a.id = w.approved_by
  where w.status in ('approved', 'rejected')
    and (p_site_id is null or w.site_id = p_site_id)
    and (urole = 'administrator' or exists (
      select 1 from public.notifications n
      where n.user_id = uid and n.reference_type = 'withdrawal' and n.reference_id = w.id
    ))
  order by w.updated_at desc;
end;
$$;

revoke all on function public.admin_get_withdrawal_history(integer) from public;
grant execute on function public.admin_get_withdrawal_history(integer) to authenticated;

-- ============================================================
-- 5. Dashboard stats RPC
-- Returns all dashboard data in a single call
-- ============================================================
create or replace function public.admin_get_dashboard_stats()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  uid integer;
  urole text;
  result jsonb;
  total_users_count bigint;
  active_users_count bigint;
  pending_deposits_count bigint;
  pending_withdrawals_count bigint;
  total_deposits_sum numeric;
  total_withdrawals_sum numeric;
  today_deposits_sum numeric;
  today_withdrawals_sum numeric;
  platform_revenue numeric;
  payment_limits jsonb;
  pending_requests jsonb;
begin
  select info.user_id, info.role into uid, urole from public.get_current_user_info() info;
  if uid is null then raise exception 'Forbidden'; end if;
  if urole not in ('administrator', 'staff') then raise exception 'Forbidden'; end if;

  -- User stats (always global — not staff-filtered)
  select count(*) into total_users_count from public.users where role = 'client';
  select count(*) into active_users_count from public.users where role = 'client' and status = 'active';

  -- Pending deposits (staff-filtered)
  select count(*) into pending_deposits_count
  from public.deposits d
  where d.status = 'pending'
    and (urole = 'administrator' or exists (
      select 1 from public.notifications n
      where n.user_id = uid and n.reference_type = 'deposit' and n.reference_id = d.id
    ));

  -- Pending withdrawals (staff-filtered)
  select count(*) into pending_withdrawals_count
  from public.withdrawals w
  where w.status = 'pending'
    and (urole = 'administrator' or exists (
      select 1 from public.notifications n
      where n.user_id = uid and n.reference_type = 'withdrawal' and n.reference_id = w.id
    ));

  -- Total deposits (staff-filtered)
  select coalesce(sum(d.amount), 0) into total_deposits_sum
  from public.deposits d
  where d.status = 'approved'
    and (urole = 'administrator' or exists (
      select 1 from public.notifications n
      where n.user_id = uid and n.reference_type = 'deposit' and n.reference_id = d.id
    ));

  -- Total withdrawals (staff-filtered)
  select coalesce(sum(w.amount), 0) into total_withdrawals_sum
  from public.withdrawals w
  where w.status = 'approved'
    and (urole = 'administrator' or exists (
      select 1 from public.notifications n
      where n.user_id = uid and n.reference_type = 'withdrawal' and n.reference_id = w.id
    ));

  -- Today's deposits (staff-filtered)
  select coalesce(sum(d.amount), 0) into today_deposits_sum
  from public.deposits d
  where d.status = 'approved' and d.created_at >= current_date
    and (urole = 'administrator' or exists (
      select 1 from public.notifications n
      where n.user_id = uid and n.reference_type = 'deposit' and n.reference_id = d.id
    ));

  -- Today's withdrawals (staff-filtered)
  select coalesce(sum(w.amount), 0) into today_withdrawals_sum
  from public.withdrawals w
  where w.status = 'approved' and w.created_at >= current_date
    and (urole = 'administrator' or exists (
      select 1 from public.notifications n
      where n.user_id = uid and n.reference_type = 'withdrawal' and n.reference_id = w.id
    ));

  -- Platform revenue (total deposits - total withdrawals)
  platform_revenue := total_deposits_sum - total_withdrawals_sum;

  -- Payment number limits (all active numbers)
  select jsonb_agg(item) into payment_limits
  from (
    select jsonb_build_object(
      'number', pn.number,
      'type', pn.type,
      'account_name', pn.account_name,
      'received', pn.received,
      'limit_amount', pn.limit_amount
    ) as item
    from public.payment_numbers pn
    where pn.status = 'active'
    order by pn.number
  ) sub;

  -- Pending requests (unified list, staff-filtered)
  select jsonb_agg(item) into pending_requests
  from (
    select
      jsonb_build_object(
        'id', d.id,
        'type', 'deposit',
        'user_name', u.name,
        'amount', d.amount,
        'method', d.method,
        'reference', coalesce(d.sender_number, d.transaction_id),
        'status', d.status,
        'created_at', d.created_at
      ) as item,
      d.created_at
    from public.deposits d
    join public.users u on u.id = d.user_id
    where d.status = 'pending'
      and (urole = 'administrator' or exists (
        select 1 from public.notifications n
        where n.user_id = uid and n.reference_type = 'deposit' and n.reference_id = d.id
      ))
    union all
    select
      jsonb_build_object(
        'id', w.id,
        'type', 'withdrawal',
        'user_name', u.name,
        'amount', w.amount,
        'method', w.method,
        'reference', w.account_number,
        'status', w.status,
        'created_at', w.created_at
      ) as item,
      w.created_at
    from public.withdrawals w
    join public.users u on u.id = w.user_id
    where w.status = 'pending'
      and (urole = 'administrator' or exists (
        select 1 from public.notifications n
        where n.user_id = uid and n.reference_type = 'withdrawal' and n.reference_id = w.id
      ))
    order by created_at asc
  ) sub;

  -- Fallback to empty array if null
  if pending_requests is null then
    pending_requests := '[]'::jsonb;
  end if;
  if payment_limits is null then
    payment_limits := '[]'::jsonb;
  end if;

  result := jsonb_build_object(
    'total_users', total_users_count,
    'active_users', active_users_count,
    'pending_deposits', pending_deposits_count,
    'pending_withdrawals', pending_withdrawals_count,
    'total_deposits', total_deposits_sum,
    'total_withdrawals', total_withdrawals_sum,
    'platform_revenue', platform_revenue,
    'today_deposits', today_deposits_sum,
    'today_withdrawals', today_withdrawals_sum,
    'payment_limits', payment_limits,
    'pending_requests', pending_requests
  );

  return result;
end;
$$;

revoke all on function public.admin_get_dashboard_stats() from public;
grant execute on function public.admin_get_dashboard_stats() to authenticated;
