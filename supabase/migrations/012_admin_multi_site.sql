-- ============================================================
-- Migration 012: Multi-site admin support
-- Adds site_id to core tables + admin RPCs for site management
-- Run AFTER 011_fix_sender_number.sql
-- ============================================================

-- ============================================================
-- 1. Add site_id to payment_numbers
-- ============================================================
alter table public.payment_numbers add column if not exists site_id integer references public.site_settings(id);

update public.payment_numbers set site_id = 1 where site_id is null;

alter table public.payment_numbers alter column site_id set not null;

create index if not exists idx_payment_numbers_site on public.payment_numbers(site_id);

-- ============================================================
-- 2. Add site_id to deposits
-- ============================================================
alter table public.deposits add column if not exists site_id integer references public.site_settings(id);

update public.deposits set site_id = 1 where site_id is null;

alter table public.deposits alter column site_id set not null;

create index if not exists idx_deposits_site on public.deposits(site_id);

-- ============================================================
-- 3. Add site_id to withdrawals
-- ============================================================
alter table public.withdrawals add column if not exists site_id integer references public.site_settings(id);

update public.withdrawals set site_id = 1 where site_id is null;

alter table public.withdrawals alter column site_id set not null;

create index if not exists idx_withdrawals_site on public.withdrawals(site_id);

-- ============================================================
-- 4. Add admin_notes to withdrawals (matching deposits pattern)
-- ============================================================
alter table public.withdrawals add column if not exists admin_notes text;

-- ============================================================
-- 5. Add site_id to earnings
-- ============================================================
alter table public.earnings add column if not exists site_id integer references public.site_settings(id);

update public.earnings set site_id = (select site_id from public.users where users.id = earnings.user_id) where site_id is null;

alter table public.earnings alter column site_id set not null;

create index if not exists idx_earnings_site on public.earnings(site_id);

-- ============================================================
-- 6. Add site_id to support_tickets
-- ============================================================
alter table public.support_tickets add column if not exists site_id integer references public.site_settings(id);

update public.support_tickets set site_id = (select site_id from public.users where users.id = support_tickets.user_id) where site_id is null;

alter table public.support_tickets alter column site_id set not null;

create index if not exists idx_tickets_site on public.support_tickets(site_id);

-- ============================================================
-- 7. Add site_id to referrals
-- ============================================================
alter table public.referrals add column if not exists site_id integer references public.site_settings(id);

update public.referrals set site_id = (select site_id from public.users where users.id = referrals.referrer_id) where site_id is null;

alter table public.referrals alter column site_id set not null;

create index if not exists idx_referrals_site on public.referrals(site_id);

-- ============================================================
-- 8. Admin RPC: admin_get_sites — list all sites with basic stats
-- ============================================================
create or replace function public.admin_get_sites()
returns table (
  id integer,
  site_name varchar,
  domain varchar,
  is_active boolean,
  total_users bigint,
  total_staff bigint,
  pending_deposits bigint,
  pending_withdrawals bigint,
  active_numbers bigint,
  today_volume numeric,
  created_at timestamptz
)
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then raise exception 'Forbidden'; end if;

  return query
  select
    s.id,
    s.site_name,
    s.domain,
    s.is_active,
    count(distinct u.id)::bigint as total_users,
    count(distinct u.id) filter (where u.role::text = 'staff')::bigint as total_staff,
    coalesce((select count(*) from public.deposits d where d.site_id = s.id and d.status = 'pending'), 0)::bigint as pending_deposits,
    coalesce((select count(*) from public.withdrawals w where w.site_id = s.id and w.status = 'pending'), 0)::bigint as pending_withdrawals,
    coalesce((select count(*) from public.payment_numbers p where p.site_id = s.id and p.status = 'active'), 0)::bigint as active_numbers,
    coalesce((
      select coalesce(sum(d.amount), 0) + coalesce(sum(w.amount), 0)
      from (
        select amount from public.deposits where site_id = s.id and created_at >= current_date
        union all
        select amount from public.withdrawals where site_id = s.id and created_at >= current_date
      ) t
    ), 0)::numeric as today_volume,
    s.created_at
  from public.site_settings s
  left join public.users u on u.site_id = s.id
  group by s.id, s.site_name, s.domain, s.is_active, s.created_at
  order by s.site_name;
end;
$$;

revoke all on function public.admin_get_sites() from public;
grant execute on function public.admin_get_sites() to authenticated;

