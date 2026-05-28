-- ============================================================
-- Migration 016: Add admin SELECT policies for staff management
-- Uses a security definer helper to avoid recursive RLS
-- ============================================================

-- Helper: security definer bypasses RLS, so no recursion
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

-- Users: admins see all rows, regular users see only their own
drop policy if exists "users_select_own" on public.users;
create policy "users_select_own" on public.users
  for select
  using (
    auth.uid() = auth_id or public.is_admin()
  );

-- Staff permissions: admins can see all, staff can see their own
drop policy if exists "staff_permissions_select" on public.staff_permissions;
create policy "staff_permissions_select" on public.staff_permissions
  for select
  using (
    public.is_admin() or exists (
      select 1 from public.users
      where auth_id = auth.uid() and id = staff_permissions.staff_id
    )
  );
