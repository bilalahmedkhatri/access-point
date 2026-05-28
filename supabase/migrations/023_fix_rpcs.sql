-- ============================================================
-- Migration 022: Fix submit_deposit + submit_withdrawal RPCs
-- Adds site_id to both inserts and crypto_address support
-- ============================================================

-- ============================================================
-- 1. submit_deposit
-- ============================================================
create or replace function public.submit_deposit(
  p_amount numeric,
  p_method text,
  p_transaction_id text,
  p_sender_name text default null,
  p_sender_number text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  uid integer;
  user_site_id integer;
  pending_count integer;
  settings record;
  bonus numeric := 0;
  till_id text;
  new_deposit_id integer;
begin
  if auth.uid() is null then
    raise exception 'Not authenticated';
  end if;

  select id, site_id into uid, user_site_id from public.users where auth_id = auth.uid();
  if uid is null then raise exception 'User not found'; end if;

  if p_amount <= 0 then
    raise exception 'Amount must be greater than 0';
  end if;

  if p_method not in ('Easypaisa', 'JazzCash', 'Crypto') then
    raise exception 'Invalid payment method';
  end if;

  select count(*) into pending_count
  from public.deposits where user_id = uid and status = 'pending';
  if pending_count >= 3 then
    raise exception 'Too many pending deposits. Complete or wait for existing ones.';
  end if;

  select crypto_addresses, till_ids, bonus_percent into settings
  from public.site_settings where id = 1;

  if p_method = 'Crypto' and p_amount >= 25 then
    bonus := p_amount * (settings.bonus_percent::numeric / 100);
  end if;

  till_id := settings.till_ids ->> lower(p_method);

  insert into public.deposits (user_id, phone, amount, method, transaction_id, sender_name, sender_number, till_id, crypto_bonus, bonus_amount, site_id, status)
  values (
    uid,
    (select phone from public.users where id = uid),
    p_amount,
    p_method::payment_method,
    p_transaction_id,
    p_sender_name,
    p_sender_number,
    till_id,
    (p_method = 'Crypto' and p_amount >= 25),
    bonus,
    user_site_id,
    'pending'
  )
  returning id into new_deposit_id;

  perform public.log_audit(uid, 'deposit_submitted', 'deposit', new_deposit_id,
    jsonb_build_object('amount', p_amount, 'method', p_method, 'bonus', bonus));

  return jsonb_build_object('success', true, 'deposit_id', new_deposit_id, 'bonus', bonus);
end;
$$;

revoke all on function public.submit_deposit(numeric, text, text, text, text) from public;
grant execute on function public.submit_deposit(numeric, text, text, text, text) to authenticated;

-- ============================================================
-- 2. submit_withdrawal
-- ============================================================
create or replace function public.submit_withdrawal(
  p_amount numeric,
  p_crypto_address text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  uid integer;
  user_row record;
  new_withdrawal_id integer;
begin
  if auth.uid() is null then
    raise exception 'Not authenticated';
  end if;

  select id into uid from public.users where auth_id = auth.uid();
  if uid is null then raise exception 'User not found'; end if;

  if p_amount <= 0 then
    raise exception 'Amount must be greater than 0';
  end if;

  select id, balance, last_deposit_method, phone, site_id
  into user_row
  from public.users
  where id = uid
  for update;

  if user_row.last_deposit_method is null then
    raise exception 'No deposit history found. Make a deposit first.';
  end if;

  if user_row.last_deposit_method = 'Crypto' and (p_crypto_address is null or p_crypto_address = '') then
    raise exception 'Crypto withdrawal address is required';
  end if;

  if user_row.balance < p_amount then
    raise exception 'Insufficient balance';
  end if;

  if exists (select 1 from public.withdrawals where user_id = uid and status = 'pending') then
    raise exception 'A withdrawal is already pending';
  end if;

  update public.users
  set balance = balance - p_amount,
      total_withdrawals = total_withdrawals + p_amount
  where id = uid;

  insert into public.withdrawals (user_id, phone, amount, method, account_number, site_id, status)
  values (
    uid,
    user_row.phone,
    p_amount,
    user_row.last_deposit_method::payment_method,
    case
      when user_row.last_deposit_method = 'Crypto'
        then p_crypto_address
      else coalesce(
        (select account_number from public.user_payment_methods
         where user_id = uid and type = user_row.last_deposit_method::text
         and is_default = true limit 1),
        user_row.phone
      )
    end,
    user_row.site_id,
    'pending'
  )
  returning id into new_withdrawal_id;

  perform public.log_audit(uid, 'withdrawal_submitted', 'withdrawal', new_withdrawal_id,
    jsonb_build_object('amount', p_amount, 'method', user_row.last_deposit_method));

  return jsonb_build_object('success', true, 'withdrawal_id', new_withdrawal_id);
end;
$$;

revoke all on function public.submit_withdrawal(numeric, text) from public;
grant execute on function public.submit_withdrawal(numeric, text) to authenticated;
