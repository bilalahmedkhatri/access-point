-- ============================================================
-- Migration 030: Drop old 2-param get_user_transactions overload
-- that conflicts with the 3-param version from 023
-- ============================================================

drop function if exists public.get_user_transactions(int, int);