-- ============================================================
-- 9. Admin RPC: admin_get_site_detail — full stats for one site
-- ============================================================
create or replace function public.admin_get_site_detail(p_site_id integer)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  result jsonb;
begin
  if not public.is_admin() then raise exception 'Forbidden'; end if;

  select jsonb_build_object(
    'site', jsonb_build_object(
      'id', s.id,
      'name', s.site_name,
      'domain', s.domain,
      'is_active', s.is_active,
      'default_currency', s.default_currency,
      'allowed_countries', s.allowed_countries,
      'bonus_percent', s.bonus_percent,
      'pkr_rate', s.pkr_rate
    ),
    'users', (
      select jsonb_build_object(
        'total', count(*),
        'clients', count(*) filter (where role::text = 'client'),
        'staff', count(*) filter (where role::text = 'staff'),
        'active', count(*) filter (where status::text = 'active'),
        'new_today', count(*) filter (where created_at >= current_date)
      ) from public.users where site_id = p_site_id
    ),
    'revenue', (
      select jsonb_build_object(
        'total_deposits', coalesce(sum(amount), 0),
        'total_withdrawals', coalesce(sum(w_amt), 0),
        'today_deposits', coalesce(sum(td_amt), 0),
        'today_withdrawals', coalesce(sum(tw_amt), 0)
      ) from (
        select
          (select coalesce(sum(amount), 0) from public.deposits where site_id = p_site_id and status = 'approved') as amount,
          (select coalesce(sum(amount), 0) from public.withdrawals where site_id = p_site_id and status = 'approved') as w_amt,
          (select coalesce(sum(amount), 0) from public.deposits where site_id = p_site_id and status = 'approved' and created_at >= current_date) as td_amt,
          (select coalesce(sum(amount), 0) from public.withdrawals where site_id = p_site_id and status = 'approved' and created_at >= current_date) as tw_amt
      ) t
    ),
    'pending_requests', (
      select jsonb_build_object(
        'deposits', coalesce(count(*), 0),
        'total_amount', coalesce(sum(amount), 0)
      ) from public.deposits where site_id = p_site_id and status = 'pending'
    ) || (
      select jsonb_build_object(
        'withdrawals', coalesce(count(*), 0),
        'withdrawal_amount', coalesce(sum(amount), 0)
      ) from public.withdrawals where site_id = p_site_id and status = 'pending'
    ),
    'payment_numbers', (
      select jsonb_agg(
        jsonb_build_object(
          'id', pn.id,
          'type', pn.type,
          'number', pn.number,
          'account_name', pn.account_name,
          'received', pn.received,
          'limit', pn.limit_amount,
          'status', pn.status
        ) order by pn.type, pn.number
      ) from public.payment_numbers pn where pn.site_id = p_site_id
    )
  ) into result
  from public.site_settings s
  where s.id = p_site_id;

  return result;
end;
$$;

revoke all on function public.admin_get_site_detail(integer) from public;
grant execute on function public.admin_get_site_detail(integer) to authenticated;

-- ============================================================
-- 10. Update admin_get_pending_deposits to filter by site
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
begin
  if not public.is_admin() then raise exception 'Forbidden'; end if;

  return query
  select d.id, d.uuid, d.user_id, u.name::text, d.phone, d.amount,
         d.method::text, d.transaction_id, d.sender_name, d.sender_number, d.admin_notes, d.created_at
  from public.deposits d
  join public.users u on u.id = d.user_id
  where d.status = 'pending'
    and (p_site_id is null or d.site_id = p_site_id)
  order by d.created_at asc;
end;
$$;

revoke all on function public.admin_get_pending_deposits(integer) from public;
grant execute on function public.admin_get_pending_deposits(integer) to authenticated;

-- ============================================================
-- 11. Update admin_get_pending_withdrawals to filter by site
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
begin
  if not public.is_admin() then raise exception 'Forbidden'; end if;

  return query
  select w.id, w.uuid, w.user_id, u.name::text, w.phone, w.amount,
         w.method::text, w.account_number, w.admin_notes, w.created_at
  from public.withdrawals w
  join public.users u on u.id = w.user_id
  where w.status = 'pending'
    and (p_site_id is null or w.site_id = p_site_id)
  order by w.created_at asc;
end;
$$;

revoke all on function public.admin_get_pending_withdrawals(integer) from public;
grant execute on function public.admin_get_pending_withdrawals(integer) to authenticated;

-- ============================================================
-- 12. Admin RPC: Admin approve/reject with site context + admin_notes support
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

  perform public.log_audit(admin_id, 'deposit_approved', 'deposit', p_deposit_id,
    jsonb_build_object('user_id', deposit_record.user_id, 'amount', deposit_record.amount, 'bonus', deposit_record.bonus_amount, 'rate', rate, 'plan', plan_type));

  return jsonb_build_object('success', true, 'message', 'Deposit approved and investment created');
end;
$$;

revoke all on function public.admin_approve_deposit(integer, text) from public;
grant execute on function public.admin_approve_deposit(integer, text) to authenticated;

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

  perform public.log_audit(admin_id, 'deposit_rejected', 'deposit', p_deposit_id);
  return jsonb_build_object('success', true);
end;
$$;

revoke all on function public.admin_reject_deposit(integer, text) from public;
grant execute on function public.admin_reject_deposit(integer, text) to authenticated;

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

  perform public.log_audit(admin_id, 'withdrawal_rejected', 'withdrawal', p_withdrawal_id,
    jsonb_build_object('refund', withdrawal_record.amount, 'user_id', withdrawal_record.user_id));
  return jsonb_build_object('success', true);
end;
$$;

revoke all on function public.admin_reject_withdrawal(integer, text) from public;
grant execute on function public.admin_reject_withdrawal(integer, text) to authenticated;
