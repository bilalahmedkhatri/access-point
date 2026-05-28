-- ============================================================
-- Migration 036: Update submit_deposit with raw crypto, currency
-- used, and always-10% bonus for crypto deposits
-- ============================================================

drop function if exists public.submit_deposit(numeric, text, text, text, text, text);

create or replace function public.submit_deposit(
  p_amount numeric,
  p_method text,
  p_transaction_id text,
  p_sender_name text default null,
  p_sender_number text default null,
  p_crypto_currency text default null,
  p_raw_crypto numeric default null,
  p_currency_used text default 'USD'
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
  meta jsonb := '{}'::jsonb;
begin
  if auth.uid() is null then
    raise exception 'Not authenticated';
  end if;

  if not exists (select 1 from auth.users where id = auth.uid() and email_confirmed_at is not null) then
    raise exception 'Please verify your email before making a deposit.';
  end if;

  select id, site_id into uid, user_site_id from public.users where auth_id = auth.uid();
  if uid is null then raise exception 'User not found'; end if;

  p_amount := round(p_amount);
  if p_amount < 1 then
    raise exception 'Minimum deposit amount is $1';
  end if;

  if p_method not in ('Easypaisa', 'JazzCash', 'Crypto') then
    raise exception 'Invalid payment method';
  end if;

  if p_method = 'Crypto' and (p_crypto_currency is null or p_crypto_currency = '') then
    raise exception 'Crypto currency is required for crypto deposits';
  end if;

  select count(*) into pending_count
  from public.deposits where user_id = uid and status = 'pending';
  if pending_count >= 3 then
    raise exception 'Too many pending deposits. Complete or wait for existing ones.';
  end if;

  select crypto_addresses, till_ids, bonus_percent into settings
  from public.site_settings where id = 1;

  if p_method = 'Crypto' then
    bonus := round(p_amount * (settings.bonus_percent::numeric / 100));
  end if;

  till_id := settings.till_ids ->> lower(p_method);

  if p_method = 'Crypto' then
    meta := jsonb_build_object(
      'crypto_currency', upper(p_crypto_currency),
      'raw_crypto', p_raw_crypto,
      'currency_used', p_currency_used
    );
  end if;

  insert into public.deposits (user_id, phone, amount, method, transaction_id, sender_name, sender_number, till_id, crypto_bonus, bonus_amount, site_id, status, metadata)
  values (
    uid,
    (select phone from public.users where id = uid),
    p_amount,
    p_method::payment_method,
    p_transaction_id,
    p_sender_name,
    p_sender_number,
    till_id,
    (p_method = 'Crypto'),
    bonus,
    user_site_id,
    'pending',
    meta
  )
  returning id into new_deposit_id;

  perform public.log_audit(uid, 'deposit_submitted', 'deposit', new_deposit_id,
    jsonb_build_object('amount', p_amount, 'method', p_method, 'crypto_currency', p_crypto_currency, 'raw_crypto', p_raw_crypto, 'currency_used', p_currency_used, 'bonus', bonus));

  return jsonb_build_object('success', true, 'deposit_id', new_deposit_id, 'bonus', bonus);
end;
$$;

revoke all on function public.submit_deposit(numeric, text, text, text, text, text, numeric, text) from public;
grant execute on function public.submit_deposit(numeric, text, text, text, text, text, numeric, text) to authenticated;
