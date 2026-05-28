-- ============================================================
-- Migration 018: Fix UPDATE/DELETE policies for admin on users
-- Admins can update/delete any user, regular users only their own
-- ============================================================

drop policy if exists "users_update_own" on public.users;
create policy "users_update_own" on public.users
  for update
  using (auth.uid() = auth_id or public.is_admin());

drop policy if exists "users_delete_own" on public.users;
create policy "users_delete_own" on public.users
  for delete
  using (auth.uid() = auth_id or public.is_admin());
