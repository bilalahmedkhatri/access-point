-- ============================================================
-- Migration 013: Admin site CRUD RPCs
-- Run AFTER 012_admin_multi_site.sql
-- ============================================================

-- ============================================================
-- 1. admin_create_site — create a new site
-- ============================================================
create or replace function public.admin_create_site(
  p_site_name varchar,
  p_domain varchar,
  p_default_currency text default 'USD',
  p_pkr_rate numeric default 278.5,
  p_bonus_percent integer default 10
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  new_id integer;
begin
  if not public.is_admin() then raise exception 'Forbidden'; end if;

  if p_site_name is null or trim(p_site_name) = '' then
    raise exception 'Site name is required';
  end if;

  if p_domain is null or trim(p_domain) = '' then
    raise exception 'Domain is required';
  end if;

  if exists (select 1 from public.site_settings where site_name = trim(p_site_name)) then
    raise exception 'A site with this name already exists';
  end if;

  if exists (select 1 from public.site_settings where domain = trim(p_domain)) then
    raise exception 'A site with this domain already exists';
  end if;

  insert into public.site_settings (site_name, domain, default_currency, pkr_rate, bonus_percent, is_active)
  values (trim(p_site_name), trim(p_domain), p_default_currency, p_pkr_rate, p_bonus_percent, true)
  returning id into new_id;

  return jsonb_build_object('success', true, 'site_id', new_id, 'message', 'Site created successfully');
end;
$$;

revoke all on function public.admin_create_site(varchar, varchar, text, numeric, integer) from public;
grant execute on function public.admin_create_site(varchar, varchar, text, numeric, integer) to authenticated;

-- ============================================================
-- 2. admin_update_site — update site details
-- ============================================================
create or replace function public.admin_update_site(
  p_site_id integer,
  p_site_name varchar default null,
  p_domain varchar default null,
  p_is_active boolean default null,
  p_default_currency text default null,
  p_pkr_rate numeric default null,
  p_bonus_percent integer default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then raise exception 'Forbidden'; end if;

  if not exists (select 1 from public.site_settings where id = p_site_id) then
    raise exception 'Site not found';
  end if;

  if p_site_name is not null then
    if trim(p_site_name) = '' then raise exception 'Site name cannot be empty'; end if;
    if exists (select 1 from public.site_settings where site_name = trim(p_site_name) and id != p_site_id) then
      raise exception 'A site with this name already exists';
    end if;
    update public.site_settings set site_name = trim(p_site_name) where id = p_site_id;
  end if;

  if p_domain is not null then
    if trim(p_domain) = '' then raise exception 'Domain cannot be empty'; end if;
    if exists (select 1 from public.site_settings where domain = trim(p_domain) and id != p_site_id) then
      raise exception 'A site with this domain already exists';
    end if;
    update public.site_settings set domain = trim(p_domain) where id = p_site_id;
  end if;

  if p_is_active is not null then
    update public.site_settings set is_active = p_is_active where id = p_site_id;
  end if;

  if p_default_currency is not null then
    update public.site_settings set default_currency = p_default_currency where id = p_site_id;
  end if;

  if p_pkr_rate is not null then
    update public.site_settings set pkr_rate = p_pkr_rate where id = p_site_id;
  end if;

  if p_bonus_percent is not null then
    update public.site_settings set bonus_percent = p_bonus_percent where id = p_site_id;
  end if;

  return jsonb_build_object('success', true, 'message', 'Site updated successfully');
end;
$$;

revoke all on function public.admin_update_site(integer, varchar, varchar, boolean, text, numeric, integer) from public;
grant execute on function public.admin_update_site(integer, varchar, varchar, boolean, text, numeric, integer) to authenticated;

-- ============================================================
-- 3. admin_toggle_site — toggle active status
-- ============================================================
create or replace function public.admin_toggle_site(p_site_id integer)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  current_status boolean;
begin
  if not public.is_admin() then raise exception 'Forbidden'; end if;

  select is_active into current_status from public.site_settings where id = p_site_id;
  if not found then raise exception 'Site not found'; end if;

  update public.site_settings set is_active = not current_status where id = p_site_id;

  return jsonb_build_object(
    'success', true,
    'is_active', not current_status,
    'message', case when not current_status then 'Site activated' else 'Site deactivated' end
  );
end;
$$;

revoke all on function public.admin_toggle_site(integer) from public;
grant execute on function public.admin_toggle_site(integer) to authenticated;
