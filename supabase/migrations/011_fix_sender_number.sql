-- ============================================================
-- Migration 011: Fix sender_number column + user_payment_methods
-- 1. Add missing sender_number column to deposits
-- 2. Add unique constraint on user_payment_methods (user_id, type)
-- ============================================================

-- 1. Add sender_number column (safe: existing rows get NULL)
alter table public.deposits add column if not exists sender_number varchar(20);

-- 2. Add unique constraint for clean upserts in admin_approve_deposit
alter table public.user_payment_methods
  add constraint uq_user_payment_methods_type
  unique (user_id, type);
