-- ============================================================
-- Migration 031: Fix get_user_transactions UNION type mismatch
-- Cast all enum columns to text so UNION types match
-- ============================================================

create or replace function public.get_user_transactions(
  p_page_size int default 5,
  p_page_number int default 1,
  p_days int default 2
)
returns table (
  row_type text,
  amount numeric,
  method text,
  status text,
  row_date date,
  sort_date timestamptz
)
language plpgsql
security definer
set search_path = public
as $$
declare
  uid integer;
  cutoff timestamptz;
begin
  if auth.uid() is null then
    raise exception 'Not authenticated';
  end if;

  if p_page_size < 1 or p_page_size > 50 then
    p_page_size := 5;
  end if;
  if p_page_number < 1 then
    p_page_number := 1;
  end if;
  if p_days < 1 then
    p_days := 2;
  end if;

  select id into uid from public.users where auth_id = auth.uid();
  if uid is null then raise exception 'User not found'; end if;

  cutoff := now() - (p_days || ' days')::interval;

  return query
  select * from (
    select
      'Deposit'::text,
      d.amount::numeric,
      d.method::text,
      d.status::text,
      d.created_at::date,
      d.created_at::timestamptz
    from public.deposits d
    where d.user_id = uid and d.created_at >= cutoff

    union all

    select
      'Withdrawal',
      w.amount::numeric,
      w.method::text,
      w.status::text,
      w.created_at::date,
      w.created_at::timestamptz
    from public.withdrawals w
    where w.user_id = uid and w.created_at >= cutoff

    union all

    select
      'Earnings',
      e.amount::numeric,
      coalesce(i.plan::text, 'System'),
      'completed',
      e.date,
      e.date::timestamptz
    from public.earnings e
    left join public.investments i on e.investment_id = i.id
    where e.user_id = uid and e.date >= cutoff::date
  ) t
  order by sort_date desc, row_type asc
  limit p_page_size
  offset (p_page_number - 1) * p_page_size;
end;
$$;

revoke all on function public.get_user_transactions(int, int, int) from public;
grant execute on function public.get_user_transactions(int, int, int) to authenticated;
