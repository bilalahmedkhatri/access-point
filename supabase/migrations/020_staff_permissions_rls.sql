-- ============================================================
-- Migration 020: INSERT/DELETE policies for staff_permissions
-- ============================================================

drop policy if exists "staff_permissions_insert" on public.staff_permissions;
create policy "staff_permissions_insert" on public.staff_permissions
  for insert
  with check (public.is_admin());

drop policy if exists "staff_permissions_delete" on public.staff_permissions;
create policy "staff_permissions_delete" on public.staff_permissions
  for delete
  using (public.is_admin());
